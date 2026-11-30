# OENEXA Node Diagrams and API Surface Map

Scope: current `oenexa-node` code, configuration, CI, and deployment assets.
These diagrams describe what exists now, including known wiring gaps. They are
not a target-state design. Source anchors are relative to the node repository
root.

Legend:

- **Solid arrows** are implemented runtime calls or data movement.
- **Dashed arrows** are configuration, optional paths, or known gaps.
- **LevelDB** is an embedded key-value store, not a network database service.
- **JSON-RPC 2.0**, **Rosetta 1.4.14**, probes/status, and optional
  **Prometheus** exposition are the current external HTTP surfaces.

## 1. System context

```mermaid
flowchart LR
    Wallet["Wallet / oenexa-cli / oenexa-node CLI"] -->|"JSON-RPC 2.0"| RPC["Main HTTP server"]
    Exchange["Exchange / custody"] -->|"Rosetta 1.4.14"| RPC
    Operator["Operator / probes"] -->|"healthz / livez / readyz / status"| RPC
    Scraper["Prometheus scraper"] -->|"optional /metrics"| Metrics["Separate metrics server"]
    Client["Internet client"] -->|"TLS at gateway, then RPC"| Gateway["Reverse proxy / Caddy"]
    Gateway --> RPC

    RPC --> API["RPC API dispatcher"]
    API --> Engine["BFT consensus engine"]
    API --> Pool["Mempool"]
    API --> State["StateDB / OenexaVM"]
    API --> BlockStore["LevelDB BlockStore"]

    P2P["libp2p host + GossipSub"] <-->|"txs, blocks, votes, sync streams"| Engine
    P2P <-->|"gossip tx validation"| Pool
    Sync["Chain Syncer"] <-->|"sync requests / responses"| P2P
    Sync --> BlockStore
    Sync --> StateStore["LevelDB StateStore"]

    Engine --> State
    State --> SMT["256-bit Sparse Merkle Trie"]
    State --> StateStore
    Engine --> BlockStore

    Upgrade["Upgrade Manager + Scheduler"] <-->|"OnBlock / OnUpgradeReady"| Engine
    Upgrade -.->|"poll releases; optional apply"| Releases["GitHub Releases"]
```

The node is a self-contained full node: it owns two embedded LevelDB
directories and participates in a libp2p gossip mesh. Client-facing requests
enter the main HTTP server; consensus and sync paths enter through the engine,
mempool, and syncer. The metrics server is deliberately separate and disabled by
default. The reverse-proxy path reflects `Caddyfile` deployment usage; the node
itself does not terminate TLS.

Source anchors: `internal/node/node.go` (`Node`, `New`, `Start`, `blockLoop`),
`internal/rpc/server.go` (`NewServer`), `internal/p2p/node.go` (`Node`),
`internal/sync/syncer.go` (`Syncer`), `internal/upgrade/manager.go`
(`Manager`), `internal/metrics/metrics.go` (`Serve`), `Caddyfile`.

## 2. Component architecture

```mermaid
flowchart TD
    subgraph Bootstrap["Startup and lifecycle"]
        CLI["cmd/node/main.go"] --> Config["internal/config: defaults -> TOML -> flags"]
        Config --> Wire["internal/node.New"]
        Wire --> Log["slog JSON to stderr"]
        Wire --> Wallet["internal/crypto + internal/keystore"]
        Wire --> DB["internal/storage.Open: blocks + state"]
        DB --> Migrate["BlockStore.Migrate schema v2"]
        Migrate --> Genesis["Genesis or tip recovery"]
        Genesis --> Pool["internal/mempool"]
        Genesis --> VM["internal/vm: wazero"]
        Genesis --> Validators["internal/consensus validator set + persistent signer"]
        Validators --> Engine["internal/consensus.Engine"]
        Engine --> P2P["internal/p2p.Node"]
        P2P --> Syncer["internal/sync.Syncer"]
        Syncer --> RPC["internal/rpc.Server + internal/rosetta.Handler"]
        RPC --> Metrics["internal/metrics.Serve if enabled"]
    end

    subgraph Execution["Steady state"]
        Engine --> BFT["Propose -> Prevote -> Precommit -> Commit"]
        BFT --> StateDB["internal/state.DB snapshot / Apply / Snapshot rollback"]
        StateDB --> SMT["internal/mpt.Trie"]
        StateDB --> ABI["internal/vm host ABI env.onxc_*"]
        BFT --> Receipts["storage.TxReceipt"]
        Receipts --> BlockDB["blocks LevelDB"]
        StateDB --> StateDBDisk["state LevelDB"]
        BlockDB --> Tip["tip pointer"]
        Pool --> Parallel["internal/state.ApplyBlockParallel extension"]
    end

    subgraph Governance["Upgrade governance"]
        Scheduler["upgrade.Scheduler"] -->|">2/3 quorum + timelock"| Ready["Manager.OnUpgradeReady"]
        Manager["upgrade.Manager"] --> Download["Download + SHA3-256 + optional signature"]
        Download --> Applier["Apply: .old swap + re-exec"]
        Ready --> Manager
    end
```

