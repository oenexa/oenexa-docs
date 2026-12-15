# OENEXA Node Retrospective ADRs

This directory contains eight retrospective architecture decision records (ADRs)
for the current `oenexa-node` implementation. They are not minutes of a formal
decision ceremony. The repository contains a template and one governance ADR
(`adr/template.md`, `adr/0001-record-architecture-decisions.md`) but no evidence
that these eight decisions were ratified through a formal ADR process. Statuses
below are assigned from current code, config, CI, and deployment evidence.

Snapshot scope: `oenexa-node` (`Go 1.27.5`, Phase `7.10` codebase).

## Status vocabulary

| Status used here | Meaning |
|:--|:--|
| `Accepted` | Current code implements the decision without a material gap identified in this suite. |
| `Accepted with gaps` | Current code implements the core decision, but wiring, configuration, security, or operational gaps remain. |
| `Proposed` | No current production code path proves the decision. |

All eight records are `Accepted with gaps`; that is deliberate. The node has
working implementations with known gaps, not fully complete controls.

## ADR index

| ADR | Title | Core decision | Principal gap |
|:--|:--|:--|:--|
| [ADR-001](./ADR-001-go-leveldb-embedded-storage.md) | Go LevelDB embedded storage | Two embedded LevelDB stores with schema v2, synced commits, checksummed backups | Backups exclude keys/config/HWM; no encryption at rest |
| [ADR-002](./ADR-002-libp2p-gossipsub.md) | libp2p GossipSub networking | libp2p host, gossip topics, streams, optional Kademlia DHT, reputation & gater | Shipped mainnet bootstrap seeds are placeholder hosts; IPv4 `/24`-only diversity |
| [ADR-003](./ADR-003-bft-pos-quorum.md) | BFT proof-of-stake quorum model | PBFT/Tendermint rounds, ML-DSA-65 votes, >2/3 quorum, `DelegationManager` (`DefaultEpochBlocks = 100`), slashing | Baseline validator membership starts from `[chain].validators`; no formal TLA+ proof artifact |
| [ADR-004](./ADR-004-post-quantum-algorithms.md) | Post-quantum algorithm suite | ML-DSA-65, ML-KEM-768, SHA3-256, AES-256-GCM, Argon2id, `internal/zk` Groth16 & MPC gate | Production `[zk] enabled = false` default pending external circuit audit & public MPC ceremony |
| [ADR-005](./ADR-005-jsonrpc-rosetta.md) | JSON-RPC 2.0 plus Rosetta APIs | Unified HTTP/WS mux: `39` RPC methods / `26` handlers, `16` Rosetta routes, `/ws`, `/api/events`, probes | Shipped RPC config defaults require gateway TLS + `auth_token`; static Bearer not JWT |
| [ADR-006](./ADR-006-wasm-wazero-metering.md) | wazero WASM with deterministic metering | wazero runtime, AST gas metering (incl. `else`/`end`), bounded memory/bytecode, host ABI | Compiled-module cache bounds under sustained multi-tenant contracts need monitoring |
| [ADR-007](./ADR-007-upgrade-timelock-and-checksum.md) | Upgrade timelock and checksum verification | Release polling, SHA3-256, ML-DSA-65 `.sig` signing (`release sign/verify`), quorum/timelock scheduler | No trusted key configured by default; no production P2P/RPC proposal/veto ingress yet |
| [ADR-008](./ADR-008-separate-metrics-server.md) | Separate metrics HTTP server | Optional `promhttp` server independent of RPC middleware | No auth/rate wrapper; default bind `0.0.0.0:9090`; no distributed traces |

## Required record format

Every ADR in this directory uses the same sections:

1. Status
2. Context
3. Decision
4. Alternatives
5. Consequences
6. Security implications
7. Operational implications
8. Verification
9. Source anchors
10. Supersedes/Related

This format is a documentation convention for this appendix suite; it does not
assert a historical governance workflow.

## Coverage checklist

| Requirement | Answered by |
|:--|:--|
| Eight ADRs | ADR-001 through ADR-008 below |
| Consistent required format | Each ADR §1–§10 |
| Honest statuses | This README and each ADR `Status` section |
| No claim of formal ADR process | Intro and format note |
