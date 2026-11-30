# ADR-007: Upgrade Timelock and Checksum Verification

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. Release polling, required SHA3-256 verification, optional
ML-DSA-65 release signatures, timelock/quorum scheduling, and binary swapping
are implemented. Gaps remain in default trust configuration, lack of production
proposal/veto ingress, and rollback artifact cleanup.

## Context

A node that replaces its own executable has a high-consequence supply-chain
path. The implementation must avoid blind downloads, give operators review
time, coordinate validators around a target version and height, and avoid
applying an unrelated newer release that bypassed coordination.

Current code has two related mechanisms:

1. `internal/upgrade/manager.go` polls `release_url` immediately and at
   `check_interval`, logs when `auto_apply=false`, and only downloads/applies
   when `auto_apply=true`. `OnUpgradeReady` applies only a published release
   whose version matches a scheduled proposal.
2. `internal/upgrade/scheduler.go` records signed proposals, restricts proposers
   to validators, rejects conflicting voter heights, honors vetoes with reasons,
   enforces `3*count > 2*totalVoters`, and rejects activation heights inside
   `minActivationDelay` (default 86,400 blocks).

`internal/upgrade/downloader.go` requires a `.sha3sum`, normalizes SHA3-256,
caps downloads at 256 MiB and 10 minutes, rehashes the file on disk, and
verifies an optional detached `<DownloadURL>.sig` with ML-DSA-65 only when
`trusted_release_pubkeys` is non-empty. `internal/upgrade/applier.go` renames
the running executable to `.old`, installs the new binary, and re-executes where
supported.

## Decision

Adopt an upgrade path with:

- operator-configurable release polling and explicit disable via empty
  `release_url`;
- required SHA3-256 checksum plus on-disk rehash before apply;
- optional ML-DSA-65 detached release signature keyed by trusted public keys;
- `auto_apply=false` as the shipped production posture;
- version/height-keyed signed proposals and >2/3 validator quorum;
- emergency veto API and minimum activation delay;
- version match between scheduled proposal and published release before apply;
- atomic-ish executable swap that preserves `.old` for rollback.

This decision is implemented in `internal/upgrade/manager.go`,
`internal/upgrade/downloader.go`, `internal/upgrade/applier.go`, and
`internal/upgrade/scheduler.go`, wired by `internal/node/node.go`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| No in-process upgrades | Would require fully manual binary replacement; code has a manager and applier. | Rejected by current code |
| TUF / Cosign provenance | No TUF metadata, Cosign verifier, or SBOM validation exists. | `Not implemented / no code evidence` |
| Checksum-only automatic apply | Current checksum is required, but detached signature is optional and checksum arrives from the same release metadata. | `Partial` trust posture |
| On-chain code as data | No bytecode upgrade payload or execution path exists; the applier replaces the executable. | `Not implemented / no code evidence` |
| Unconditional immediate activation | Current scheduler enforces quorum and timelock. | Rejected by current code |

## Consequences

Positive:

- Missing or malformed checksum fails closed.
- Oversized or slow downloads are bounded.
- Scheduled upgrades cannot be pooled across different activation heights.
- Quorum, veto, and timelock code exists with dedicated tests.
- A version mismatch between proposal and published release prevents apply.

Negative / accepted constraints:

- No trusted release key is configured in `configs/mainnet.toml`; checksum-only
  trust means compromise of release metadata can be sufficient to install a
  malicious binary if auto-apply is enabled.
- `Manager.AddProposal` exists but no production P2P/RPC ingress calls it;
  `Scheduler.Veto` is invoked by tests, not a deployed control surface.
- Scheduler proposal/veto state is in-memory, not persisted or gossiped by a
  production handler.
- `Manager.Run` calls `cleanOldBinary()` at startup when polling is enabled; a
  restart can remove the rollback artifact.
- `minActivationDelay = 0` disables the timelock.
- The intentional `oenexa-explore` release URL references remain unchanged.

## Security implications

- **Implemented**: manifest checksum presence/format checks, constant-time
  checksum comparisons, on-disk rehash, download size/time bounds, ML-DSA-65
  signature verification when configured, signed proposal verification,
  proposer allow-list, >2/3 quorum, veto tracking, timelock, and version match.
- **Partial**: trusted key is an operator-controlled config gap; proposal and
  veto ingress are not wired; `.old` artifact is cleaned at startup.
- **Residual**: release-service compromise, validator key compromise,
  operator enabling auto-apply without keys, and stale rollback artifacts can
  turn the upgrade path into a code-execution path.
- Invariants that must remain true: never apply without checksum verification;
  if trusted keys are configured, never skip signature verification; never
  bypass quorum/timelock for a scheduled activation; never apply a release whose
  version differs from the scheduled target; preserve a known-good binary
  outside `.old`.

## Operational implications

- Keep `auto_apply=false` in production unless an approved exception requires
  otherwise.
- Configure `trusted_release_pubkeys` before enabling auto-apply.
- Preserve a known-good binary and DB backup before rollout; `.old` is not a
  durable backup.
- Roll out one validator/node at a time and verify version, height, peers, and
  state root before continuing.
- Coordinate validator-set/config changes manually; no production proposal or
  veto endpoint exists yet.
- Keep the intentional rename references in release URLs unchanged unless
  deliberately changing release source.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/upgrade
go test -mod=readonly -count=1 -run TestTimelock ./internal/upgrade
go test -mod=readonly -count=1 -run TestVeto ./internal/upgrade
oenexa-node version
curl -fsS http://127.0.0.1:8545/api/status
```

Expected outputs: upgrade unit tests pass; timelock tests show premature
activation rejected with `ErrTimelockViolation`; veto tests show vetoed versions
rejected; version/status confirm the deployed release. CI runs the full race
suite; there is no upgrade-specific CI fuzz target.

## Source anchors

- `internal/upgrade/manager.go` (`Run`, `check`, `applyRelease`,
  `OnUpgradeReady`, `OnBlock`, `AddProposal`, `cleanOldBinary` behavior)
- `internal/upgrade/downloader.go` (`Download`, `verify` path,
  `VerifyReleaseSignature`, `ComputeFileHash`, `SignReleaseFile`)
- `internal/upgrade/applier.go` (`Apply`, swap strategy)
- `internal/upgrade/scheduler.go` (`Proposal`, `proposalKey`, `AddProposal`,
  `hasQuorum`, `Veto`, `OnBlock`, `ErrTimelockViolation`)
- `internal/node/node.go` (scheduler/manager wiring)
- `internal/config/config.go` (`UpgradeConfig`)
- `configs/mainnet.toml` (intentional `oenexa-explore` release URL)
- `oenexa-docs/operations/UPGRADES.md`

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-004](./ADR-004-post-quantum-algorithms.md) for ML-DSA-65 release
  signatures; [ADR-001](./ADR-001-go-leveldb-embedded-storage.md) for DB backups
  before migrations; [`RECOVERY_AND_RUNBOOKS.md` §5](../RECOVERY_AND_RUNBOOKS.md#5-rb-004-bad-upgrade)
  for bad-upgrade response.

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
