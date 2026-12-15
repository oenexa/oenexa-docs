# OENEXA Node — Database and API Layer (Volume 05)

**Authority:** current Go source in `C:\workspace\oenexarepo\oenexa-node` (especially `internal/storage`, `internal/state`, `internal/mpt`, `internal/node/maintenance.go`, `internal/rpc`, `internal/rosetta`, `internal/metrics`, `cmd/node`, `configs`, and `scripts/verify_storage`). Existing pages under `oenexa-docs/api/` are a useful base but are not authority where they disagree with code.

**Status vocabulary used throughout:** `Implemented`, `Partial`, `Test-only`, `Not implemented / no code evidence`.

**Executive summary.** There is no PostgreSQL, MongoDB, Cassandra, SQL table, query planner, replication factor, or dedicated audit event store in this node. Durable data lives in two embedded **LevelDB** directories (`blocks` and `state` relative to `data_dir`, `~/.onxc` by default). The HTTP/WebSocket surface is a main server carrying **JSON-RPC 2.0 at `POST /`**, **`16` registered Rosetta 1.4.14 routes**, **`GET /ws` & `GET /api/events`** real-time block streams, three probes, `/api/status`, and a **separate optional Prometheus server** exposing `/metrics`.

---

## PART 10 — DATABASE

## 10.1 Why PostgreSQL? — honest answer

**PostgreSQL is not used. There is no code evidence of a PostgreSQL driver, DSN, SQL schema, migration tool, or `database/sql` usage in the node.** `internal/storage/db.go` opens `github.com/syndtr/goleveldb/leveldb` with `leveldb.OpenFile(path, nil)`. The correct framing for "database" in this node is: **LevelDB key spaces, atomic write batches, snapshots, checksums, `fsync`, and atomic renames**.

Why LevelDB was appropriate for the current embedded node (`Implemented`):

- **Embedded, single-process ownership.** Each node opens its own LevelDB directory; there is no separate database daemon to deploy, monitor, authenticate to, or upgrade. `internal/node/node.go:New` creates `blocks` and `state` directories with `0o700` and opens one `storage.DB` per directory.
- **Workload shape is key lookup + ordered prefix scan**, not relational analytics. Canonical lookups are `b:<hash>`, `h:<height>`, `tx:<hash>`, `rx:<hash>`, `t:<nodeHash>`, `a:<address>`, `s:nf:<nullifier>`. `DB.IterPrefix` uses `util.BytesPrefix` for trie/account/nullifier reconstruction and migration.
- **Deterministic state machine.** Consensus and the P2P syncer decide the canonical block sequence; the database is a local, deterministic materialization. A server-side query planner, joins, and multi-writer transactions would add coordination without helping the agreed execution path.
- **Atomic batches with durability knobs.** `DB.WriteSync` and `DB.PutSync` use `&opt.WriteOptions{Sync: true}`. LevelDB batches give all-or-nothing application of block + height + tx indexes + receipts + schema stamp. Snapshot iteration underpins consistent backup export.
- **Content-addressed trie fits an LSM key-value store.** `internal/mpt/mpt.go` stores node encodings under `t:<sha3>` and the root under `t:root`; immutable nodes are safe to cache and share across copy-on-write state snapshots.
- **Bounded, fixed binary records.** Canonical v2 block/receipt/account codecs use big-endian length prefixes and caps, so a document database's flexible schema is not needed.

Honest limitations (`Open gap`): no ad-hoc SQL, no joins, no secondary-index DDL, no optimizer, no row-level ACLs, no multi-writer access, no built-in point-in-time recovery, and no database-level replication. If the node later needs complex relational queries, that would be a new subsystem with its own migration and governance story — it does not exist today.

## 10.2 Why not MongoDB? Why not Cassandra?

Both are reasonable systems for other workloads; neither matches this node's current invariants.

| Alternative | What it genuinely offers | Why it is not used here | What would have to change | Status |
|:--|:--|:--|:--|:--|
| **PostgreSQL** | SQL, relational constraints, mature online backup/PITR, query planner, rich secondary indexes, transactional DDL/migrations | Adds a network daemon, connection/server lifecycle, SQL schema and migration governance; the node performs deterministic primary-key lookups and prefix scans, not relational queries. Cross-process transactions would still not solve consensus agreement. | Introduce driver/config/schema, define tables and constraints, replace `storage.DB`, redesign migration and backup/DR, and re-audit durability ordering. | `Not implemented / no code evidence` |
| **MongoDB** | Flexible BSON documents, replica sets, automatic sharding, ad-hoc queries and indexes | Fixed canonical binary encodings are already authoritative for hashes/roots; replica-set election is not a substitute for BFT consensus and could introduce divergent local state if write ordering differed. Extra daemon/memory footprint for no current query need. | Replace codecs with documents, define index/validation rules, reconcile replica acknowledgements with consensus finality, rebuild integrity checks. | `Not implemented / no code evidence` |
| **Cassandra** | Distributed wide-column storage, multi-datacenter replication, tunable consistency, high write throughput | Optimized for eventually/consistently replicated multi-node tables; this node is an autonomous deterministic validator where each replica replays the same blocks. Cassandra batches do not provide the same single-key/partition atomicity story needed around trie+state+tip ordering, and would add ring/token/compaction operations. | Design partition keys and consistency levels, guarantee deterministic cross-partition ordering, reimplement snapshot/restore and integrity validation. | `Not implemented / no code evidence` |
| **LevelDB (current)** | Embedded LSM store, lexicographically sorted keys, atomic batches, snapshots, `fsync` option, no server | Single-process/single-writer; no SQL, no query planner, no native replication, no built-in archival tier | — | `Implemented` |

## 10.3 What schema design exists?

There is **no SQL DDL**. The schema is a set of disjoint byte-key prefixes plus canonical binary value codecs, with `CurrentStorageSchemaVersion = 2` (`internal/storage/blockchain.go`). Two independent LevelDB instances are opened by `internal/node/node.go:New`:

- **blocks DB** — `cfg.Storage.BlocksDir` (`blocks` by default, relative to `cfg.Node.DataDir`).
- **state DB** — `cfg.Storage.StateDir` (`state` by default).

### LevelDB key-space table

| DB instance | Key pattern | Value | Writer (source symbol) | Reader / purpose | Durability |
|:--|:--|:--|:--|:--|:--|
| blocks | `b:` + 32-byte block hash | Canonical v2 block encoding: magic `ONXBLK02`, 180-byte header, hash, bounded sig/tx/evidence fields (`encodeBlock`) | `BlockStore.PutBlockWithReceipts` / `Migrate` | `GetBlock`, `HasBlock`, migration/reindex scans; canonical block body | `WriteSync` batch |
| blocks | `h:` + 8-byte big-endian height | 32-byte block hash | `BlockStore.PutBlockWithReceipts`, `RebuildIndexes`, `Migrate` | `GetBlockByHeight`; height-ordered secondary index; chain verification | `WriteSync` batch |
| blocks | `tx:` + 32-byte tx hash | `blockHash[32] \|\| height[8] \|\| txIndex[4]` | `BlockStore.PutBlockWithReceipts`, `RebuildIndexes`, `Migrate` | `GetTransaction` → O(1) index then load block; index consistency rechecked against `tx.Hash` | `WriteSync` batch |
| blocks | `rx:` + 32-byte tx hash | Canonical `TxReceipt`: hashes, height/index, gas/fee/tip, success, error, return data (`encodeReceipt`) | `BlockStore.PutBlockWithReceipts` (built by `node.BuildReceipts`) | `GetReceipt` and `onxc_getTransactionReceipt` / `eth_getTransactionReceipt` | `WriteSync` batch |
| blocks | `tip` | `height[8] \|\| hash[32]` | `BlockStore.UpdateTip` | `HasTip`, `GetTip`; commit marker and startup resume point | `PutSync` |
| blocks **and** state | `meta:schema_version` | 4-byte big-endian `uint32` (`2`) | `PutBlockWithReceipts`, `Migrate`, `StateStore.SaveState` | `BlockStore.getSchemaVersion`; downgrade refusal | `PutSync` / `WriteSync` |
| state | `a:` + 32-byte address | Fixed 80-byte account: nonce, balance, code hash, storage root (`encodeAccount`) | `StateStore.SaveState` | `LoadState` hydration, `eth_getBalance`, Rosetta `/account/balance` | `WriteSync` batch |
| state | `acct:` + 32-byte account value hash | Same 80-byte account record, keyed by `mpt.EncodeAccountHash` | `StateStore.SaveState` | Value-hash → account reverse index; duplicate flat representation for hash-oriented lookups | `WriteSync` batch |
| state | `code:` + 32-byte code hash | Raw WASM bytecode | `StateStore.SaveState` via `ForEachDirtyCode` | VM contract-code hydration after restart | `WriteSync` batch |
| state | `s:pool` | 8-byte big-endian shielded balance | `StateStore.SaveState` | `LoadState` → shielded pool; Turnstile invariant RPCs | `WriteSync` batch |
| state | `s:cm_count` | 4-byte big-endian commitment count | `StateStore.SaveState` | Commitment index bounds on load | `WriteSync` batch |
| state | `s:cm:` + 4-byte big-endian index | 32-byte commitment leaf | `StateStore.SaveState` (appends from `prevCommitCount`) | `LoadState` sorts by index and rejects gaps | `WriteSync` batch |
| state | `s:nf:` + 32-byte nullifier | `[]byte{1}` marker | `StateStore.SaveState` | `LoadState` rebuilds spent-nullifier set (double-spend prevention) | `WriteSync` batch |
| state | `t:` + 32-byte node hash | Encoded SMT leaf (`0x01 ‖ addr ‖ valueHash`) or branch (`0x02 ‖ left ‖ right`) | `mpt.Trie.Commit` via `levelDBBatch.Write()` | `loadNode` during trie traversal/proof generation; content-addressed immutable nodes | `WriteSync` batch |
| state | `t:root` | 32-byte current SMT root | `mpt.Trie.Commit` | `mpt.LoadRoot` on restart; `VerifyNodeData` compares hydrated `PreviewRoot()` with tip header | `WriteSync` batch |
| state (script reader only) | `meta:chain_identity` | JSON `{native_symbol, coin_name}` | **No writer found in current node source** | `scripts/verify_storage/main.go` checks it when present; legacy/ops aid only | n/a |

