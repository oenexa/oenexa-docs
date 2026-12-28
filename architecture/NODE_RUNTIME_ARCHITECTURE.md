# oenexa-node Runtime Architecture

This is the authoritative architecture description for the current
`oenexa-node` implementation. It replaces the generic REST/gRPC/CloudEvents /
Vault boilerplate in older repository templates.

Source of truth: the Go code in
[`oenexa-node`](https://github.com/oenexa/oenexa-node), especially
`cmd/node`, `internal/config`, `internal/node`, `internal/consensus`,
`internal/state`, `internal/storage`, `internal/p2p`, `internal/sync`,
`internal/rpc`, `internal/rosetta`, `internal/metrics`, and `internal/upgrade`.

## 1. System context

```mermaid
flowchart LR
    Wallet["Wallet / CLI"] -->|JSON-RPC| RPC["RPC + Rosetta"]
    Exchange["Exchange / Custody"] -->|Rosetta 1.4.14| RPC
    Explorer["Explorer / Operator"] -->|status + metrics| RPC
    RPC --> Engine["Consensus Engine"]
    RPC --> Pool["Mempool"]
    RPC --> State["StateDB / VM"]
    P2P["libp2p Host"] <-->|txs, blocks, votes, sync| Engine
    P2P <--> Pool
    Sync["Syncer"] <--> P2P
    Sync --> Storage["LevelDB BlockStore"]
    Engine --> State
    State --> MPT["256-bit Sparse Merkle Trie"]
    State --> Storage
    Engine --> Storage
    Upgrade["Upgrade Manager + Scheduler"] <--> Engine
    Metrics["Prometheus"] --> RPC
```

External surfaces:

| Surface | Default | Purpose |
|:--|:--|:--|
| JSON-RPC 2.0 `POST /` | `127.0.0.1:8545` | Native `onxc_*` and Web3-compatible methods |
| Rosetta 1.4.14 | same server | Exchange and custody integration |
| Probes/status | same server | `/healthz`, `/livez`, `/readyz`, `/api/status` |
| Prometheus | `127.0.0.1:9090` in `configs/mainnet.toml`, disabled by default | `onxc_*` metrics (bounded RPC method labels; 7 alert rules) |
| libp2p | `0.0.0.0:8765` | GossipSub, hybrid PQC handshake, and verified `CommitVotes` sync streams |

The hardened `configs/mainnet.toml` keeps RPC (`127.0.0.1:8545`) and metrics
(`127.0.0.1:9090`) on loopback with `cors_origins = []`, `bootstrap_peers = []`
(validated by `oenexa-node config validate`), and `[zk] enabled = false`; see
[`../api/README.md`](../api/README.md) and
[`../operations/NODE_OPERATIONS_GUIDE.md`](../operations/NODE_OPERATIONS_GUIDE.md).

## 2. Startup and lifecycle

Configuration precedence is **built-in defaults → TOML file → CLI flags**.
`--testnet` is applied only when `--config` is absent.

```mermaid
flowchart TD
    A["cmd/node main"] --> B["Load config defaults / TOML / flags"]
    B --> C["Configure slog logging"]
    C --> D["Resolve password: --password or ONXC_PASSWORD"]
    D --> E["node.New"]
    E --> F["Wallet / keystore"]
    F --> G["Open LevelDB stores + migration"]
    G --> H["Genesis or recover uncommitted tip"]
    H --> I["Mempool + OenexaVM"]
    I --> J["Validator set + signer/HWM + consensus engine"]
    J --> K["libp2p host + syncer"]
    K --> L["RPC/Rosetta server + optional metrics"]
    L --> M["Start(ctx): block, upgrade, sync, P2P goroutines"]
    M --> N["SIGINT/SIGTERM -> graceful shutdown"]
```

`node.New` constructs subsystems in dependency order: wallet, LevelDB
stores/migration, genesis or tip recovery, mempool, VM, validator set/signer/
consensus, P2P, syncer, and finally RPC. `Start` blocks until its context is
cancelled.

Genesis writes block → state → tip. On restart, the node can recover an
uncommitted tip when the next block parent hash and `PreviewRoot` match.

Shutdown is idempotent:

1. cancel the 5-second shutdown context;
2. shut down RPC;
3. close P2P;
4. wait up to five seconds for tracked goroutines;
5. close the VM;
6. close both LevelDB stores.

## 3. Package responsibilities

| Package | Responsibility | Important implementation details |
|:--|:--|:--|
| `internal/core` | Blocks, transactions, `ONXTX01` codec, fees, tokenomics | Go-native types; `ONXTX01` canonical binary codec + gob fallback; `NewMainnetGenesisConfig` (`5M/3M/2M`); exact `99,999,999.969 ONXC` supply invariants |
| `internal/crypto` | Keys, addresses, hashing | ML-DSA-65, ML-KEM-768, SHA3-256, AES-256-GCM helpers |
| `internal/keystore` | Encrypted key storage | Argon2id 64 MiB/t=3/p=4 plus AES-256-GCM; atomic file writes |
| `internal/config` | Defaults, TOML parsing, `Validate()` | Rejects bare `host:port` bootstrap placeholders via `config validate`; empty `release_url` disables upgrade polling |
| `internal/mempool` | Pending transaction queue | 100k cap, 64 MiB payload cap, 10k/sender, strict higher-fee eviction, state-aware `PendingForBlock` |
| `internal/mpt` | Authenticated state tree | 256 levels, `"t:"` prefix, batch backend |
| `internal/state` | StateDB and transitions | Dirty write-ahead layer over MPT; snapshot rollback; sequential/parallel processors |
| `internal/shielded` + `internal/zk` | Notes, nullifiers, Turnstile & BN254 Groth16 + MPC gate | Production shielded execution requires `[zk] enabled = true` + valid keys + `require_audit_manifest` ML-DSA-65 attestation; disabled (fail-closed) by default |
| `internal/vm` | WASM contracts | wazero v1.12.0, 16 MiB memory, 512 KiB bytecode, 5s watchdog, deterministic gas metering |
| `internal/consensus` | BFT engine | 2s blocks, 4s round timeout, `OENEXA_VOTE_V1 \|\| ChainID` vote domain separation, polka re-proposal liveness, `>2/3` `CommitVotes` quorum certs, `EnsureHWMFloor`, equivocation evidence, 10% slash |
| `internal/storage` | LevelDB persistence | Schema v2; block, height, tx index, address index `atx:`, receipts, streaming backup/restore pre-verification, `archive`/`pruned` restart safety |
| `internal/p2p` | libp2p host, DHT & gossip | Five topics, mDNS, optional Kademlia DHT (`/oenexa/dht/1.0.0`), PEX, peer firewall (`BlockPeer`), banned-peer/subnet gater |
| `internal/sync` | Catch-up | Polls every 5s in 64-block batches plus verified state snapshot fast-sync (`/oenexa/snapshot/1.0.0`), enforcing `>2/3` `CommitVotes` certs |
| `internal/rpc` | JSON-RPC 2.0, SSE & WebSocket | 4 MiB body cap, 100-entry batches, `42` method names / `29` handlers, `*_nano_str` BigInt fields, explicit `null` semantics, `/ws` + `/api/events` (`16`/IP cap), `auth_token` + `admin_token` coexistence |
| `internal/rosetta` | Rosetta 1.4.14 | Data and Construction APIs across all 16 endpoints (`conformance_v14_test.go`, real peer IDs, `sync_status`, HTTP `500` domain errors) |
| `pkg/sdk` + `sdk/typescript` | Public Go & TypeScript SDKs | `github.com/oenexa/oenexa/pkg/sdk` (`v0.1.0`) & `@oenexa/onx-sdk` locked via shared `sdk/test-vectors/tx-vectors.json` |
| `internal/metrics` | Prometheus | Separate HTTP server; `onxc_*` metrics with bounded RPC method labels & 7 alert rules |
| `internal/upgrade` | Release polling and scheduler | SHA3-256 checksum, optional ML-DSA-65 signature, on-chain timelock |

## 4. Consensus and block production

### Validator identity and anti-slashing

- Validator public keys are size-checked and converted to addresses before the
  validator set is built.
- The validator set rejects empty, nil, duplicate, and overflowing inputs.
- A persistent signer uses `validator_hwm.json` to enforce a high-water mark and
  prevent signing conflicting heights/rounds after restart.

### Proposer selection and rounds

Proposer for a height/round is:

```text
(validators[(height + round) % len(validators)])
```

The round component is important: retries do not reuse the same proposer when
rounds advance.

### Block build

`buildBlockWithResults`:

1. selects transactions with `mempool.PendingForBlock`;
2. creates a state snapshot;
3. executes transactions one by one, rolling back the snapshot on failure;
4. applies base fee and priority tip accounting;
5. attaches validator reward and equivocation evidence;
6. computes `PreviewRoot`;
7. signs the header.

### BFT flow

```mermaid
stateDiagram-v2
    [*] --> Propose
    Propose --> Prevote: valid proposal
    Prevote --> Precommit: >2/3 prevotes
    Precommit --> Commit: >2/3 precommits
    Propose --> RoundAdvance: timeout or invalid proposal
    Prevote --> RoundAdvance: insufficient quorum
    Precommit --> RoundAdvance: insufficient quorum
    RoundAdvance --> Propose: next round
    Commit --> [*]
```

Proposal validation replays the block deterministically before voting.
Equivocation evidence is recorded and applied as a deterministic 10% balance
slash plus voting-power slash.

### Commit persistence

Commit writes are intentionally separate:

1. block + receipts → one fsynced LevelDB batch;
2. account/trie state → one fsynced batch;
3. tip → separate fsynced record.

Then the mempool is purged/pruned, the chain in-memory window is appended, the
commit channel is signaled, and the upgrade height hook runs.

## 5. State, storage, and VM

### StateDB

StateDB is a dirty write-ahead layer over a 256-bit sparse Merkle trie:

- reads consult the dirty layer before the trie;
- writes accumulate in the dirty layer;
- `Snapshot` supports speculative execution and rollback;
- shielded state is mixed into roots when a verifier is attached;
- `MarkCommitted` resets the dirty layer after successful persistence.

### Transaction execution

Execution enforces:

- intrinsic gas;
- overflow-safe fee arithmetic;
- sender nonce;
- balance for amount plus gas;
- base-fee burn and priority-tip payout;
- snapshot rollback for deployment/call failures.

Shielded operations fail closed when no shielded verifier is configured. This is
a deliberate safety property, but it also means production nodes without that
verifier cannot execute shield/unshield/shielded-transfer transactions.

### VM

The OenexaVM uses wazero with deterministic gas instrumentation and an
`env.onxc_*` host ABI. Limits are 16 MiB memory, 512 KiB bytecode, and a 5-second
watchdog. `onxc_call` executes on a state snapshot with a 10,000,000 gas cap, so
read-only calls cannot mutate committed state.

### Storage schema

Schema v2 keys cover blocks by hash, blocks by height, transaction index, and
receipts. State keys are separate and written through a state batch. The node
persists receipts generated from real `TxResult`s; missing execution results
produce failed receipts rather than fabricated successes.

## 6. P2P and sync

```mermaid
flowchart LR
    Host["libp2p Host"] --> Gossip["GossipSub"]
    Host --> Streams["Sync/PEX Streams"]
    Gossip --> Tx["/oenexa/tx"]
    Gossip --> Block["/oenexa/block"]
    Gossip --> Vote["/oenexa/vote"]
    Gossip --> SyncReq["/oenexa/syncreq"]
    Gossip --> SyncRes["/oenexa/syncres"]
    Streams --> Syncer["Syncer"]
    Syncer --> Store["BlockStore"]
    Gossip --> Engine["Consensus Engine"]
    Engine --> Store
```

- libp2p identity derives from the validator private key.
- Connection manager targets 50 peers with a hard ceiling of 200.
- PEX stops actively seeking peers at 20.
- Five GossipSub topics carry transactions, blocks, votes, and sync messages.
- Peer reputation tracks behavior over short windows and feeds bans.
- `ErrBlockDeferred` allows future blocks to be retried rather than marked seen
  or triggering a peer penalty prematurely. Hash de-duplication happens only
  after validation.
- The syncer polls every five seconds and fetches up to 64 blocks per batch.
  Applying a batch checks signatures, state root, storage writes, and mempool
  effects.

Known integration gaps:

- `p2p.external_addr` and `p2p.max_peers` exist in config but are not passed
  into `p2p.NewNode`; the connection manager values are currently hard-coded.
- Shipped mainnet bootstrap entries use `host:port` strings, while libp2p
  expects full multiaddrs such as `/ip4/<host>/tcp/8765/p2p/<PeerID>`.
- Upgrade proposals are supported by `Manager.AddProposal`, but no production
  P2P/RPC ingress currently calls it.

## 7. Upgrade subsystem

```mermaid
flowchart LR
    GH["GitHub Releases"] --> Poll["Manager Poll"]
    Poll --> Verify["SHA3-256 + optional signature"]
    Verify --> Apply["Atomic binary swap + re-exec"]
    Chain["On-chain Proposal/Votes"] --> Scheduler["Scheduler"]
    Scheduler --> Quorum["Version + Height Quorum"]
    Quorum --> Timelock["MinActivationDelay"]
    Timelock --> Ready["OnUpgradeReady"]
    Ready --> Apply
```

The scheduler keys votes by both version and activation height, rejects
conflicting votes, honors vetoes, and requires greater than two-thirds quorum.
`minActivationDelay` defaults to 86,400 blocks, approximately 48 hours at a
2-second block time. The manager applies only a published release whose version
matches the approved proposal.

Release verification requires a `.sha3sum` asset; failure to fetch or parse it
fails closed. Downloads are capped at 256 MiB and 10 minutes. A detached
ML-DSA-65 signature is checked when `trusted_release_pubkeys` contains the
signer. The applier renames the current executable to `.old`, installs the new
binary, and re-execs where supported.

Operational detail is in [`../operations/UPGRADES.md`](../operations/UPGRADES.md).

## 8. External API layer

RPC and Rosetta share the main HTTP server. The server installs security
headers, optional Bearer auth, per-IP token bucket limiting, and probe
exemptions.

```mermaid
flowchart TD
    Req["HTTP Request"] --> Probe{"Probe path?"}
    Probe -->|yes| Handler["Route handler"]
    Probe -->|no| Auth{"Bearer token OK?"}
    Auth -->|no| U["401"]
    Auth -->|yes| Limit{"Rate bucket OK?"}
    Limit -->|no| R["429"]
    Limit -->|yes| Handler
    Handler --> RPC["JSON-RPC POST /"]
    Handler --> Rosetta["Rosetta routes"]
    Handler --> Status["/api/status"]
```

JSON-RPC dispatch covers 39 native `onxc_*` methods and Web3 aliases across 26 handlers (including `onxc_getShieldedWitness`), alongside RFC 6455 `/ws` and SSE `/api/events` streams. Rosetta registration covers all 16 Data/Construction endpoints including `/construction/parse`.

Complete API details are in [`../api/README.md`](../api/README.md).

## 9. Observability

- Structured `slog` JSON logs go to stderr at the configured level; some
  lifecycle messages still use prefixed standard-library logging.
- `/healthz`, `/livez`, and `/readyz` are exempt from auth and rate limiting.
- `/readyz` requires engine height greater than zero and both databases open.
- `/api/status` is a convenience summary; `online:true` means the endpoint
  responded, not that the node is synced.
- Metrics are disabled by default and served by a separate HTTP server with no
  auth/rate-limit wrapper.

See [`../operations/OBSERVABILITY.md`](../operations/OBSERVABILITY.md).

## 10. Architectural constraints and open gaps

The following are current implementation facts, not historical intentions:

1. **Production `[zk]` default remains fail-closed pending external human gate.** Automated `internal/zk` R1CS audit probes, 2-party Groth16 `mpcsetup` tooling (`oenexa-node zk mpc`), and ML-DSA-65 `ceremony_manifest.json` verification (`require_audit_manifest = true`) are wired in `internal/node/init_zk.go`, while production defaults keep `[zk] enabled = false` until independent third-party cryptographers sign off on the circuit audit and execute the public MPC ceremony.
2. **Upgrade proposal ingress missing.** The scheduler/manager can process proposals and verify signed `.sig` release binaries (`oenexa-node release sign/verify`), but P2P/RPC governance proposal submission is not wired into the node.
3. **Bootstrap peer defaults.** Shipped `mainnet.toml` placeholders should be replaced with full libp2p multiaddrs (`/ip4/.../tcp/8765/p2p/<PeerID>`) or Kademlia DHT bootnodes before mainnet launch.
4. **Chain identity validation & `ValidateForChain`.** Transaction replay checks validate `ChainID`, while persistent multi-network startup checks remain configuration-driven.
5. **Metrics exposure.** The metrics server has no authentication; bind it to loopback or a private network (`--metrics-addr 127.0.0.1:9090`).

These items should be resolved in code or explicitly accepted by product and
security owners before being presented as production guarantees.

## 11. Source anchors

| Topic | Files |
|:--|:--|
| CLI/config | `cmd/node/main.go`, `internal/config/config.go` |
| Lifecycle | `internal/node/node.go`, `internal/node/maintenance.go` |
| Consensus | `internal/consensus/engine.go`, `validator.go`, `signer.go` |
| State/storage | `internal/state/`, `internal/mpt/`, `internal/storage/`, `internal/shielded/` |
| VM | `internal/vm/vm.go`, `metering.go` |
| P2P/sync | `internal/p2p/`, `internal/sync/` |
| APIs | `internal/rpc/`, `internal/rosetta/`, `internal/metrics/` |
| Upgrades | `internal/upgrade/` |
