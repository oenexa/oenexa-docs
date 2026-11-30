# Operations: oenexa-node

The node's authoritative operator documentation lives in
[`operations/`](./operations/README.md):

- [Node Operations Guide](./operations/NODE_OPERATIONS_GUIDE.md) — build, config, startup, keystore, backups, restart, and deployment assets.
- [Upgrade Operations](./operations/UPGRADES.md) — release polling, checksums, auto-apply, on-chain timelock, and rollback.
- [Observability](./operations/OBSERVABILITY.md) — probes, status, metrics, logging, and alerts.
- [RB-001: Service Degradation](./runbooks/RB-001-service-degradation.md) — incident triage.

## Health endpoints

The node does **not** expose `/api/health/live` or `/api/health/ready`. Use:

- `GET /healthz` → plain text `ok`
- `GET /livez` → plain text `alive`
- `GET /readyz` → `ready` or `503 not ready`
- `GET /api/status` → JSON status summary
- `GET /metrics` → Prometheus exposition on the separate metrics server

The RPC server listens on port `8545` by default; the metrics server listens on
port `9090` when enabled. Probes are exempt from Bearer auth and rate limiting.