`internal/node.New` constructs subsystems in dependency order and deliberately
separates commit persistence into block/receipt batch, state batch, and tip
record. `Start` launches the upgrade manager, P2P, syncer, optional block
production, commit loop, RPC, and optional metrics, then blocks until context
cancellation. Shutdown is idempotent: RPC, P2P, tracked goroutines, VM, then
both LevelDB stores.

Source anchors: `internal/node/node.go` (`New`, `Start`, `shutdown`,
`OnBlockCommitted`), `internal/config/config.go` (`Load`, `Default`),
`internal/consensus/engine.go` (`BFTStep`, `produceBlock`,
`commitWithResultsLocked`), `internal/state/statedb.go`,
`internal/vm/vm.go`, `internal/upgrade/scheduler.go`.

## 3. Consensus sequence

```mermaid
sequenceDiagram
    participant T as Ticker, 2s
    participant E as Local Engine
    participant V as Validator Set
    participant N as libp2p Gossip
    participant R as Remote Engine
    participant S as StateDB + VM
    participant D as LevelDB

    T->>E: produceBlock
    E->>E: advanceRound if 4s timeout
    E->>E: proposer = validators[(height+round)%n]
    alt local validator is proposer
        E->>Pool: PendingForBlock
        E->>S: Snapshot then ApplyTransaction per tx
        S-->>E: results, PreviewRoot
        E->>E: attach reward, evidence, sign header
        E->>N: BroadcastBlock
        N->>R: /oenexa/block/1.0.0
        R->>R: ProcessProposal replays block deterministically
        R->>N: BroadcastVote prevote
        N->>E: OnVoteValidated -> ProcessVote
        E->>V: hasVoteQuorumLocked, greater than 2/3
        E->>N: BroadcastVote precommit
        N->>R: precommit vote
        R->>N: precommit vote
        N->>E: precommit quorum
        E->>E: StepCommit
        E->>D: PutBlockWithReceipts WriteSync
        E->>D: SaveState WriteSync
        E->>D: UpdateTip PutSync
        E->>N: blockLoop broadcasts committed block
        E->>E: purge mempool, signal commitCh, upgrade OnBlock
    else remote validator is proposer
        E->>E: wait for proposal and votes
    end
```

Block interval is 2 seconds; round timeout is 4 seconds; quorum is greater
than two-thirds of the configured validator set. Proposal validation replays
transactions before voting, checks evidence signatures, and requires a matching
state root. Equivocation is recorded as deterministic evidence: 10% balance
slash and voting-power slash. Normal node wiring builds the validator set from
config with voting power 1 per validator; there is no on-chain bonding or
stake-weighting implementation in this path.

Source anchors: `internal/consensus/engine.go` (`BlockInterval`,
`RoundTimeout`, `ProcessProposal`, `ProcessVote`, `checkPrevoteQuorumLocked`,
`checkPrecommitQuorumLocked`, `applyEvidenceSlashing`,
`commitWithResultsLocked`), `internal/consensus/validator.go`,
`internal/consensus/signer.go`, `internal/node/node.go` (`OnBlockCommitted`).

## 4. Transaction lifecycle

```mermaid
sequenceDiagram
    participant U as User / exchange
    participant R as RPC or Rosetta
    participant A as rpc.API
    participant M as Mempool
    participant P as libp2p
    participant B as Block proposer
    participant S as StateDB + VM
    participant D as LevelDB

    U->>R: signed transaction
    R->>A: onxc_sendRawTransaction or /construction/submit
    A->>M: ValidateTxState then Add
    A->>P: BroadcastTx
    P-->>Other: /oenexa/tx/1.0.0
    B->>M: PendingForBlock, base fee aware
    B->>S: Snapshot
    loop each selected tx
        B->>S: ApplyTransaction, intrinsic gas, nonce, balance
        S->>S: base fee burn + priority tip
        alt deployment or WASM call fails
            S->>S: snapshot rollback
        else success
            S-->>B: TxResult
        end
    end
    B->>D: block + receipts + tip after BFT commit
    U->>R: onxc_getTransactionReceipt
    R->>D: tx index then receipt
```

