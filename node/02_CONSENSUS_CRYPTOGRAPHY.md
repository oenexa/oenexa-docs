# OENEXA Node — Part 4: Consensus and Part 5: Cryptography

**Authority:** current Go source, configuration, CLI, and tests in `C:\workspace\oenexarepo\oenexa-node`. Existing architecture/operations documentation is context only where it conflicts with code.

**Status legend**

- `Implemented`: a current, wired code path exists.
- `Partial`: code exists, but the requested capability is incomplete, unwired, or constrained.
- `Test-only`: the capability exists only in tests or test helpers.
- `Not implemented / no code evidence`: no current code path found.

**Verification basis:** the following package set was exercised with the module workspace disabled because the repository `go.work` excludes this module:

```powershell
$env:GOWORK='off'; go test ./internal/consensus ./internal/crypto ./internal/keystore ./internal/upgrade ./internal/core ./internal/state ./internal/mempool ./internal/p2p ./internal/sync ./internal/node ./cmd/node
```

All listed packages passed at the time of writing. This document does not claim capabilities that are only commented on, planned, or exercised solely by tests.

---

## Executive summary

| Area | Status | Current behavior | Important boundary |
|---|---|---|---|
| Consensus algorithm | `Implemented` | Round-based Byzantine Fault Tolerant (BFT) engine with `Propose`, `Prevote`, `Precommit`, `Commit`; signed blocks/votes; `>2/3` voting-power quorum. | It is a specific in-repo BFT implementation, not a named external protocol with full fork-choice/reconfiguration support. |
| Validator selection & staking | `Implemented` | Validator baseline from `chain.validators` (or local wallet), plus wired `DelegationManager` (`init_consensus.go`, `DefaultEpochBlocks = 100`) syncing `TxStake`/`TxUnstake` and validator power snapshots across restarts. | Validator creation/exit outside configured baseline & epoch delegation pools remains operator-coordinated. |
| Leader selection | `Implemented` | Deterministic `(height + round) % len(validators)`. | No verifiable random function (VRF), random beacon, or lottery exists. |
| Finality | `Implemented` | Precommit quorum commits state, appends the block, and publishes on `commitCh`. | In-memory state is mutated before the persistence callback; no rollback is implemented for callback failure. |
| Anti-slashing | `Partial` | Persistent high-water marks, equivocation evidence, deterministic balance slash, voting-power slash, peer reputation penalties. | No jailing, removal, down-time slashing, or wired stake-economics workflow. |
| Post-quantum signatures | `Implemented` | ML-DSA-65 for transactions, votes, blocks, upgrade proposals, and release signatures. | libp2p transport identity is Ed25519 derived from ML-DSA private material, so the transport identity is not post-quantum. |
| Hashing/addresses | `Implemented` | SHA-3-256 for hashes and 32-byte addresses. | No algorithm identifier is embedded in addresses or signatures. |
| Keystore | `Implemented` | Argon2id + AES-256-GCM JSON keystore, atomic fsync/rename, private key encrypted. | Public key and address are cleartext by design. |
| Key rotation | `Not implemented / no code evidence` | No rotation workflow, version migration, or validator-key handoff exists. | A coordinated migration would need to be designed. |
| Shielded cryptography | `Implemented (Fail-Closed Default)` | `ML-KEM-768` note encryption, `HKDF-SHA3-256`, `SHA-3` commitments/nullifiers, `internal/zk` BN254 Groth16 circuits & `mpcsetup` (`zk audit`, `zk mpc`, `require_audit_manifest` ML-DSA-65 gate). | `[zk] enabled = false` default fails closed in production until independent third-party audit & public MPC ceremony complete. |
| Cryptographic upgrade path | `Partial` | Signed upgrade proposals, timelock/veto scheduler, signed release verification, checksum verification, activation hook. | No cryptographic algorithm negotiation; upgrade P2P gossip and veto exposure are not wired in the node runtime. |

---

## Part 4: Consensus

## 1. What consensus mechanism is used?

**Status: `Implemented`**

OENEXA Node uses a **round-based Byzantine Fault Tolerant (BFT) consensus engine**. The implementation is in `internal/consensus/engine.go` and is described by the package comment as “the Byzantine Fault Tolerant (BFT) consensus engine for OENEXA Layer-1.” Configuration comments call validators “PBFT validator addresses,” and the proposal-validation code explicitly enforces a “Tendermint locking invariant.” These are useful descriptions of the design shape, but the authoritative behavior is the engine code itself.

Core properties:

- **Phases:** `StepPropose`, `StepPrevote`, `StepPrecommit`, `StepCommit` (`internal/consensus/engine.go`, `BFTStep`).
- **Block interval:** `BlockInterval = 2 * time.Second`; `Engine.Run` ticks at that interval (`internal/consensus/engine.go`, `BlockInterval`, `Run`).
- **Round timeout:** `RoundTimeout = 4 * time.Second`; `produceBlock` advances the round when the timeout expires and the engine is not already committing (`internal/consensus/engine.go`, `produceBlock`).
- **Quorum:** strictly `>2/3` of total voting power, computed as `3*power > 2*totalPower` with 128-bit arithmetic (`internal/consensus/validator.go`, `HasQuorum`).
- **Proposer:** deterministic round robin using `(height + uint64(round)) % uint64(len(validators))` (`internal/consensus/validator.go`, `ProposerForRound`).
- **Signatures:** ML-DSA-65 over canonical block and vote payloads (`internal/core/block.go`, `internal/consensus/vote.go`, `internal/crypto/signing.go`).
- **Execution model:** deterministic state transition on snapshots, with `PreviewRoot()` compared to the proposed `StateRoot` before voting or committing (`internal/consensus/engine.go`, `ProcessProposal`, `replayProposalStateWithResultsLocked`).
- **Persistence:** LevelDB block and state stores wired through `OnBlockCommitted` (`internal/node/node.go`, `New`).

This is **not proof of work**: there is no difficulty target or hashcash search in block production. For staking and delegation accounting, `internal/node/init_consensus.go` constructs `consensus.NewDelegationManager(vs, 0)` and invokes `ApplyCommittedBlock(..., consensus.DefaultEpochBlocks)` (`100` blocks) so `TxStake` and `TxUnstake` update delegation state cleanly and persist across restarts via `ApplyConsensusSnapshot`.

---

## 2. Why was it selected?

**Status: `Partial`** — rationale is visible in comments and implementation choices, but no decision record proves a formal selection process.

The repository contains no consensus ADR. The `docs/adr` area contains only the ADR process/template, not a recorded alternative evaluation. The following reasons are directly supported by code comments and implementation consequences:

1. **Byzantine fault tolerance with explicit quorums.** `ValidatorSet.HasQuorum` requires `>2/3` voting power, and quorum is checked separately for prevotes and precommits. This is the safety core of the design.
2. **Fast, bounded block cadence.** `BlockInterval = 2s` and `RoundTimeout = 4s` define a short production loop with timed view changes.
3. **Deterministic replay before voting.** `ProcessProposal` executes transactions on `e.state.Snapshot()`, checks gas, burned fees, base fee, reward, slashing, and compares `snap.PreviewRoot()` with the header state root before casting a prevote.
4. **Post-quantum authentication from genesis.** Transaction comments in `internal/core/transaction.go` state that FIPS 204 ML-DSA-65 is mandated on every transaction; wallet comments in `internal/crypto/wallet.go` give Shor-immunity and NIST Category 3 rationale.
5. **Safety against local double-signing.** `OpenPersistentLocalSigner` fsyncs high-water marks before returning vote or block signatures; this is a deliberate operational safety choice.
6. **Deterministic penalty evidence.** Equivocation is sorted by evidence key, capped at `MaxEvidencePerBlock = 64`, and applied identically during proposal validation, replay, sync, and commit.

**What must remain true:** any replacement mechanism must preserve the `>2/3` Byzantine safety threshold, deterministic execution/state-root agreement, authenticated proposer identity, replay-resistant votes, and the persistent anti-slashing signer guarantees.

---

## 3. What alternatives were evaluated?

**Status: `Not implemented / no code evidence` for a project decision record.**

No repository evidence shows that OENEXA formally evaluated and rejected specific consensus alternatives. The table below lists **general design alternatives** for context; it is not a claim that the project evaluated or rejected them.