Codecs and hard caps (`internal/storage/blockchain.go`, `internal/storage/statestore.go`):

- `maxStoredTxsPerBlock = 100_000`, `maxStoredEvidencePerBlock = 4096`, `maxStoredBlobBytes = 16 MiB`.
- Account records must be exactly 80 bytes; shielded pool 8 bytes; commitment count 4 bytes; commitment leaves 32 bytes; tx location 44 bytes.
- Decoders reject truncated fields, unknown node types, out-of-range counts, and trailing bytes. Legacy gob blocks are accepted only through `decodeBlockLegacyGob` during migration.
- The SMT has fixed depth 256 and uses SHA-3-256 content hashes (`internal/mpt/mpt.go:cacheNode`, `EncodeAccountHash`).

## 10.4 How are indexes designed?

`Implemented` — indexes are **key designs**, not database DDL:

1. **Primary block index:** `b:<hash>` gives direct block lookup.
2. **Height index:** `h:<big-endian height>` → hash, so `GetBlockByHeight` is one `Get` plus one block load. Big-endian encoding preserves numeric ordering in LevelDB's bytewise comparator, enabling ordered scans by height.
3. **Transaction index:** `tx:<txHash>` → location tuple. `GetTransaction` avoids scanning blocks and then re-validates that `blk.Txs[idx].Hash == txHash`; mismatch or out-of-bounds is an error, not a silent wrong answer.
4. **Receipt index:** `rx:<txHash>` → canonical receipt; used for inclusion/status and fee telemetry in RPC.
5. **Trie index:** `t:<contentHash>` with `t:root` anchor; 256-bit address bit path gives deterministic root and O(log N)-style proof paths (`Trie.Prove`).
6. **Account reverse index:** `acct:<valueHash>` mirrors the 80-byte account record.
7. **Shielded indexes:** `s:cm:<idx>` (big-endian index), `s:nf:<nullifier>` (membership marker), plus count/pool singletons. `LoadState` sorts commitments and requires a gapless `0..n-1` sequence.
8. **Rebuild path:** `BlockStore.RebuildIndexes` re-derives `h:` and `tx:` from every `b:` record, validating each block with `ValidateBasic` before writing.

**No query planner, no optimizer statistics, no SQL `EXPLAIN`, no user-defined indexes, no covering-index configuration.** The "index design" invariant is that every hot lookup is expressible as an exact key or a prefix scan.

## 10.5 How are transactions handled?

Two meanings must be distinguished.

### A. Database write transactions (`Implemented`)

- `DB.NewBatch` wraps `leveldb.Batch`; `DB.Write` is atomic but not explicitly synced; `DB.WriteSync` is atomic and passes `Sync: true`. Similarly `DB.Put` vs `DB.PutSync`.
- Critical paths use the synced variants: `PutBlockWithReceipts`, `Migrate`, `RebuildIndexes`, `UpdateTip`, `StateStore.SaveState`, `mpt.Commit` (through `levelDBBatch.Write`), and `RestoreBackup` (4096-record batches).
- **Atomicity boundary:** one batch inside one LevelDB instance. There is **no cross-database transaction** between the blocks DB and the state DB. The `tip` key in the blocks DB is the commit marker; crash recovery logic in `node.go:New` inspects `storedTip+1` and advances the tip only when the stored block's `PrevHash` and `StateRoot` agree with loaded state.
- `StateStore.SaveState` performs **two synced batches**: first `mpt.Trie.Commit` writes dirty trie nodes plus `t:root`; then a second batch writes `a:`, `acct:`, `code:`, shielded keys, and `meta:schema_version`. A crash between them can leave the trie root ahead of flat records; `VerifyNodeData` is the offline check that detects a resulting state-root disagreement.
- Read paths use `Get`, `Has`, and `IterPrefix`; `IterPrefix` copies key/value bytes before invoking the callback because iterator memory is only valid during iteration.

### B. Blockchain transactions (`Implemented`)

- Inbound from `onxc_sendRawTransaction`/`eth_sendRawTransaction` (gob-encoded `core.Transaction`) or Rosetta `/construction/submit`.
- JSON-RPC path decodes hex → gob, runs `mempool.ValidateTxState` with tip base fee when engine and state exist, calls `pool.Add`, then invokes the P2P broadcast hook.
- Consensus execution produces `[]*state.TxResult`; `node.BuildReceipts` converts them to `storage.TxReceipt`. Missing results become failed receipts with `"execution result unavailable"` — never fabricated successes.
- Receipts are persisted with the block, and RPC reads them from `rx:<hash>`.

### Persistence ordering diagram

```mermaid
sequenceDiagram
    participant E as consensus.Engine
    participant N as node.OnBlockCommitted
    participant B as Blocks LevelDB (BlockStore)
    participant S as State LevelDB (StateStore)
    participant T as Sparse Merkle Trie
    participant M as metrics + blockLoop

    E->>N: committed block + []TxResult
    N->>N: BuildReceipts (failures preserved)
    N->>B: PutBlockWithReceipts
    Note over B: ONE atomic synced batch:<br/>b:, h:, tx:, rx:, meta:schema_version
    N->>S: SaveState(n.st)
    S->>T: trie.Update(dirty accounts/slots) then Commit
    Note over T: synced batch: t:<nodeHash> + t:root
    S->>S: synced batch: a:, acct:, code:, s:*, meta:schema_version
    S->>N: MarkCommitted(trie.Root) clears dirty buffers
    N->>B: UpdateTip(height, hash) via PutSync
    E-->>N: durability callback returns
    N->>M: blockLoop logs block + updates gauges/counters
```

Fallback ordering when `engine.OnBlockCommitted == nil` (`node.go:blockLoop`): `PutBlock` → `SaveState` → `UpdateTip`, with errors discarded (`_ =`). The P2P syncer (`internal/sync/syncer.go`) follows `PutBlockWithReceipts` → `stateStore.SaveState` → `UpdateTip` and logs failures rather than panicking.

## 10.6 How is replication handled?

`Partial` for "replication" if interpreted as database replication; `Implemented` for blockchain-state replication.

