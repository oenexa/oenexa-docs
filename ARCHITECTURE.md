# Architecture: oenexa-node

This repository is documentation-only. The authoritative runtime architecture
for the node is [`architecture/NODE_RUNTIME_ARCHITECTURE.md`](./architecture/NODE_RUNTIME_ARCHITECTURE.md).

## Runtime at a glance

```mermaid
flowchart LR
    Client["Wallet / Exchange / Explorer"] --> API["JSON-RPC + Rosetta"]
    API --> Engine["BFT Consensus"]
    API --> Mempool["Mempool"]
    P2P["libp2p + Syncer"] <--> Engine
    Engine --> State["StateDB + OenexaVM"]
    State --> MPT["256-bit Sparse Merkle Trie"]
    State --> DB["LevelDB"]
    Engine --> DB
    Upgrade["Upgrade Manager + Scheduler"] --> Engine
```

The node does not use REST/gRPC `/v1`, Kafka/CloudEvents, or Vault-backed
secrets as its primary runtime design. It uses local TOML config, encrypted
keystores, LevelDB, libp2p GossipSub, JSON-RPC 2.0, Rosetta 1.4.14, and optional
Prometheus metrics.

See also:

- [Architecture index](./architecture/README.md)
- [API reference](./api/README.md)
- [Operations guide](./operations/README.md)
- [Test strategy](./tests/README.md)