| General alternative | Why it is often considered | Current OENEXA evidence |
|---|---|---|
| Proof of Work (PoW) | Permissionless participation and probabilistic finality via cumulative work. | No hashing puzzle, difficulty adjustment, or longest-chain rule in `internal/consensus`. OENEXA uses signed votes and deterministic commit. |
| Proof of Stake (PoS) delegation | Economic sybil resistance and delegated voting power. | `internal/consensus/delegation.go` and `delegation_sync.go` implement commission, unbonding, and `DefaultEpochBlocks = 100` stake rebalances, wired in `init_consensus.go` and queried via RPC. |
| Raft/Paxos-style crash-fault consensus | Simpler leader election for non-Byzantine environments. | No leader election heartbeat/term machinery. Votes are cryptographically signed and Byzantine equivocation is explicitly detected. |
| Tendermint-style BFT | Round-based propose/prevote/precommit with locking. | The engine has the same phase shape and explicitly implements a “Tendermint locking invariant,” but it is an in-repo implementation with its own proposer, quorum, evidence, and persistence rules. |
| PBFT-style BFT | Practical Byzantine tolerance among a known validator set. | Config comments call validators PBFT validators; the engine uses prepared/committed-style quorum transitions. |
| HotStuff/chain-based BFT | View-based leader rotation with chained quorum certificates. | No HotStuff-specific quorum certificate chain, Pacemaker, or three-chain commit rule found. |
| VRF or randomness beacon leader selection | Unpredictable leader choice. | No VRF/beacon/lottery code exists. Proposer choice is deterministic from height and round. |

**Status boundary:** PoS/delegation code is `Partial`/`Test-only` in the sense that it exists and is tested, but it is not a consensus selection mechanism in the current node path.

---

## 4. How does consensus work step-by-step?

**Status: `Implemented`**

### Normal round flow

1. **Startup/wiring.** `internal/node/node.go` loads the wallet, builds the validator set, opens the persistent signer, creates the engine, attaches block/vote/P2P callbacks, and sets `OnBlockCommitted`.
2. **Loop.** `Engine.Run` ticks every `2s`. On each tick, `produceBlock` checks whether `RoundTimeout` has elapsed; if so, it calls `advanceRoundLocked`.
3. **Proposer check.** The proposer for `(height, round)` is selected with `ProposerForRound`. If the local validator is not the proposer, or the engine is not in `StepPropose`, it returns.
4. **Block build.** `buildBlockWithResults` snapshots state, takes transactions from `mempool.PendingForBlock`, replays them, skips invalid/reverted transactions, adds the block reward and tips, applies pending evidence slashing, computes the state root and next base fee, constructs the block, and signs through `ValidatorSigner.SignBlock`.
5. **Local proposal state.** The engine caches `proposal`, `proposalState`, and `proposalResults`, advances to `StepPrevote`, broadcasts the block, and casts its own prevote.
6. **Remote proposal validation.** Peers call `ProcessProposal`, which performs full stateless, chain, cryptographic, evidence, transaction, Merkle, and state-replay checks before prevoting.
7. **Prevote quorum.** `checkPrevoteQuorumLocked` updates `validRound/validBlock`, sets `lockedRound/lockedBlock` when the current proposal matches, advances to `StepPrecommit`, and casts a precommit.
8. **Precommit quorum.** `checkPrecommitQuorumLocked` requires the local proposal hash to match the quorum hash, sets `StepCommit`, commits the cached state/results or replays if the cache is absent, and then resets per-height state.
9. **Commit.** `commitWithResultsLocked` applies the snapshot to in-memory state, marks evidence applied and slashes voting power, calls `OnBlockCommitted`, purges/prunes the mempool, appends the block to the chain window, emits on `commitCh`, and notifies the upgrade manager.
10. **View change.** If quorum is not reached, `AdvanceRound`/`advanceRoundLocked` increments `round`, resets step/proposal caches, and preserves the safety lock fields.

```mermaid
sequenceDiagram
    participant E as Local consensus engine
    participant S as State snapshot
    participant P as P2P gossip
    participant DB as LevelDB stores
    participant R as Remote validator engine

    E->>E: 2s ticker, advance round after 4s timeout
    E->>E: ProposerForRound(height, round)
    E->>S: Snapshot + deterministic transaction replay
    S-->>E: state root, gas, fees, results
    E->>E: SignBlock with persistent HWM guard
    E->>P: BroadcastBlock
    E->>E: cast VotePrevote with persistent HWM guard
    P->>R: Block + prevote gossip
    R->>S: ProcessProposal dry-run and PreviewRoot check
    R->>P: Broadcast VotePrevote if valid and lock-compatible
    P->>E: ProcessVote(prevote)
    E->>E: >2/3 prevotes: validRound, lock, StepPrecommit
    E->>P: Broadcast VotePrecommit
    P->>R: Precommit gossip
    R->>P: Broadcast VotePrecommit if valid
    P->>E: ProcessVote(precommit)
    E->>E: >2/3 precommits: StepCommit
    E->>S: Apply committed snapshot
    E->>DB: PutBlockWithReceipts, SaveState, UpdateTip
    E->>E: purge mempool, append chain, emit commitCh
    E->>E: upgradeMgr.OnBlock(height)
```

### Round isolation and locking

- Votes are stored by `round -> blockHash -> voterHex -> Vote`.
- `hasPolkaSinceLocked` allows prevoting for a conflicting block only if a valid prevote quorum exists in a strictly newer round than `lockedRound`.
- `advanceRoundLocked` clears proposal caches but does not clear `lockedBlock`/`lockedRound`; those are reset after a successful commit.

**Source anchors:** `internal/consensus/engine.go` (`Run`, `produceBlock`, `ProcessProposal`, `ProcessVote`, `checkPrevoteQuorumLocked`, `checkPrecommitQuorumLocked`, `advanceRoundLocked`, `buildBlockWithResults`, `commitWithResultsLocked`), `internal/node/node.go` (`New`, `Start`, `blockLoop`).

---

## 5. How is validation performed?

**Status: `Implemented`**

### Proposal validation (`Engine.ProcessProposal`)

Validation is deterministic and does not mutate persistent storage:

1. `blk.ValidateBasic()`: non-nil block, supported `ProtocolVersion`, exact `BlockGasLimit`, gas used within limit, minimum base fee, and `Hash == ComputeHash()`.
2. Size limits: `len(Txs) <= MaxTxPerBlock` (`10_000`) and `len(Evidence) <= MaxEvidencePerBlock` (`64`).
3. Height equals current engine height.
4. `Header.ValidatorAddr` equals `ProposerForRound(height, round)`.
5. Proposer public key is exactly `crypto.PublicKeySize` (`1952`) and `blk.VerifyValidatorSig(proposer.PublicKey)` succeeds. This applies to local and remote proposals.
6. Parent block exists and `Header.PrevHash == parent.Hash`.
7. Timestamp is strictly greater than the parent timestamp and not greater than `time.Now() + MaxFutureBlockDrift` (`15s`).
8. Every attached equivocation proof passes `verifyEvidenceLocked`.
9. Every transaction passes `BasicValidate`, including ML-DSA-65 signature verification and address binding.
10. `ComputeMerkleRoot(txHashes)` equals `Header.MerkleRoot`.
11. All transactions are replayed on `e.state.Snapshot()` via `state.ApplyTransaction`; the engine checks gas used, burned fees, next base fee, block reward/tips, overflow, and deterministic evidence slashing.
12. `snap.PreviewRoot()` equals `Header.StateRoot`.
13. If the engine has already advanced beyond `StepPropose`, validation stops before casting another prevote.
14. If locked on another block, the engine prevotes only when a newer-round valid polka exists.

### Vote validation (`Engine.ProcessVote`)

1. `Vote.Verify()` checks type (`0x01` prevote, `0x02` precommit), public-key size, signature size, `Voter == DeriveAddress(PublicKey)`, and ML-DSA-65 signature.
2. The vote height must equal the current height.
3. The voter must be in the validator set.
4. The same voter/height/round/type voting for a different hash is equivocation; evidence is queued and the vote is rejected.
5. Otherwise the vote is stored in the round-specific map and tallied.

### Sync validation (`Syncer.ApplyBlocks`)

