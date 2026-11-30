# PART 9 — OENEXA Node Architecture & Catalog

## 1. Scope, authority, and status language

This volume documents the executable `oenexa-node` repository at `C:\workspace\oenexarepo\oenexa-node`. Source code, shipped configuration, build/deployment assets, scripts, CI, and tests in that repository are the authority. Documentation elsewhere is context only and is not treated as proof of runtime behavior.

No in-repo statement that a capability exists is sufficient by itself: the capability is cited only where code evidence exists. Where repository comments or adjacent documentation describe an aspiration that is not wired into the compiled node lifecycle, this volume says so explicitly.

Status labels used throughout:

| Status | Meaning |
|---|---|
| `Implemented` | Code evidence shows the behavior in the current node build. |
| `Partial` | Some code exists, but wiring, configuration, coverage, or an external dependency makes the behavior incomplete. |
| `Test-only` | Exercised by tests or helper programs, but not wired into the production node path. |
| `Not implemented / no code evidence` | No implementation or runtime wiring was found in this repository. |

Source anchors are repository-relative paths and line numbers from the inspected source. They are evidence anchors, not exhaustive citations; repeated behavior may be anchored at its primary definition.

### 1.1 Repository-identifying facts

| Question | Answer | Status | Evidence |
|---|---|---|---|
| Go module | `github.com/oenexa/oenexa` | Implemented | `go.mod:1` |
| Go toolchain directive | `go 1.26.2` | Implemented | `go.mod:3` |
| Primary daemon | `cmd/node/main.go` | Implemented | `cmd/node/main.go:1-32` |
| Node default network name | `OENEXA Mainnet (ONXC)` | Implemented | `internal/config/config.go:62-66` |
| Native unit | 1 ONXC = 1,000,000,000 nano-ONXC | Implemented | `internal/core/types.go:22-28` |
| Native supply cap | 100,000,000 ONXC = 10^17 nano-ONXC | Implemented | `internal/core/types.go:22-28` |
| Node version constant | `1.0.0` | Implemented | `internal/upgrade/manager.go:19-23` |
| Rosetta API version | `1.4.14` | Implemented | `internal/rosetta/types.go:9-38` |
| Upgrade release URL default | `https://api.github.com/repos/oenexa/oenexa-explore/releases/latest` | Implemented | `internal/config/config.go:110-116` |
| Current public interface | JSON-RPC 2.0 over HTTP, Rosetta 1.4.14 over HTTP, probe/status endpoints, optional Prometheus metrics | Implemented | `internal/rpc/server.go:127-147`; `internal/rosetta/service.go:104-140` |
| Current storage | Two LevelDB databases (`blocks`, `state`); no SQL tables | Implemented | `internal/node/node.go:101-110`; `internal/storage/db.go:24-37` |
| Rename evidence | The module remains `oenexa-node`, but the canonical upgrade URL intentionally points to `oenexa/oenexa-explore`; this rename reference is preserved rather than normalized | Implemented | `go.mod:1`; `internal/config/config.go:110-116` |

### 1.2 Explicitly absent technologies

The following were searched for and are **not proven present** in this repository. They must not be inferred from adjacent documentation:

| Claim | Finding | Status | Evidence |
|---|---|---|---|
| PostgreSQL / SQL tables / SQL schema | No SQL driver or SQL schema in this repository; storage is LevelDB key/value | Not implemented / no code evidence | `go.mod:5-20`; `internal/storage/db.go:24-37` |
| MongoDB, Cassandra | No driver or client | Not implemented / no code evidence | `go.mod:5-20` |
| REST or gRPC `/v1` API surface | Current HTTP routes are JSON-RPC, Rosetta, probes, status, and metrics; no `/v1` route registration | Not implemented / no code evidence | `internal/rpc/server.go:127-147`; `internal/rosetta/service.go:104-140` |
| JWT / RFC 9068 authentication | Current optional RPC auth is a static Bearer token compared with `subtle.ConstantTimeCompare`; no JWT parsing or RFC 9068 validation | Not implemented / no code evidence | `internal/rpc/server.go:43-47,288-364` |
| Kafka / CloudEvents | No broker client or CloudEvent type; P2P uses libp2p gossipsub topics | Not implemented / no code evidence | `go.mod:5-20`; `internal/p2p/streams.go:15-33` |
| Vault | No Vault client or secret backend; secrets come from flags/environment and the local encrypted keystore | Not implemented / no code evidence | `cmd/node/main.go:45-64`; `internal/keystore/keystore.go:1-18` |
| ArgoCD | No ArgoCD manifests or API usage; deployment assets are plain Kubernetes manifests and Kustomize overlays | Not implemented / no code evidence | `deploy/k8s/base/kustomization.yaml:1-20`; `deploy/k8s/overlays/prod/kustomization.yaml:1-19` |
| Cosign / signed container verification | No Cosign step in CI; image artifact is built with Docker build-push but no signature verification | Not implemented / no code evidence | `.github/workflows/ci.yml:1-52` |

## 2. Architecture at a glance

### 2.1 Component diagram

```mermaid
flowchart TB
    CLI["cmd/node CLI<br/>start, wallet, db, tx, query, version"]
    AUX["Auxiliary CLIs<br/>healthcheck, multisig, loadtest, oenexa-cli"]
    CFG["internal/config<br/>TOML + defaults + CLI overrides"]
    NODE["internal/node.Node<br/>lifecycle wiring"]
    CONS["internal/consensus<br/>BFT rounds + votes + evidence"]
    SYNC["internal/sync<br/>IBD / catch-up"]
    P2P["internal/p2p<br/>libp2p host, gossipsub, streams, PEX"]
    MEM["internal/mempool<br/>pending transactions"]
    STATE["internal/state<br/>StateDB + transition + blocks"]
    MPT["internal/mpt<br/>256-level Sparse Merkle Trie"]
    VM["internal/vm<br/>wazero WASM host"]
    STOR["internal/storage<br/>LevelDB block/state stores"]
    CRYPTO["internal/crypto + keystore<br/>ML-DSA-65, SHA-3, Argon2id, AES-GCM"]
    RPC["internal/rpc<br/>JSON-RPC 2.0 + HTTP probes"]
    ROS["internal/rosetta<br/>Rosetta 1.4.14 HTTP API"]
    MET["internal/metrics<br/>optional Prometheus endpoint"]
    UPG["internal/upgrade<br/>release check/download/apply"]
    EXTRA["Feature packages<br/>shielded, rollup, oracle, contracts, identity extraction"]

    CLI --> CFG
    CLI --> NODE
    CLI --> RPC
    AUX --> RPC
    CFG --> NODE
    NODE --> CONS
    NODE --> SYNC
    NODE --> P2P
    NODE --> MEM
    NODE --> STATE
    NODE --> RPC
    NODE --> ROS
    NODE --> MET
    NODE --> UPG
    NODE --> STOR
    CONS --> STATE
    CONS --> CRYPTO
    SYNC --> P2P
    SYNC --> STOR
    P2P --> MEM
    P2P --> CONS
    STATE --> MPT
    STATE --> VM
    STATE --> STOR
    MPT --> STOR
    RPC --> STATE
    RPC --> STOR
    RPC --> MEM
    ROS --> STOR
    ROS --> STATE
    EXTRA --> CRYPTO
    EXTRA --> STATE
```

### 2.2 Runtime lifecycle diagram

```mermaid
sequenceDiagram
    participant Operator
    participant CLI as cmd/node
    participant Config
    participant Node as internal/node.Node
    participant Store as LevelDB stores
    participant P2P
    participant Sync
    participant Consensus
    participant RPC
    participant Metrics

    Operator->>CLI: node start [flags]
    CLI->>Config: loadConfig + flag overrides
    Config-->>CLI: Config
    CLI->>Node: New(cfg, signer, ctx)
    Node->>Store: wallet load/create, mkdir, open blocks/state, migrate, genesis/resume
    Node->>Node: mempool, VM, validators, upgrade manager, commit hook
    Node->>P2P: New host, register topics/streams, wire handlers
    Node->>Sync: New syncer
    Node-->>CLI: Node
    CLI->>Node: Start(ctx)
    Node->>Consensus: Run if MinerEnabled
    Node->>P2P: Start + bootstrap connect
    Node->>Sync: Run
    Node->>RPC: Start
    Node->>Metrics: Serve if enabled
    Node->>Node: blockLoop every 2s
    Operator->>CLI: SIGINT / SIGTERM
    CLI->>Node: shutdown with 5s context
    Node->>RPC: Shutdown
    Node->>P2P: Close
    Node->>Node: wg.Wait with 5s timeout
    Node->>VM: Close
    Node->>Store: Close state then blocks
```

