# Operations: `oenexa-node`

> **Prerequisites & Audience:** DevOps engineers, validator operators, and SREs deploying, upgrading, backing up, and monitoring [`oenexa-node`](https://github.com/oenexa/oenexa-node) nodes on **ONX Network**.

Production node reliability centers on three runtime rules: persistent LevelDB volume safety, protecting validator keystores + anti-slashing high-water marks (`validator_hwm.json`), and isolating unauthenticated RPC/metrics ports behind reverse proxies or loopback bindings.

## Operator Documentation Suite

| Guide | Scope | Link |
| :--- | :--- | :--- |
| **Operations Index** | Scope, probe summary, and operator entry map | [`operations/README.md`](../operations/README.md) |
| **Node Operations Guide** | Build steps, TOML/CLI flag precedence, keystores, backups, pruning, graceful shutdown, Docker/K8s/systemd | [`operations/NODE_OPERATIONS_GUIDE.md`](../operations/NODE_OPERATIONS_GUIDE.md) |
| **Upgrade Operations** | Release polling, `ML-DSA-65` release verification (`oenexa-node release sign/verify`), timelock scheduler & rollback | [`operations/UPGRADES.md`](../operations/UPGRADES.md) |
| **Observability** | Probes (`/healthz`, `/livez`, `/readyz`), `/api/status`, Prometheus `onxc_*` metrics, and `slog` logging | [`operations/OBSERVABILITY.md`](../operations/OBSERVABILITY.md) |
| **Incident Runbook (RB-001)** | Immediate triage, restart, DB verification, and escalation | [`runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md) |

## Health & Readiness Endpoints

| Endpoint | Default Port | Auth / Rate Limit | Expected Healthy Response |
| :--- | :--- | :--- | :--- |
| `GET /healthz` | `8545` | Exempt | `200` plain text `ok` |
| `GET /livez` | `8545` | Exempt | `200` plain text `alive` |
| `GET /readyz` | `8545` | Exempt | `200` plain text `ready` (`503 not ready` while syncing or height `0`) |
| `GET /api/status` | `8545` | Enforced if `auth_token` set | JSON summary (`chain_height`, `peer_count`, `state_root`, `online`) |
| `GET /metrics` | `9090` (`--metrics`) | None (bind privately!) | Prometheus `onxc_*` exposition |

> [!IMPORTANT]
> Never expose port `8545` publicly without `[rpc] auth_token` and a TLS gateway, and keep port `9090` (`/metrics`) strictly on loopback or a private monitoring VLAN. Note that legacy `/api/health/live` and `/api/health/ready` paths do not exist.

## Next Steps

- **Full operator runthrough:** Start with [`operations/NODE_OPERATIONS_GUIDE.md`](../operations/NODE_OPERATIONS_GUIDE.md).
- **Pre-production & security checklists:** Review [`node/appendices/CHECKLISTS.md`](../node/appendices/CHECKLISTS.md).