Synced blocks are independently validated: basic header/hash, proposer lookup from the validator set, validator signature, parent hash, timestamp monotonicity/drift, transaction signatures, Merkle root, full execution, gas/burned/base fee/reward checks, evidence verification, and mandatory state-root check. `ZeroHash` is not a bypass. Invalid blocks are logged and skipped, and state/tip persistence occurs only after these checks.

**Source anchors:** `internal/consensus/engine.go` (`ProcessProposal`, `verifyEvidenceLocked`, `ProcessVote`, `hasPolkaSinceLocked`), `internal/consensus/vote.go` (`Verify`), `internal/sync/syncer.go` (`ApplyBlocks`, `verifyAndSlashSyncedEvidence`).

---

## 6. How are validators selected?

**Status: `Implemented` for static configuration; `Not implemented / no code evidence` for stake-derived selection.**

`internal/node/node.go` builds the validator set as follows:

- If `chain.validators` is non-empty, each configured hex address is decoded with `crypto.HexToAddress` and becomes a validator.
- If it is empty, the local wallet address is the sole validator. This supports single-node/CI operation.
- Every validator receives `VotingPower: 1`. No config field supplies per-validator power, and no stake-derived power is wired.
- Remote validators must have an ML-DSA-65 public key in `chain.validator_public_keys`; the node rejects keys whose `DeriveAddress` does not match the configured address.
- `consensus.NewValidatorSet` rejects an empty set, nil validators, duplicate addresses, and total-power overflow.

Genesis allocations are built from `core.DefaultGenesisConfig(initialValidators)`; when multiple genesis validators are supplied, `GenesisPremine` is split among them.

**Implemented** (`internal/node/init_consensus.go`): baseline validator membership comes from `chain.validators`, while `DelegationManager` (`DefaultEpochBlocks = 100`) tracks live `TxStake`/`TxUnstake` delegations and restores validator power snapshots across restarts.

**Source anchors:** `internal/config/config.go` (`ChainConfig`), `internal/node/node.go` (`New`, validator construction), `internal/consensus/validator.go` (`NewValidatorSet`), `internal/core/genesis.go` (`DefaultGenesisConfig`), `internal/consensus/delegation.go`.

---

## 7. How are leaders selected?

**Status: `Implemented`**

The proposer is selected deterministically:

```go
idx := (height + uint64(round)) % uint64(len(vs.validators))
return vs.validators[idx]
```

This is `ValidatorSet.ProposerForRound` in `internal/consensus/validator.go`. Round `0` is the normal view; `AdvanceRound` increments `round`, so a failed or Byzantine proposer is naturally rotated on the next view. `produceBlock` only builds a block when the local validator is the proposer for the current `(height, round)`.

The proposal must still identify the computed proposer in `Header.ValidatorAddr` and carry a valid ML-DSA-65 proposer signature. Remote validators enforce this in `ProcessProposal`.

**Distinguish from randomness:** `crypto/rand` is used for keys, salts, nonces, and shielded entropy, but not for proposer choice. No VRF, random beacon, verifiable lottery, or weighted-proposer algorithm exists.

---

## 8. How is finality achieved?

**Status: `Implemented`, with a persistence-order caveat**

Finality is reached when the engine observes `>2/3` precommit voting power for the hash of its current proposal:

1. `checkPrecommitQuorumLocked` returns early if the engine is already at `StepCommit`.
2. It looks up `e.precommits[round][hash]` and requires `HasQuorum`.
3. It requires `e.proposal != nil && e.proposal.Hash == hash`.
4. It sets `e.step = StepCommit`.
5. It commits the cached `proposalState`/`proposalResults`, or replays via `replayProposalStateWithResultsLocked` if the cache is nil. Replay rechecks the state root.
6. `commitWithResultsLocked` mutates in-memory state, applies slashing/voting-power changes, calls `OnBlockCommitted`, purges the mempool, appends the block, emits it on `commitCh`, and notifies the upgrade scheduler.
7. Per-height BFT state is reset: step `Propose`, round `0`, cleared proposal caches, locks, valid block/round, and vote maps.

```mermaid
stateDiagram-v2
    [*] --> Propose: new height or reset after commit
    Propose --> Prevote: valid proposal built or accepted
    Prevote --> Precommit: >2/3 prevotes for proposal hash
    Precommit --> Commit: >2/3 precommits for same proposal hash
    Commit --> Propose: reset height state, round = 0
    Propose --> Propose: 4s timeout, round++, lock preserved
```

`internal/node/node.go` sets `OnBlockCommitted` to persist in this order: block with receipts, state, then tip. The in-memory state has already been mutated before that callback. If persistence fails, the callback returns an error and the engine logs it, but no rollback of the in-memory mutation is implemented. This is the most important finality/persistence boundary in the current design.

---

## 9. How are malicious validators handled?

**Status: `Partial`**

### Local prevention

`ValidatorSigner` is implemented by `LocalSigner` and `KMSSigner`.

- `NewLocalSigner` uses in-memory high-water marks.
- `OpenPersistentLocalSigner` loads `validator_hwm.json`, rejects a file belonging to a different validator address, and atomically writes updates with `0o600` temp file, `fsync`, and rename before a signature is returned.
- `SignVote` rejects stale heights and conflicting `(round, voteType)` hashes with `ErrStaleVote` / `ErrEquivocationPrevented`.
- `SignBlock` rejects stale or conflicting proposal heights/hashes with `ErrDuplicateBlockProposal`.
- If HWM persistence fails, in-memory HWM state is rolled back and the signature is not returned.
- `KMSSigner` wraps a remote HTTP signing function with the exact same local HWM safety guard (`OpenPersistentKMSSigner`), wired when `[kms] enabled = true` in `init_consensus.go:15-35`.

### Network detection and evidence

`ProcessVote` detects the same voter/height/round/type signing two different hashes. It creates `core.EquivocationEvidence` containing both hashes and both signatures, logs a security alert, queues the evidence, and rejects the conflicting vote.

`collectEvidenceLocked` sorts evidence keys and caps them at `MaxEvidencePerBlock = 64`, giving deterministic block contents. `verifyEvidenceLocked` rejects identical hashes, zero or future heights, unknown voters, duplicate applied evidence, and invalid signatures.

### Penalties

- `applyEvidenceSlashing` subtracts `acc.Balance / 10` from the offender's transparent account balance once per voter per block.
- On commit, `validatorSet.Slash(ev.Voter, 1)` reduces voting power by one, clamped to the validator's current power, and reduces total voting power.
- `appliedEvidence` prevents reapplying the same evidence.
- P2P peers are penalized independently: `PenaltyInvalidSignature = 50`, `PenaltyInvalidBlock = 100`, `PenaltyInvalidTxFormat = 20`, `PenaltySpam = 10`; a score at or below `BanThreshold = 0` causes a 24-hour ban and disconnect.

**Not implemented:** no jailing, validator removal from the configured set, down-time slashing, social/governance penalty workflow, or wired delegation slashing. Do not infer staking economics from the slashing constants.

---

## 10. How are double-spends prevented?

**Status: `Partial` overall; transparent nonce replay protection is `Implemented`, shielded spending is fail-closed `Partial`.**

### Transparent accounts

- `Transaction.Verify` binds `From` to `DeriveAddress(PublicKey)` and verifies the ML-DSA-65 signature over the canonical payload.
- State execution requires `tx.Nonce == sender.Nonce`, checks sufficient balance for value plus maximum gas, deducts max gas, and increments the nonce atomically (`internal/state/transition.go`, `ApplyTransaction`).
- **Implemented cross-chain replay protection:** `Transaction.ValidateForChain(expectedChainID)` is wired cleanly across mempool admission (`mempool.go:257`), P2P pubsub ingress (`pubsub_handlers.go:145`), RPC submission (`api_chain.go:294`), proposal verification (`engine_proposal.go:83`), and block sync (`sync_apply.go:87`).
- `ComputeHash` covers the signing payload plus signature; proposal validation checks the transaction Merkle root and state root.
- The mempool rejects duplicate hashes, enforces per-sender queues, uses sequential nonces in `PendingForBlock`, prunes stale nonces, purges committed transactions, and allows same-nonce replacement only with at least a 10% gas-price bump (`internal/mempool/mempool.go`).
- Consensus finally accepts only one state root at a height; conflicting block hashes are detected as equivocation.