Transactions are validated for signature, nonce, balance, and base fee before
mempool admission and again during deterministic block replay. `onxc_call` and
`eth_call` execute against a snapshot with a gas cap and never mutate committed
state. Receipts are built from real `TxResult` values; missing execution results
produce a failed receipt rather than a fabricated success.

Source anchors: `internal/rpc/api.go` (`SendRawTransaction`, `Call`),
`internal/rosetta/handler.go`, `internal/mempool/mempool.go`
(`ValidateTxState`, `Add`, `PendingForBlock`), `internal/state/transition.go`
(`ApplyTransaction`, `ErrShieldedPoolDisabled`), `internal/node/maintenance.go`
(`BuildReceipts`), `internal/storage/blockchain.go` (`GetTransaction`,
`GetReceipt`).

## 5. Sync flow

```mermaid
flowchart TD
    A["Peer block or vote received"] --> B["Syncer.ObservePeerHeight"]
    C["Syncer ticker every 5s"] --> D{"best peer height > local?"}
    D -->|no| C
    D -->|yes| E["up to 8 batches per tick, 64 blocks each"]
    E --> F["direct /oenexa/sync/1.0.0 request to a connected peer"]
    F --> G["fallback: gossip /oenexa/syncreq, respond via /oenexa/syncres"]
    G --> H["ApplyBlocks"]
    F --> H
    H --> I["ValidateBasic, proposer signature, parent hash"]
    I --> J["timestamp monotonicity + future drift <=15s"]
    J --> K["tx signatures, Merkle root"]
    K --> L["replay state: gas, burned, base fee, reward, evidence"]
    L --> M{"computed StateRoot == header StateRoot?"}
    M -->|no| N["log and skip block; no peer penalty here"]
    M -->|yes| O["PutBlockWithReceipts"]
    O --> P["StateStore.SaveState"]
    P --> Q["UpdateTip"]
    Q --> R["slash applied, mempool purged, engine.InjectBlock"]
    R --> C
```

The syncer polls every five seconds, requests up to 64 blocks per batch, and
caps work at eight batches per tick. Validation is deterministic and
non-skippable: a zero state root does not bypass the comparison. Failed blocks
are logged and skipped rather than committed. Peer heights are learned from
gossiped blocks and votes.

Source anchors: `internal/sync/syncer.go` (`SyncInterval`, `BatchSize`,
`trySync`, `ApplyBlocks`, `verifyAndSlashSyncedEvidence`),
`internal/p2p/node.go` (`SyncReq`, `SyncRes`, `SyncStreamProtocol`,
`OnSyncReq`, `OnSyncRes`), `internal/node/node.go` (`syncResponder`).

## 6. Data flow

```mermaid
flowchart LR
    subgraph External["External trust zones"]
        Client["Client"]
        Peer["Peer"]
        Release["Release server"]
        Prom["Prometheus"]
    end

    subgraph Node["Node process"]
        HTTP["RPC / Rosetta / probes"]
        Mempool["Mempool"]
        Engine["Consensus"]
        VM["OenexaVM"]
        State["StateDB dirty layer"]
        SMT["SMT t: nodes"]
        Store["LevelDB stores"]
        Metrics["Metrics registry"]
        Upgrade["Upgrade manager"]
    end

    Client -->|"tx JSON"| HTTP
    HTTP --> Mempool
    Mempool --> Engine
    Peer -->|"gossip"| Engine
    Engine --> VM
    VM -->|"host ABI env.onxc_*"| State
    Engine --> State
    State --> SMT
    SMT --> Store
    Engine -->|"block, receipts, tip"| Store
    Store -->|"tx index / receipt lookup"| HTTP
    Engine -->|"counters and gauges"| Metrics
    Metrics -->|"separate HTTP port"| Prom
    Release -->|"release metadata, binary, checksum, optional sig"| Upgrade
    Upgrade -->|"verified binary swap"| Engine
```

