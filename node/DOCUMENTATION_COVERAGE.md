# Documentation Coverage Map

This file maps the exhaustive 20-part request to the authoritative volumes in
this directory. Each volume contains a `Coverage checklist` at the end that
maps its individual questions to concrete sections.

| Requested part | Primary volume | Secondary evidence |
|:--|:--|:--|
| Part 1: Overview | [`01_OVERVIEW_VISION_FUNDAMENTALS.md`](./01_OVERVIEW_VISION_FUNDAMENTALS.md) | [`04_NODE_ARCHITECTURE_CATALOG.md`](./04_NODE_ARCHITECTURE_CATALOG.md), [`appendices/DIAGRAMS.md`](./appendices/DIAGRAMS.md) |
| Part 2: Business vision | [`01_OVERVIEW_VISION_FUNDAMENTALS.md`](./01_OVERVIEW_VISION_FUNDAMENTALS.md) | [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md) |
| Part 3: Blockchain fundamentals | [`01_OVERVIEW_VISION_FUNDAMENTALS.md`](./01_OVERVIEW_VISION_FUNDAMENTALS.md) | [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md), [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md) |
| Part 4: Consensus | [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md) | [`appendices/DIAGRAMS.md`](./appendices/DIAGRAMS.md), [`appendices/TESTING_EVIDENCE.md`](./appendices/TESTING_EVIDENCE.md) |
| Part 5: Cryptography | [`02_CONSENSUS_CRYPTOGRAPHY.md`](./02_CONSENSUS_CRYPTOGRAPHY.md) | [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md) |
| Part 6: Transaction system | [`03_TRANSACTIONS_ACCOUNTS_NETWORKING.md`](./03_TRANSACTIONS_ACCOUNTS_NETWORKING.md) | [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md) |
| Part 7: Account model | [`03_TRANSACTIONS_ACCOUNTS_NETWORKING.md`](./03_TRANSACTIONS_ACCOUNTS_NETWORKING.md) | [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md) |
| Part 8: Networking | [`03_TRANSACTIONS_ACCOUNTS_NETWORKING.md`](./03_TRANSACTIONS_ACCOUNTS_NETWORKING.md) | [`appendices/DIAGRAMS.md`](./appendices/DIAGRAMS.md), [`appendices/THREAT_MODEL.md`](./appendices/THREAT_MODEL.md) |
| Part 9: Node architecture catalog | [`04_NODE_ARCHITECTURE_CATALOG.md`](./04_NODE_ARCHITECTURE_CATALOG.md) | [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md) |
| Part 10: Database | [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md) | [`appendices/DIAGRAMS.md`](./appendices/DIAGRAMS.md) |
| Part 11: API layer | [`05_DATABASE_AND_API_LAYER.md`](./05_DATABASE_AND_API_LAYER.md) | [`../api/README.md`](../api/README.md), [`../api/v1/openapi.json`](../api/v1/openapi.json) |
| Part 12: Security | [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md) | [`appendices/THREAT_MODEL.md`](./appendices/THREAT_MODEL.md), [`appendices/CHECKLISTS.md`](./appendices/CHECKLISTS.md) |
| Part 13: Observability | [`06_SECURITY_OBSERVABILITY.md`](./06_SECURITY_OBSERVABILITY.md) | [`../operations/OBSERVABILITY.md`](../operations/OBSERVABILITY.md) |
| Part 14: Testing | [`07_TESTING_PERFORMANCE_OPERATIONS.md`](./07_TESTING_PERFORMANCE_OPERATIONS.md) | [`appendices/TESTING_EVIDENCE.md`](./appendices/TESTING_EVIDENCE.md), [`../tests/README.md`](../tests/README.md) |
| Part 15: Performance | [`07_TESTING_PERFORMANCE_OPERATIONS.md`](./07_TESTING_PERFORMANCE_OPERATIONS.md) | [`../tests/README.md`](../tests/README.md) |
| Part 16: Operations | [`07_TESTING_PERFORMANCE_OPERATIONS.md`](./07_TESTING_PERFORMANCE_OPERATIONS.md) | [`../operations/README.md`](../operations/README.md), [`appendices/RECOVERY_AND_RUNBOOKS.md`](./appendices/RECOVERY_AND_RUNBOOKS.md) |
| Part 17: Governance | [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md) | [`../operations/UPGRADES.md`](../operations/UPGRADES.md) |
| Part 18: Future roadmap | [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md) | [`appendices/ADR/README.md`](./appendices/ADR/README.md) |
| Part 19: Knowledge transfer | [`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md) | [`./README.md`](./README.md) |
| Part 20: Appendices | [`appendices/README.md`](./appendices/README.md) | All volumes |

## Cross-cutting audience map

| Audience | Start here | Then |
|:--|:--|:--|
| Junior developer | Part 1 | Parts 3, 6, 9, appendices diagrams |
| Senior maintainer | Part 9 | Parts 4, 5, 10, 11, 18 |
| Rebuild team | Parts 1, 9 | Parts 4–8, 10, 11, 14, appendices ADRs |
| Auditor | Parts 4, 5, 10, 11, 12 | Appendices threat model, testing evidence, ADRs |
| Security team | Parts 5, 7, 8, 12 | Appendices threat model and checklists |
| DevOps / SRE | Parts 13, 16 | Appendices runbooks and checklists |
| Researcher | Parts 1, 3, 4, 5, 18 | Appendices ADRs and diagrams |
| Future evolution owner | Parts 17, 18, 19 | Technical-debt register and ADRs |

## Evidence conventions

- **Implemented** claims cite a current source file or executable asset.
- **Partial** claims identify what exists and what is missing.
- **Test-only** claims identify the test path and state that production wiring is absent.
- **Not implemented / no code evidence** claims must not be interpreted as roadmap commitments.
- **Open gap** claims require an owner decision: fix, accept, or explicitly defer.

The authoritative technical-debt and open-gap register is in
[`08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md`](./08_GOVERNANCE_ROADMAP_KNOWLEDGE_TRANSFER.md).