### Shielded notes

- `ComputeNullifier` derives `nf = SHA-3-256("OENEXA_NULLIFIER" || spendingKey || rho || commitment)`.
- `state.DB.AddNullifier` rejects an already-spent nullifier, and `HasNullifier` is checked during shielded spends.
- Production wiring attaches `StrictShieldedVerifier` (`internal/node/init_zk.go`) only when `[zk] enabled = true` and valid Groth16 keys (+ optional ML-DSA-65 `ceremony_manifest.json`) load; by default (`enabled = false`), `ErrShieldedPoolDisabled` fails all shield/unshield/shielded-transfer operations closed until external circuit audit & MPC ceremony completion.

`core/double_entry_guard.go` provides an accounting invariant checker (`Debits == Credits`) but is not wired into transaction or consensus validation and is not the double-spend mechanism.

---

## 11. How are consensus failures detected?

**Status: `Partial`**

Detection occurs through local validation errors, logs, peer penalties, and sync rejection:

- `ProcessProposal` returns explicit errors for invalid proposer, bad signature, missing/incorrect parent, timestamp drift, bad evidence, invalid transaction, Merkle mismatch, gas/fee mismatch, and state-root mismatch.
- `ProcessVote` returns signature/validator/equivocation errors and logs a `SECURITY ALERT` when equivocation is detected.
- `buildBlockWithResults` logs skipped invalid transactions and returns build errors.
- `commitWithResultsLocked` logs commit callback failures; replay failures and signer failures are logged.
- P2P handlers penalize malformed/oversized/invalid block, transaction, and vote messages and apply rate limits (`internal/p2p/node.go`, `internal/p2p/reputation.go`).
- `Syncer.ApplyBlocks` logs and skips invalid synced blocks rather than mutating state.
- Metrics expose `ConsensusRound`, `ChainHeight`, `BlocksProduced`, `MempoolSize`, and related gauges/counters via `internal/node/node.go` and `internal/metrics`.

**Gaps:** no dedicated liveness alarm, fork-choice conflict detector, equivocation dashboard, automatic downtime detection, or automatic slashing for inactivity was found. Detection is primarily deterministic rejection plus logs/metrics.

---

## 12. What happens if majority nodes fail?

**Status: `Implemented` quorum behavior; no failover mechanism found**

If validators representing more than one-third of total voting power are unavailable, no set can satisfy `3*power > 2*totalPower`. The engine continues to time out and rotate proposers through `advanceRoundLocked`, but it cannot reach precommit quorum and therefore cannot commit a new block.

There is no code evidence for:

- automatic validator-set reconfiguration;
- emergency majority recovery mode;
- dynamic voting-power redistribution;
- leader reassignment outside the deterministic round rotation;
- downtime-based removal or slashing.

A network with a permanently failed supermajority therefore stalls rather than electing a new quorum. Recovery requires restoring enough original voting power or an out-of-band coordinated configuration/network restart, neither of which is implemented as an automatic protocol path.

---

## 13. What happens during network partitions?

**Status: `Implemented` quorum behavior; recovery via sync is `Partial`**

- A partition containing `>2/3` voting power can continue to prevote, precommit, and commit.
- A minority partition cannot finalize alone because its voting power fails `HasQuorum`.
- Isolated nodes continue round timeouts and proposer rotation but do not commit.
- When connectivity returns, `Syncer` polls advertised peer heights, requests bounded batches (`BatchSize = 64`, `maxBatchesPerTick = 8`), and calls `ApplyBlocks`.
- Synced blocks must match the local next height, parent hash, proposer signature, timestamp rules, Merkle root, execution results, and state root. Mismatches are rejected.
- P2P block handlers return `p2p.ErrBlockDeferred` for blocks ahead of local height so they remain eligible after catch-up.

**Gap:** no fork-choice or reorganization logic was found. If two conflicting committed histories exist, the current exact-height sync checks do not define a deterministic conflict-resolution rule. Manual intervention or an external recovery procedure would be required. `TestChaos_ThreeValidatorPartitionEquivocationAndRecovery` exercises a three-validator partition/equivocation scenario, but it is a test, not a production recovery controller.

---

## 14. How is recovery performed?

**Status: `Implemented` for restart/catch-up; `Partial` for failure atomicity**

### Restart recovery

1. `Node.New` opens the LevelDB block and state stores and migrates the block schema.
2. It reads the persisted tip. On a fresh database, it persists genesis block, genesis state, then tip.
3. On restart, it loads state. If a block at `storedTip + 1` exists, has the expected parent hash, and its `StateRoot` matches `st.PreviewRoot()`, the node advances the tip pointer to recover an interrupted tip update.
4. `loadChain` loads committed blocks up to the tip; `engine.InjectBlock` rehydrates the engine's in-memory sliding window.
5. `SetBlockLoaders` lets the engine serve older heights/hashes from LevelDB while retaining only a bounded in-memory window: `MaxInMemoryChainBlocks = 1024`, `RetainedChainTailBlocks = 256`.
6. `OpenPersistentLocalSigner` reloads `validator_hwm.json` and refuses a file belonging to a different validator address, so a restart cannot forget prior vote/proposal signatures.
7. `Syncer.Run` catches up from peers advertising a higher height.

### Persistence caveats

- Engine commit order is: mutate in-memory state → apply validator slash → `OnBlockCommitted` → mempool purge → append chain → `commitCh` → upgrade notification.
- `OnBlockCommitted` persists block with receipts, then state, then tip.
- If `OnBlockCommitted` fails, the engine logs the error but does not roll back `e.state.Apply(snap)`. A subsequent restart relies on persisted state/tip and the tip-recovery check.
- The fallback path in `blockLoop` only runs when `OnBlockCommitted == nil`, which is not the normal wired node configuration.

**Source anchors:** `internal/node/node.go` (`New`, `loadChain`, `OnBlockCommitted`, `blockLoop`), `internal/consensus/engine.go` (`appendChainLocked`, `SetBlockLoaders`, `commitWithResultsLocked`), `internal/consensus/signer.go` (`OpenPersistentLocalSigner`), `internal/sync/syncer.go` (`Run`, `trySync`, `ApplyBlocks`).

---

## 15. How is consensus tested?

**Status: `Implemented`**

Representative tests in `internal/consensus`:

| Concern | Tests |
|---|---|
| Engine loop and production | `TestEngine_ProduceBlock_And_Run`, `TestEngine_ProduceBlock_Internal`, `TestEngine_Run_TickerFires`, `TestEngine_Run_ProduceBlockError`, `TestEngine_CommitChannel_Full` |
| Proposal validation | `TestEngine_ProcessProposal_Valid`, `TestEngine_ProcessProposal_InvalidProposer`, `TestEngine_ProcessProposal_InvalidSignature`, `TestEngine_ProcessProposal_InvalidPrevHash`, `TestEngine_ProcessProposal_InvalidStateRoot`, `TestEngine_ProcessProposal_InvalidMerkleRoot`, `TestConsensus_RejectsMissingValidatorPubKeyAndBadHeader`, `TestEngine_RejectsFutureTimestampDrift`, `TestSecurity_ProcessProposalRejectsTamperedTxAndBaseFee` |
| Quorum, proposer, round changes | `TestValidatorSet_HasQuorum_*`, `TestValidatorSet_Proposer_RoundRobin`, `TestSecurity_ValidatorSetOverflowNilAnd128BitQuorum`, `TestConsensus_RoundIsolationAndTendermintLocking`, `TestEngine_ViewChangeRoundTimeoutRotatesProposer` |
| Commit/replay/persistence | `TestConsensus_ProcessProposalDoesNotPersistBeforeCommit`, `TestEngine_PrecommitQuorumReplaysProposalSafely`, `TestConsensus_PersistentLocalSignerSurvivesRestart` |
| Equivocation and slashing | `TestLocalSigner_AntiSlashing`, `TestSecurity_SignerVoteTypeToggleEquivocationRejected`, `TestConsensus_DeterministicEquivocationEvidenceSlashing`, `TestEngine_ProcessVote_EquivocationSlashing`, `TestChaos_ThreeValidatorPartitionEquivocationAndRecovery` |
| Votes | `TestVote_Sign_Verify`, `TestVote_Verify_TamperedHeight`, `TestVote_Verify_TamperedBlockHash`, `TestVote_Verify_WrongPublicKey`, `TestVote_Verify_MissingSignature`, `TestVote_Prevote_And_Precommit_DifferentSignatures`, `TestVote_DifferentHeights_DifferentSignatures` |
| Signer extension | `TestKMSSigner_RemoteIntegration` |