## 3. Command-line surface

### 3.1 `cmd/node`

**Purpose:** Build and operate the daemon plus operator tools for wallets, databases, transaction submission, and chain queries. **Status:** `Implemented`. **Evidence:** `cmd/node/main.go:32-64,80-111`.

**Design:** Cobra command tree with persistent flags and an HTTP JSON-RPC client helper. Secrets come from `--password`/`ONXC_PASSWORD` and `--rpc-token`/`ONXC_RPC_TOKEN`; no secret is read from config in the inspected path. **Evidence:** `cmd/node/main.go:45-64,443-466`.

**Inputs:** CLI flags, environment variables, config file, JSON-RPC responses. **Outputs:** daemon process, wallet files, database backups/restores, JSON responses on stdout. **Security:** passwords and RPC tokens on argv are visible to local process observers; the code explicitly accepts this tradeoff. **Scaling:** operator commands are one-shot and not horizontally scaled. **Operational:** the daemon uses signal-aware context cancellation and a 5-second shutdown budget. **Evidence:** `cmd/node/main.go:45-64,80-111,443-466`.

| Command / subcommand | Purpose | Status | Evidence |
|---|---|---|---|
| `start` | Run the full node with config-derived wiring | Implemented | `cmd/node/main.go:66-111` |
| `wallet new` | Generate a new encrypted ML-DSA-65 wallet | Implemented | `cmd/node/main.go:113-142` |
| `wallet show` | Print address/public key from local keystore | Implemented | `cmd/node/main.go:144-168` |
| `wallet shield` | Build and submit a transparent-to-shielded transaction | Partial | `cmd/node/main.go:170-202`; `internal/shielded/pool.go:1-40` |
| `wallet unshield` | Build and submit a shielded-to-transparent transaction | Partial | `cmd/node/main.go:204-236`; `internal/shielded/pool.go:1-40` |
| `wallet export-viewing-key` | Export a shielded viewing key | Implemented | `cmd/node/main.go:238-257` |
| `wallet kem-pubkey` | Derive/print a ML-KEM public key for shielded notes | Implemented | `cmd/node/main.go:259-279` |
| `db backup` | Create a versioned LevelDB backup archive | Implemented | `cmd/node/main.go:281-299`; `internal/node/maintenance.go:22-40` |
| `db restore` | Restore a LevelDB backup into target data directory | Implemented | `cmd/node/main.go:301-325`; `internal/node/maintenance.go:42-65` |
| `db verify` | Verify backup magic, SHA-3 digest, and record counts | Implemented | `cmd/node/main.go:327-349`; `internal/node/maintenance.go:67-88` |
| `db reindex` | Rebuild height/tx/receipt indexes from canonical blocks | Implemented | `cmd/node/main.go:351-363`; `internal/storage/reindex.go:1-35` |
| `tx send` | Submit a hex-encoded gob transaction | Implemented | `cmd/node/main.go:365-410` |
| `query balance` | Query transparent balance by address | Implemented | `cmd/node/main.go:412-448` |
| `query chain` | Query chain metadata | Implemented | `cmd/node/main.go:412-448`; `internal/rpc/dispatch.go:1-120` |
| `query block` | Query block by height/hash | Implemented | `cmd/node/main.go:412-448` |
| `query fee` | Query fee estimate/gas price | Implemented | `cmd/node/main.go:412-448` |
| `query turnstile` | Query shielded turnstile invariant status | Implemented | `cmd/node/main.go:412-448` |
| `version` | Print node version | Implemented | `cmd/node/main.go:450-462` |

**Config loading and precedence:** `loadConfig()` uses an explicit `--config` file when provided; otherwise `--testnet`; otherwise `config.Default()`. `--testnet` is ignored when a config file is supplied. `runStart()` overrides only `Node.DataDir`, `Node.MinerEnabled`, `RPC.ListenAddr`, `P2P.ListenAddr`, `Metrics.Enabled`, and `Metrics.ListenAddr`. **Status:** `Implemented`. **Evidence:** `cmd/node/main.go:58-64,66-111`.

**Persistent flags:** `--config`, `--datadir`, `--keystore`, `--password`, `--rpc`, `--rpc-token`. **`start` flags:** `--miner`, `--rpc-listen`, `--p2p-listen`, `--metrics`, `--metrics-addr`, `--testnet`. **Status:** `Implemented`. **Evidence:** `cmd/node/main.go:45-64`.

**Transaction submission path:** the CLI hex-encodes gob transactions, calls `onxc_getTransactionCount`, `onxc_gasPrice`, and `onxc_sendRawTransaction`. **Status:** `Implemented`. **Evidence:** `cmd/node/main.go:365-410`.

### 3.2 Auxiliary commands and scripts

| Component | Purpose / design | Inputs / outputs | Security / scaling / operations | Status | Evidence |
|---|---|---|---|---|---|
| `cmd/healthcheck` | Minimal JSON-RPC liveness checker | POSTs `{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}`; target from `OENEXA_RPC_URL`, `RPC_URL`, or positional argument | 3s timeout; suitable for container health checks; does not authenticate by default | Implemented | `cmd/healthcheck/main.go:1-80` |
| `cmd/multisig` | Builds WASM multisig contract artifact exposing `init_multisig` / `execute_transfer` | Go program emits WASM; no node runtime wiring observed | Host-hook dependent; fails closed without host exports | Test-only | `cmd/multisig/main.go:1-120`; `internal/contracts/multisig/multisig.go:1-80` |
| `cmd/loadtest` | Synthetic transaction load generator | Flags `-rpc`, `-keystore`, `-duration`, `-workers`; requires `ONXC_PASSWORD`; uses atomic nonce/timestamp state and `onxc_sendRawTransaction` | Password from environment; local process load only; no distributed coordination | Implemented | `cmd/loadtest/main.go:1-220` |
| `cmd/oenexa-cli` | Standalone wallet/node CLI | Subcommands `keygen`, `recover`, `balance`, `transfer`, `info`; supports `--keystore`, `--password`, `--rpc`, `--rpc-token`, `ONXC_PASSWORD`, `ONXC_RPC_TOKEN`, `--backup`/`--phrase`; exact decimal ONXC-to-nano conversion | Warns that raw private keys on argv are exposed | Implemented | `cmd/oenexa-cli/main.go:1-320` |
| `scripts/verify_storage` | Offline storage sanity checker | Checks `meta:chain_identity` and `a:` record lengths | Read-only; useful for corruption triage | Implemented | `scripts/verify_storage/main.go:1-120` |

## 4. Configuration catalog

### 4.1 Config model and loading

**Purpose:** Define all node tunables in typed Go structs and load TOML over defaults. **Design:** `config.Default()` returns the canonical baseline; `config.Load()` decodes a TOML file over that baseline; duration fields use `time.ParseDuration`; explicitly empty `release_url` disables upgrade checks. **Inputs:** TOML file path, config structs. **Outputs:** validated `Config`. **Security:** config files can contain local listen addresses and RPC token configuration; the token is not part of the shipped config structs. **Scaling:** most limits are static process settings. **Operational:** bad duration strings fail loading. **Status:** `Implemented`. **Evidence:** `internal/config/config.go:1-40,60-150`.

### 4.2 Complete option catalog