The authoritative execution state is the StateDB dirty layer over the sparse
Merkle trie; LevelDB is the durable snapshot. RPC reads may consult the
BlockStore index and receipts without executing a block again. Metrics are
observational only and do not feed consensus.

Source anchors: `internal/state/statedb.go`, `internal/state/transition.go`,
`internal/mpt/mpt.go` (`dbKeyPrefix = "t:"`), `internal/storage/statestore.go`
(`SaveState`, `LoadState`), `internal/storage/blockchain.go`,
`internal/metrics/metrics.go`, `internal/upgrade/downloader.go`.

## 7. LevelDB key-space ERD-like view

The node opens two independent LevelDB databases under the data directory:
`blocks` and `state`. There is no SQL schema and no foreign-key enforcement;
the relationships below are logical lookup paths implemented in Go.

```mermaid
erDiagram
    BLOCKS_DB ||--o{ BLOCK_RECORD : "b: hash -> block"
    BLOCKS_DB ||--o{ HEIGHT_INDEX : "h: height -> hash"
    BLOCK_RECORD ||--o{ TX_LOCATION : "tx: txHash -> block+height+index"
    TX_LOCATION ||--o| RECEIPT : "rx: txHash -> receipt"
    BLOCKS_DB ||--o| TIP_POINTER : "tip -> height+hash"
    BLOCKS_DB ||--o| SCHEMA_VERSION : "meta:schema_version"

    STATE_DB ||--o{ ACCOUNT_RECORD : "a: address -> 80B"
    STATE_DB ||--o{ ACCOUNT_HASH_RECORD : "acct: valueHash -> 80B"
    STATE_DB ||--o{ CODE_RECORD : "code: codeHash -> WASM"
    STATE_DB ||--o{ TRIE_NODE : "t: node -> branch or leaf"
    STATE_DB ||--o| SHIELDED_POOL : "s:pool -> uint64"
    STATE_DB ||--o| COMMIT_COUNT : "s:cm_count -> uint32"
    STATE_DB ||--o{ COMMITMENT : "s:cm:index -> 32B"
    STATE_DB ||--o{ NULLIFIER : "s:nf:nullifier -> marker"
    STATE_DB ||--o| STATE_SCHEMA_VERSION : "meta:schema_version"

    BLOCK_RECORD {
        string key "b: + 32-byte hash"
        bytes value "canonical binary block, ONXBLK02"
    }
    HEIGHT_INDEX {
        string key "h: + 8-byte big-endian height"
        bytes value "32-byte block hash"
    }
    TX_LOCATION {
        string key "tx: + 32-byte txHash"
        bytes value "blockHash 32 + height 8 + txIdx 4"
    }
    RECEIPT {
        string key "rx: + 32-byte txHash"
        bytes value "gas, fees, success, error, return data"
    }
    TIP_POINTER {
        string key "tip"
        bytes value "height 8 + hash 32"
    }
    ACCOUNT_RECORD {
        string key "a: + 32-byte address"
        bytes value "nonce 8 + balance 8 + codeHash 32 + storageRoot 32"
    }
    ACCOUNT_HASH_RECORD {
        string key "acct: + 32-byte account value hash"
        bytes value "same 80-byte account record"
    }
    CODE_RECORD {
        string key "code: + 32-byte codeHash"
        bytes value "raw WASM bytecode"
    }
    TRIE_NODE {
        string key "t: + node path or root marker"
        bytes value "leaf 0x01 or branch 0x02 payload"
    }
    SHIELDED_POOL {
        string key "s:pool"
        bytes value "uint64 shielded balance"
    }
    COMMIT_COUNT {
        string key "s:cm_count"
        bytes value "uint32 commitment count"
    }
    COMMITMENT {
        string key "s:cm: + uint32 index"
        bytes value "32-byte note commitment"
    }
    NULLIFIER {
        string key "s:nf: + 32-byte nullifier"
        bytes value "single-byte marker"
    }
```

Schema version is currently 2. `Migrate` refuses a newer on-disk version;
`RebuildIndexes` reconstructs height and transaction indexes by scanning block
records. `VerifyChainIntegrity` checks hash linkage from genesis to tip, and
offline `VerifyNodeData` also compares tip state root with the loaded state DB
root. There is no SQL foreign key: the "relationships" are Go lookup
functions such as `GetTransaction` and `GetReceipt`.