Related cross-subsystem tests:

- Sync: `TestSyncer_RejectsInvalidSyncedBlocks`, `TestSecurity_ApplyBlocksRejectsTamperedRootGasAndTxs`, `TestSyncer_MultiValidatorAndValidationRules`, `TestApplyBlocks_BadSignature`.
- P2P: `TestP2P_InvalidBlockDoesNotPoisonSeenCache`, `TestP2P_DeferredBlockCanBeRetried`, `TestP2P_BannedPeerBlockedByConnectionGater`, `TestSecurity_P2PReputationBanAndAutoDisconnect`, `TestChaos_TwoNodeGossipPartitionAndRecovery`.
- Node wiring: `TestNode_GracefulShutdownAndUpgradeQuorum`, `TestNode_SyncReqCapAndVoteValidation`, `TestNode_RemoteValidatorRequiresPublicKey`, `TestBuildReceipts_MissingResultFailsClosed`.
- Delegation: `TestDelegationManager_Lifecycle`, `TestSecurity_DelegationLargeStakeNoOverflow`. These test the delegation module, not a wired PoS consensus path.

---

## Part 5: Cryptography

## 1. What cryptographic algorithms are used?

**Status: `Implemented` for the listed primitives; `Partial` for transport identity and shielded deployment.**

| Algorithm | Where used | Status / evidence |
|---|---|---|
| **ML-DSA-65** (FIPS 204; Cloudflare Circl `mldsa65`) | Transaction, vote, block, upgrade proposal, and release signatures. | `Implemented`. `internal/crypto/signing.go`; sizes in `internal/crypto/wallet.go`: public key `1952`, private key `4032`, signature `3309`. |
| **SHA-3-256** | Hashes, addresses, transaction/block hashes, Merkle tree, nullifiers, commitments, viewing keys, backup checksum/KDF, upgrade checksums. | `Implemented`. `internal/crypto/hash.go`, `internal/core/merkle.go`, `internal/shielded/*`. |
| **Argon2id** | Password-based key derivation for encrypted keystore. | `Implemented`. `internal/keystore/keystore.go`, memory `64*1024 KiB`, time `3`, threads `4`, 16-byte salt. |
| **AES-256-GCM** | Keystore private-key encryption and shielded note encryption using ML-KEM shared secret. | `Implemented`. `internal/keystore/keystore.go`, `internal/shielded/note.go`. |
| **HKDF-SHA3-256** | Recoverable wallet seed derivation and deterministic ML-KEM-768 shielded key derivation. | `Implemented` in library code. `internal/crypto/wallet.go`, `internal/shielded/note.go`. |
| **ML-KEM-768** | Encapsulation/decapsulation for encrypted shielded notes. | `Partial`: primitive and note encryption are implemented; shielded state proof verification is disabled by default. `internal/shielded/note.go`. |
| **Ed25519** | libp2p host transport identity, seeded from `SHA3-256(ML-DSA private key)`. | `Implemented` but not post-quantum. `internal/p2p/node.go` (`NewNode`). |
| **`crypto/rand`** | Wallet generation, recoverable backup entropy, keystore salt/IV, shielded note `rho`/`rcm`, GCM nonce, CLI unshield `rho`. | `Implemented`. It is OS entropy, not protocol randomness. |

```mermaid
flowchart LR
    R["crypto/rand entropy"] --> W["ML-DSA-65 wallet"]
    W --> PK["Public key: 1952 bytes"]
    W --> SK["Private key: 4032 bytes"]
    PK --> ADDR["Address: SHA3-256(public key), 32 bytes"]
    SK --> PAY["Canonical signing payload"]
    PAY --> SIG["ML-DSA-65 signature: 3309 bytes"]
    W --> KS["Keystore: Argon2id + AES-256-GCM"]
    SK --> HK["HKDF-SHA3-256"]
    HK --> KEM["ML-KEM-768 shielded keypair"]
    KEM --> NOTE["Encrypted note / AES-256-GCM"]
    NOTE --> CM["SHA3-256 commitment and nullifier"]
    SIG --> VER["Vote / block / tx / proposal verification"]
```

---

## 2. Why were they chosen?

**Status: `Partial`** — comments explain rationale, but no crypto ADR or formal algorithm-selection record was found.

Supported rationale from source comments and design consequences:

- **ML-DSA-65:** wallet and transaction comments cite Shor's-algorithm resistance, FIPS 204 standardization, and NIST Category 3 / 192-bit-equivalent strength. The interface is deliberately signature-scheme-specific rather than generic.
- **SHA-3-256:** comments describe collision resistance and use it uniformly for addresses, hashes, commitments, nullifiers, and checksums. `HashMany` streams multiple parts into one SHA-3 state.
- **Argon2id:** keystore comments describe memory-hard, side-channel-resistant password derivation; decrypt bounds KDF parameters to resist DoS/OOM bombs.
- **AES-256-GCM:** symmetric AEAD for keystore and shielded note payloads; symmetric algorithms are less directly affected by Shor's algorithm, though Grover-style speedups motivate 256-bit keys.
- **HKDF-SHA3-256:** domain-separated deterministic derivation for recoverable wallets (`OENEXA_WALLET_HKDF_V1`) and shielded KEM keys (`OENEXA_MLKEM768_SHIELD_V1`).
- **ML-KEM-768:** post-quantum key encapsulation for encrypted shielded notes.

**Open gap:** the libp2p identity uses Ed25519. The comment in `internal/consensus/signer.go` mentions remote KMS/HSM support as an extension, but no deployed remote signer path or post-quantum libp2p identity is configured in `internal/node`.

---

## 3. How are keys generated?

**Status: `Implemented`**

`internal/crypto/wallet.go`:

- `NewWallet()` calls `mldsa65.GenerateKey(rand.Reader)`, marshals public/private keys, and derives the address.
- `WalletFromSeed(seed)` requires exactly `SeedSize = 32` bytes and calls `mldsa65.NewKeyFromSeed`.
- `GenerateRecoverableWallet(passphrase)`:
  1. reads 32 bytes from `crypto/rand`;
  2. computes a 4-byte checksum `HashMany("OENEXA_BACKUP_CHK_V1:", entropy)[:4]`;
  3. encodes `entropy || checksum` as hyphen-separated hex groups;
  4. derives a wallet seed through `hkdf.New(sha3.New256, entropy, "OENEXA_WALLET_HKDF_V1", passphrase)`;
  5. returns the recoverable wallet from that seed.
- `RecoverWalletFromBackup` strips separators/whitespace, validates length and checksum in constant time, re-derives the seed, and rebuilds the wallet.

Operational distinction:

- The node CLI `wallet new` uses `crypto.NewWallet()`, saves an encrypted keystore, and explicitly prints that there is **no recovery mechanism** if keys are lost.
- The recoverable-wallet API exists in library code, but no CLI `wallet recover` command was found.
- `Node.New` with an empty keystore password and no keystore file generates an ephemeral wallet that is not persisted.

**Source anchors:** `internal/crypto/wallet.go` (`NewWallet`, `WalletFromSeed`, `GenerateRecoverableWallet`, `RecoverWalletFromBackup`), `cmd/node/main.go` (`walletNewCmd`), `internal/node/node.go` (`loadOrCreateWallet`).

---

## 4. How are keys stored?

**Status: `Implemented`**

### Keystore

`internal/keystore/keystore.go` stores version `1` JSON with:

- `address`: hex address;
- `kdf`: `argon2id`;
- `kdf_params.memory`: `65536` KiB; `time`: `3`; `threads`: `4`; `salt`: base64 16-byte random salt;
- `cipher`: `aes256gcm`;
- `cipher_params.iv`: base64 12-byte random nonce; `ciphertext`: base64 encrypted private key plus GCM tag;
- `public_key`: base64 ML-DSA-65 public key, cleartext.