| Section | Field | Default | Effect | Status | Evidence |
|---|---|---|---|---|---|
| node | `network_id` | `1` | Chain/network identity | Implemented | `internal/config/config.go:62-66` |
| node | `name` | `OENEXA Mainnet (ONXC)` | Human-readable network name | Implemented | `internal/config/config.go:62-66` |
| node | `data_dir` | `~/.onxc` | Base directory for keystore, DBs, backups | Implemented | `internal/config/config.go:62-66` |
| node | `keystore_file` | `keystore.json` | Wallet file name under data dir | Implemented | `internal/config/config.go:62-66` |
| node | `miner_enabled` | `false` | Enables consensus loop and block production | Implemented | `internal/config/config.go:62-66`; `internal/node/node.go:242-249` |
| node | `log_level` | `info` | Log level string | Implemented | `internal/config/config.go:62-66` |
| p2p | `listen_addr` | `0.0.0.0:8765` | libp2p TCP listen address | Implemented | `internal/config/config.go:68-73` |
| p2p | `max_peers` | `25` | Intended peer cap | Partial | `internal/config/config.go:68-73`; `internal/p2p/host.go:1-120` |
| p2p | `bootstrap_peers` | `nil` | Configured peer multiaddrs | Implemented | `internal/config/config.go:68-73` |
| p2p | `external_addr` | unset | Intended advertised address | Partial | `internal/config/config.go:68-73`; `internal/p2p/host.go:1-120` |
| rpc | `enabled` | `true` | Enables HTTP JSON-RPC/Rosetta server | Implemented | `internal/config/config.go:75-82` |
| rpc | `listen_addr` | `127.0.0.1:8545` | HTTP bind address | Implemented | `internal/config/config.go:75-82` |
| rpc | `cors_origins` | `["http://localhost:3000"]` | Reflected CORS allowlist | Implemented | `internal/config/config.go:75-82`; `internal/rpc/server.go:288-364` |
| rpc | `auth_token` | empty | Optional static Bearer token | Implemented | `internal/config/config.go:75-82`; `internal/rpc/server.go:43-47` |
| rpc | `read_timeout` | `30s` | HTTP read timeout | Implemented | `internal/config/config.go:75-82` |
| rpc | `write_timeout` | `30s` | HTTP write timeout | Implemented | `internal/config/config.go:75-82` |
| storage | `blocks_path` | `blocks` | Block LevelDB directory | Implemented | `internal/config/config.go:84-89` |
| storage | `state_path` | `state` | State LevelDB directory | Implemented | `internal/config/config.go:84-89` |
| metrics | `enabled` | `false` | Enables Prometheus endpoint | Implemented | `internal/config/config.go:91-96` |
| metrics | `listen_addr` | `0.0.0.0:9090` | Metrics HTTP bind address | Implemented | `internal/config/config.go:91-96` |
| upgrade | `release_url` | GitHub latest release URL for `oenexa-explore` | Release metadata source | Implemented | `internal/config/config.go:110-116` |
| upgrade | `check_interval` | `1h` | Background upgrade check cadence | Implemented | `internal/config/config.go:110-116` |
| upgrade | `auto_apply` | `false` | Enables automatic binary replacement/re-exec | Implemented | `internal/config/config.go:110-116` |
| upgrade | `min_activation_delay` | `86400` | Minimum delay before activation | Implemented | `internal/config/config.go:110-116` |

**Status note:** `external_addr` and `max_peers` exist in config and defaults but are not passed through into the current P2P host wiring; the libp2p connection manager uses hardcoded low/high values instead. **Status:** `Partial`. **Evidence:** `internal/config/config.go:68-73`; `internal/p2p/host.go:1-120`.

### 4.3 Shipped profiles and deployment config assets

| File | Purpose | Notable facts | Status | Evidence |
|---|---|---|---|---|
| `configs/dev.toml` | Local development profile | Local-only RPC/P2P assumptions; tuned for single node | Implemented | `configs/dev.toml:1-80` |
| `configs/testnet.toml` | Testnet profile | `network_id = 2`; bootstrap peers are host:port strings, while defaults expect libp2p multiaddrs | Partial | `configs/testnet.toml:1-120`; `internal/config/config.go:68-73` |
| `configs/mainnet.toml` | Mainnet profile | Bootstrap peers are host:port strings, not libp2p multiaddrs | Partial | `configs/mainnet.toml:1-140`; `internal/config/config.go:68-73` |
| `configs/prometheus.yml` | Prometheus scrape configuration | Scrapes node metrics endpoint | Implemented | `configs/prometheus.yml:1-40` |
| `configs/oenexa-node.service` | systemd unit | Runs the daemon with data directory and restart policy | Implemented | `configs/oenexa-node.service:1-30` |

### 4.4 Build, CI, and deployment assets

| Asset | Purpose / design | Inputs / outputs | Security / scaling / operations | Status | Evidence |
|---|---|---|---|---|---|
| `Makefile` | Standardized build/test/lint/container targets | Go source → binaries/images; test targets | Reproducible local/CI entrypoints | Implemented | `Makefile:1-120` |
| `Dockerfile` | Multi-stage image build | Go source → runtime image | Minimal runtime image; healthcheck target present | Implemented | `Dockerfile:1-80` |
| `docker-compose.yml` | Local multi-service stack | Node + metrics + supporting services | Local orchestration only | Implemented | `docker-compose.yml:1-120` |
| `deploy/docker/docker-compose.yml` | Deployment-oriented compose stack | Node service plus observability | Deployment variant | Implemented | `deploy/docker/docker-compose.yml:1-140` |
| `deploy/k8s/base` | Kubernetes base manifests | Deployment/service/config resources | Plain manifests; no ArgoCD | Implemented | `deploy/k8s/base/*.yaml:1-200` |
| `deploy/k8s/overlays/prod` | Production Kustomize overlay | Patches, images, resources | Kustomize only; no GitOps controller in repo | Implemented | `deploy/k8s/overlays/prod/*.yaml:1-200` |
| `deploy/Caddyfile` | Reverse proxy/TLS termination config | HTTP → HTTPS and upstream routing | TLS at proxy; RPC auth still required if exposed | Implemented | `deploy/Caddyfile:1-60` |
| `.github/workflows/ci.yml` | CI pipeline | Checkout, Go toolchain, build/test, Docker image publish | No Cosign/signing step | Implemented | `.github/workflows/ci.yml:1-52` |
| `deploy/extractions/oenexa-identity` | Nested Go module for identity extraction experiments | Separate module boundary from `github.com/oenexa/oenexa` | Not wired into node lifecycle | Test-only | `deploy/extractions/oenexa-identity/go.mod:1-20`; `deploy/extractions/oenexa-identity/*.go:1-200` |

## 5. Node lifecycle and maintenance

### 5.1 Construction (`node.New`)

**Purpose:** Assemble all runtime subsystems in deterministic order. **Design:** load or create wallet; create data directories; open two LevelDB stores; migrate block store schema; initialize genesis or resume from tip; construct mempool, VM, validator set, upgrade manager, persistent signer, consensus engine, commit hook, P2P host, syncer, and RPC server. **Inputs:** config, signer, context. **Outputs:** ready-to-start `Node`. **Security:** validator signing key is loaded from encrypted keystore; persistent signer records equivocation evidence. **Scaling:** single-process vertical scaling; no worker pool framework around consensus. **Operational:** P2P initialization failure degrades to single-node mode with `p2pNode`/`syncer` left nil. **Status:** `Implemented`. **Evidence:** `internal/node/node.go:80-180`.

**Startup/shutdown step catalog:**

| Step | Sequence | Status | Evidence |
|---|---|---|---|
| Load/create wallet | New | Implemented | `internal/node/node.go:80-100` |
| Create data directory | New | Implemented | `internal/node/node.go:101-105` |
| Open block/state LevelDB | New | Implemented | `internal/node/node.go:101-110` |
| Migrate block store | New | Implemented | `internal/node/node.go:110-120`; `internal/storage/migrate.go:1-80` |
| Genesis or resume tip recovery | New | Implemented | `internal/node/node.go:120-150` |
| Mempool `New(0)` | New | Implemented | `internal/node/node.go:151-153` |
| WASM VM creation | New | Implemented | `internal/node/node.go:154-158` |
| Validator set + upgrade manager | New | Implemented | `internal/node/node.go:159-165` |
| Persistent signer | New | Implemented | `internal/node/node.go:166-170`; `internal/consensus/signer.go:1-120` |
| Consensus engine + commit hook | New | Implemented | `internal/node/node.go:171-180` |
| P2P host + topic/stream wiring | New | Implemented / Partial for passthrough config | `internal/node/node.go:180-220`; `internal/p2p/host.go:1-120` |
| Syncer creation | New | Implemented | `internal/node/node.go:220-230` |
| RPC server construction | New | Implemented | `internal/node/node.go:230-240` |
| Upgrade manager `Run` | Start | Implemented | `internal/node/node.go:242-245` |
| P2P start + bootstrap connect | Start | Implemented | `internal/node/node.go:245-250` |
| Syncer run | Start | Implemented | `internal/node/node.go:250-255` |
| Consensus run when miner enabled | Start | Implemented | `internal/node/node.go:242-249` |
| Block loop every 2s | Start | Implemented | `internal/node/node.go:256-280` |
| RPC start | Start | Implemented | `internal/node/node.go:280-300` |
| Metrics serve when enabled | Start | Implemented | `internal/node/node.go:300-320` |
| Wait for context cancellation | Start | Implemented | `internal/node/node.go:320-340` |
| RPC shutdown | Shutdown | Implemented | `internal/node/node.go:340-360` |
| P2P close | Shutdown | Implemented | `internal/node/node.go:340-360` |
| Worker wait with 5s timeout | Shutdown | Implemented | `internal/node/node.go:340-360` |
| VM close | Shutdown | Implemented | `internal/node/node.go:340-360` |
| State DB then block DB close | Shutdown | Implemented | `internal/node/node.go:340-360` |
| Idempotent shutdown (`sync.Once`) | Shutdown | Implemented | `internal/node/node.go:60-80` |