Source anchors: `internal/storage/blockchain.go` (`CurrentStorageSchemaVersion`,
key prefixes, `PutBlockWithReceipts`, `Migrate`, `RebuildIndexes`,
`VerifyChainIntegrity`), `internal/storage/statestore.go` (state key prefixes,
`SaveState`, `LoadState`), `internal/mpt/mpt.go` (`dbKeyPrefix`),
`internal/node/maintenance.go` (`VerifyNodeData`, `ReindexNodeData`).

## 8. Deployment topology

```mermaid
flowchart TB
    subgraph Internet["Internet"]
        User["RPC / explorer clients"]
        Peers["libp2p peers"]
        GH["GitHub Releases API"]
    end

    subgraph Compose["docker-compose.prod.yml on VPS"]
        Caddy["Caddy 80/443, TLS, /metrics blocked"]
        Node["oenexa-node container, UID 65532"]
        Vol["named volume onxc-chain-data at /data"]
        Prom["Prometheus, monitoring profile, loopback 9091"]
        Graf["Grafana, monitoring profile, loopback 3000"]
        Caddy -->|"reverse_proxy oenexa-node:8545"| Node
        Node --- Vol
        Prom -.->|"scrape 9090"| Node
        Graf -.-> Prom
    end

    subgraph K8s["deploy/k8s/testnet.yaml, testnet only"]
        CM["ConfigMap oenexa-config"]
        Secret["Secrets: ONXC_PASSWORD + keystores"]
        STS["StatefulSet oenexa-node, 4 replicas"]
        PVC["PVC data, 10Gi each"]
        Headless["headless Service oenexa-p2p"]
        ClusterRPC["ClusterIP Service oenexa-rpc"]
        CM --> STS
        Secret --> STS
        STS --- PVC
        Headless --- STS
        ClusterRPC --- STS
    end

    subgraph CI[".github/workflows/ci.yml"]
        Runner["self-hosted Linux runner"]
        Registry["GHCR image latest + commit SHA"]
        VPS["/opt/oenexa compose deploy"]
        Runner --> Registry
        Runner --> VPS
    end

    User --> Caddy
    Peers --> Node
    Peers --> Headless
    GH -.-> Node
    VPS -.-> Compose
```

The Docker image is a pinned Go 1.26.2 Alpine builder producing static binaries
into a `scratch` runtime running as UID/GID 65532 with `/data` as a volume. The
production Compose file binds P2P publicly but RPC and metrics on loopback,
with Caddy terminating public HTTP/HTTPS. Kubernetes assets are a four-validator
testnet only; they include deterministic test keys and must not be reused in
production. CI pushes images on push events and deploys only from `main` by
resetting a checked-out VPS directory and running Compose.

Source anchors: `Dockerfile`, `docker-compose.prod.yml`, `docker-compose.yml`,
`docker-compose.testnet.yml`, `Caddyfile`, `configs/oenexa-node.service`,
`deploy/k8s/testnet.yaml`, `scripts/setup-k8s-testnet.sh`,
`scaleway-cloud-init.yaml`, `.github/workflows/ci.yml`.

## 9. Network topology

```mermaid
flowchart LR
    subgraph LocalHost["Host"]
        RPC["127.0.0.1:8545 default RPC"]
        Metrics["0.0.0.0:9090 when enabled"]
        P2P["0.0.0.0:8765 TCP"]
        Topics["GossipSub topics: tx, block, vote, syncreq, syncres"]
        Streams["libp2p streams: sync, PEX"]
        P2P --> Topics
        P2P --> Streams
    end

    subgraph WAN["WAN / peer mesh"]
        Seed["Bootstrap peers"]
        PeerA["Peer A"]
        PeerB["Peer B"]
        PeerC["Peer C in same /24"]
        MDNS["mDNS local discovery"]
    end

    subgraph Edge["Public edge"]
        Gateway["Caddy TLS gateway"]
        Client["Wallet / exchange"]
    end

    Client --> Gateway --> RPC
    P2P <--> Seed
    P2P <--> PeerA
    P2P <--> PeerB
    P2P <--> PeerC
    P2P <--> MDNS
    Metrics -.->|"private scrape network only"| Prom["Prometheus"]
```

P2P identity is derived deterministically from the validator key seed. The
connection manager targets 50 peers with a hard ceiling of 200, PEX stops
actively seeking at 20 peers, and the connection gater permits at most four
public IPv4 `/24` peers. Peer reputation starts at 100, bans at 0 for 24 hours,
and tracks a five-second/200-message window. Bootstrap entries in the shipped
mainnet config are `host:port` strings, while libp2p expects full multiaddrs
such as `/ip4/<host>/tcp/8765/p2p/<PeerID>`; this is an open integration gap.
`external_addr` and `max_peers` exist in config but are not passed into
`p2p.NewNode`.

