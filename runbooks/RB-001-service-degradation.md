# RB-001: Mitigating `oenexa-node` Service Degradation

> **Prerequisites & Audience:** On-call SREs and validator operators diagnosing stalled block height, failed `/readyz` checks, peer drops, or RPC rate-limit/auth errors on **ONX Network**.

## 1. Symptoms

- Prometheus `up == 0` for the node target, or `/readyz` repeatedly returns `503 not ready`.
- Chain height (`onxc_blockHeight` / `chain_height`) stops advancing.
- Peer count drops to `0` or GossipSub stops delivering transactions/blocks.
- RPC error rate rises, requests time out, or clients receive `429 rate limit exceeded`.
- Validator misses blocks or logs elevated BFT consensus rounds.

> [!CAUTION]
> **Critical Safety Rules Before Taking Action**
> - Confirm whether the node is an active validator before restarting; restarting mid-round can drop duties — coordinate with peer operators where possible.
> - **Never** delete LevelDB directories to "fix" corruption; always run `oenexa-node db verify` and take a backup first.
> - **Never** pass `--password` flags on the CLI (use `ONXC_PASSWORD` env var), and remember `db backup` excludes `keystore.json` and `validator_hwm.json`.

## 2. Visual Triage Flow

```mermaid
flowchart TD
    Start["Alert: Service Degraded"] --> H{"GET /healthz ok?"}
    H -- "No" --> Proc["Inspect systemd / Docker / K8s logs & restart gracefully"]
    H -- "Yes" --> R{"GET /readyz 200?"}
    R -- "503" --> Sync["Wait for catch-up sync or check LevelDB permissions"]
    R -- "200" --> P{"peer_count > 0?"}
    P -- "No" --> Net["Check port 8765 firewall, ExternalAddr & multiaddr seeds"]
    P -- "Yes" --> Height{"chain_height advancing?"}
    Height -- "No" --> Cons["Check validator key, HWM logs & BFT round stalls"]
    Height -- "Yes" --> HTTP["Inspect HTTP 401/429 rate limits (100 rps / 250 burst)"]
```

## 3. Immediate Triage Commands

### Step 1: Process and Container Logs

```bash
# systemd
sudo systemctl status oenexa-node --no-pager
journalctl -u oenexa-node --since '30 minutes ago' --no-pager | tail -200

# Docker Compose
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=200 oenexa-node

# Kubernetes
kubectl get pods -n <namespace> -l app.kubernetes.io/name=oenexa-node
kubectl logs -n <namespace> -l app.kubernetes.io/name=oenexa-node --tail=200
```

### Step 2: Probes, Chain Height & Metrics

```bash
curl -sv http://127.0.0.1:8545/healthz
curl -sv http://127.0.0.1:8545/livez
curl -sv http://127.0.0.1:8545/readyz
curl -sv http://127.0.0.1:8545/api/status

curl -fsS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}'

curl -fsS http://127.0.0.1:9090/metrics | grep '^onxc_'
```

## 4. Diagnostic Interpretation Matrix

| Observation | Likely Cause | Immediate Next Action |
| :--- | :--- | :--- |
| `/healthz` fails | Process crashed or `--rpc-listen` bind mismatch | Restart service gracefully; verify config & ports |
| `/healthz` OK, `/readyz` `503` | Node still syncing, height `0`, or DB unavailable | Inspect sync logs & disk permissions; wait for catch-up |
| Height flat, `peers > 0` | Consensus quorum stall or validator signer/HWM mismatch | Inspect BFT round logs, `validator_hwm.json`, and peer quorum |
| Height flat, `peers = 0` | Network partition or invalid bootstrap multiaddr | Check firewall on TCP `8765`, `external_addr`, or `enable_dht` |
| HTTP `429` responses | Per-IP rate limit exhausted (`100 RPS` / `250` burst) | Identify high-rate caller or adjust reverse-proxy gateway batching |
| HTTP `401` responses | Missing or mismatched static Bearer token | Supply `--rpc-token` / `ONXC_RPC_TOKEN` matching `[rpc] auth_token` |
| CPU / memory spike | Heavy `OenexaVM` WASM calls, indexing, or LevelDB compaction | Inspect `onxc_*` metrics; avoid `kill -9` until state flushes |

## 5. Recovery Actions

### Controlled Graceful Restart

```bash
# systemd
sudo systemctl restart oenexa-node

# Docker Compose
docker compose -f docker-compose.prod.yml restart oenexa-node

# Kubernetes
kubectl rollout restart deployment/<node-deployment> -n <namespace>
```

> [!TIP]
> `oenexa-node` traps `SIGINT`/`SIGTERM`, shutting down RPC, closing P2P, waiting up to `5s` for tracked goroutines, and flushing VM/LevelDB cleanly. Always prefer graceful restart over `kill -9`.

### Offline Database Verification & Backup Recovery

Stop the node cleanly first, then run:

```bash
oenexa-node --datadir /var/lib/oenexa db verify
oenexa-node --datadir /var/lib/oenexa db backup --out /backup/oenexa-incident-$(date +%F)
```

If verification fails, restore from the last known-good backup (keeping your existing `keystore.json` and `validator_hwm.json` intact):

```bash
oenexa-node --datadir /var/lib/oenexa db restore --from /backup/<good-backup>
oenexa-node --datadir /var/lib/oenexa db reindex
```

### Rollback After a Faulty Upgrade

1. Stop the node gracefully.
2. Restore `<executable>.old` if binary auto-apply created it.
3. Restore the pre-upgrade DB backup only if schema incompatibility is confirmed.
4. Restart and verify `/readyz` (`200`), `chain_height` progression, and `peer_count`.

See [`../operations/UPGRADES.md`](../operations/UPGRADES.md) for verified release rollback steps (`oenexa-node release verify`).

## 6. Escalation Checklist

Collect these artifacts before escalating to the validator/network engineering lead (especially if `>= 2` validators are impacted or consensus safety is at risk):

- Node software version (`onxc_chainInfo` / `/api/status`)
- Target network ID & current `chain_height`
- Last `200` log lines and `/readyz` + `peer_count` state
- Recent upgrade/config delta (with `[rpc] auth_token` and passphrases redacted)

## Next Steps

- **Full incident catalog (lost keystore, compromised key, DB corruption):** [`../node/appendices/RECOVERY_AND_RUNBOOKS.md`](../node/appendices/RECOVERY_AND_RUNBOOKS.md).
- **Observability & alert definitions:** [`../operations/OBSERVABILITY.md`](../operations/OBSERVABILITY.md).