### 5.2 Maintenance operations

**Purpose:** Provide operator-controlled backup, restore, verification, and reindexing for LevelDB stores. **Design:** backup uses archive magic `ONXDBBK1` and stores block/state directories with a SHA-3 digest; restore validates archive before replacing data; verify recomputes digest and counts records; reindex rebuilds derived indexes from canonical block records. **Inputs:** data directory, backup path, target directory. **Outputs:** archive, restored DB, verification report. **Security:** archive integrity is checked by SHA-3 but there is no signature; access control is filesystem-level. **Scaling:** offline operations; no online hot backup path is proven. **Operational:** restore should be performed with the daemon stopped. **Status:** `Implemented`. **Evidence:** `internal/node/maintenance.go:22-88`; `internal/storage/db.go:19-22`; `internal/storage/reindex.go:1-35`.

## 6. Core protocol model

### 6.1 Transaction and block types

**Purpose:** Define canonical, deterministic state-transition and block structures. **Design:** transactions use fixed integer fields, canonical serialization, SHA-3 hashes, and ML-DSA-65 signatures; blocks commit header fields, Merkle root, state root, gas/fee accounting, validator address, evidence, and transactions. **Inputs:** application-level transfer/call/stake/shield directives. **Outputs:** signed transactions and canonical blocks. **Security:** canonical serialization plus signature verification prevents tampering and replay; type validation restricts recognized transaction kinds. **Scaling:** block size/gas limits bound per-block work. **Operational:** unknown or malformed types are rejected. **Status:** `Implemented`. **Evidence:** `internal/core/types.go:3-28`; `internal/core/transaction.go:1-290`; `internal/core/block.go:26-100`.

**Transaction types:**

| Byte | Name | Meaning | Status | Evidence |
|---|---|---|---|---|
| `0x01` | `TxTransfer` | Transparent ONXC transfer | Implemented | `internal/core/types.go:6-15` |
| `0x02` | `TxDeploy` | Contract deployment | Implemented | `internal/core/types.go:6-15` |
| `0x03` | `TxCall` | Contract call | Implemented | `internal/core/types.go:6-15` |
| `0x04` | `TxStake` | Validator staking | Implemented | `internal/core/types.go:6-15` |
| `0x05` | `TxUnstake` | Validator unstaking | Implemented | `internal/core/types.go:6-15` |
| `0x06` | `TxShield` | Transparent → shielded pool | Partial | `internal/core/types.go:11-13`; `internal/shielded/pool.go:1-40` |
| `0x07` | `TxUnshield` | Shielded → transparent pool | Partial | `internal/core/types.go:12-13`; `internal/shielded/pool.go:1-40` |
| `0x08` | `TxShieldedTransfer` | Shielded → shielded transfer | Partial | `internal/core/types.go:14-14`; `internal/shielded/pool.go:1-40` |

### 6.2 Genesis, fee model, tokenomics, and accounting guards

| Component | Purpose / design | Inputs / outputs | Security / scaling / operations | Status | Evidence |
|---|---|---|---|---|---|
| Genesis builder | Builds deterministic genesis block; splits 10M ONXC premine across supplied validators; commits validator set | Validator addresses, timestamp, chain ID → genesis block | Deterministic allocations avoid oversupply; genesis timestamp is fixed in config | Implemented | `internal/core/genesis.go:14-70` |
| Merkle tree | Binary SHA-3-256 tree over transaction hashes; empty root is `Hash256("empty")` | Transaction hashes → root | Tamper-evident block transaction commitment | Implemented | `internal/core/merkle.go:7-47` |
| Fee model | EIP-1559-like base fee elasticity; base fee fully burned | Parent utilization, gas limit → base fee/burn | Congestion pricing; deterministic across nodes; fee burn reduces supply | Implemented | `internal/core/fee.go:9-60` |
| Tokenomics | 100M hard cap, halving emission schedule, circulating supply and staking yield helpers | Height/time → emission/supply values | Hard cap prevents inflation beyond bound | Implemented | `internal/core/tokenomics.go:5-60` |
| Solvency sum tree | Merkle sum tree with client liability leaves and proof verification | Client balances → root/proof | Negative balances prohibited; sum proof supports solvency checks | Implemented | `internal/core/solvency_sum_tree.go:14-80` |
| Double-entry guard | Validates journals sum to zero by asset | Postings → validity | Banking-grade invariant helper; no runtime wiring observed | Test-only | `internal/core/double_entry_guard.go:9-45` |

## 7. Cryptography and keystore

### 7.1 Crypto primitives

**Purpose:** Provide post-quantum signing, hashing, address derivation, and shielded note primitives. **Design:** ML-DSA-65 signatures from Cloudflare Circl; SHA-3-256 hashing; 32-byte addresses derived from public keys; ML-KEM-768 for shielded note encapsulation; AES-GCM for note payload encryption. **Inputs:** keys, messages, note plaintext. **Outputs:** signatures, digests, addresses, encrypted notes. **Security:** avoids ECDSA/Ed25519/RSA in consensus signing; invalid signature length is rejected before verification. **Scaling:** ML-DSA-65 keys/signatures are large (public 1952 bytes, private 4032 bytes, signature 3309 bytes), increasing storage and bandwidth. **Operational:** key parse errors are surfaced separately from invalid signatures. **Status:** `Implemented`. **Evidence:** `internal/crypto/signing.go:1-32`; `internal/crypto/wallet.go:17-60`; `internal/crypto/constants.go:1-20`.

### 7.2 Keystore

**Purpose:** Encrypt validator/account private keys at rest. **Design:** JSON `version 1`; Argon2id with memory 65536 KiB, time 3, threads 4, 16-byte salt; AES-256-GCM with 12-byte IV; plaintext public key; file mode `0600`; atomic temp-file plus fsync before rename. **Inputs:** password, keypair. **Outputs:** encrypted keystore JSON. **Security:** memory-hard KDF and AEAD protect private key; public key is intentionally plaintext; no Vault integration. **Scaling:** Argon2id work factor is per unlock and deliberately expensive. **Operational:** losing password loses the key; file mode and atomic rename reduce local exposure and partial writes. **Status:** `Implemented`. **Evidence:** `internal/keystore/keystore.go:1-18,38-60,120-220`.

## 8. Consensus and validator management

### 8.1 BFT engine

**Purpose:** Produce and finalize blocks using round-based voting with post-quantum signatures. **Design:** `BlockInterval = 2s`, `RoundTimeout = 4s`, `MaxFutureBlockDrift = 15s`, `MaxTxPerBlock = 10000`, `MaxEvidencePerBlock = 64`, `MaxInMemoryChainBlocks = 1024`, `RetainedChainTailBlocks = 256`; votes are prevote/precommit (`0x01`/`0x02`) signed with ML-DSA-65; equivocation evidence is queued, deterministically included, and applied once. **Inputs:** mempool transactions, validator set, incoming votes/blocks, timeout ticks. **Outputs:** committed blocks, votes, evidence, metrics updates. **Security:** signature verification, future-block drift checks, validator power weighting, and slashing for equivocation. **Scaling:** in-memory chain is bounded; a single consensus goroutine per process. **Operational:** round changes are driven by timeouts; committed blocks invoke the state commit hook. **Status:** `Implemented`. **Evidence:** `internal/consensus/engine.go:1-200`; `internal/consensus/types.go:1-80`; `internal/consensus/evidence.go:1-160`.

### 8.2 Validators, signer, and delegation