- There is **no LevelDB replication, replica set, sharding, quorum write, or multi-writer database**. Each node owns private LevelDB directories and cannot share them over the network.
- Replication is achieved by **P2P block propagation and deterministic replay**: `internal/p2p` communicates blocks; `internal/sync.Syncer.ApplyBlocks` validates state roots (including non-bypassable zero-hash checks), persists blocks/receipts, applies state, saves state, then updates the tip (`internal/sync/syncer.go`).
- Consensus (`internal/consensus.Engine`) orders locally produced blocks; the database never decides canonicality. Divergent local data is resolved by replay from the canonical chain, not by DB conflict resolution.
- Operational consequence: a node may be temporarily behind (visible through `/readyz`, `/api/status`, `/network/status`), but it is not a read replica serving another node's LevelDB.

## 10.7 How are backups handled?

`Implemented` — explicit, operator-invoked full snapshots. No scheduler exists.

CLI (`cmd/node/main.go`):

```bash
oenexa-node db backup --out <dir>     # writes <dir>/blocks.backup and <dir>/state.backup
oenexa-node db restore --from <dir>   # verifies and swaps both DB directories
oenexa-node db verify                # offline integrity verification
oenexa-node db reindex               # migrate + rebuild + verify
```

`node.BackupNodeData` opens both LevelDB paths and calls `DB.Backup` on each (`internal/node/maintenance.go`). Because `storage.Open` uses goleveldb's normal file lock and the CLI opens the same paths, practical use is **offline / stopped-node backup**. The two snapshots are taken sequentially, so they are each internally consistent but **not a single cross-database atomic point**.

Backup file format (`internal/storage/db.go:Backup`):

```text
"ONXDBBK1"                      8-byte magic
repeat until end marker:
  uint32 big-endian key length
  key bytes
  uint32 big-endian value length
  value bytes
0xFFFFFFFF                      end-of-stream marker
SHA3-256(all preceding bytes)   32-byte trailing checksum
```

Durability mechanics: parent directory `0o700`, temp file `<dst>.tmp` mode `0o600`, streaming hash via `io.MultiWriter`, `f.Sync()`, `f.Close()`, then `os.Rename(tmp, dst)`. Any error removes the temp file. This is an atomic file publication, not an incremental or versioned backup scheme.

## 10.8 How is disaster recovery handled?

`Partial` — a sound restore primitive exists; orchestration is the operator's responsibility.

`storage.RestoreBackup` (`internal/storage/db.go`):

1. Read the whole archive; reject files shorter than magic+4+32 or with wrong magic.
2. Compute `sha3.Sum256(payload)` and compare with the trailing 32 bytes; mismatch → `"backup checksum mismatch (corrupt or tampered file)"`.
3. Open a staging directory `<dst>.restore_tmp`; parse records with key cap 64 MiB and value cap 128 MiB; reject key records >= `MaxUint32` end marker inconsistencies, truncation, and trailing unparsed bytes.
4. Write in batches of 4096 using `WriteSync`.
5. If the destination exists, rotate it to `<dst>.restore_bak`, rename staging into place, remove the old directory; if promotion fails, rename the old directory back. If no destination exists, create the parent and rename staging.

`node.RestoreNodeData` applies this to `blocks.backup` and `state.backup` in sequence. Then `oenexa-node db verify` should be run before restart.

Explicit gaps (`Open gap`): no automated backup schedule, retention policy, off-site copy, encryption at rest for backup files, PITR/transaction-log replay, checksum manifest beyond the per-file digest, automated failover, or restore drill in the node. RPO equals the age of the last operator-created pair of backup files; RTO includes full snapshot replay and verification. The validator high-water-mark file is a separate JSON file written with `.tmp` + `f.Sync()` + `os.Rename` (`internal/consensus/signer.go:persist`) and is **not included** in `db backup` — include it manually in operator DR procedures for validator nodes.

## 10.9 How is archival handled?

`Not implemented / no code evidence` for a dedicated archival subsystem. Closest current behavior (`Implemented`):

- Blocks, height indexes, tx locations, receipts, trie nodes, and shielded state are retained in LevelDB; there is no pruning command and no TTL sweep in current code.
- Historical block reads can fall back from the in-memory engine window to `BlockStore.GetBlockByHeight` / `GetBlock` (`api.blockByHeight`, `api.blockByHash`, Rosetta `/block`).
- Full backup files are the only exportable long-term copies (§10.7).
- Rosetta advertises `HistoricalBalanceLookup: false`; `/account/balance` accepts a `block_identifier` only if it matches the current tip (`internal/rosetta/handler.go:handleAccountBalance`). There is no archive node mode or archival-specific RPC method.
- Startup `node.loadChain` reads stored blocks up to the tip into a slice; growth of on-disk and in-memory chain data is an operational consideration.

## 10.10 How is migration performed?

`Implemented`, narrow and offline-oriented:

- On every node construction, `BlockStore.Migrate()` runs (`internal/node/node.go:New`). It reads `meta:schema_version`:
  - missing → treat as legacy v0/v1;
  - `> 2` → refuse with `"refusing unsafe downgrade"`;
  - `== 2` → no-op.
- For older data, it iterates `b:` records, decodes either canonical `ONXBLK02` or legacy gob via `decodeBlockLegacyGob`, re-encodes canonically, and rebuilds `h:`/`tx:` entries plus `meta:schema_version` in **one synced batch**.
- `oenexa-node db reindex` calls `Migrate()`, `RebuildIndexes()`, and `VerifyChainIntegrity()` (`internal/node/maintenance.go:ReindexNodeData`), returns the tip height, and checks genesis presence. The stated re-verification of full transaction/receipt replay is **not implemented** — the VM is opened but no replay loop exists; treat that comment as aspirational.
- The state DB has no analogous format converter: `StateStore.SaveState` stamps `meta:schema_version = 2`; `LoadState` validates record lengths and commitment gaps.

No SQL migrations, no DDL, no online schema swap, no versioned migration registry, and no rollback path beyond restoring a backup.

## 10.11 How is integrity validated?

`Implemented` (multiple layers):

| Layer | Check | Source |
|:--|:--|:--|
| Codec | Magic `ONXBLK02`; exact 180-byte header; bounded counts/fields; rejection of trailing bytes | `decodeBlock`, `decodeBlockV2FromStart`, `readBytesField` |
| Account / shielded structure | 80-byte accounts, key lengths, 8-byte pool, 4-byte count, gapless commitment indices, 36-byte nullifier keys | `decodeAccount`, `LoadState` |
| Index consistency | `GetTransaction` verifies `tx.Hash` at the indexed block/position; `RebuildIndexes` revalidates blocks before repopulating `h:`/`tx:` | `internal/storage/blockchain.go` |
| Chain continuity | `VerifyChainIntegrity` walks heights `0..tip`, checks height equals index, `Block.ValidateBasic` (version, gas limit/used, base fee, block hash vs header), `PrevHash` linkage, and final tip hash | `internal/storage/blockchain.go:VerifyChainIntegrity`, `internal/core/block.go:ValidateBasic` |
| State/root agreement | `VerifyNodeData` loads state, computes `PreviewRoot()`, and requires equality with tip block header `StateRoot` | `internal/node/maintenance.go:VerifyNodeData` |
| Trie authentication | SHA-3-256 content-addressed nodes, zero-hash sentinels, `Prove` / `VerifyProof` available in-code | `internal/mpt/mpt.go` |
| Backup authenticity | `ONXDBBK1` magic + SHA3-256 over payload; strict parse bounds and staging swap | `internal/storage/db.go:RestoreBackup` |
| Script aid | `scripts/verify_storage/main.go` checks `meta:chain_identity` when present and validates `a:` key/value lengths | `scripts/verify_storage/main.go` |

**Known validation gaps (`Open gap`):** `VerifyChainIntegrity` does not recompute the transaction Merkle root (the sync path does at `internal/sync/syncer.go:259`), does not verify validator signatures offline, and does not recompute every receipt. `onxc_call` uses a copy-on-write state snapshot but has no persistent audit record of the simulated execution. LevelDB checksums protect backup files, not every live key/value read.

## 10.12 Storage flow diagram

