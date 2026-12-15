# ADR-003: BFT Proof-of-Stake Quorum Model

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. The engine implements a PBFT/Tendermint-style three-step
BFT quorum with `ML-DSA-65` signatures and deterministic equivocation slashing,
paired with `DelegationManager` (`DefaultEpochBlocks = 100`) epoch stake tracking.
Baseline validator admission still starts from `[chain].validators`, so dynamic
permissionless validator registration remains open.

## Context

A sovereign chain needs deterministic finality, validator accountability, and
resilience to faulty validators. The node's consensus path must agree with the
sync path: replaying the same transactions against the same state root must
yield the same commit decision.

Current constants in `internal/consensus/engine.go` are `BlockInterval = 2s`,
`RoundTimeout = 4s`, `MaxFutureBlockDrift = 15s`, `MaxTxPerBlock = 10,000`, and
`MaxEvidencePerBlock = 64`. The proposer is selected by
`validators[(height+round)%n]`. A proposal is validated by replaying its
transactions before prevoting; precommit and commit require a quorum defined as
`3*count > 2*totalVoters`. Validators sign canonical vote and block payloads via
`LocalSigner`, which persists an anti-slashing high-water mark to
`validator_hwm.json`. Conflicting signed votes/proposals become deterministic
evidence, with a 10% balance slash and voting-power slash in
`applyEvidenceSlashing`.

The validator set baseline is constructed in `internal/node/node.go` from
`[chain].validators` and `[chain].validator_public_keys`, and `init_consensus.go`
wires `consensus.NewDelegationManager(vs, 0)` + `ApplyCommittedBlock(..., DefaultEpochBlocks)`
(`100` blocks) so `TxStake` and `TxUnstake` state transitions synchronize
delegation pools and persist consensus snapshots across restarts.

## Decision

Use a BFT-style proof-of-stake quorum model with:

- propose → prevote → precommit → commit rounds;
- 2-second target block interval and 4-second round timeout;
- greater-than-two-thirds quorum over the configured validator set;
- deterministic proposal replay before voting;
- ML-DSA-65 signatures over canonical vote/block payloads;
- persistent signer high-water marks to prevent local equivocation;
- deterministic equivocation evidence and slashing;
- static validator configuration as the current epoch source.

This decision is implemented in `internal/consensus/engine.go`,
`internal/consensus/validator.go`, `internal/consensus/signer.go`, and wired by
`internal/node/node.go`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| Proof of work | No mining puzzle, difficulty adjustment, or hash-power accounting exists. | `Not implemented / no code evidence` |
| Single-leader non-BFT consensus | Would not give >2/3 quorum, evidence, or deterministic slashing. | Rejected by current code |
| Raft / crash-fault-tolerant only | Does not model Byzantine signed equivocation evidence, which current code does. | `Not implemented / no code evidence` |
| Stake-weighted delegation pools | Economic sybil resistance and delegated voting power. | `DelegationManager` (`DefaultEpochBlocks = 100`) is wired in `init_consensus.go` and persists consensus snapshots. | `Implemented` (over static baseline) |
| Permissionless on-chain validator creation/exit | Dynamic open validator entry/exit without config updates. | No permissionless validator registration/exit tx exists yet; baseline starts from `[chain].validators`. | `Not implemented / no code evidence` |

## Consequences

Positive:

- Deterministic finality after precommit quorum.
- Proposal replay prevents voting for a block whose execution does not match
  the state transition rules.
- Signer HWM and evidence provide concrete anti-double-signing behavior.
- Static config is simple to audit for a fixed validator deployment.

Negative / accepted constraints:

- Validator membership and voting power changes require coordinated config
  changes across nodes.
- No code proves a formal safety/liveness proof artifact for the exact
  implementation.
- No dynamic epoch, unbonding period, or slashing distribution path is present.
- A validator key compromise remains high risk because a valid key can sign
  new-height messages even though stale/conflicting messages are blocked.
- Clock drift is bounded by `MaxFutureBlockDrift = 15s`, but clock discipline
  remains an operator responsibility.

## Security implications

- **Implemented**: signature verification, quorum math, proposal replay,
  timestamp bounds, evidence generation, deterministic slashing, persistent
  vote/block HWM, and rule checks that reject conflicting same-height votes.
- **Partial**: PoS accounting exists in state transitions but is not connected
  to consensus voting weights; slashing affects balances/evidence but no
  external economic custody system is present.
- **Residual**: key theft, stale HWM restoration, static-set capture, and
  insufficient validator independence can undermine the >2/3 assumption.
- Invariants that must remain true: never sign a stale or conflicting
  vote/proposal under the local signer; never commit without >2/3 precommit
  quorum; replay must reject state-root mismatch; HWM must be persisted before
  a signature is exposed.

## Operational implications

- Keep `[chain].validators` and `[chain].validator_public_keys` identical across
  all nodes for the target network.
- Enable `miner_enabled`/`--miner` only on authorized validators.
- Back up and restore `validator_hwm.json` independently from LevelDB; DB
  backups exclude it.
- Treat key compromise as SEV-1; stop signing before investigating.
- Coordinate baseline validator-set membership across `[chain].validators`, while `DelegationManager` updates delegation stakes every `100` blocks (`DefaultEpochBlocks`).
- Monitor round, quorum, equivocation, and slashing logs; a stalled chain may be
  honest validation rather than a network fault.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/consensus
go test -mod=readonly -count=1 -run TestChaos_ThreeValidatorPartitionEquivocationAndRecovery ./internal/consensus
go test -mod=readonly -count=1 ./test
```

Expected outputs: unit tests pass; partition/equivocation/recovery regression
passes; `test/real_scenario_test.go` completes 4-validator quorum, equivocation,
and slashing assertions. CI runs the full race suite; fuzz coverage is provided
through core/transaction targets rather than a consensus-specific fuzz target.

## Source anchors

- `internal/consensus/engine.go` (`BlockInterval`, `RoundTimeout`,
  `MaxFutureBlockDrift`, `MaxTxPerBlock`, `MaxEvidencePerBlock`, `BFTStep`,
  `ProcessProposal`, `ProcessVote`, `checkPrevoteQuorumLocked`,
  `checkPrecommitQuorumLocked`, `applyEvidenceSlashing`)
- `internal/consensus/validator.go` (validator set and voting power)
- `internal/consensus/signer.go` (`LocalSigner`, `signVoteWithFn`,
  `signBlockWithFn`, `persistHWMLocked`, `KMSSigner`)
- `internal/state/transition.go` (`applyStake`, `applyUnstake`,
  `BondAccountAddress`)
- `internal/node/node.go` (validator set construction and engine wiring)
- `internal/sync/syncer.go` (same deterministic replay rules)
- `test/real_scenario_test.go`, `internal/consensus/chaos_equivocation_test.go`

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-002](./ADR-002-libp2p-gossipsub.md) for vote/block transport;
  [ADR-004](./ADR-004-post-quantum-algorithms.md) for ML-DSA-65 signatures;
  [`THREAT_MODEL.md` §4.1](../THREAT_MODEL.md#41-validator-key-theft) for key
  theft impact.

## Coverage checklist

| Required ADR section | Section |
|:--|:--|
| Status | Status |
| Context | Context |
| Decision | Decision |
| Alternatives | Alternatives |
| Consequences | Consequences |
| Security implications | Security implications |
| Operational implications | Operational implications |
| Verification | Verification |
| Source anchors | Source anchors |
| Supersedes/Related | Supersedes/Related |
