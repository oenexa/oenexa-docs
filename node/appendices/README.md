# OENEXA Node Documentation — Appendices

This directory is the evidence-backed appendix suite for the current
`oenexa-node` implementation. It is authoritative only where it is backed by
Go source, configuration, CI, container/deployment assets, or executable tests
in `C:\workspace\oenexarepo\oenexa-node`. Companion documentation under
`oenexa-docs/api\`, `architecture\`, `operations\`, and `tests\` provides
context; where older repository boilerplate conflicts with code, code wins.

Document date: 2026-12-27 (`feat/mainnet-production-readiness`).

## Reading conventions

- **Implemented** — current code path exists and is wired into normal node
  startup.
- **Partial** — code exists but is not fully wired, configured, or enforced.
- **Test-only** — behavior exists only in tests or harnesses.
- **Not implemented / no code evidence** — no current code path proves the
  capability. Planned or aspirational controls are never described as deployed.
- Source anchors are paths relative to the `oenexa-node` repository root, with
  symbol names preferred over line numbers.
- Canonical repository and container image coordinates are `https://github.com/oenexa/oenexa-node` and `ghcr.io/oenexa/oenexa-node`.

## Appendix index

| Document | What it answers |
|:--|:--|
| [`DIAGRAMS.md`](./DIAGRAMS.md) | System context, components, consensus sequence, transaction lifecycle, sync, data flow, LevelDB key-space ERD-like view, deployment, network topology, upgrade and recovery flows, plus the API surface specification map. |
| [`THREAT_MODEL.md`](./THREAT_MODEL.md) | Assets, STRIDE threats, trust boundaries, six attack trees, current mitigations, and residual risk. |
| [`RECOVERY_AND_RUNBOOKS.md`](./RECOVERY_AND_RUNBOOKS.md) | RB-001-style degradation procedure plus stalled chain, no peers, bad upgrade, corrupted LevelDB, lost keystore, compromised validator key, and RPC abuse procedures. Explicitly states what DB backups exclude. |
| [`CHECKLISTS.md`](./CHECKLISTS.md) | Pre-production, startup, validator onboarding, upgrade, rollback, incident, security-review, and decommissioning checklists. |
| [`TESTING_EVIDENCE.md`](./TESTING_EVIDENCE.md) | Exact CI and local commands, expected outputs and artifacts, race prerequisites, six fuzz targets, and absent evidence. |
| [`ADR/`](./ADR/README.md) | Nine retrospective, code-backed architecture decision records (`ADR-001`–`ADR-009`) with honest statuses. |

## ADR index

| ADR | Subject | Status |
|:--|:--|:--|
| [ADR-001](./ADR/ADR-001-go-leveldb-embedded-storage.md) | Go LevelDB embedded storage | Accepted with gaps |
| [ADR-002](./ADR/ADR-002-libp2p-gossipsub.md) | libp2p GossipSub networking | Accepted with gaps |
| [ADR-003](./ADR/ADR-003-bft-pos-quorum.md) | BFT proof-of-stake quorum model | Accepted with gaps |
| [ADR-004](./ADR/ADR-004-post-quantum-algorithms.md) | Post-quantum algorithm suite | Accepted with gaps |
| [ADR-005](./ADR/ADR-005-jsonrpc-rosetta.md) | JSON-RPC 2.0 plus Rosetta APIs | Accepted with gaps |
| [ADR-006](./ADR/ADR-006-wasm-wazero-metering.md) | wazero WASM with deterministic metering | Accepted with gaps |
| [ADR-007](./ADR/ADR-007-upgrade-timelock-and-checksum.md) | Upgrade timelock and checksum verification | Accepted with gaps |
| [ADR-008](./ADR/ADR-008-separate-metrics-server.md) | Separate metrics HTTP server | Accepted with gaps |
| [ADR-009](./ADR/ADR-009-canonical-onxtx01-codec-sdks-and-commit-certs.md) | Canonical `ONXTX01` codec, SDKs & `CommitVotes` | Accepted (pending external audit) |

## What is deliberately not asserted

The node repo does not prove PostgreSQL, REST or gRPC `/v1`, JWT/RFC 9068
auth, Kafka/CloudEvents, Vault, ArgoCD, or Cosign. Current persisted storage is
LevelDB; external APIs are JSON-RPC 2.0, Rosetta 1.4.14, probes/status, and an
optional Prometheus endpoint. Authentication on the RPC server is an optional
static Bearer token, not JWT. The external-signer interface is an extension
point, not a deployed secret manager integration.

## Coverage checklist

| Part 20 requirement | Answered by |
|:--|:--|
| System diagrams | [`DIAGRAMS.md` §1](./DIAGRAMS.md#1-system-context) and §2 |
| Sequence diagrams | [`DIAGRAMS.md` §3](./DIAGRAMS.md#3-consensus-sequence) and §4 |
| Data flow diagrams | [`DIAGRAMS.md` §6](./DIAGRAMS.md#6-data-flow) |
| Threat models | [`THREAT_MODEL.md` §3](./THREAT_MODEL.md#3-stride-threats) |
| Trust boundaries | [`THREAT_MODEL.md` §2](./THREAT_MODEL.md#2-trust-boundaries) |
| API specifications | [`DIAGRAMS.md` §12](./DIAGRAMS.md#12-api-surface-specification-map) |
| Database ERD | [`DIAGRAMS.md` §7](./DIAGRAMS.md#7-leveldb-key-space-erd-like-view) |
| Deployment diagrams | [`DIAGRAMS.md` §8](./DIAGRAMS.md#8-deployment-topology) |
| Network topology diagrams | [`DIAGRAMS.md` §9](./DIAGRAMS.md#9-network-topology) |
| Recovery procedures | [`RECOVERY_AND_RUNBOOKS.md`](./RECOVERY_AND_RUNBOOKS.md) |
| Incident runbooks | [`RECOVERY_AND_RUNBOOKS.md` §1](./RECOVERY_AND_RUNBOOKS.md#1-rb-000-shared-incident-conventions) onward |
| Operational checklists | [`CHECKLISTS.md` §1](./CHECKLISTS.md#1-pre-production-checklist) onward |
| Security checklists | [`CHECKLISTS.md` §7](./CHECKLISTS.md#7-security-review-checklist) and [`THREAT_MODEL.md`](./THREAT_MODEL.md) |
| Testing evidence | [`TESTING_EVIDENCE.md`](./TESTING_EVIDENCE.md) |
| Design decisions | [`ADR/README.md`](./ADR/README.md) |
| ADRs | [`ADR/`](./ADR/README.md) |