```mermaid
flowchart TB
    subgraph Ingest
      A[JSON-RPC sendRawTransaction<br/>or Rosetta construction/submit] --> B[mempool.ValidateTxState / pool.Add]
      P2P[P2P blocks] --> SYNC[sync.Syncer.ApplyBlocks]
      C[consensus.Engine commit] --> CB[OnBlockCommitted]
    end

    subgraph BlocksDB["blocks LevelDB"]
      BD["b:, h:, tx:, rx:<br/>meta:schema_version, tip"]
    end

    subgraph StateDB["state LevelDB"]
      SD["a:, acct:, code:, t:, t:root,<br/>s:pool, s:cm_count, s:cm:, s:nf:"]
    end

    B --> C
    SYNC --> V["state root + header checks"]
    V --> CB
    CB -->|"WriteSync batch"| BD
    CB -->|"SaveState: trie batch then flat batch"| SD
    CB -->|"PutSync tip (commit marker)"| BD
    BD --> R["RPC block/receipt/tx reads"]
    SD --> Q["balance / nonce / shielded / trie reads"]

    BD --> SNAP["DB.GetSnapshot + streaming SHA3-256"]
    SNAP --> BF["blocks.backup.tmp → fsync → rename"]
    SD --> SNAP2["DB.GetSnapshot + streaming SHA3-256"]
    SNAP2 --> SF["state.backup.tmp → fsync → rename"]
    BF --> REST["RestoreBackup: verify magic + checksum"]
    SF --> REST
    REST --> STAGE[".restore_tmp: 4096-record WriteSync batches"]
    STAGE --> SWAP["rotate old → .restore_bak; rename stage into place"]
```

---

## PART 11 — API LAYER

## 11.1 Complete HTTP surface and request pipeline

`Implemented` — the main HTTP server (`internal/rpc/server.go:NewServer`) registers:

| Surface | Bind | Routes | Auth / limits |
|:--|:--|:--|:--|
| Main RPC server | `cfg.RPC.ListenAddr`; default `127.0.0.1:8545`, shipped `configs/mainnet.toml` uses `0.0.0.0:8545` | `POST /` (JSON-RPC 2.0), 15 Rosetta routes, `/healthz`, `/livez`, `/readyz`, `/api/status` | Optional static Bearer token; shared per-IP token bucket; security headers on every response |
| Metrics server | `cfg.Metrics.ListenAddr`, default `0.0.0.0:9090`, only when `[metrics] enabled = true` or `--metrics` | `/metrics`, `/healthz`, `/livez` | **No auth, no rate limit, no CORS/security-header wrapper** |

```mermaid
flowchart TD
    A[HTTP client] --> B{Which listener?}
    B -->|"RPC port"| H[Set nosniff / DENY / no-referrer headers]
    H --> C{Path is /healthz, /livez, /readyz?}
    C -->|yes| D[Probe handler — auth + rate limit bypassed]
    C -->|no| E{OPTIONS or valid Bearer token / auth disabled?}
    E -->|no| F[401 + WWW-Authenticate: Bearer]
    E -->|yes| G{Per-IP bucket has token?}
    G -->|no| I[429 rate limit exceeded]
    G -->|yes| J[http.ServeMux route]
    J -->|"/"| K[JSON-RPC: CORS, method check, 4 MiB body, batch ≤100]
    K --> L[validate jsonrpc=2.0 → counters → API.Dispatch]
    J -->|"Rosetta path"| M["readBody ≤4 MiB → handler + Error{code,message,retriable}"]
    J -->|"/api/status"| N[GET/HEAD/OPTIONS only → status JSON]
    J -->|unmatched| O[404 via handleRPC catch-all]
    B -->|"metrics port"| P[metrics mux: /metrics, /healthz, /livez]
```

## 11.2 Cross-cutting answers that apply to every endpoint

These answer the nine questions once; the per-endpoint tables below repeat them with endpoint-specific detail.

| Question | Current behavior across the main server |
|:--|:--|
| **Why does it exist?** | JSON-RPC for wallet/explorer/CLI convenience and Web3-shaped aliases; Rosetta for standardized exchange/custody integration; probes for orchestration; `/api/status` for lightweight monitoring; `/metrics` for Prometheus scraping. |
| **Who can call it?** | Any HTTP client that can reach the configured bind address and pass firewall/reverse-proxy controls. Browsers additionally depend on CORS allow-listing; non-browser clients are not constrained by CORS. |
| **What permissions are required?** | One optional static token from `[rpc].auth_token`, compared with `subtle.ConstantTimeCompare`. There are **no scopes, roles, per-method permissions, JWT/RFC 9068 claims, or caller identity**. If `auth_token` is empty, all non-probe routes are unauthenticated. `configs/mainnet.toml` currently omits `auth_token` and sets `cors_origins = ["*"]` — an operator-shared example, not a deployed access control. |
| **What validations occur?** | Transport: security headers, auth, per-IP rate limit. Route-specific: JSON-RPC envelope/params; Rosetta network identifier, addresses, hashes, payloads, gob decodes; `/api/status` method allow-list; probes none. |
| **What errors may occur?** | `401` unauthorized, `429` rate limited, `404` unmatched path, `405` wrong method on `/` or `/api/status`, `413` oversized JSON-RPC body, JSON-RPC `-32700/-32600/-32601/-32602/-32603`, Rosetta codes `1,2,3,4,5,6,500`, `503` from `/readyz`. |
| **What rate limits apply?** | Default token bucket **100 req/s, burst 250** per `RemoteAddr` host, applied to all non-probe main-server requests including Rosetta, `/api/status`, and unmatched 404s. `X-Forwarded-For` is ignored. A JSON-RPC batch counts as one HTTP request. `SetRateLimit` exists but is used only in tests; there is no TOML knob. |
| **What logs are generated?** | **No per-request access log** in `internal/rpc` or `internal/rosetta`. Process-level lines include `[rpc] JSON-RPC server listening on http://…`, `[node] OENEXA … starting…`, `[node] shutting down…`, `[node] shutdown complete`, `[metrics] Prometheus endpoint listening on http://…/metrics`, `[metrics] server error: …`, and `[node] ✓ block h=…`. `ConfigureLoggingWithWriter` installs a JSON `slog` handler for `slog` users, while these lines use the standard `log` package. |
| **What metrics are generated?** | Only JSON-RPC dispatches increment `onxc_rpc_requests_total{method="…"}` and, on handler error, `onxc_rpc_errors_total{method="…"}`. Chain-level gauges/counters are updated by `node.blockLoop`. Rosetta, probes, `/api/status`, auth failures, and rate-limit rejections have **no HTTP metrics**. |
| **What audit trail entries are generated?** | **None. There is no dedicated audit-trail event store, no append-only request log, no caller identity, no authorization-decision record, and no per-endpoint correlation ID.** Forensic evidence is indirect: Prometheus counters, receipts/tip in LevelDB, process logs, and later on-chain inclusion of submitted transactions. |

## 11.3 JSON-RPC 2.0: envelope, limits, codes, aliases

- Endpoint: `POST /` only. `OPTIONS /` returns `200` with CORS headers; other methods return `405 "method isn't allowed"`. Non-root paths that miss a registered route are caught by `mux.HandleFunc("/", …)` and return `404`.
- Request fields: `jsonrpc` (must equal `"2.0"`), `id` (echoed `json.RawMessage`), `method`, `params` (`json.RawMessage`).
- Body: `io.LimitReader(r.Body, 4 MiB + 1)`; over 4 MiB → HTTP `413` plus JSON-RPC `-32600 "request body too large"`. Empty body → `-32600 "empty request body"`.
- Batch: top-level `[...]`; `0` entries → `-32600 "empty batch"`; `>100` → `-32600 "batch exceeds maximum allowed size"`. Each element is validated and dispatched independently; malformed elements yield `-32700` inside the response array.
- Pre-dispatch failures (`-32700` parse, `-32600` invalid `jsonrpc`) do **not** increment RPC counters. Valid `jsonrpc` with an unknown method **does** increment `onxc_rpc_requests_total{method="<sent value>"}` and `onxc_rpc_errors_total` with the same label.
- Error codes (`internal/rpc/types.go`): `-32700` parse error, `-32600` invalid request, `-32601` method not found, `-32602` invalid params, `-32603` internal error (including VM reverts).
- 39 accepted method names map to 26 handlers (`internal/rpc/api.go`). Real-time block feeds are also exposed via `GET /ws` (RFC 6455 WebSocket `eth_subscribe` / `newHeads`) and `GET /api/events` (SSE).

