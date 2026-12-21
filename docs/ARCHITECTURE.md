# Architecture: `oenexa-node`

> **Prerequisites & Audience:** Engineers, architects, and auditors looking for the structural layout of **ONX Chain** as implemented in [`oenexa-node`](https://github.com/oenexa/oenexa-node).

`oenexa-node` is a self-contained Go Layer-1 blockchain full node combining post-quantum authentication (`ML-DSA-65`, `ML-KEM-768`, `SHA-3-256`), round-based BFT consensus, dual embedded LevelDB stores (`blocks` and `state`), a deterministic `wazero` WASM VM (`OenexaVM`), libp2p P2P/DHT/snapshot networking, JSON-RPC + Rosetta 1.4.14 APIs, and `gnark` Groth16 ZK verification infrastructure.

## Runtime Architecture at a Glance

```mermaid
flowchart LR
    Client["Wallet / Exchange / Explorer"] -->|"JSON-RPC / Rosetta / WS / SSE"| API["HTTP & Stream Gateway (:8545)"]
    API --> Engine["BFT Consensus Engine (2s)"]
    API --> Mempool["Priority Mempool (100k cap)"]
    P2P["libp2p Mesh + DHT + Sync (:8765)"] <--> Engine
    Engine --> State["StateDB + OenexaVM (wazero)"]
    State --> MPT["256-bit Sparse Merkle Trie"]
    State --> DB["LevelDB State Store"]
    Engine --> DBB["LevelDB Blocks Store"]
    Upgrade["Release Verifier + Scheduler"] --> Engine
```

## Core Subsystem Matrix

| Layer | Implementation Packages | Purpose |
| :--- | :--- | :--- |
| **Protocol & Fees** | `internal/core`, `internal/shielded`, `internal/zk` | Canonical types (`ChainID = 1`), EIP-1559 burn/tip fees, `100M ONXC` halving emission, Turnstile & BN254 Groth16 circuits (`[zk] enabled = false` default) |
| **Post-Quantum Crypto** | `internal/crypto`, `internal/keystore` | `SHA-3-256`, `ML-DSA-65`, `ML-KEM-768`, `Argon2id` + `AES-256-GCM` keystores (`0o600`) |
| **Consensus & Staking** | `internal/consensus` | Round-based BFT (`Propose -> Prevote -> Precommit -> Commit`), `DelegationManager`, HTTP KMS / local HWM anti-slashing |
| **State & Execution** | `internal/state`, `internal/mpt`, `internal/vm` | Snapshot/rollback execution, 256-bit Sparse Merkle Trie, metered `wazero` WASM smart contracts |
| **Networking & Sync** | `internal/p2p`, `internal/sync`, `internal/storage` | libp2p GossipSub, optional Kademlia DHT, `64`-block batch sync, snapshot fast-sync, offline `prune`/`backup`/`verify` |
| **APIs & Operations** | `internal/rpc`, `internal/rosetta`, `internal/metrics`, `internal/upgrade` | JSON-RPC 2.0, `/ws`, `/api/events`, `16` Rosetta routes, Prometheus `/metrics`, `ML-DSA-65` signed upgrades |

> [!NOTE]
> `oenexa-node` runs standalone with embedded LevelDB databases, TOML configuration, and encrypted JSON keystores — without PostgreSQL, Kafka/CloudEvents, Vault, or JWT identity middleware.

## Authoritative Architecture Documentation

| Document | Depth & Focus | Link |
| :--- | :--- | :--- |
| **Node Runtime Architecture** | Startup order, package table, request paths, security boundaries, and open gaps | [`architecture/NODE_RUNTIME_ARCHITECTURE.md`](../architecture/NODE_RUNTIME_ARCHITECTURE.md) |
| **Node Architecture Catalog** | Exhaustive package-by-package, message, config, and dependency catalog | [`node/04_NODE_ARCHITECTURE_CATALOG.md`](../node/04_NODE_ARCHITECTURE_CATALOG.md) |
| **System Diagrams Atlas** | Interactive Mermaid context, sequence, data-flow, LevelDB ERD, and network diagrams | [`node/appendices/DIAGRAMS.md`](../node/appendices/DIAGRAMS.md) |
| **API Reference** | External JSON-RPC 2.0, Rosetta, CLI, and OpenAPI specifications | [`api/README.md`](../api/README.md) |
| **Operations & Testing** | Deployment runbooks, upgrades, observability, chaos/soak, and CI suites | [`operations/README.md`](../operations/README.md) · [`tests/README.md`](../tests/README.md) |

## Next Steps

- **Read the runtime architecture spec:** [`architecture/NODE_RUNTIME_ARCHITECTURE.md`](../architecture/NODE_RUNTIME_ARCHITECTURE.md).
- **Inspect retrospective ADRs:** [`node/appendices/ADR/README.md`](../node/appendices/ADR/README.md).