`Encrypt` validates key sizes and address binding, creates directories `0o700`, writes a `0o600` temp file, calls `fsync`, closes, and renames atomically. `Decrypt` rejects unsupported version/KDF/cipher, bounds KDF parameters, validates salt/IV lengths, derives the address from the cleartext public key before KDF work, decrypts, reconstructs the private key, and verifies that recovered public key and address match.

### Validator high-water marks

`OpenPersistentLocalSigner` stores anti-slashing state in `validator_hwm.json` under the node data directory. It contains the validator address, last vote/block heights, per `(round, voteType)` hashes, and proposal markers. Updates are atomically fsynced before signatures are returned.

### Keys not persisted by this code

No deployed KMS/HSM configuration was found. `KMSSigner` is an injected wrapper for a caller-provided remote signing function and local guard.

---

## 5. How are keys rotated?

**Status: `Not implemented / no code evidence`**

There is no key-rotation command, rotation proposal type, keystore version migration, validator public-key update path, or high-water-mark migration workflow in the current node.

What rotation would require:

1. **New key generation and secure storage:** generate a new ML-DSA-65 keypair and write a new encrypted keystore with validated address binding.
2. **Validator-set migration:** update `chain.validators` and `chain.validator_public_keys` consistently across nodes, or add an implemented on-chain validator-set update mechanism. Current `ValidatorSet` is immutable in membership except voting-power reduction via `Slash`.
3. **Address continuity decision:** because `Address = SHA3-256(PublicKey)`, changing keys changes the validator address and account balance recipient. There is no alias or key-to-address mapping.
4. **Anti-slashing handoff:** decide how to carry or retire `validator_hwm.json`; reusing a new address with old HWM state is rejected by `OpenPersistentLocalSigner`, and starting without durable HWM reintroduces restart-based double-signing risk.
5. **Coordinated activation:** use an implemented upgrade/governance path or out-of-band coordinated restart at a defined height. No crypto-specific negotiation exists.
6. **Dual-verification window:** if signatures or addresses change format, validators would need to accept both old and new algorithms for a bounded transition; no such dual-verification logic exists today.
7. **Historical verification:** archived blocks/votes remain signed by old keys and must remain verifiable; key deletion must not invalidate historical audit.

Any claim that OENEXA supports live key rotation would be inaccurate for the current code.

---

## 6. How are signatures created?

**Status: `Implemented`**

All `crypto.Sign` calls use `mldsa65.Scheme().Sign(priv, msg, nil)` after unmarshalling the ML-DSA-65 private key.

Canonical payloads:

| Object | Signed bytes | Source |
|---|---|---|
| Vote | `Type || BigEndian(Height) || BigEndian(Round) || BlockHash || Voter` | `internal/consensus/vote.go`, `payload` |
| Block | `Header.Encode()` and, when evidence exists, `"OENEXA_BLK_EVIDENCE_V1"` plus length-prefixed evidence fields | `internal/core/block.go`, `signingBytes`, `SigningPayload` |
| Transaction | version, type, chain ID, nonce, from, to, amount, gas limit, gas price, timestamp, length-prefixed data, public key | `internal/core/transaction.go`, `signingPayload` |
| Upgrade proposal | `TargetVersion.String() || BigEndian(TargetHeight) || Proposer` | `internal/upgrade/scheduler.go`, `payload` |

Block hashes are `SHA3-256(SigningPayload)`. The block signature is placed in `Block.Signature`; `ComputeHash` does not include the signature itself. Transaction hashes are `HashMany(signingPayload, Signature)`, so the signature is included in the transaction hash.

Validator signing goes through `ValidatorSigner.SignVote` and `SignBlock`. In the node, this is `OpenPersistentLocalSigner`, so HWM persistence happens before the signature is returned. `KMSSigner` can delegate the cryptographic operation remotely while keeping the same local guard.

---

## 7. How are signatures verified?

**Status: `Implemented`**

- `crypto.Verify` unmarshals the ML-DSA-65 public key, rejects wrong signature length, and returns `scheme.Verify(pub, msg, sig, nil)`. Invalid signatures return `false`; key-parsing and length errors are returned as errors.
- `Vote.Verify` checks vote type, key size, signature size, `DeriveAddress(PublicKey) == Voter`, then verifies the canonical vote payload.
- `Block.VerifyValidatorSig` verifies the canonical block payload against the proposer's public key.
- `Transaction.BasicValidate` calls `tx.Verify`, which binds `From` to the public key and verifies the transaction payload. `ComputeHash` consistency is also checked.
- `Proposal.Verify` checks public-key size, address binding, and ML-DSA-65 signature.
- `ProcessProposal` verifies every proposer signature even for locally produced blocks.
- `ProcessVote` verifies each vote before tallying.
- `Syncer.ApplyBlocks` re-verifies proposer signatures and transaction signatures during catch-up.
- P2P handlers penalize peers whose vote/transaction callbacks return validation errors.
- Release verification requires detached `.sig` signatures only when `TrustedReleasePubKeys` is configured; failure aborts application.

---

## 8. How are addresses generated?

**Status: `Implemented`**

`DeriveAddress(pubKeyBytes)` is simply:

```go
Hash256(pubKeyBytes) // SHA3-256, 32-byte result
```

Consequences:

- There is no chain ID, algorithm tag, checksum prefix, or key-version byte in the address itself.
- Transactions must set `From` equal to the hash of the supplied public key; `Transaction.Verify` enforces this.
- Votes must set `Voter` equal to the hash of the supplied public key; `Vote.Verify` enforces this.
- `HexToAddress` accepts bare hex, `0x`/`0X`, or `onxc` prefixes, and also accepts 20-byte hex by placing it in the lower 20 bytes of the 32-byte array. Native addresses are 32 bytes.
- Contract addresses use `crypto.HashMany(w.Address[:], nonceBytes[:])` in state tests/deploy behavior.
- Address format is not algorithm-agile: migrating signature schemes would change derived addresses unless an explicit mapping is introduced.

---

## 9. How are wallets derived?

**Status: `Implemented` in library code; CLI recovery is `Not implemented / no code evidence`**

Wallet derivation paths:

1. **Random wallet:** `NewWallet` → `mldsa65.GenerateKey(rand.Reader)` → marshal keys → `DeriveAddress`.
2. **Seed wallet:** `WalletFromSeed(seed)` → `mldsa65.NewKeyFromSeed` → marshal keys → `DeriveAddress`.
3. **Recoverable wallet:** `GenerateRecoverableWallet(passphrase)` → random 32-byte entropy → 4-byte checksum → HKDF-SHA3-256 with `OENEXA_WALLET_HKDF_V1` and passphrase → seed wallet. Recovery validates checksum and re-derives the seed.
4. **Private-key reconstruction:** `WalletFromPrivateKey` unmarshals raw ML-DSA private bytes, derives the public key, and recomputes the address.
5. **Shielded derivations:** `DeriveKEMKeypair` derives ML-KEM-768 keys from ML-DSA private bytes via HKDF-SHA3-256 and `OENEXA_MLKEM768_SHIELD_V1`; `DeriveViewingKey` computes `SHA3-256("OENEXA_VIEWING_KEY" || spendingKey)`.
6. **Note spending:** `ComputeNullifier` combines spending key, note `rho`, and commitment under SHA-3-256.

`Wallet.Zeroize` clears the private-key byte slice. Callers such as CLI transaction commands `defer w.Zeroize()`.

---

## 10. How are hashes calculated?

**Status: `Implemented`**

`internal/crypto/hash.go`:

- `Hash256(data)` returns `sha3.Sum256(data)`.
- `HashMany(parts...)` streams each part into a single `sha3.New256()` state.
- `HashSize = 32`; hashes render as lowercase hex via `ToHex`.

Derived hashes:

