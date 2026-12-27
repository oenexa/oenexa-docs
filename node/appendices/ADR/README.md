# OENEXA Node Retrospective ADRs

This directory contains nine retrospective architecture decision records (ADRs)
for the current `oenexa-node` implementation (`ADR-001` through `ADR-009`). They are not minutes of a formal
decision ceremony. The repository contains a template and one governance ADR
(`adr/template.md`, `adr/0001-record-architecture-decisions.md`) but no evidence
that these decisions were ratified through a formal ADR process. Statuses
below are assigned from current code, config, CI, and deployment evidence.

Snapshot scope: `oenexa-node` (`Go 1.27.5`, `2026-12-27` `feat/mainnet-production-readiness`).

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
| [ADR-001](./ADR-001-go-leveldb-embedded-storage.md) | Go LevelDB embedded storage | Two embedded LevelDB stores with schema v2, synced commits, streaming pre-verified backups & pruned restarts | Backups exclude keys/config/HWM; no encryption at rest |
| [ADR-002](./ADR-002-libp2p-gossipsub.md) | libp2p GossipSub networking | libp2p host, gossip topics, streams, optional Kademlia DHT, reputation & gater, `config validate` multiaddr checks | Mainnet `bootstrap_peers = []` pending live genesis seeds; IPv4 `/24`-only diversity |
| [ADR-003](./ADR-003-bft-pos-quorum.md) | BFT proof-of-stake quorum model | PBFT/Tendermint rounds, `OENEXA_VOTE_V1 \|\| ChainID`, polka re-proposal liveness, `>2/3` `CommitVotes`, `EnsureHWMFloor`, slashing | Baseline validator membership starts from `[chain].validators`; no formal TLA+ proof artifact |
| [ADR-004](./ADR-004-post-quantum-algorithms.md) | Post-quantum algorithm suite | ML-DSA-65, ML-KEM-768, SHA3-256, AES-256-GCM, Argon2id, `internal/zk` Groth16 & MPC gate | Production `[zk] enabled = false` + `require_audit_manifest = true` pending external circuit audit & MPC ceremony |
| [ADR-005](./ADR-005-jsonrpc-rosetta.md) | JSON-RPC 2.0 plus Rosetta APIs | Unified HTTP/WS mux: `42` RPC methods / `29` handlers, `16` Rosetta v1.4.14 routes, `/ws`, `/api/events`, `*_nano_str`, loopback defaults | Static Bearer `auth_token`/`admin_token` (not JWT); external Coinbase certification pending |
| [ADR-006](./ADR-006-wasm-wazero-metering.md) | wazero WASM with deterministic metering | wazero runtime, AST gas metering (incl. `else`/`end`), bounded memory/bytecode, host ABI | Minimal scalar host ABI (native escrow uses L1 module); cache bounds under multi-tenant load |
| [ADR-007](./ADR-007-upgrade-timelock-and-checksum.md) | Upgrade timelock and checksum verification | Release polling, SHA3-256, ML-DSA-65 `.sig` signing (`release sign/verify`), quorum/timelock scheduler | No trusted key configured by default; no production P2P/RPC proposal/veto ingress yet |
| [ADR-008](./ADR-008-separate-metrics-server.md) | Separate metrics HTTP server | Optional `promhttp` server on loopback `127.0.0.1:9090`, bounded RPC method labels & 7 alert rules | No auth/rate wrapper (blocked publicly by Caddy); no distributed traces |
| [ADR-009](./ADR-009-canonical-onxtx01-codec-sdks-and-commit-certs.md) | Canonical `ONXTX01` codec, SDKs & `CommitVotes` | Deterministic big-endian `ONXTX01` codec + gob fallback, Go `pkg/sdk` & TS `@oenexa/onx-sdk` vectors, `>2/3` sync certs | External third-party audit pending before public mainnet launch |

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
| Nine ADRs | ADR-001 through ADR-009 above |
| Consistent required format | Each ADR §1–§10 |
| Honest statuses | This README and each ADR `Status` section |
| No claim of formal ADR process | Intro and format note |