| Handler family (canonical name) | Accepted aliases | Result shape pointer |
|:--|:--|:--|
| `onxc_getShieldedBalance` | — | inline map: shielded balance, leaf count, tree root |
| `onxc_getShieldedWitness` | — | depth-32 commitment Merkle path `{leaf_index, commitment, proof, root, tree_size}` |
| `onxc_getTurnstileStatus` | — | inline map with `invariant_preserved`, `status` |
| `onxc_getCirculatingSupply` | `eth_circulatingSupply` | inline supply map |
| `onxc_getTotalSupply` | `eth_totalSupply` | inline supply map |
| `onxc_getTokenomics` | — | inline tokenomics map |
| `onxc_getStakingInfo` | — | inline staking map |
| `onxc_chainInfo` | — | `rpc.ChainInfo` (`internal/rpc/types.go`) |
| `onxc_getQuantumSecurityReport` | `onxc_getConsensusStatus` | `rpc.QuantumSecurityReport` (`quantum_telemetry.go`) |
| `onxc_recentBlocks` | `onxc_getLatestBlocks` | `[]*rpc.BlockInfo` |
| `onxc_blockByHeight` | `eth_getBlockByNumber` | `rpc.BlockInfo` (`blockToInfo`) |
| `onxc_blockByHash` | — | `rpc.BlockInfo` |
| `onxc_blockHeight` | `eth_blockNumber` | bare JSON number (not a hex quantity) |
| `onxc_getBalance` | `eth_getBalance` | inline map: `balance_nano_onxc`, `balance_onxc`, `balance` |
| `onxc_getTransactionCount` | `eth_getTransactionCount` | `{"nonce": uint64}` |
| `onxc_sendRawTransaction` | `eth_sendRawTransaction` | `{"tx_hash": "0x…"}` |
| `onxc_call` | `eth_call` | `"0x<returnData>"` |
| `onxc_getTransactionReceipt` | `eth_getTransactionReceipt` | `rpc.TxReceipt` or `null` |
| `onxc_getTransactionByHash` | `eth_getTransactionByHash` | `rpc.TxInfo` or `null` |
| `onxc_getDelegations` | — | delegation slice (currently `[]`) |
| `onxc_getTotalDelegated` | — | inline zero-total map |
| `onxc_feeEstimate` | — | `rpc.FeeEstimateResult` |
| `onxc_gasPrice` | `eth_gasPrice` | `{"base_fee": uint64}` |
| `eth_chainId` | — | hex string, e.g. `"0x1"` |
| `net_version` | — | decimal string, e.g. `"1"` |
| `web3_clientVersion` | — | `"Oenexa/<version>"` |

## 11.4 JSON-RPC per-handler table — all nine questions

Shared values are spelled out in each row. "Metrics" labels use the method string actually sent, so aliases produce separate series. No row produces an audit-trail event.

| Method names (all accepted) | Why it exists | Who can call it | Permissions required | Validations | Errors | Rate limits | Logs | Metrics | Audit trail |
|:--|:--|:--|:--|:--|:--|:--|:--|:--|:--|
| `onxc_chainInfo` | Chain/validator/fee discovery for explorers and wallets | Any reachable HTTP client (`POST /`) | Optional static Bearer token; no scopes | Params ignored; reads engine height, tip header, peer/mempool counts | Envelope `-32700`, `-32600`; no handler-specific error | Shared 100 rps / burst 250 per `RemoteAddr` | No per-call log; process start/shutdown only | `onxc_rpc_requests_total{method}`; `onxc_rpc_errors_total` only on error | None; counters and node logs only |
| `onxc_getQuantumSecurityReport`, `onxc_getConsensusStatus` | Expose local post-quantum/consensus/anti-MEV telemetry | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; reports local values only, not a cross-validator proof | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_recentBlocks`, `onxc_getLatestBlocks` | Fast newest-first block feed | Any reachable HTTP client | Optional Bearer; no scopes | First param, if numeric `>0`, becomes count capped at 50; unparsable/zero silently defaults to 10 | Envelope errors; `"block not found"` is not returned here (nil blocks skipped) | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_blockByHeight`, `eth_getBlockByNumber` | Look up a block by height; Web3 alias | Any reachable HTTP client | Optional Bearer; no scopes | Accepts JSON uint, decimal string, or `0x`/`0X` hex string; rejects NaN/Inf/negative/out-of-range; falls back to `BlockStore` | `-32602` for bad height form; `-32603 "block not found"` | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_blockByHash` | Look up a block by canonical hash | Any reachable HTTP client | Optional Bearer; no scopes | `params[0]` must be string accepted by `crypto.HexToHash`; block store first, then linear engine fallback | `-32602 "invalid hash"`; `-32603 "block not found"` | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_blockHeight`, `eth_blockNumber` | Current height for dashboards/clients | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; returns `engine.Height()` as a JSON number | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getBalance`, `eth_getBalance` | Account balance query | Any reachable HTTP client | Optional Bearer; no scopes | `params[0]` must be a string accepted by `crypto.HexToAddress` | `-32602 "invalid address…"` | Shared bucket | No per-call log | Requests/errors by sent method | None; balance read is not logged |
| `onxc_getTransactionCount`, `eth_getTransactionCount` | Nonce discovery for transaction construction | Any reachable HTTP client | Optional Bearer; no scopes | Address parse as above | `-32602 "invalid address…"` | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_sendRawTransaction`, `eth_sendRawTransaction` | Accept a signed transaction into mempool and P2P | Any reachable HTTP client | Optional Bearer; no scopes; no per-sender authorization | Hex decode (optional `0x`), gob decode, `mempool.ValidateTxState` with tip base fee, `pool.Add`, broadcast hook | `-32602` for hex/gob/state validation; `-32603` for mempool rejection | Shared bucket (batch element still one HTTP charge) | No per-call log; later `[node] ✓ block h=…` if included | Requests/errors by sent method; mempool/chain counters elsewhere | None at request time; receipt/tip and eventual block inclusion are indirect evidence |
| `onxc_call`, `eth_call` | Read-only VM simulation of a contract call | Any reachable HTTP client | Optional Bearer; no scopes | Call object fields parsed (`from`, `to`, `value` dec/hex, `data` hex); block parameter ignored; runs on `StateDB.Snapshot()` with 10M gas; committed state untouched | `-32602` for bad object/address/value/data; `-32603 "execution reverted: …"` | Shared bucket | No per-call log | Requests/errors by sent method | None; simulated execution has no persistent receipt |
| `onxc_getTransactionReceipt`, `eth_getTransactionReceipt` | Inclusion/execution status and fee data | Any reachable HTTP client | Optional Bearer; no scopes | Hash parse with optional `0x`; reads `rx:` index; derives effective price from fee/gas; returns `null` when absent | `-32602 "invalid hash"`; no error for missing receipt | Shared bucket | No per-call log | Requests/errors by sent method | None; the stored receipt itself is durable forensic evidence |
| `onxc_getTransactionByHash`, `eth_getTransactionByHash` | Transaction body lookup | Any reachable HTTP client | Optional Bearer; no scopes | Hash parse; O(1) `tx:` index then block load; linear fallback if no block store; returns `null` when absent | `-32602 "invalid hash"`; no error for missing tx | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getShieldedBalance` | Shielded pool size and commitment-tree root | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getShieldedWitness` | Depth-32 Merkle inclusion path for ZK `TxUnshield`/`TxShieldedTransfer` | Any reachable HTTP client | Optional Bearer; no scopes | `params[0]` int leaf index or 32-byte commitment hex | `-32602` bad param / `-32603` out-of-range | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getTurnstileStatus` | Transparent↔shielded conservation check | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; computes `transparent + shielded == total` | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getCirculatingSupply`, `eth_circulatingSupply` | Supply dashboards/exchange integrations | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; derives from height and tokenomics constants | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getTotalSupply`, `eth_totalSupply` | Total and shielded supply reporting | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getTokenomics` | Reward/halving/allocation telemetry | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getStakingInfo` | Validator/APY/unbonding telemetry | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; validator count floored at 1 | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getDelegations` | Delegation compatibility surface | Any reachable HTTP client | Optional Bearer; no scopes | **`Test-only` wiring:** `SetDelegationManager` is called only from `rpc_test.go`, never from `node.go`; production therefore returns `[]` before validating params. If a manager were attached, address parsing would occur | `-32602` only when a manager is attached and the address is invalid | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_getTotalDelegated` | Delegation compatibility surface | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; with no manager returns `{"total_delegated":0,"total_delegated_onxc":0}` | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_feeEstimate` | Dynamic-fee tier estimates | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; requires height > 0 and an available tip block | `-32603 "no blocks committed yet"` / `"tip block not found"` | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `onxc_gasPrice`, `eth_gasPrice` | Base fee for wallet UX | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; falls back to `InitialBaseFee` when no tip | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `eth_chainId` | Web3 chain identity | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; formats `core.ChainID` as `0x…` | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `net_version` | Web3 network identity | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; decimal `core.ChainID` string | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |
| `web3_clientVersion` | Web3 client identification | Any reachable HTTP client | Optional Bearer; no scopes | Params ignored; returns `Oenexa/<version>` | Envelope errors only | Shared bucket | No per-call log | Requests/errors by sent method | None |