Source anchors: `internal/p2p/node.go` (`TxTopic`..`PexStreamProtocol`,
`banGater`, `NewNode`, `Start`, `pexLoop`), `internal/p2p/reputation.go`,
`configs/mainnet.toml`, `internal/config/config.go` (`P2PConfig`),
`internal/node/node.go` (`New` P2P wiring).

## 10. Upgrade flow

```mermaid
flowchart TD
    A["Manager.Run: immediate check then check_interval"] --> B{"release_url empty or Disabled?"}
    B -->|yes| C["polling disabled"]
    B -->|no| D["FetchLatestRelease"]
    D --> E{"newer or allowed downgrade?"}
    E -->|no| F["log current state"]
    E -->|yes| G{"auto_apply?"}
    G -->|no| H["log manual upgrade required"]
    G -->|yes| I["Download: 10min timeout, 256MiB cap"]
    I --> J["SHA3-256 metadata check + on-disk re-hash"]
    J --> K{"trusted_release_pubkeys configured?"}
    K -->|yes| L["fetch .sig and verify ML-DSA-65"]
    K -->|no| M["checksum-only trust"]
    L --> N["Apply"]
    M --> N
    N --> O["rename exe to .old, install new exe, re-exec"]

    P["Signed Proposal version+height"] --> Q["Scheduler: validator check, veto check, conflicting-vote check"]
    Q --> R{">2/3 quorum?"}
    R -->|no| S["no activation"]
    R -->|yes| T{"target height >= current + minActivationDelay?"}
    T -->|no| U["ErrTimelockViolation"]
    T -->|yes| V["scheduled proposal"]
    V --> W["OnBlock reaches target height"]
    W --> X["OnUpgradeReady: version must equal published release"]
    X --> N
```

Release verification fails closed on a missing or malformed `.sha3sum`, and
downloads are capped at 256 MiB and 10 minutes. A detached ML-DSA-65 signature
is checked only when `trusted_release_pubkeys` contains an accepted key; no key
is configured by default. The scheduler keys votes by both version and
activation height, honors vetoes, rejects conflicting votes, and requires
greater than two-thirds quorum. `minActivationDelay` defaults to 86,400 blocks
(about 48 hours at 2s/block). Open gaps: no production P2P/RPC ingress calls
`Manager.AddProposal`, and `Manager.Run` removes a stale `.old` binary at
startup when polling is enabled.

Source anchors: `internal/upgrade/manager.go` (`Run`, `check`,
`applyRelease`, `OnUpgradeReady`), `internal/upgrade/downloader.go`
(`Download`, `VerifyReleaseSignature`, `ComputeFileHash`),
`internal/upgrade/applier.go` (`Apply`, `cleanOldBinary`),
`internal/upgrade/scheduler.go` (`proposalKey`, `AddProposal`, `hasQuorum`,
`OnBlock`), `internal/node/node.go` (scheduler wiring),
`configs/mainnet.toml`.

## 11. Recovery flow

```mermaid
flowchart TD
    A["Detect: probe, metric, log, or user report"] --> B["Declare severity and assign owner"]
    B --> C["Stop validator signing: graceful service stop"]
    C --> D["Preserve: logs, config, keystore, validator_hwm.json, DB backup"]
    D --> E{"DB suspected corrupt?"}
    E -->|yes| F["offline db verify"]
    F --> G{"verify OK?"}
    G -->|no| H["db reindex or db restore from checksummed backup"]
    G -->|yes| I["inspect upgrade / config / peer state"]
    H --> I
    I --> J["Start with same datadir, keystore, config"]
    J --> K["Check livez then readyz"]
    K --> L["Check height progression, peers, status, metrics"]
    L --> M{"validator safe to resume?"}
    M -->|no| N["stay follower / stop miner"]
    M -->|yes| O["re-enable block production, watch first rounds"]
```

All database maintenance commands are offline. A DB backup contains only
`blocks.backup` and `state.backup`; it excludes `keystore.json`, TOML config
files, and `validator_hwm.json`. Restoring a database without the matching
keystore and signing high-water mark is unsafe for a validator. Full step-by-step
procedures are in [`RECOVERY_AND_RUNBOOKS.md`](./RECOVERY_AND_RUNBOOKS.md).

