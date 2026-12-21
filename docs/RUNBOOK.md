# Operations Runbook: `oenexa-node`

> **Prerequisites & Audience:** On-call SREs and validator operators responding to degraded `oenexa-node` availability, stalled block production, peer isolation, or database errors.

## Severity & Escalation Matrix

| Severity / Level | Owner & Trigger | Immediate Posture |
| :--- | :--- | :--- |
| **Level 1 (SEV-3)** | On-call SRE — single probe warning, peer churn, non-validator restart | Observe probes, logs, and metrics before restarting |
| **Level 2 (SEV-2)** | `oenexa-node` domain lead — stalled sync, RPC flood, bad binary upgrade | Drain external RPC traffic, preserve LevelDB + HWM, run offline diagnostics |
| **Level 3 (SEV-1)** | Security & consensus engineering — double-signing / key compromise risk | Halt validator process immediately; preserve `keystore.json` & `validator_hwm.json` |

## Primary Runbooks & Checklists

| Document | Use When | Link |
| :--- | :--- | :--- |
| **RB-001: Service Degradation** | Node height stalled, `/readyz` returning `503`, `peer_count = 0`, or HTTP `429`/`401` errors | [`runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md) |
| **Extended Recovery Runbooks** | Lost keystore, compromised validator key, DB corruption, RPC abuse, bad upgrade | [`node/appendices/RECOVERY_AND_RUNBOOKS.md`](../node/appendices/RECOVERY_AND_RUNBOOKS.md) |
| **Upgrade Operations** | Rolling upgrades, `ML-DSA-65` `.sig` verification, rollback | [`operations/UPGRADES.md`](../operations/UPGRADES.md) |
| **Observability Guide** | Interpreting `onxc_*` Prometheus alerts and `slog` JSON logs | [`operations/OBSERVABILITY.md`](../operations/OBSERVABILITY.md) |

## First Five Triage Commands

```bash
curl -fsS http://127.0.0.1:8545/healthz
curl -fsS http://127.0.0.1:8545/readyz
curl -fsS http://127.0.0.1:8545/api/status

curl -fsS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}'

curl -fsS http://127.0.0.1:9090/metrics | grep '^onxc_'
```

> [!TIP]
> Prometheus metrics on `:9090` require `--metrics` or `[metrics] enabled = true`. JSON-RPC checks always require `POST /` (a plain `GET /` returns an error or method-not-allowed).

## Next Steps

- **Run active incident triage:** Open [`runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md).
- **Backup/restore verification:** Review [`operations/NODE_OPERATIONS_GUIDE.md`](../operations/NODE_OPERATIONS_GUIDE.md).