| Component | Purpose / design | Inputs / outputs | Security / scaling / operations | Status | Evidence |
|---|---|---|---|---|---|
| Validator set | Tracks validator addresses, public keys, voting power, and quorum | Genesis/state → active set | Weighted voting power; set changes affect consensus safety | Implemented | `internal/consensus/validator.go:1-160` |
| Persistent signer | Signs votes and records conflicting signed votes as evidence | Vote targets, private key → signatures/evidence | Prevents undetectable double-signing; evidence survives restarts when persisted | Implemented | `internal/consensus/signer.go:1-120` |
| Vote pipeline | Prevote/precommit creation and verification | Height/round/hash → signed votes | Invalid signatures rejected; vote type restricted | Implemented | `internal/consensus/vote.go:1-140` |
| Evidence pipeline | Detect, encode, verify, and apply equivocation evidence | Conflicting votes → slashing | `appliedEvidence` prevents double-slash; deterministic inclusion avoids consensus divergence | Implemented | `internal/consensus/evidence.go:1-160` |
| Delegation manager | Tracks delegated stake and delegation records | Delegation operations → records | Logic exists but RPC endpoints return empty/zero | Partial | `internal/consensus/delegation.go:1-160`; `internal/rpc/dispatch.go:1-120` |

## 9. Networking

### 9.1 libp2p host and topics

**Purpose:** Provide peer identity, transport, gossip, request/response streams, and peer discovery. **Design:** libp2p host identity is derived from `Hash256(local.PrivateKey)` into an Ed25519 key; listen address is `/ip4/0.0.0.0/tcp/<port>`; connection manager low/high is hardcoded `50/200`. **Inputs:** configured listen address, bootstrap peers, gossip messages, streams. **Outputs:** connected peers, delivered messages, stream responses. **Security:** libp2p transport encryption and peer identity; application-level signature checks before reputation rewards. **Scaling:** connection manager bounds peer count; topic validators enforce message-size caps. **Operational:** `external_addr` and `max_peers` config remain unused; bootstrap peers in shipped TOML are host:port strings rather than multiaddrs. **Status:** `Implemented` for host/topics; `Partial` for config passthrough. **Evidence:** `internal/p2p/host.go:1-120`; `internal/p2p/streams.go:1-120`; `configs/mainnet.toml:1-140`.

**Message types and limits:**

| Topic / protocol | Wire format | Limit | Purpose | Status | Evidence |
|---|---|---|---|---|---|
| `/oenexa/tx/1.0.0` | 4-byte big-endian length + JSON | 2 MiB | Gossip pending transactions | Implemented | `internal/p2p/streams.go:15-33`; `internal/p2p/gossip.go:1-120` |
| `/oenexa/block/1.0.0` | 4-byte big-endian length + JSON | 16 MiB | Gossip committed blocks | Implemented | `internal/p2p/streams.go:15-33` |
| `/oenexa/vote/1.0.0` | 4-byte big-endian length + JSON | 64 KiB | Gossip consensus votes | Implemented | `internal/p2p/streams.go:15-33` |
| `/oenexa/syncreq/1.0.0` | 4-byte big-endian length + JSON | 16 KiB | Gossip sync requests | Implemented | `internal/p2p/streams.go:15-33` |
| `/oenexa/syncres/1.0.0` | 4-byte big-endian length + JSON | 16 MiB | Gossip sync responses | Implemented | `internal/p2p/streams.go:15-33` |
| `/oenexa/sync/1.0.0` | length-prefixed JSON over stream | request 16 KiB, response 16 MiB | Request/response block sync | Implemented | `internal/p2p/streams.go:15-33`; `internal/p2p/sync_stream.go:1-140` |
| `/oenexa/pex/1.0.0` | length-prefixed JSON over stream | 256 KiB | Peer exchange | Implemented | `internal/p2p/streams.go:15-33`; `internal/p2p/pex.go:1-140` |

**Worker and cache catalog:**

| Mechanism | Value | Purpose | Status | Evidence |
|---|---|---|---|---|
| Transaction queue buffer | 2048 | Buffers inbound gossip before validation | Implemented | `internal/p2p/gossip.go:1-120` |
| Transaction verification workers | 8 | Validate gossiped transactions concurrently | Implemented | `internal/p2p/gossip.go:1-120` |
| Stream I/O timeout | 10s | Bounds stream operation duration | Implemented | `internal/p2p/streams.go:1-120` |
| mDNS discovery service | `oenexa-network-discovery` | Local peer discovery | Implemented | `internal/p2p/discovery.go:1-80` |
| PEX interval | 30s | Periodic peer discovery | Implemented | `internal/p2p/pex.go:1-140` |
| PEX query peer range | first peers while count `0..15` | Limits discovery fanout | Implemented | `internal/p2p/pex.go:1-140` |
| PEX target peer count | 20 | Stops connecting discovered peers at 20 | Implemented | `internal/p2p/pex.go:1-140` |
| PEX response cap | 32 addresses | Bounds response size | Implemented | `internal/p2p/pex.go:1-140` |
| Reputation baseline | 100 | Starting peer reputation | Implemented | `internal/p2p/reputation.go:1-120` |
| Ban threshold | 0 | Peers at/below this are disconnected/ignored | Implemented | `internal/p2p/reputation.go:1-120` |
| Penalties/rewards | invalid signature 50, invalid block 100, invalid tx format 20, spam 10, valid block +5, valid tx +1 | Reputation adjustments | Implemented | `internal/p2p/reputation.go:1-120` |
| Reputation tracking cap | 10,000 peers | Bounds in-memory reputation map | Implemented | `internal/p2p/reputation.go:1-120` |
| Message rate window | 5s | Spam detection interval | Implemented | `internal/p2p/reputation.go:1-120` |
| Message rate cap | 200 per window | Spam threshold | Implemented | `internal/p2p/reputation.go:1-120` |
| Sync minimum interval | 200ms | Avoids sync request flooding | Implemented | `internal/p2p/reputation.go:1-120` |
| Peers per public /24 | 4 | Avoids peer monocracy by subnet | Implemented | `internal/p2p/reputation.go:1-120` |

### 9.2 Initial block download and catch-up

**Purpose:** Bring a node from genesis or stale tip to current chain height. **Design:** syncer requests ranges from peers, verifies canonical hashes and boundaries, and persists blocks through the storage layer before consensus catches up. **Inputs:** local tip, peer responses, P2P streams. **Outputs:** persisted blocks, advanced tip. **Security:** responses are bounded and validated; malformed responses affect peer reputation. **Scaling:** range-based batching reduces round trips; no parallel chunk downloader is proven. **Operational:** syncer is absent in single-node fallback. **Status:** `Implemented`. **Evidence:** `internal/sync/syncer.go:1-220`.

## 10. State, storage, and MPT

### 10.1 StateDB

**Purpose:** Authoritative in-process world state for account balances, nonces, code hashes, storage roots, shielded pool state, and nullifiers. **Design:** dirty in-memory maps provide O(1) reads/writes during block execution; `CommitRoot` flushes dirty state into a 256-level Sparse Merkle Trie and atomically persists trie nodes. **Inputs:** transactions, block execution context, VM storage calls. **Outputs:** state root, account/storage reads, updated trie. **Security:** deterministic trie update ensures all nodes derive the same state root; nullifier set prevents shielded double spends. **Scaling:** dirty map reduces write amplification; trie updates are O(log N) per account. **Operational:** snapshots support rollback on failed parallel execution. **Status:** `Implemented`. **Evidence:** `internal/state/statedb.go:1-120`; `internal/state/statedb_vm.go:16-98`; `internal/mpt/mpt.go:1-60`.

### 10.2 Transaction and block application

| Component | Purpose / design | Inputs / outputs | Security / scaling / operations | Status | Evidence |
|---|---|---|---|---|---|
| `ApplyTransaction` | Validate signature/nonce/balance/gas, execute transfer/deploy/call/stake/shield operations, split fee into burn and validator tip | Transaction, baseFee, context → `TxResult` | Rejects gas price below base fee; atomic per-transaction result | Implemented | `internal/state/transition.go:32-120` |
| `ApplyBlock` | Sequentially apply all transactions, credit tip+reward, compute block result | Block → `BlockResult` | Deterministic; slower than optional parallel path | Implemented | `internal/state/block_processor.go:13-81` |
| `ApplyBlockParallel` | Execute non-overlapping transactions concurrently against an atomic snapshot | Block → `BlockResult` | Snapshot rollback prevents partial state on failure; conflict handling required | Implemented | `internal/state/parallel_processor.go:16-100` |
| VM state accessor | Read/write 64-bit contract storage slots via dirty cache then trie | Address/slot → value | Reads fall back to persistent trie; zero hash means zero value | Implemented | `internal/state/statedb_vm.go:16-98` |