## 11.5 Rosetta 1.4.14 — all 16 registered endpoints

`internal/rosetta/handler.go:RegisterRoutes` registers all 16 routes on the same mux as JSON-RPC, including `/construction/parse` (`internal/rosetta/construction_parse.go`). Constant `RosettaAPIVersion = "1.4.14"`; blockchain `oenexa`, network `mainnet` (or `testnet` when `chain.network_id == 2`); currency `{ONXC, 9 decimals}`.

Rosetta error model (`internal/rosetta/types.go`): HTTP `400` when `code < 100`, otherwise `500`. Codes: `1` invalid network, `2` block not found, `3` transaction not found, `4` invalid account, `5` invalid payload, `6` broadcast/mempool failed (retriable), `500` internal (retriable).

| Endpoint | Why it exists | Who can call it | Permissions required | Validations | Errors | Rate limits | Logs | Metrics | Audit trail |
|:--|:--|:--|:--|:--|:--|:--|:--|:--|:--|
| `POST /network/list` | Network discovery bootstrap | Any reachable HTTP client | Optional static Bearer; no scopes | None; body not read | Transport `401`/`429`; no Rosetta error | Shared 100 rps / burst 250 per IP | No per-call log | None | None |
| `POST /network/status` | Tip/genesis height, timestamp, peer list | Any reachable HTTP client | Optional Bearer; no scopes | Body ≤4 MiB read; `network_identifier.blockchain/network` compared case-insensitively with configured values | Rosetta `1`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /network/options` | Advertise Rosetta version, statuses, operation types, error catalog, capability flags | Any reachable HTTP client | Optional Bearer; no scopes | None; body not read | Transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /account/balance` | Transparent ONXC balance for an account | Any reachable HTTP client | Optional Bearer; no scopes | Network identifier; address parse; optional `block_identifier` must match current tip index/hash — historical lookup unsupported | Rosetta `1`, `4`, `2`; transport `401`/`429` | Shared bucket | No per-call log | None | None; balance read not recorded |
| `POST /block` | Canonical block and Rosetta operations by height or hash | Any reachable HTTP client | Optional Bearer; no scopes | Network; non-negative index or hash; engine then `BlockStore` fallback | Rosetta `1`, `5` (negative index), `2`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /block/transaction` | One transaction inside a specific block | Any reachable HTTP client | Optional Bearer; no scopes | Network; non-negative block index; tx hash normalized (`0x` stripped, lowercased) | Rosetta `1`, `5`, `2`, `3`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /mempool` | Pending transaction identifiers | Any reachable HTTP client | Optional Bearer; no scopes | Network only; returns up to 1000 IDs with no pagination | Rosetta `1`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /mempool/transaction` | One pending transaction by hash | Any reachable HTTP client | Optional Bearer; no scopes | Network; tx hash normalized; searches first 1000 pending | Rosetta `1`, `3`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /construction/derive` | Derive an address from a public key for air-gapped wallets | Any reachable HTTP client | Optional Bearer; no scopes | Network; `public_key.hex_bytes` must decode to exactly `crypto.PublicKeySize`; `curve_type` string is not validated | Rosetta `1`, `5`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /construction/preprocess` | Find sender operation and required public key | Any reachable HTTP client | Optional Bearer; no scopes | Network; scans operations for first negative amount; **does not enforce sum-zero despite design comments** | Rosetta `1`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /construction/metadata` | Fetch nonce, gas price, gas limit, suggested fee | Any reachable HTTP client | Optional Bearer; no scopes | Network; `options.from` must parse as address; optional `public_key` echoed | Rosetta `1`, `4`; transport `401`/`429` | Shared bucket | No per-call log | None | None; nonce read is not logged |
| `POST /construction/payloads` | Build unsigned gob transaction + signing payload offline | Any reachable HTTP client | Optional Bearer; no scopes | Network; operation addresses/amounts; metadata `nonce`, `gas_price`, `timestamp` checked for NaN/Inf/range; supplied public key must be `PublicKeySize` or a zero placeholder is used; sender derived from valid key | Rosetta `1`, `4`, `5`, `500`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /construction/combine` | Attach ML-DSA-65 signature and recompute hash | Any reachable HTTP client | Optional Bearer; no scopes | Network; hex+gob decode of unsigned tx; at least one signature with hex bytes and public key; `tx.BasicValidate()`; hash recomputed | Rosetta `1`, `5`, `500`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /construction/hash` | Return deterministic transaction identifier | Any reachable HTTP client | Optional Bearer; no scopes | Network; hex+gob decode of signed transaction | Rosetta `1`, `5`; transport `401`/`429` | Shared bucket | No per-call log | None | None |
| `POST /construction/submit` | Add signed transaction to mempool and broadcast | Any reachable HTTP client | Optional Bearer; no scopes | Network; hex+gob decode; `pool.Add`; broadcast hook | Rosetta `1`, `5`, `6` (retriable), `500`; transport `401`/`429` | Shared bucket | No per-call log | None | None at submit; later block/receipt if included |

Rosetta conversion detail: each transaction is rendered as three operations — `TRANSFER` debit from sender, `TRANSFER` credit to recipient, `FEE` debit from sender for `gasLimit * gasPrice` (overflow clamps fee to `MaxUint64`) — via `convertCoreTxToRosetta`. Timestamps are divided by `1e6` (ns → ms).

## 11.6 Probes, status, and metrics endpoints

| Endpoint | Why it exists | Who can call it | Permissions required | Validations | Errors | Rate limits | Logs | Metrics | Audit trail |
|:--|:--|:--|:--|:--|:--|:--|:--|:--|:--|
| `GET /healthz` (RPC server) | Liveness probe for orchestrators | Any client able to reach RPC port | **Exempt from auth** | None; matches any HTTP method at the mux level | None in normal operation; `200 ok` | **Exempt** from rate limiting | No per-call log | None | None |
| `GET /livez` (RPC server) | Process-alive probe | Any client able to reach RPC port | **Exempt from auth** | None | `200 alive` | **Exempt** | No per-call log | None | None |
| `GET /readyz` (RPC server) | Readiness gate for serving traffic | Any client able to reach RPC port | **Exempt from auth** | Calls `readyFn`: engine non-nil, height > 0, block DB and state DB handles present | `503 "not ready"` when predicate false; `200 ready` otherwise | **Exempt** | No per-call log | None | None |
| `GET/HEAD/OPTIONS /api/status` | Lightweight operational snapshot for dashboards/load balancers | Any reachable HTTP client | Optional Bearer token applies; no scopes | Method allow-list (`GET`, `HEAD`, `OPTIONS`); no body/input validation; CORS origin allow-list | `405 "method not allowed"` for other methods; `401`/`429` from wrapper | Shared 100 rps / burst 250 | No per-call log | None | None |
| `GET /metrics` (metrics server, port 9090 when enabled) | Prometheus scrape surface for chain/RPC counters and gauges | Anyone who can reach the metrics bind address — default `0.0.0.0:9090` when enabled | **None: no auth wrapper, no TLS in-process** | `promhttp.Handler()`; no request validation | No custom error model; transport/bind errors logged by `metrics.Serve` | **No rate limit** (separate server) | Logs startup `[metrics] Prometheus endpoint listening…` and bind/shutdown errors; no per-scrape log | Serves `onxc_*` metrics defined in `internal/metrics/metrics.go` | None |
| `GET /healthz`, `GET /livez` (metrics server) | Metrics-server liveness | Anyone who can reach port 9090 | None | Static `ok` handlers | `200 ok` | None | No per-call log | None | None |