| Value | Calculation |
|---|---|
| Address | `SHA3-256(publicKeyBytes)` |
| Block hash | `SHA3-256(block.SigningPayload())`; evidence is included in `SigningPayload` when present |
| Transaction hash | `HashMany(tx.SigningPayload(), tx.Signature)` |
| Merkle root | Binary tree; leaves are transaction hashes; odd nodes are duplicated; pair hash is `HashMany(left, right)`; empty root is `Hash256("empty")` |
| State root | Computed by state snapshot `PreviewRoot()` and compared in proposal/replay/sync paths |
| Note commitment | `SHA3-256("OENEXA_NOTE_CM" || value || recipientPK || rho || rcm)` |
| Nullifier | `SHA3-256("OENEXA_NULLIFIER" || spendingKey || rho || commitment)` |
| Viewing key | `SHA3-256("OENEXA_VIEWING_KEY" || spendingKey)` |
| Backup checksum | First 4 bytes of `HashMany("OENEXA_BACKUP_CHK_V1:", entropy)` |
| Release checksum | SHA-3-256 hex from release assets; rechecked on disk before apply |

---

## 11. How is randomness generated?

**Status: `Implemented` for entropy; `Not implemented / no code evidence` for protocol randomness**

`crypto/rand` is used for:

- `NewWallet` ML-DSA key generation (`mldsa65.GenerateKey(rand.Reader)`);
- `GenerateRecoverableWallet` backup entropy;
- keystore Argon2id salt and AES-GCM IV;
- shielded note `rho` and `rcm`;
- shielded AES-GCM note-encryption nonce;
- CLI unshield `rho` when a nullifier is derived locally.

This is local cryptographic entropy. It is **not** visible, verifiable, or consensus-bound randomness.

Deterministic protocol selection:

- proposer: `(height + round) % len(validators)`;
- vote and block signing: canonical ML-DSA-65 payloads with nil context and no caller-supplied randomness;
- evidence ordering: sorted evidence keys;
- state transitions: deterministic replay;
- validator voting power: static `1` in the wired node.

No VRF, randao-style beacon, commit-reveal scheme, leader lottery, or on-chain randomness beacon was found.

---

## 12. How are cryptographic failures handled?

**Status: `Implemented` for validation failures; `Partial` for operational recovery**

| Failure | Current handling |
|---|---|
| Wrong signature size/key size | `crypto.Verify`, `Vote.Verify`, `Transaction.BasicValidate`, `Proposal.Verify` reject before protocol state changes. |
| Invalid vote signature or address-binding mismatch | `ProcessVote` returns error; P2P vote handler penalizes the sender. |
| Invalid block signature | `ProcessProposal` and `Syncer.ApplyBlocks` reject; P2P block handler penalizes. |
| Invalid transaction signature | Mempool `Add` rejects; proposal/sync validation rejects. |
| Bad keystore parameters or password | `Decrypt` fails closed with explicit errors; no key is returned. |
| Keystore keypair mismatch | Decrypt verifies derived public key/private key consistency and rejects mismatch. |
| Failed HWM persistence | `LocalSigner` rolls back in-memory HWM and returns an error; no signature is returned. |
| Equivocation attempt | Local signer refuses conflicting signature; remote conflicting votes generate evidence and a security alert. |
| Shielded verifier missing | Shield/unshield/shielded-transfer fail with `ErrShieldedPoolDisabled`. |
| Release checksum/signature failure | Upgrade manager aborts, removes the temporary binary, and can retry on a later poll. |
| Unknown/unkeyed validator during sync | Synced block is skipped. |

**Gaps:** no algorithm downgrade/upgrade negotiation, no key-compromise revocation workflow, no automated rotation, and no runtime alarm specifically for cryptographic failure rates beyond general logs/metrics.

---

## 13. How would post-quantum threats affect OENEXA?

**Status: `Partial` exposure managed; `Open gap` for full post-quantum posture**

Protected by current design:

- Account ownership, transactions, consensus votes, blocks, and upgrade proposals use ML-DSA-65.
- Hashes and addresses use SHA-3-256 rather than SHA-2-family constructions selected for a different security argument.
- Shielded note encapsulation uses ML-KEM-768, and note encryption uses AES-256-GCM.
- Release binaries can require ML-DSA-65 maintainer signatures.

Remaining exposure and migration risks:

1. **libp2p transport identity is Ed25519.** `p2p.NewNode` derives an Ed25519 key from `SHA3-256(local.PrivateKey)`. A sufficiently capable quantum adversary could attack transport identity/authentication even while application-level signatures remain post-quantum.
2. **No hybrid signatures.** Signatures carry no algorithm identifier and are not dual-signed with classical and post-quantum schemes.
3. **Address coupling.** Addresses are `SHA3-256(publicKeyBytes)`. Changing signature algorithms changes addresses unless a migration mapping is added.
4. **Signature payloads lack algorithm tags.** Vote, block, transaction, and proposal payloads do not encode a signature algorithm or key version.
5. **Historical verification.** Old signatures must remain verifiable; any removal of legacy verifiers would break historical blocks, votes, and evidence.
6. **Shielded verifier gap.** The ZK proof verifier is nil by default. Post-quantum KEM primitives do not by themselves make the shielded proof system deployed or audited.
7. **Grover-style symmetric speedups.** AES-256 and 32-byte hashes retain substantial margins, but no formal post-quantum security policy document exists in the repo.

**What must remain true:** post-quantum migration must preserve deterministic verification, address binding, canonical payloads, anti-equivocation semantics, and replay protection across old and new algorithm versions.

---

## 14. What upgrade path exists for cryptography?

**Status: `Partial`**

### Implemented upgrade machinery

- `internal/upgrade/scheduler.go` defines signed `Proposal` messages with target semantic version, target height, proposer address, public key, and ML-DSA-65 signature.
- `AddProposal` verifies the signature, checks the proposer against the active-validator predicate, rejects vetoed versions, rejects conflicting heights from the same validator, and requires `>2/3` validator votes for the same version and height.
- `SetMinActivationDelay` enforces a timelock; defaults are `MinActivationDelay = 86_400` blocks (~48h at 2s/block).
- `Veto` can cancel a scheduled version and clear its proposals/votes.
- `OnBlock` triggers `onReady` at or after the target height and clears `scheduled` to avoid repeat firings.
- `internal/node/node.go` wires the scheduler into `upgrade.Manager`, with validator checker and callback to `OnUpgradeReady`.
- `internal/upgrade/manager.go` polls releases, logs when `AutoApply` is false (the default), verifies the on-disk SHA-3 checksum, optionally verifies detached ML-DSA-65 release signatures against configured trusted keys, and applies only after verification.
- `OnUpgradeReady` applies only a published release whose version exactly equals the scheduled target version.
- An explicitly empty `release_url` disables polling; the default URL is `https://api.github.com/repos/oenexa/oenexa-explore/releases/latest`.

### Gaps that make this a partial path, not algorithm agility

- No signature algorithm identifier or key version in votes, blocks, transactions, proposals, or addresses.
- No dual-verification or negotiated algorithm transition.
- No on-chain parameter object for cryptographic algorithms.
- No runtime P2P topic/handler wiring for upgrade proposals was found. `Manager.AddProposal` has a comment saying it is called by the P2P layer, but no production call site was found; scheduler/proposal flow is exercised in tests and node shutdown tests.
- No `Veto` caller outside tests was found.
- No key-rotation or address-migration workflow.
- Release verification uses the same ML-DSA-65 scheme; migration away from ML-DSA-65 itself would require a release/process transition outside current negotiation code.
- Shielded proof verification is an injected hook with no audited default verifier.

### Required path for a real cryptographic migration

1. Define algorithm identifiers and versioned payload envelopes.
2. Add dual-verification windows for old/new signatures and addresses.
3. Add a deterministic activation height and scheduler path that all validators enforce.
4. Provide keystore/HWM/address migration tooling.
5. Keep historical verification keys and verifiers available.
6. Wire proposal gossip and veto authorization into the node if governance control is intended.
7. Replace or wrap the Ed25519 libp2p identity with a post-quantum or hybrid transport identity.
8. Install and formally verify the shielded proof verifier before treating shielded cryptography as deployed.

---

## Source anchor table