### 10.3 LevelDB key spaces

**There are no SQL tables.** The following are LevelDB key prefixes and record types.

| Database | Key pattern | Value | Purpose | Status | Evidence |
|---|---|---|---|---|---|
| blocks | `b:` + 32-byte hash | canonical binary block | Block lookup by hash | Implemented | `internal/storage/blockchain.go:20-29` |
| blocks | `h:` + 8-byte big-endian height | 32-byte block hash | Height-to-hash index | Implemented | `internal/storage/blockchain.go:20-29` |
| blocks | `tx:` + 32-byte tx hash | block hash + height + tx index | Transaction location index | Implemented | `internal/storage/blockchain.go:20-29` |
| blocks | `rx:` + 32-byte tx hash | canonical binary receipt | Transaction receipts | Implemented | `internal/storage/blockchain.go:20-29` |
| blocks | `tip` | tip metadata | Current canonical tip | Implemented | `internal/storage/blockchain.go:20-29` |
| blocks | `meta:schema_version` | schema version | Migration marker | Implemented | `internal/storage/blockchain.go:14-29` |
| blocks | `meta:chain_identity` | chain identity record | Chain identity check | Implemented | `scripts/verify_storage/main.go:1-120` |
| state | `a:` + account key | 80-byte serialized account | Account state | Implemented | `internal/storage/statestore.go:35-45`; `internal/state/account.go:31-39` |
| state | `acct:` + address | account metadata | Additional account record | Implemented | `internal/storage/statestore.go:35-45` |
| state | `code:` + code hash | WASM bytecode | Contract code | Implemented | `internal/storage/statestore.go:35-45` |
| state | `s:pool` | shielded pool balance/state | Shielded pool accounting | Implemented | `internal/storage/statestore.go:35-45` |
| state | `s:cm_count` | commitment count | Shielded commitment tree size | Implemented | `internal/storage/statestore.go:35-45` |
| state | `s:cm:` + index/hash | commitment record | Shielded commitments | Implemented | `internal/storage/statestore.go:35-45` |
| state | `s:nf:` + nullifier | spent marker | Shielded nullifier set | Implemented | `internal/storage/statestore.go:35-45` |
| state | `t:` + trie node key | MPT node | Sparse Merkle Trie nodes | Implemented | `internal/mpt/mpt.go:1-60`; `internal/storage/statestore.go:35-45` |
| state | `t:root` | current trie root | State root marker | Implemented | `internal/mpt/mpt.go:1-60` |

**Storage constants:** schema version `2`, block magic `ONXBLK02`, backup magic `ONXDBBK1`, maximum stored transactions per block `100,000`, maximum stored evidence per block `4,096`, maximum stored blob bytes `16 MiB`. **Status:** `Implemented`. **Evidence:** `internal/storage/blockchain.go:14-35`; `internal/storage/db.go:19-22`.

**Migration, backup, and reindex:** schema migration converts older block records to `ONXBLK02`; backups are named/stamped archives with SHA-3 integrity; reindex rebuilds derived `h:`, `tx:`, and `rx:` records from `b:` records. **Status:** `Implemented`. **Evidence:** `internal/storage/migrate.go:1-80`; `internal/storage/db.go:19-120`; `internal/storage/reindex.go:1-35`.

## 11. WASM virtual machine

**Purpose:** Execute deterministic WebAssembly contract code with bounded memory, bounded code size, and bounded call time. **Design:** wazero runtime; `MaxMemoryPages = 256` (16 MiB), `MaxWASMBytes = 512 KiB`, `DefaultCallTimeout = 5s`; gas is instrumented at basic blocks, and manual `__onxc_gas` imports are rejected. **Inputs:** WASM bytecode, call parameters, value, caller, block height, state accessor. **Outputs:** return data, gas used, logs, state mutations. **Security:** deterministic instrumentation prevents host-gas manipulation; memory/code/time limits bound untrusted code. **Scaling:** one VM instance is created per node and closed during shutdown; concurrent execution safety depends on call isolation. **Operational:** contract code is stored in state under `code:`. **Status:** `Implemented`. **Evidence:** `internal/vm/vm.go:1-180`; `internal/vm/host.go:1-220`.

**Host exports:** `onxc_get`, `onxc_set`, `onxc_transfer`, `onxc_balance`, `onxc_log`, `onxc_caller`, `onxc_caller_bytes`, `onxc_self_bytes`, `onxc_block_height`, `onxc_value`, `__onxc_gas`. **Status:** `Implemented`. **Evidence:** `internal/vm/host.go:1-220`.

## 12. Mempool

**Purpose:** Hold valid, uncommitted transactions for block production and RPC queries. **Design:** constructor is called with capacity `0` (unbounded/sentinel behavior as implemented); transactions are added after signature/format validation and removed on commit. **Inputs:** submitted transactions from RPC and P2P gossip. **Outputs:** transaction lists for consensus, pending status for RPC. **Security:** validation occurs before admission; no persistent mempool database is proven. **Scaling:** in-memory only; unbounded growth risk if admission is not externally bounded. **Operational:** restarts lose pending transactions. **Status:** `Implemented`. **Evidence:** `internal/node/node.go:151-153`; `internal/mempool/mempool.go:1-200`.

## 13. RPC, Rosetta, and metrics

### 13.1 JSON-RPC server

**Purpose:** Expose node query/submission API and HTTP probes. **Design:** `http.Server` with route mux, JSON-RPC 2.0 dispatcher, optional Bearer token, per-IP token bucket, CORS allowlist, security headers, batch limit, and request body cap. **Inputs:** HTTP requests. **Outputs:** JSON-RPC responses, status/probe responses. **Security:** token comparison is constant-time; probes bypass auth and rate limiting; unauthenticated wildcard CORS is allowed only when no origins are configured; default bind is loopback. **Scaling:** default rate limit 100 RPS with burst 250; batch limit 100; body cap 4 MiB. **Operational:** `SetRateLimit` exists but is not called by `node.New`, so defaults apply. **Status:** `Implemented`. **Evidence:** `internal/rpc/server.go:43-147,288-364`; `internal/config/config.go:75-82`.

**HTTP configuration:** read/write timeout `30s`, read-header timeout `5s`, idle timeout `60s`, max header bytes `64 KiB`. **Evidence:** `internal/rpc/server.go:127-147`.

**Routes:**

| Route | Purpose | Auth/rate limit | Status | Evidence |
|---|---|---|---|---|
| `/` | JSON-RPC endpoint | bearer + token bucket | Implemented | `internal/rpc/server.go:127-147` |
| `/healthz` | Liveness/health probe | bypass | Implemented | `internal/rpc/server.go:127-147` |
| `/livez` | Liveness probe | bypass | Implemented | `internal/rpc/server.go:127-147` |
| `/readyz` | Readiness: engine height > 0 and both DBs available | bypass | Implemented | `internal/rpc/server.go:127-147` |
| `/api/status` | Node status snapshot | bearer + token bucket | Implemented | `internal/rpc/server.go:127-147` |
| Rosetta routes | Rosetta 1.4.14 API | bearer + token bucket | Implemented | `internal/rosetta/service.go:104-140` |

**JSON-RPC methods:**

| Method(s) | Purpose | Status | Evidence |
|---|---|---|---|
| `onxc_getShieldedBalance` | Shielded balance query | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getTurnstileStatus` | Shielded turnstile invariant status | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getCirculatingSupply`, `eth_circulatingSupply` | Circulating supply | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getTotalSupply`, `eth_totalSupply` | Total supply | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getTokenomics` | Emission/tokenomics parameters | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getStakingInfo` | Staking summary | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_chainInfo` | Chain identity/metadata | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getQuantumSecurityReport`, `onxc_getConsensusStatus` | Consensus/security status | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_recentBlocks`, `onxc_getLatestBlocks` | Recent block summaries | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_blockByHeight`, `eth_getBlockByNumber` | Block by height | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_blockByHash` | Block by hash | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_blockHeight`, `eth_blockNumber` | Current height | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getBalance`, `eth_getBalance` | Account balance | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getTransactionCount`, `eth_getTransactionCount` | Account nonce | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_sendRawTransaction`, `eth_sendRawTransaction` | Submit signed transaction | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_call`, `eth_call` | Read-only contract call | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getTransactionReceipt`, `eth_getTransactionReceipt` | Receipt lookup | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getTransactionByHash`, `eth_getTransactionByHash` | Transaction lookup | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_getDelegations` | Delegation list | Partial | returns `[]` | `internal/rpc/dispatch.go:1-120`; `internal/consensus/delegation.go:1-160` |
| `onxc_getTotalDelegated` | Total delegated amount | Partial | returns zero | `internal/rpc/dispatch.go:1-120` |
| `onxc_feeEstimate` | Fee estimate | Implemented | `internal/rpc/dispatch.go:1-120` |
| `onxc_gasPrice`, `eth_gasPrice` | Gas price | Implemented | `internal/rpc/dispatch.go:1-120` |
| `eth_chainId` | Chain ID | Implemented | `internal/rpc/dispatch.go:1-120` |
| `net_version` | Network version | Implemented | `internal/rpc/dispatch.go:1-120` |
| `web3_clientVersion` | Client version | Implemented | `internal/rpc/dispatch.go:1-120` |
| `oenexa_submitOracleReport` | Oracle report submission | Not implemented / no code evidence | Client emits it, node dispatch does not register it | `internal/oracle/submit.go:1-120`; `internal/rpc/dispatch.go:1-120` |

