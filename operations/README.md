# OENEXA Node Operations Documentation

> **Audience & Scope:** Node operators, validator operators, and SREs running [`oenexa-node`](https://github.com/oenexa/oenexa-node) on **ONX Network**. This directory documents the exact binaries, TOML configuration, health probes, keystore handling, DB backups, pruning, graceful shutdown, deployments, and signed upgrades in production.

| Document | Contents |
|:--|:--|
| [`MAINNET_UPGRADE_RELEASE_NOTE.md`](./MAINNET_UPGRADE_RELEASE_NOTE.md) | Complete `2026-12-27` cross-repo mainnet production-readiness upgrade summary, architecture map & release gates |
| [`NODE_OPERATIONS_GUIDE.md`](./NODE_OPERATIONS_GUIDE.md) | Build, `config validate`, startup, CLI precedence, keystores, streaming DR backups, pruned restarts, and deployment assets |
| [`UPGRADES.md`](./UPGRADES.md) | Release polling, checksum verification, auto-apply control, on-chain scheduler, timelock, and operational upgrade procedure |
| [`OBSERVABILITY.md`](./OBSERVABILITY.md) | Health/readiness probes, `/api/status`, Prometheus metrics, 7 shipped alert rules, and logging |
| [`../runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md) | Incident triage for degraded or stalled node service |

## Probes & Operational Defaults

> [!NOTE]
> Use `operations/` and `runbooks/` for current production workflows. Legacy `/api/health/live` and `/api/health/ready` paths do **not** exist in `oenexa-node`; use the built-in Kubernetes/HTTP probe routes below:

- `GET /healthz` → plain text `ok`
- `GET /livez` → plain text `alive`
- `GET /readyz` → `ready` or `503 not ready`

The main RPC server listens on `8545` by default. Prometheus metrics are on a
separate server, normally `9090`, and are disabled unless enabled by CLI flag
or config.

> **Key Takeaways**
> - Always monitor `/healthz`, `/livez`, and `/readyz` (`503 not ready` until height `> 0` and LevelDB stores are open).
> - Keep port `9090` (`/metrics`) firewalled from public ingress; expose only authenticated/TLS-terminated RPC gateways.

## Next Steps

- **Read the latest release summary:** Open [Mainnet Production-Readiness Upgrade Release Note (2026-12-27)](./MAINNET_UPGRADE_RELEASE_NOTE.md).
- **Deploy or back up a validator:** Read [Node Operations Guide](./NODE_OPERATIONS_GUIDE.md).
- **Handle degraded service or upgrades:** Follow [RB-001 Service Degradation](../runbooks/RB-001-service-degradation.md) or [Upgrades Guide](./UPGRADES.md).