| Area | Source anchor | What it proves |
|---|---|---|
| Consensus constants and phases | `internal/consensus/engine.go` — `BlockInterval`, `RoundTimeout`, `MaxFutureBlockDrift`, `MaxTxPerBlock`, `MaxEvidencePerBlock`, `MaxInMemoryChainBlocks`, `RetainedChainTailBlocks`, `BFTStep` | 2s interval, 4s timeout, 15s drift, 10k tx cap, 64 evidence cap, 1024/256 memory window, phase names. |
| Engine state and hooks | `internal/consensus/engine.go` — `Engine`, `newEngineBase`, `NewEngineWithSigner`, `SetBlockLoaders` | Locks, valid block/round, vote maps, evidence maps, P2P/persistence hooks, historical loaders. |
| Production loop | `internal/consensus/engine.go` — `Run`, `produceBlock`, `buildBlockWithResults` | Ticker, timeout rotation, proposer check, snapshot execution, reward/evidence handling, signing. |
| Proposal validation | `internal/consensus/engine.go` — `ProcessProposal`, `hasPolkaSinceLocked` | Full deterministic validation and lock compatibility. |
| Vote processing | `internal/consensus/engine.go` — `ProcessVote`, `checkPrevoteQuorumLocked`, `checkPrecommitQuorumLocked` | Signature verification, tallying, locking, commit trigger. |
| Evidence | `internal/consensus/engine.go` — `PendingEvidence`, `collectEvidenceLocked`, `verifyEvidenceLocked`, `applyEvidenceSlashing`; `internal/core/block.go` — `EquivocationEvidence` | Deterministic ordering/cap, proof verification, 10% balance slash. |
| Commit path | `internal/consensus/engine.go` — `commitWithResultsLocked`, `appendChainLocked` | State apply order, validator slash, callback, mempool, chain window, commit channel, upgrade hook. |
| Quorum/proposer | `internal/consensus/validator.go` — `HasQuorum`, `ProposerForRound`, `Slash` | `3*power > 2*totalPower`, `(height+round) % n`, voting-power reduction. |
| Vote signature | `internal/consensus/vote.go` — `payload`, `Sign`, `Verify` | Canonical payload and ML-DSA-65 verification. |
| Signer/HWM | `internal/consensus/signer.go` — `LocalSigner`, `OpenPersistentLocalSigner`, `persistHWMLocked`, `signVoteWithFn`, `signBlockWithFn`, `KMSSigner` | Persistent `validator_hwm.json`, fsync-before-signature, rollback on persist failure, KMS wrapper. |
| Delegation gap | `internal/consensus/delegation.go` | PoS rationale/tests exist but no node/engine wiring found. |
| Node wiring | `internal/node/node.go` — `New`, validator construction, `OnBlockCommitted`, P2P handlers, `Start`, `blockLoop` | Static validators, persistent signer, persistence ordering, gossip callbacks, miner/sync/upgrade startup. |
| Config | `internal/config/config.go` — `ChainConfig`, `NodeConfig`, `UpgradeConfig`, `Default` | `chain.validators`, `validator_public_keys`, keystore path, upgrade defaults. |
| Block encoding | `internal/core/block.go` — `BlockHeader.Encode`, `signingBytes`, `ValidateBasic`, `VerifyValidatorSig` | Canonical block payload and stateless checks. |
| Transaction validation | `internal/core/transaction.go` — `signingPayload`, `Verify`, `ComputeHash`, `BasicValidate`, `ValidateForChain` | Address binding, ML-DSA-65, hash definition, unwired chain-ID helper. |
| Merkle tree | `internal/core/merkle.go` | SHA-3 binary Merkle root and empty root. |
| State execution | `internal/state/transition.go` — `ApplyTransaction`, shielded sections | Nonce check, balance/gas handling, fail-closed shielded verifier. |
| State nullifiers | `internal/state/statedb.go` — `AddNullifier`, `HasNullifier`, `SetShieldedVerifier` | Nullifier set and nil verifier default. |
| Mempool | `internal/mempool/mempool.go` — `ValidateTxState`, `Add`, `PendingForBlock`, `PurgeCommitted`, `PruneStale` | Nonce/balance checks, RBF, per-sender queues, committed purge. |
| P2P | `internal/p2p/node.go` — `NewNode`, gossip handlers; `internal/p2p/identity.go`; `internal/p2p/reputation.go` | Ed25519 libp2p identity, gossip validation callbacks, penalties/bans/rate limits. |
| Sync | `internal/sync/syncer.go` — `trySync`, `ApplyBlocks`, `verifyAndSlashSyncedEvidence` | Independent validation and ordered persistence during catch-up. |
| Hash/signature primitives | `internal/crypto/hash.go`, `internal/crypto/signing.go`, `internal/crypto/wallet.go` | SHA-3-256, ML-DSA-65 sizes, key generation, backup derivation, address derivation. |
| Keystore | `internal/keystore/keystore.go` | Version 1 format, Argon2id, AES-256-GCM, bounds, atomic fsync/rename. |
| Shielded crypto | `internal/shielded/note.go`, `internal/shielded/nullifier.go`, `internal/shielded/viewingkey.go` | ML-KEM-768, HKDF-SHA3-256, commitments, nullifiers, viewing keys. |
| Upgrade scheduler | `internal/upgrade/scheduler.go` | Signed proposals, quorum, timelock, veto, activation callback, errors. |
| Upgrade manager | `internal/upgrade/manager.go`, `internal/upgrade/release.go` | Release polling, checksum/signature verification, AutoApply default, matching-version gate. |

---

## Coverage checklist

| Part | Required question | Section answering it |
|---|---|---|
| 4 | What consensus mechanism is used? | [Part 4 §1](#1-what-consensus-mechanism-is-used) |
| 4 | Why was it selected? | [Part 4 §2](#2-why-was-it-selected) |
| 4 | What alternatives were evaluated? | [Part 4 §3](#3-what-alternatives-were-evaluated) |
| 4 | How does consensus work step-by-step? | [Part 4 §4](#4-how-does-consensus-work-step-by-step) |
| 4 | How is validation performed? | [Part 4 §5](#5-how-is-validation-performed) |
| 4 | How are validators selected? | [Part 4 §6](#6-how-are-validators-selected) |
| 4 | How are leaders selected? | [Part 4 §7](#7-how-are-leaders-selected) |
| 4 | How is finality achieved? | [Part 4 §8](#8-how-is-finality-achieved) |
| 4 | How are malicious validators handled? | [Part 4 §9](#9-how-are-malicious-validators-handled) |
| 4 | How are double-spends prevented? | [Part 4 §10](#10-how-are-double-spends-prevented) |
| 4 | How are consensus failures detected? | [Part 4 §11](#11-how-are-consensus-failures-detected) |
| 4 | What happens if majority nodes fail? | [Part 4 §12](#12-what-happens-if-majority-nodes-fail) |
| 4 | What happens during network partitions? | [Part 4 §13](#13-what-happens-during-network-partitions) |
| 4 | How is recovery performed? | [Part 4 §14](#14-how-is-recovery-performed) |
| 4 | How is consensus tested? | [Part 4 §15](#15-how-is-consensus-tested) |
| 5 | What cryptographic algorithms are used? | [Part 5 §1](#1-what-cryptographic-algorithms-are-used) |
| 5 | Why were they chosen? | [Part 5 §2](#2-why-were-they-chosen) |
| 5 | How are keys generated? | [Part 5 §3](#3-how-are-keys-generated) |
| 5 | How are keys stored? | [Part 5 §4](#4-how-are-keys-stored) |
| 5 | How are keys rotated? | [Part 5 §5](#5-how-are-keys-rotated) |
| 5 | How are signatures created? | [Part 5 §6](#6-how-are-signatures-created) |
| 5 | How are signatures verified? | [Part 5 §7](#7-how-are-signatures-verified) |
| 5 | How are addresses generated? | [Part 5 §8](#8-how-are-addresses-generated) |
| 5 | How are wallets derived? | [Part 5 §9](#9-how-are-wallets-derived) |
| 5 | How are hashes calculated? | [Part 5 §10](#10-how-are-hashes-calculated) |
| 5 | How is randomness generated? | [Part 5 §11](#11-how-is-randomness-generated) |
| 5 | How are cryptographic failures handled? | [Part 5 §12](#12-how-are-cryptographic-failures-handled) |
| 5 | How would post-quantum threats affect OENEXA? | [Part 5 §13](#13-how-would-post-quantum-threats-affect-oenexa) |
| 5 | What upgrade path exists for cryptography? | [Part 5 §14](#14-what-upgrade-path-exists-for-cryptography) |
| All | Source anchors | [Source anchor table](#source-anchor-table) |
