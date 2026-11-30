# oenexa-node Operations Documentation

This directory is the authoritative operator reference for
[`oenexa-node`](https://github.com/oenexa/oenexa-node). It documents the
binaries, configuration, health probes, keystore handling, backups, graceful
shutdown, deployments, and upgrades that actually exist in the node repository.

| Document | Contents |
|:--|:--|
| [`NODE_OPERATIONS_GUIDE.md`](./NODE_OPERATIONS_GUIDE.md) | Build, configuration, startup, CLI precedence, keystores, backups, restart/shutdown, and deployment assets |
| [`UPGRADES.md`](./UPGRADES.md) | Release polling, checksum verification, auto-apply control, on-chain scheduler, timelock, and operational upgrade procedure |
| [`OBSERVABILITY.md`](./OBSERVABILITY.md) | Health/readiness probes, `/api/status`, Prometheus metrics, logging, and alert guidance |
| [`../runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md) | Incident triage for degraded or stalled node service |

## Scope and authority

The node repository's short root `OPERATIONS.md`, `DEPLOYMENT.md`, and
`RUNBOOK.md` are legacy templates. Where they conflict with these documents,
these documents follow the current code and deployment manifests.

The older `/api/health/live` and `/api/health/ready` paths do **not** exist.
Use:

- `GET /healthz` → plain text `ok`
- `GET /livez` → plain text `alive`
- `GET /readyz` → `ready` or `503 not ready`

The main RPC server listens on `8545` by default. Prometheus metrics are on a
separate server, normally `9090`, and are disabled unless enabled by CLI flag
or config.
