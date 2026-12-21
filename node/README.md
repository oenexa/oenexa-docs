# OENEXA Node Authoritative Documentation Suite

This directory is the exhaustive, implementation-backed documentation set for
[`oenexa-node`](https://github.com/oenexa/oenexa-node). It is written to serve
eight audiences at once:

- junior developers learning what a blockchain node is;
- senior engineers maintaining the runtime;
- new teams rebuilding the system from source;
- auditors validating design and evidence;
- security teams assessing risks and trust boundaries;
- DevOps and SRE teams operating production nodes;
- researchers understanding design decisions;
- future engineers evolving the platform.

No prior blockchain knowledge is assumed. Terminology is defined on first use,
then each section adds implementation detail, operational consequences, and
source anchors.

## Authority and freshness

The Go source in `oenexa-node` is the authority. Documentation in this suite is
a snapshot of the current implementation, including deliberately documented
gaps. Where older repository templates claim REST/gRPC `/v1`, JWT auth,
PostgreSQL/MongoDB/Cassandra, Kafka/CloudEvents, Vault, ArgoCD, or Cosign, those
claims are stale unless a specific source file proves otherwise.

Status labels used throughout the suite:

| Label | Meaning |
|:--|:--|
| **Implemented** | Current production code path exists and is wired into the node |
| **Partial** | Some code exists, but the requested capability is incomplete |
| **Test-only** | Exists in tests or helpers but is not wired into production |
| **Not implemented / no code evidence** | The repository contains no supporting implementation |
| **Open gap** | Known weakness that must be fixed or formally accepted by product/security owners |

## Volumes

| Volume | Covers | Audience entry points |
|:--|:--|:--|
| [`01_OVERVIEW_VISION_FUNDAMENTALS.md`](./01_OVERVIEW_VISION_FUNDAMENTALS.md) | Parts 1–3: overview, business vision, blockchain fundamentals | New engineers, product, researchers, auditors |
| [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md) | Parts 4–5: consensus and cryptography | Consensus engineers, cryptographers, auditors |
| [`03_TRANSACTIONS_ACCOUNTS_NETWORKING.md`](./03_TRANSACTIONS_ACCOUNTS_NETWORKING.md) | Parts 6–8: transaction system, account model, networking | Application developers, protocol engineers, SRE |
| [`04_NODE_ARCHITECTURE_CATALOG.md`](./04_NODE_ARCHITECTURE_CATALOG.md) | Part 9: every module, package, service, API, key space, message, config, worker, queue, and dependency | Maintainers, auditors, rebuild teams, SRE |
| [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md) | Parts 10–11: LevelDB storage and every HTTP/API endpoint | Backend engineers, integrators, auditors |
| [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md) | Parts 12–13: threats, defenses, logs, metrics, alerts, incidents, RCA | Security teams, SRE, auditors |
| [`07_TESTING_PERFORMANCE_OPERATIONS.md`](./07_TESTING_PERFORMANCE_OPERATIONS.md) | Parts 14–16: testing, performance, deployment, upgrades, rollback, DR | DevOps, SRE, QA, engineering leadership |
| [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md) | Parts 17–19: governance, roadmap, technical debt, knowledge transfer | Governance, leadership, new maintainers |
| [`appendices/`](./appendices/README.md) | Part 20: diagrams, threat models, runbooks, checklists, evidence, ADRs | Everyone; auditors and operators in particular |

A machine-friendly question map is in
[`DOCUMENTATION_COVERAGE.md`](./DOCUMENTATION_COVERAGE.md). Each volume also
ends with its own coverage checklist.

## Recommended reading paths

### Junior developer
1. [`01_OVERVIEW_VISION_FUNDAMENTALS.md`](./01_OVERVIEW_VISION_FUNDAMENTALS.md)
2. [`03_TRANSACTIONS_ACCOUNTS_NETWORKING.md`](./03_TRANSACTIONS_ACCOUNTS_NETWORKING.md)
3. [`04_NODE_ARCHITECTURE_CATALOG.md`](./04_NODE_ARCHITECTURE_CATALOG.md)
4. [`appendices/DIAGRAMS.md`](./appendices/DIAGRAMS.md)

### Senior maintainer
1. [`04_NODE_ARCHITECTURE_CATALOG.md`](./04_NODE_ARCHITECTURE_CATALOG.md)
2. [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md)
3. [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md)
4. [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md)

### New team rebuilding from scratch
1. [`01_OVERVIEW_VISION_FUNDAMENTALS.md`](./01_OVERVIEW_VISION_FUNDAMENTALS.md)
2. [`04_NODE_ARCHITECTURE_CATALOG.md`](./04_NODE_ARCHITECTURE_CATALOG.md)
3. [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md)
4. [`03_TRANSACTIONS_ACCOUNTS_NETWORKING.md`](./03_TRANSACTIONS_ACCOUNTS_NETWORKING.md)
5. [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md)
6. [`07_TESTING_PERFORMANCE_OPERATIONS.md`](./07_TESTING_PERFORMANCE_OPERATIONS.md)
7. [`appendices/ADR/`](./appendices/ADR/README.md)

### Auditor
1. [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md)
2. [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md)
3. [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md)
4. [`appendices/THREAT_MODEL.md`](./appendices/THREAT_MODEL.md)
5. [`appendices/TESTING_EVIDENCE.md`](./appendices/TESTING_EVIDENCE.md)
6. [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md)

### DevOps / SRE
1. [`07_TESTING_PERFORMANCE_OPERATIONS.md`](./07_TESTING_PERFORMANCE_OPERATIONS.md)
2. [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md)
3. [`appendices/RECOVERY_AND_RUNBOOKS.md`](./appendices/RECOVERY_AND_RUNBOOKS.md)
4. [`appendices/CHECKLISTS.md`](./appendices/CHECKLISTS.md)

## Maintenance rule

When code changes, update the volume that owns the behavior, the source-anchor
table in that volume, its coverage checklist, and this index if names or scope
change. Never silently convert an **Open gap** into an **Implemented** claim.

> **Key Takeaways**
> - Every volume (`01`–`08`) and appendix (`ADR-001`–`008`, Threat Model, Runbooks) is anchored directly to Go source files in `oenexa-node`.
> - Status labels distinguish **Implemented**, **Partial**, **Test-only**, and **Open gap** transparently for auditors and operators.

## Next Steps

- **Start the engineering deep dive:** Open [Volume 01: Overview, Vision & Fundamentals](./01_OVERVIEW_VISION_FUNDAMENTALS.md) or [Documentation Coverage Map](./DOCUMENTATION_COVERAGE.md).
- **Explore architecture decisions & threat model:** Review [Appendices Index](./appendices/README.md).
