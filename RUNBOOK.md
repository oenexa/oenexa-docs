# Operations Runbook: oenexa-node

## Escalation

| Level | Owner |
|:--|:--|
| Level 1 | SRE / validator on-call |
| Level 2 | oenexa-node domain lead |
| Level 3 | Security and consensus engineering |

## Primary runbooks

- [RB-001: Service Degradation](./runbooks/RB-001-service-degradation.md)
- [Upgrade Operations](./operations/UPGRADES.md)
- [Observability and alerting](./operations/OBSERVABILITY.md)
- [Backup/restore and restart checklist](./operations/NODE_OPERATIONS_GUIDE.md)

## First five commands

```bash
curl -fsS http://127.0.0.1:8545/healthz
curl -fsS http://127.0.0.1:8545/readyz
curl -fsS http://127.0.0.1:8545/api/status

curl -fsS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}'

curl -fsS http://127.0.0.1:9090/metrics | grep '^onxc_'
```

Metrics require `--metrics` or `[metrics] enabled=true`. A plain `GET /` is not
a valid JSON-RPC check; use POST. The legacy `/api/health/live` and
`/api/health/ready` paths do not exist.
