# ADR-001: Go LevelDB Embedded Storage

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. The node currently uses two embedded LevelDB databases
through `github.com/syndtr/goleveldb v1.0.0` (`go.mod`). The core decision is
implemented. Gaps remain in backup scope, encryption at rest, external
high-availability, and SQL-style query capability.

## Context

A sovereign full node needs durable, deterministic local persistence for
canonical blocks, height/transaction/receipt indexes, account state, contract
bytecode, sparse Merkle trie nodes, and shielded commitments/nullifiers. Those
writes occur on hot consensus and sync paths; introducing a network database
would add latency, an external failure domain, and deployment dependencies not
present in the shipped node assets.

Current code opens two independent LevelDB directories under the configured
data directory: `blocks` and `state`. `internal/config/config.go`
(`StorageConfig`) defines `blocks_dir` and `state_dir`; `internal/node/node.go`
passes them to `storage.Open`. The block store uses schema version 2 with
prefixes `b:`, `h:`, `tx:`, `rx:`, `tip`, and `meta:schema_version`. The state
store uses prefixes `a:`, `acct:`, `code:`, `s:pool`, `s:cm_count`, `s:cm:`, and
`s:nf:`; the sparse Merkle trie uses `t:` nodes. Commit writes use synced
batches (`WriteSync`/`PutSync`) so block, receipt, state, and tip updates are
durable in a defined order.

There is no PostgreSQL, MongoDB, Cassandra, or other server database in the
node repository. Existing docs that mention such systems are not authority over
current code.

## Decision

Use embedded LevelDB as the sole persistent storage engine:

- one database for blocks, indexes, receipts, tip, and schema version;
- one database for account state, trie nodes, code, and shielded state;
- deterministic key encodings implemented in Go rather than a query language;
- schema version gating and migration in `BlockStore.Migrate`;
- atomic write batches with `Sync: true` on commit paths;
- offline backup, restore, verify, and reindex through the node CLI;
- backups as LevelDB snapshot streams with `ONXDBBK1` magic, SHA3-256 trailer,
  `fsync`, and atomic rename; restore verifies the checksum before a staged
  swap.

This decision is reflected in `internal/storage/blockchain.go`,
`internal/storage/statestore.go`, `internal/storage/db.go`, and
`internal/node/maintenance.go`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| PostgreSQL / MongoDB / Cassandra | Requires a network service, schema/operations outside shipped node assets, and would make deterministic local commits depend on an external process. No code evidence. | `Not implemented / no code evidence` |
| SQLite | Single embedded relational file, but the current key-space is prefix-oriented and binary; no SQLite driver or schema exists. | `Not implemented / no code evidence` |
| One combined LevelDB for blocks and state | Would simplify opening a DB but blur crash-order boundaries; current code deliberately uses separate block and state databases with separate backups. | Rejected by current structure |
| Append-only block log only | Would not provide keyed state, trie nodes, tx indexes, receipts, or shielded nullifier storage. | `Not implemented / no code evidence` |
| Remote KV service | Adds network trust boundary and latency; no client code or config exists. | `Not implemented / no code evidence` |

## Consequences

Positive:

- No external database service is required for a node to run.
- Key-space is compact, deterministic, and directly auditable in Go.
- Commit ordering is explicit: block/receipt batch, state batch, then tip.
- Backup/restore are offline, checksummed, and resistant to partial writes.
- Reindex can rebuild height and transaction indexes by scanning block records.

Negative / accepted constraints:

- No SQL joins, ad-hoc queries, or external HA replication.
- A single process holds the LevelDB lock; each data directory has one writer.
- Backups are point-in-time snapshots, not continuous replication.
- `db backup` includes only `blocks.backup` and `state.backup`; it excludes
  `keystore.json`, config files, and `validator_hwm.json`.
- Backups are not encrypted by the node; filesystem protection is required.
- A newer on-disk schema version is refused, making rollback planning important.

## Security implications

- **Implemented**: checksummed backup format, checksum verification before
  restore, atomic temp-file rename, synced commit writes, schema version gate,
  chain linkage verification, and tip state-root comparison.
- **Partial**: backups contain chain/state data in plaintext and do not include
  the validator key material or signing high-water mark. Restoring only the DB
  is not a validator-safe recovery.
- **Residual**: host-level access can read or modify LevelDB directories;
  accidental deletion of the data directory is unrecoverable without backups;
  restoring a stale database can rewind a validator unless the matching HWM is
  deliberately handled.
- Invariants that must remain true: commit order must keep `tip` last; tip
  state root must match loaded state; schema version 2 must not be silently
  downgraded; backup checksums must be verified before use.

## Operational implications

- Data directories must be on persistent, monitored storage with free space.
- All `db` maintenance commands are offline; stop the node before running them.
- Take DB backups before suspected corruption, storage migrations, and risky
  upgrades. Separately back up keystore, TOML config, and `validator_hwm.json`.
- Restoring from backup rolls back committed height; resumed validators must
  check sync and state-root agreement before mining.
- Capacity planning is local: LevelDB compaction and disk I/O affect block
  processing latency. No external database observability exists.

## Verification

Evidence available in the repository and local commands:

```bash
go test -mod=readonly -count=1 ./internal/storage ./internal/node
go test -mod=readonly -count=1 -run TestChaos_StateStoreCorruptedRecordsRecovery ./internal/storage
oenexa-node db backup --out /backup/oenexa-evidence
oenexa-node db verify
oenexa-node db reindex
```

Expected outputs: package tests pass; corruption regression passes; backup
prints `✓ Database backup written to ...`; verify prints
`✓ Chain & state database integrity verified`; reindex prints
`✓ Reindexed storage up to height <N>`. CI runs the full race suite and fuzzes
`FuzzBinaryBlockDecode` for five seconds.

## Source anchors

- `go.mod` (`github.com/syndtr/goleveldb v1.0.0`)
- `internal/config/config.go` (`StorageConfig`, `Load`, `Default`)
- `internal/storage/db.go` (`Open`, `PutSync`, `WriteSync`, `Backup`,
  `RestoreBackup`)
- `internal/storage/blockchain.go` (`CurrentStorageSchemaVersion`, key
  prefixes, `Migrate`, `RebuildIndexes`, `VerifyChainIntegrity`,
  `PutBlockWithReceipts`)
- `internal/storage/statestore.go` (state prefixes, `SaveState`, `LoadState`)
- `internal/mpt/mpt.go` (`dbKeyPrefix = "t:"`)
- `internal/node/maintenance.go` (`BackupNodeData`, `RestoreNodeData`,
  `VerifyNodeData`, `ReindexNodeData`, `BuildReceipts`)
- `cmd/node/main.go` (`db` command wiring)
- `.github/workflows/ci.yml` (race tests and block-decode fuzz target)

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-007](./ADR-007-upgrade-timelock-and-checksum.md) when migrations
  ship with releases; [`RECOVERY_AND_RUNBOOKS.md`](../RECOVERY_AND_RUNBOOKS.md)
  RB-005; [`DIAGRAMS.md` §7](../DIAGRAMS.md#7-leveldb-key-space-erd-like-view).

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