### 13.2 Rosetta API

**Purpose:** Provide account/block/transaction/construction primitives for exchange and indexer integration. **Design:** Rosetta 1.4.14 request/response types and route handlers backed by storage and state. **Inputs:** Rosetta JSON requests. **Outputs:** Rosetta JSON responses. **Security:** same HTTP auth/rate layer as JSON-RPC. **Scaling:** route handlers read directly from LevelDB; no cache layer is proven. **Operational:** the construction flow is incomplete. **Status:** `Partial`. **Evidence:** `internal/rosetta/service.go:104-140`; `internal/rosetta/types.go:9-38`.

**Registered routes:** `/network/list`, `/network/status`, `/network/options`, `/account/balance`, `/block`, `/block/transaction`, `/mempool`, `/mempool/transaction`, `/construction/derive`, `/construction/preprocess`, `/construction/metadata`, `/construction/payloads`, `/construction/combine`, `/construction/hash`, `/construction/submit`. **Status:** `Implemented`. **Evidence:** `internal/rosetta/service.go:104-140`.

**Gap:** `/construction/parse` is described as stage 5 in documentation/comments but is not registered and has no handler. **Status:** `Not implemented / no code evidence`. **Evidence:** `internal/rosetta/service.go:104-140`.

### 13.3 Metrics

**Purpose:** Optional Prometheus exposition over HTTP. **Design:** dedicated HTTP server with `/metrics`, `/healthz`, `/livez`; started only when `metrics.enabled` is true. **Inputs:** runtime metrics updates from consensus, RPC, sync, mempool, and fee accounting. **Outputs:** Prometheus text metrics. **Security:** no authentication or rate limiting in the metrics server code; default bind is `0.0.0.0:9090`, so operators must restrict network access. **Scaling:** scrape interval from `configs/prometheus.yml`. **Operational:** metrics endpoint is independent of RPC shutdown and should be firewalled. **Status:** `Implemented`. **Evidence:** `internal/metrics/metrics.go:1-140`; `internal/config/config.go:91-96`; `configs/prometheus.yml:1-40`.

**Metric catalog:** `onxc_chain_height`, `onxc_peer_count`, `onxc_mempool_size`, `onxc_blocks_produced_total`, `onxc_transactions_processed_total`, `onxc_fee_burned_nano_onxc_total`, `onxc_base_fee_nano_onxc`, `onxc_block_production_duration_seconds`, `onxc_rpc_requests_total`, `onxc_rpc_errors_total`, `onxc_consensus_round`, `onxc_latest_block_timestamp_seconds`. **Status:** `Implemented`. **Evidence:** `internal/metrics/metrics.go:1-140`.

## 14. Upgrade manager

**Purpose:** Check GitHub releases, verify and download replacement binaries, optionally auto-apply, and roll back on failure. **Design:** local version `1.0.0`; fetch selects `node-<GOOS>-<GOARCH>[.exe]` plus `<asset>.sha3sum`; HTTP timeout 30s; download cap 256 MiB / 10 minutes; SHA-3-256 checksum compared in constant time; optional detached ML-DSA-65 signature over `"OENEXA-RELEASE-V1:"+digestHex`; installed mode `0750`; apply renames running executable to `.old`, installs new binary, re-execs, and rolls back on failure. **Inputs:** release URL, local platform, network. **Outputs:** release metadata, downloaded binary, applied/rolled-back binary. **Security:** checksum and optional detached post-quantum signature reduce supply-chain risk; no proposal/ingress path for upgrade activation is wired. **Scaling:** one checker per node. **Operational:** `release_url = ""` sets `Upgrade.Disabled = true`; `auto_apply` is false by default. **Status:** `Partial` overall (implementation complete, activation ingress missing). **Evidence:** `internal/config/config.go:110-116`; `internal/upgrade/manager.go:19-260`.

## 15. Feature packages and extraction modules

### 15.1 Shielded pool

**Purpose:** Support private ONXC transfers with commitments, nullifiers, viewing keys, and payment proofs. **Design:** ML-KEM-768 note encryption plus AES-GCM, SHA-3 commitments, depth-32 commitment tree, nullifier set, viewing keys/payment proofs, and turnstile invariant `TransparentSupply + ShieldedSupply == TotalSupply`. **Inputs:** shield/unshield/shielded-transfer operations, viewing keys. **Outputs:** commitments, nullifiers, encrypted notes, shielded balances. **Security:** commitments hide amounts, nullifiers prevent double spends, viewing keys enable selective disclosure. **Scaling:** depth-32 tree and nullifier set grow with usage. **Operational:** pool is disabled because no audited ZK proof verifier is registered: `shielded pool disabled: no audited ZK proof verifier registered`. **Status:** `Partial`. **Evidence:** `internal/shielded/pool.go:1-120`; `internal/shielded/note.go:1-180`; `internal/state/statedb.go:1-120`.

### 15.2 Rollup / sequencer

**Purpose:** Batch transactions and anchor commitments to L1. **Design:** `Sequencer` uses `ComputeDevBatchProof` explicitly not ZK; `MaxBatchTxs = 4096`; `L1Bridge` dev mode verifies commitment; production mode requires ML-DSA-65 sequencer signature plus audited `STARKVerifier` and fails closed if absent. **Inputs:** batched transactions, dev/prod mode, proofs/signatures. **Outputs:** batch commitments, bridge validation results. **Security:** production path fails closed; no production wiring observed. **Scaling:** batch size bounded at 4096. **Operational:** development proof helper must not be treated as production ZK. **Status:** `Partial` / `Test-only` for production proof path. **Evidence:** `internal/rollup/sequencer.go:1-180`; `internal/rollup/bridge.go:1-200`.

### 15.3 Oracle

**Purpose:** Fetch external data, sign reports, aggregate trusted reports, and submit to chain. **Design:** `OracleReport` is ML-DSA-65 signed over `OENEXA_ORACLE_V1:`; `FetchSovereignPrice` queries CoinGecko with 5s client and 1 MiB body cap; `AggregateSignedReports` enforces trusted reporters, freshness, and `MaxOracleClockSkew = 30s`; `SubmitTransaction` emits JSON-RPC method `oenexa_submitOracleReport`. **Inputs:** external HTTP responses, signed reports. **Outputs:** aggregated reports, submission request. **Security:** trusted reporter set and clock skew checks; submission method absent from compiled RPC dispatch, so reports cannot be submitted through this node as wired. **Scaling:** external fetch is per-request and rate-limited only by HTTP timeout. **Operational:** `FetchESGScore` returns an explicit pending-provider error. **Status:** `Partial`. **Evidence:** `internal/oracle/oracle.go:1-200`; `internal/oracle/submit.go:1-120`.

### 15.4 Contracts

| Component | Purpose / design | Inputs / outputs | Security / scaling / operations | Status | Evidence |
|---|---|---|---|---|---|
| `internal/contracts/multisig` | M-of-N ML-DSA-65 multisig logic with replay/nonce/chain/contract binding | Proposals, approvals, execution → result | Host hooks `PtrToBytes`, `ReadState`, `WriteState`, `VerifySig`, `DoTransfer` fail closed unless wired | Test-only | `internal/contracts/multisig/multisig.go:1-160` |
| `internal/contracts/global` | Standalone governance/readiness module | Governance inputs → decisions | No runtime wiring observed | Test-only | `internal/contracts/global/*.go:1-200` |
| `internal/contracts/mainnet` | Standalone mainnet readiness module | Readiness inputs → outputs | No runtime wiring observed | Test-only | `internal/contracts/mainnet/*.go:1-200` |
| `cmd/multisig` | WASM artifact generator exposing `init_multisig`/`execute_transfer` | Go source → WASM | Artifact requires host exports | Test-only | `cmd/multisig/main.go:1-120` |