Source anchors: `internal/node/maintenance.go` (`BackupNodeData`,
`RestoreNodeData`, `VerifyNodeData`, `ReindexNodeData`),
`internal/storage/db.go` (`Backup`, `RestoreBackup`),
`internal/rpc/server.go` (`/healthz`, `/livez`, `/readyz`, `/api/status`),
`cmd/node/main.go` (`db` commands), `internal/consensus/signer.go`
(`OpenPersistentLocalSigner`).

## 12. API surface specification map

The authoritative method-by-method specifications are the existing companion
documents; this section fixes the surface boundaries and code anchors.

| Surface | Bind / route | Contract | Source anchors |
|:--|:--|:--|:--|
| JSON-RPC 2.0 | `POST /`, default `127.0.0.1:8545`; shipped mainnet config uses `0.0.0.0:8545` | `onxc_*` native methods plus Web3-compatible aliases; standard codes `-32700`, `-32600`, `-32601`, `-32602`, `-32603` | `internal/rpc/server.go`, `internal/rpc/api.go`, [`../../api/JSON_RPC_REFERENCE.md`](../../api/JSON_RPC_REFERENCE.md) |
| Rosetta 1.4.14 | Same server, POST routes | Data and Construction APIs; `/construction/parse` is intentionally absent | `internal/rosetta/handler.go`, [`../../api/ROSETTA_REFERENCE.md`](../../api/ROSETTA_REFERENCE.md) |
| Probes and status | `GET /healthz`, `GET /livez`, `GET /readyz`, `GET|HEAD|OPTIONS /api/status` | Probes bypass auth/rate limit; `/readyz` requires engine height > 0 and both DBs open; `online:true` in status means only that the endpoint responded | `internal/rpc/server.go`, `internal/node/node.go` |
| Prometheus | Separate server, `0.0.0.0:9090` default when enabled | `GET /metrics`, `/healthz`, `/livez`; no auth/rate-limit wrapper | `internal/metrics/metrics.go`, [`../../operations/OBSERVABILITY.md`](../../operations/OBSERVABILITY.md) |
| CLI | Local process | `start`, `wallet`, `db backup|restore|verify|reindex`, `tx send`, `query`, `version`; `oenexa-cli keygen`, `info`, and others | `cmd/node/main.go`, `cmd/oenexa-cli/main.go`, [`../../api/CLI_REFERENCE.md`](../../api/CLI_REFERENCE.md) |
| Machine-readable HTTP description | Documentation artifact | OpenAPI 3.1 document; not generated by the node at runtime | [`../../api/v1/openapi.json`](../../api/v1/openapi.json) |

Request limits are concrete: 4 MiB JSON-RPC and Rosetta bodies, 100-entry JSON-RPC
batches, 100 requests/second per IP with burst 250, 30-second read/write
timeouts, 64 KiB max headers, and `RemoteAddr` host as the rate-limit key. The
optional Bearer token uses constant-time comparison; it is not JWT.
`X-Forwarded-For` is not trusted by the rate limiter. There is no TOML setting
for the rate limit; `SetRateLimit` is used in tests.

Method groups in the current dispatcher cover chain/node status, blocks,
accounts, transactions, calls, fees, shielded balance and Turnstile status,
supply and tokenomics, staking/compatibility delegation methods, and quantum
telemetry. Delegation methods are compatibility stubs returning empty/zero
values in normal wiring, and shielded state-changing operations fail closed
without a verifier hook.

Source anchors: `internal/rpc/server.go` (`maxRequestBody`, `maxBatchSize`,
`withSecurityAndRateLimit`, `allowIP`, `clientIP`), `internal/rpc/api.go`,
`internal/rosetta/handler.go`, `internal/state/transition.go`,
`internal/rpc/quantum_telemetry.go`.

## Coverage checklist

| Required diagram or specification | Section |
|:--|:--|
| System context | §1 |
| Component / system diagram | §2 |
| Consensus sequence | §3 |
| Transaction lifecycle | §4 |
| Sync flow | §5 |
| Data flow | §6 |
| LevelDB key-space ERD-like view / database ERD | §7 |
| Deployment topology | §8 |
| Network topology | §9 |
| Upgrade flow | §10 |
| Recovery flow | §11 |
| API specifications | §12 |
