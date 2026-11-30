# RB-001: Mitigating oenexa-node Service Degradation

## Symptoms

- Prometheus `up == 0` for the node target, or `/readyz` repeatedly returns 503.
- Chain height stops advancing.
- Peer count drops to zero or gossip stops delivering transactions/blocks.
- RPC error rate rises, requests time out, or clients receive 429 responses.
- Validator misses blocks or reports elevated consensus rounds.

## Safety rules

- Confirm whether the node is a validator before restarting. A restart during a
  consensus round can cause missed duties; coordinate with other operators
  where possible.
- Do not delete LevelDB data to "fix" corruption. Take a backup first.
- Do not put keystore passwords on the command line.

## Immediate triage

```bash
# 1. Process and resource state (systemd)
sudo systemctl status oenexa-node --no-pager
journalctl -u oenexa-node --since '30 minutes ago' --no-pager | tail -200

# Compose
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=200 node

# Kubernetes
kubectl get pods -n <namespace> -l app.kubernetes.io/name=oenexa-node
kubectl logs -n <namespace> -l app.kubernetes.io/name=oenexa-node --tail=200
```

```bash
# 2. Probes
curl -sv http://127.0.0.1:8545/healthz
curl -sv http://127.0.0.1:8545/livez
curl -sv http://127.0.0.1:8545/readyz
curl -sv http://127.0.0.1:8545/api/status
```

```bash
# 3. Chain progression via JSON-RPC
curl -fsS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}'
```

```bash
# 4. Metrics (if enabled)
curl -fsS http://127.0.0.1:9090/metrics | grep '^onxc_'
```

## Interpret the result

| Observation | Likely cause | Next action |
|:--|:--|:--|
| `/healthz` fails | Process down or RPC bind changed | Restart service; verify `--rpc-listen`/config |
| `/healthz` works, `/readyz` 503 | Still syncing, engine height 0, or DB unavailable | Check logs and data dir permissions; wait for sync |
| Height flat, peers > 0 | Consensus stuck or validator key issue | Inspect consensus logs, signer/HWM, and peer gossip |
| Height flat, peers = 0 | P2P partition or bad bootstrap addresses | Check multiaddr format and firewall on 8765 |
| 429 responses | Per-IP rate limit exhausted | Identify caller; rate limits are 100 rps / burst 250 |
| 401 responses | Missing/wrong Bearer token | Set `--rpc-token` or `ONXC_RPC_TOKEN` |
| CPU/memory spike | WASM execution, indexing, or database compaction | Inspect metrics/logs; avoid killing the process until state is saved |

## Recovery actions

### Controlled restart

```bash
# systemd
sudo systemctl restart oenexa-node

# Compose
docker compose -f docker-compose.prod.yml restart node

# Kubernetes
kubectl rollout restart deployment/<node-deployment> -n <namespace>
```

The node handles `SIGINT`/`SIGTERM` by closing RPC, closing P2P, waiting up to
five seconds for tracked goroutines, then closing VM and LevelDBs. Always prefer
graceful restart over `kill -9`.

### Database verification

Stop the node, then run:

```bash
oenexa-node --datadir /var/lib/oenexa db verify
oenexa-node --datadir /var/lib/oenexa db backup --out /backup/oenexa-incident-$(date +%F)
```

If verification fails, restore from the last known-good backup:

```bash
oenexa-node --datadir /var/lib/oenexa db restore --from /backup/<good-backup>
oenexa-node --datadir /var/lib/oenexa db reindex
```

Remember that DB backups do not include the keystore, config, or
`validator_hwm.json`.

### Bad release or upgrade

If degradation started immediately after an upgrade:

1. Stop the node gracefully.
2. Restore `<executable>.old` if auto-apply created it.
3. Restore the pre-upgrade database backup if a migration is suspected.
4. Restart and verify `/readyz`, height progression, and peer count.

See [`../operations/UPGRADES.md`](../operations/UPGRADES.md) for rollback detail.

## Escalation

Collect before escalating:

- node version from `onxc_chainInfo` or `/api/status`;
- network and chain height;
- last 200 log lines;
- `/readyz` result and peer count;
- recent deploy/upgrade change;
- config with secrets removed.

Escalate to the validator/network lead when more than one validator is affected
or when consensus safety may be impacted.