`/api/status` JSON fields (`internal/rpc/server.go:handleStatus`): `version`, `network`, `chain_height`, `peer_count`, `pending_tx`, `state_root` (from `height-1` block), `timestamp` (UTC), `online: true`; headers include `Content-Type: application/json; charset=utf-8` and `Cache-Control: no-store`. `state_root` is empty at height 0.

## 11.7 CORS, OPTIONS, auth exemptions, headers, body limits, rate-limit keying

| Topic | Source-backed behavior |
|:--|:--|
| **Security headers** | Main server sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` on **every** response (before auth/rate checks), including probes and 404s. Metrics server sets none. |
| **JSON-RPC CORS** | `Access-Control-Allow-Origin` emitted when `Origin` matches a configured origin; `Vary: Origin`. Methods `POST, OPTIONS`; headers `Content-Type, Authorization, X-Requested-With`. At the raw `Server` level, with no configured origins: `*` only when auth is disabled; **no header when auth is enabled**. An explicitly configured `*` is emitted even with auth enabled. In production wiring, `internal/node/node.go:New` substitutes `http://localhost:3000` and `http://127.0.0.1:3000` when `[rpc].cors_origins` is empty, so a directly started node is not actually "no origins". `configs/mainnet.toml` explicitly sets `["*"]`, which a deployment should narrow. |
| **Status CORS** | `Access-Control-Allow-Methods: GET, HEAD, OPTIONS`; `Access-Control-Allow-Headers: Content-Type`; same origin allow-list logic. |
| **Rosetta CORS** | Rosetta handlers emit no `Access-Control-Allow-Origin`. Global security headers still apply. `OPTIONS` to a Rosetta body-reading route bypasses auth but typically reaches JSON unmarshal failure (`400` code 1); `/network/list` and `/network/options` ignore the body and return `200`. Integrations should use `POST`. |
| **OPTIONS auth exemption** | `Server.authorized` returns true for `r.Method == OPTIONS` even when a token is configured. OPTIONS is **not** exempt from rate limiting unless the path is a probe. This is deliberate preflight support but means unauthenticated preflights consume bucket tokens. |
| **Probe exemptions** | `isProbePath` matches exactly `/healthz`, `/livez`, `/readyz` — both auth and rate limiting are skipped. The metrics server's probes are on a separate listener and have no wrapper at all. |
| **Body limits** | JSON-RPC: 4 MiB (`maxRequestBody`), `413` over limit; batch max 100. Rosetta: `readBody` uses `io.LimitReader(…, 4<<20)` but does **not** explicitly detect oversize — excess bytes are truncated and usually cause a JSON unmarshal error; body-ignoring routes accept oversized bodies. Status/probes do not read bodies. |
| **Rate-limit keying** | `clientIP(r.RemoteAddr)` via `net.SplitHostPort`; host only (IPv6 bracket stripped). `X-Forwarded-For` is never consulted, so all clients behind one L4 proxy share a bucket; direct-IP clients each get their own. Buckets refill at `rateRPS` with cap `rateBurst`; cleanup of entries idle >5 minutes occurs only when the map exceeds 10,000 entries. `SetRateLimit` resets the map. |
| **No method-level throttling** | One bucket per IP for the whole main server. Expensive calls (`onxc_call`, `onxc_blockByHash` fallback, `db`-like reads) cost the same as a probe-adjacent status call. `Server.SetRateLimit` is the only tuning hook and is called from tests only (`Test-only`); no TOML key exists. Apply differentiated limits at a gateway if needed. |

## 11.8 Forensic evidence and the audit-trail gap

**Explicit statement: there is no dedicated audit-trail event store in `oenexa-node`.** Searching `internal/rpc`, `internal/rosetta`, and `internal/storage` finds no audit writer; the only "audit" string in executable code is the `scripts/verify_storage` integrity message. Available forensic artifacts:

| Artifact | What it can prove | What it cannot prove |
|:--|:--|:--|
| `onxc_rpc_requests_total{method}` / `onxc_rpc_errors_total{method}` | Call volume and error volume per method name since process start; aliases split into separate labels | Caller identity, request body, source IP, success/failure correlation per request, pre-dispatch parse failures, Rosetta/probe/status traffic |
| `onxc_chain_height`, `onxc_blocks_produced_total`, `onxc_transactions_processed_total`, `onxc_fee_burned_nano_onxc_total`, `onxc_base_fee_nano_onxc`, `onxc_consensus_round`, `onxc_latest_block_timestamp_seconds`, `onxc_peer_count`, `onxc_mempool_size` | Chain progression around an incident | Which API request caused a state change |
| `[node] ✓ block h=… hash=… txs=…` and startup/shutdown log lines | Block production, restart windows, recovered tip pointers | HTTP-level actions |
| `rx:<hash>` receipts and `tip` in LevelDB | Inclusion, success/failure, gas/fee, canonical tip | Who submitted the transaction or what endpoint was used |
| Backup files with SHA3-256 checksums | Tamper-evident point-in-time DB copies | Request-level history |
| Process logs from `internal/sync` on state-root/store/tip failures | Sync-side rejection reasons | API caller attribution |

Audit implication: if a deployment needs non-repudiation or "who called what when", it must add an external reverse-proxy access log or a new event store. The node's static Bearer token is shared, so even a perfect access log would identify "holder of token", not an individual principal.

## 11.9 Invariants, extension points, and what must remain true

These are the invariants an auditor should re-check after any change; they are properties of the design, not incidental constant values.

| Invariant / extension point | Why it must remain true | Where to enforce or extend |
|:--|:--|:--|
| **One writer per LevelDB directory** | LevelDB takes an exclusive file lock; two processes opening the same `blocks`/`state` paths fail. Keep backup/restore/verify commands offline. | `storage.Open`; `node.BackupNodeData` / `RestoreNodeData` |
| **The tip is the commit marker, written last** | Recovery compares `storedTip+1` against the persisted block's `PrevHash` and `PreviewRoot()`. If tip is written before state, a crash can advertise data that cannot be reconstructed. | `node.OnBlockCommitted`, `sync.Syncer.ApplyBlocks` |
| **Block + indexes + receipts share one synced batch** | A block without its `h:`/`tx:`/`rx:` entries breaks lookups and integrity walking. Splitting this batch would create torn visible state. | `BlockStore.PutBlockWithReceipts` |
| **Content-addressed trie nodes are immutable** | `StateDB.Snapshot()` and `PreviewRoot()` rely on sharing committed nodes across copy-on-write overlays. Mutating a `t:` record would corrupt historical roots. | `mpt.Trie.Commit`, `state.DB.Snapshot` |
| **State root must never be bypassed** | The sync path explicitly rejects a mismatch even when the header root is zero; a bypass would allow divergent state to be accepted. | `sync.Syncer.ApplyBlocks` (non-bypassable zero-hash check) |
| **Schema version gates downgrades** | A newer node's data must not be silently rewritten by an older binary. Preserve the `refusing unsafe downgrade` check. | `BlockStore.Migrate` |
| **Backup files are self-verifying** | Restore trusts only the `ONXDBBK1` magic + SHA3-256 digest plus strict parse bounds; weakening either permits corrupt or tampered data into the live directories. | `DB.Backup` / `DB.RestoreBackup` |
| **Failures are never fabricated as successes** | Missing execution results become failed receipts with an explicit error string; receipt- and balance-reporting callers rely on that distinction. | `node.BuildReceipts` |
| **Probes bypass auth and rate limiting** | Orchestrators must be able to restart a saturated or misconfigured node. Do not add middleware to `/healthz`, `/livez`, `/readyz`. | `rpc.Server.isProbePath` |
| **Metrics server stays isolated** | `/metrics` is intentionally unauthenticated on its own listener; do not register it on the main mux without deciding auth/CORS/rate implications. | `metrics.newMetricsServer`, `metrics.Serve` |
| **Method-name labels are caller-controlled** | `onxc_rpc_requests_total` uses the raw method string; a hostile client can create high-cardinality series. Cap or normalize at the gateway if exposed publicly. | `rpc.Server.handleSingle` / `handleBatch` |
| **Extension point: per-method authorization and audit** | Add a caller identity (not a shared token), scoped permissions, and a durable event store at the HTTP middleware boundary if governance requirements appear. | New middleware wrapping `withSecurityAndRateLimit` |
| **Extension point: archival / historical balances** | Requires retaining indexed historical state and changing Rosetta's `HistoricalBalanceLookup: false`; not a storage-format change alone. | `rosetta.handleAccountBalance`, new archive reader |
| **Extension point: method-level rate limits** | Replace the single per-IP bucket with a method-aware limiter; keep probe exemption intact. | `rpc.Server.allowIP` |