### 15.5 Identity extraction module

**Purpose:** Provide nested identity extraction experiments independent of the main Go module. **Design:** separate module under `deploy/extractions/oenexa-identity` with its own `go.mod`. **Inputs/outputs:** extraction inputs and generated identity artifacts. **Security/scaling/operations:** not part of daemon startup/shutdown; treat as auxiliary. **Status:** `Test-only`. **Evidence:** `deploy/extractions/oenexa-identity/go.mod:1-20`; `deploy/extractions/oenexa-identity/*.go:1-200`.

## 16. Dependency catalog

### 16.1 Direct dependencies

| Dependency | Version | Use | Status | Evidence |
|---|---|---|---|---|
| `github.com/BurntSushi/toml` | v1.6.0 | TOML config decoding | Implemented | `go.mod:5`; `internal/config/config.go:1-40` |
| `github.com/cloudflare/circl` | v1.6.5 | ML-DSA-65, ML-KEM-768 | Implemented | `go.mod:6`; `internal/crypto/signing.go:1-32` |
| `github.com/libp2p/go-libp2p` | v0.52.0 | libp2p host, pubsub, streams | Implemented | `go.mod:7`; `internal/p2p/host.go:1-120` |
| `github.com/libp2p/go-libp2p-pubsub` | v0.18.0 | GossipSub topics | Implemented | `go.mod:8`; `internal/p2p/gossip.go:1-120` |
| `github.com/multiformats/go-multiaddr` | v0.16.1 | Peer multiaddrs | Implemented | `go.mod:9`; `internal/p2p/host.go:1-120` |
| `github.com/onsi/ginkgo/v2` | v2.34.0 | Test framework | Implemented | `go.mod:10` |
| `github.com/onsi/gomega` | v1.44.0 | Test assertions | Implemented | `go.mod:11` |
| `github.com/prometheus/client_golang` | v1.25.0 | Prometheus metrics | Implemented | `go.mod:12`; `internal/metrics/metrics.go:1-140` |
| `github.com/spf13/cobra` | v1.10.2 | CLI command tree | Implemented | `go.mod:13`; `cmd/node/main.go:32-64` |
| `github.com/syndtr/goleveldb` | v1.0.0 | LevelDB storage | Implemented | `go.mod:14`; `internal/storage/db.go:24-37` |
| `github.com/tetratelabs/wazero` | v1.12.0 | WASM runtime | Implemented | `go.mod:15`; `internal/vm/vm.go:1-180` |
| `golang.org/x/crypto` | v0.59.0 | SHA-3, Argon2id, HKDF | Implemented | `go.mod:16`; `internal/crypto/hash.go:1-16`; `internal/keystore/keystore.go:21-36` |

### 16.2 Indirect dependency posture

The remaining `go.mod` requirements are indirect transitive libraries of the direct dependencies above. They are not independent runtime services. **Status:** `Implemented` as module metadata; **Evidence:** `go.mod:18-80`.

## 17. Known gaps and honest boundaries

| Gap / nuance | Current behavior | Status | Evidence |
|---|---|---|---|
| `p2p.external_addr` / `max_peers` not passed through | Host uses hardcoded connection-manager values | Partial | `internal/config/config.go:68-73`; `internal/p2p/host.go:1-120` |
| Shipped bootstrap peers use host:port strings | Defaults/loader expect libp2p multiaddrs | Partial | `configs/mainnet.toml:1-140`; `configs/testnet.toml:1-120`; `internal/config/config.go:68-73` |
| Upgrade proposal ingress missing | Manager can fetch/download/apply, but no chain proposal path was found | Partial | `internal/upgrade/manager.go:1-260`; `internal/rpc/dispatch.go:1-120` |
| Shielded verifier not wired | Pool explicitly disabled pending audited ZK verifier | Partial | `internal/shielded/pool.go:1-120` |
| Delegation endpoints not backed | `onxc_getDelegations` returns `[]`; `onxc_getTotalDelegated` returns zero | Partial | `internal/rpc/dispatch.go:1-120` |
| Rosetta `/construction/parse` missing | Documented stage but not registered | Not implemented / no code evidence | `internal/rosetta/service.go:104-140` |
| Oracle submission method missing | `oenexa_submitOracleReport` emitted but not dispatched | Not implemented / no code evidence | `internal/oracle/submit.go:1-120`; `internal/rpc/dispatch.go:1-120` |
| Rollup STARK production path missing | Requires audited verifier, fails closed; dev proof is explicitly non-ZK | Partial / Test-only | `internal/rollup/sequencer.go:1-180`; `internal/rollup/bridge.go:1-200` |
| Multisig host hooks not wired | Contract logic fails closed without host exports | Test-only | `internal/contracts/multisig/multisig.go:1-160` |
| Metrics endpoint unauthenticated by default | Metrics server has no auth/rate limiting and binds `0.0.0.0:9090` by default | Implemented with operational risk | `internal/metrics/metrics.go:1-140`; `internal/config/config.go:91-96` |
| RPC rate limit override present but unused | `SetRateLimit` exists but `node.New` does not call it | Implemented / partial configurability | `internal/rpc/server.go:1-147`; `internal/node/node.go:230-240` |

## 18. Coverage checklist

- [x] Full repository tree inspected, including `cmd/*`, `internal/*`, `configs/*`, `scripts/*`, `deploy/*`, `Makefile`, `Dockerfile`, Compose files, CI workflow, and nested `deploy/extractions/oenexa-identity`.
- [x] Status language follows the required contract: `Implemented`, `Partial`, `Test-only`, `Not implemented / no code evidence`.
- [x] Source anchors are provided for each component family and critical fact.
- [x] Mermaid component and lifecycle diagrams included.
- [x] Every `cmd/node` command and subcommand cataloged.
- [x] Every auxiliary command and script cataloged.
- [x] Every config field in `internal/config.Config` cataloged with defaults and effects.
- [x] CLI flag precedence and secret sources documented.
- [x] All shipped TOML profiles and deployment configs cataloged.
- [x] Makefile, Dockerfile, Compose assets, K8s/Kustomize assets, Caddyfile, CI workflow, and identity extraction module cataloged.
- [x] Node construction, start, block loop, shutdown, and idempotency steps cataloged.
- [x] Backup/restore/verify/reindex behavior cataloged.
- [x] Transaction types and core protocol data types cataloged.
- [x] Genesis, Merkle, fee, tokenomics, solvency, and double-entry helpers cataloged.
- [x] Crypto primitives and keystore format documented with key sizes and KDF/cipher parameters.
- [x] Consensus constants, vote types, validator/signer/delegation, and evidence pipeline documented.
- [x] P2P topics, stream protocols, message framing, limits, workers, PEX, discovery, and reputation documented.
- [x] Sync behavior documented.
- [x] StateDB, transaction/block application, parallel execution, and VM state access documented.
- [x] All LevelDB key prefixes and record types documented; explicit statement that there are no SQL tables.
- [x] Storage constants, schema migration, backup magic, and reindex behavior documented.
- [x] WASM runtime limits, host exports, and gas instrumentation documented.
- [x] Mempool construction, validation role, and restart behavior documented.
- [x] JSON-RPC routes and every registered method documented.
- [x] Rosetta version, routes, and `/construction/parse` gap documented.
- [x] Metrics server routes and every exposed metric documented.
- [x] Upgrade check/download/verify/apply/rollback flow and activation gap documented.
- [x] Shielded, rollup, oracle, contracts, and identity extraction packages documented with wiring status.
- [x] All direct Go dependencies documented with purpose and version.
- [x] Explicitly absent technologies (SQL, MongoDB/Cassandra, REST/gRPC `/v1`, JWT/RFC 9068, Kafka/CloudEvents, Vault, ArgoCD, Cosign) stated.
- [x] Intentional `oenexa-node` → `oenexa-explore` rename reference preserved.
- [x] Known gaps preserved with closest current behavior and source anchors.
- [x] No commit or push performed; only the assigned output file was written.