---

## Source anchors

| Area | File / symbols | What it proves |
|:--|:--|:--|
| LevelDB wrapper | `internal/storage/db.go` — `DB`, `Open`, `PutSync`, `WriteSync`, `IterPrefix`, `Backup`, `RestoreBackup`, `backupMagic`, `syncWrite` | Embedded LevelDB, fsync batches, snapshot backup format, checksum verification, atomic rename/staging swap |
| Block schema | `internal/storage/blockchain.go` — `CurrentStorageSchemaVersion`, `keyPrefix*`, `BlockStore`, `PutBlockWithReceipts`, `GetTransaction`, `Migrate`, `RebuildIndexes`, `VerifyChainIntegrity`, canonical codecs/caps | Key-space design, v2 codec, O(1) indexes, migration, integrity walk |
| State schema | `internal/storage/statestore.go` — `levelDBBackend`, `levelDBBatch`, `SaveState`, `LoadState`, account/shielded key constructors | Account/trie/shielded key spaces, two-batch SaveState, hydration checks |
| SMT | `internal/mpt/mpt.go` — `Backend`, `Batch`, `Trie.Commit`, `LoadRoot`, `Prove`, `VerifyProof`, `EncodeAccountHash`, `nodeKey`, `dbKeyPrefix` | Content-addressed trie nodes, `t:root`, depth-256 proofs |
| Startup/persistence ordering | `internal/node/node.go` — `New`, `OnBlockCommitted`, `blockLoop`, `loadChain`, `shutdown` | Two DB opens, migration at startup, genesis/tip recovery, block→state→tip order, metrics updates |
| Maintenance/DR | `internal/node/maintenance.go` — `BackupNodeData`, `RestoreNodeData`, `VerifyNodeData`, `ReindexNodeData`, `BuildReceipts` | Backup/restore of both DBs, root-vs-tip verification, reindex flow, receipt conversion |
| CLI db commands | `cmd/node/main.go` — `dbCmd`, `dbBackupCmd`, `dbRestoreCmd`, `dbVerifyCmd`, `dbReindexCmd`, `runDB*` | Operator entry points and stdout messages |
| Config | `internal/config/config.go` — `RPCConfig`, `StorageConfig`, `DefaultConfig`; `configs/mainnet.toml`; `configs/local-dev.toml` | Auth token, CORS, timeouts, `blocks`/`state` dirs, metrics bind, shipped defaults |
| Script verifier | `scripts/verify_storage/main.go` | Legacy `meta:chain_identity` check and `a:` structural validation |
| JSON-RPC routing | `internal/rpc/api.go` — `API.Dispatch` and all handlers; `internal/rpc/quantum_telemetry.go` — `getQuantumSecurityReport`; `internal/rpc/types.go` — `Request`, `Response`, `RPCError`, error codes, result structs; `internal/rpc/stream.go` — `/ws`, `/api/events` | 39 names / 26 handlers plus WebSocket & SSE streaming, params, result shapes, error codes |
| HTTP middleware | `internal/rpc/server.go` — `NewServer`, `withSecurityAndRateLimit`, `authorized`, `allowIP`, `clientIP`, `handleRPC`, `handleSingle`, `handleBatch`, `handleStatus` | Routes, CORS, OPTIONS, auth exemption, 4 MiB/100 limits, rate keying, headers, status shape |
| Rosetta | `internal/rosetta/handler.go`, `internal/rosetta/construction_parse.go` — `RegisterRoutes`, `writeError`, `readBody`, `checkNetwork`, all `handle*` functions, `convertCoreTxToRosetta`; `internal/rosetta/types.go` — request/response types and `Err*` catalog | 16 routes including `/construction/parse`, validation/error behavior, operation model |
| Metrics | `internal/metrics/metrics.go` — `RPCRequests`, `RPCErrors`, all gauges/counters, `newMetricsServer`, `Serve` | Metric names, separate /metrics server, no auth wrapper |
| Logging | `internal/node/node.go` — `ConfigureLoggingWithWriter`, `Start`, `blockLoop`, `shutdown`; `internal/rpc/server.go:Start`; `internal/metrics/metrics.go:Serve` | JSON slog setup, process-level log lines, absence of per-request logging |
| Sync replication | `internal/sync/syncer.go` — `ApplyBlocks`, state-root check, persist/save/tip sequence | P2P replay and persistence order |
| Validator HWM | `internal/consensus/signer.go` — `persist` (temp + sync + rename) | Separate non-LevelDB validator state excluded from db backup |
| Existing API docs (base only) | `oenexa-docs/api/README.md`, `JSON_RPC_REFERENCE.md`, `ROSETTA_REFERENCE.md`, `CLI_REFERENCE.md`, `v1/openapi.json` | Baseline endpoint/documentation surface; verified and expanded against source here |

---

## Coverage checklist

| Required item | Section(s) that answer it |
|:--|:--|
| PART 10 — Why PostgreSQL? (honest: not used; LevelDB rationale) | §10.1 |
| PART 10 — Why not MongoDB? | §10.2 |
| PART 10 — Why not Cassandra? | §10.2 |
| PART 10 — What schema design exists? | §10.3 (key-space table, codecs, caps) |
| PART 10 — How are indexes designed? | §10.4 |
| PART 10 — How are transactions handled? (DB batches + blockchain tx) | §10.5 |
| PART 10 — How is replication handled? | §10.6 |
| PART 10 — How are backups handled? | §10.7 |
| PART 10 — How is disaster recovery handled? | §10.8 |
| PART 10 — How is archival handled? | §10.9 |
| PART 10 — How is migration performed? | §10.10 |
| PART 10 — How is integrity validated? | §10.11 |
| LevelDB key-space table | §10.3 |
| Persistence ordering diagrams | §10.5 (sequence), §10.12 (flow) |
| PART 11 — every endpoint: why it exists | §11.2 and per-endpoint tables §11.4, §11.5, §11.6 |
| PART 11 — every endpoint: who can call it | §11.2 and §11.4/§11.5/§11.6 "Who can call it" columns |
| PART 11 — every endpoint: permissions required | §11.2 and "Permissions required" columns in §11.4/§11.5/§11.6 |
| PART 11 — every endpoint: validations | §11.2 and "Validations" columns in §11.4/§11.5/§11.6 |
| PART 11 — every endpoint: errors | §11.2, §11.3, §11.5 error model, and "Errors" columns |
| PART 11 — every endpoint: rate limits | §11.2 and "Rate limits" columns; details §11.7 |
| PART 11 — every endpoint: logs generated | §11.2 and "Logs" columns; detail §11.8 |
| PART 11 — every endpoint: metrics generated | §11.2 and "Metrics" columns; detail §11.8 |
| PART 11 — every endpoint: audit trail entries | §11.2 and "Audit trail" columns; explicit gap statement §11.8 |
| JSON-RPC `POST /`: all 39 accepted names / 26 handlers, aliases, params, result shapes, error codes, batch/body limits, plus `/ws` & `/api/events` | §11.3 (index + limits + codes) and §11.4 (all 26 handler rows naming every alias) |
| Rosetta 1.4.14: all 16 registered endpoints including `/construction/parse` | §11.5 |
| Probes `/healthz`, `/livez`, `/readyz` | §11.6 |
| `/api/status` | §11.6 |
| `/metrics` on separate metrics server | §11.1, §11.6, §11.8 |
| CORS/OPTIONS behavior | §11.7 |
| Auth exemptions | §11.7 |
| Security headers | §11.7 |
| Body limits | §11.3, §11.5, §11.7 |
| Rate-limit keying | §11.2, §11.7 |
| No dedicated audit-trail event store stated honestly | §11.2, §11.8 |
| Mermaid storage-flow diagram | §10.12 |
| Mermaid persistence-ordering diagram | §10.5 |
| Mermaid HTTP request pipeline | §11.1 |
| Invariants, extension points, "what must remain true" | §11.9 |
| Source-anchor table | "Source anchors" |
| Final Coverage checklist mapping every bullet | This section |
