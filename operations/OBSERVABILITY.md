# Node Observability

## 1. HTTP probes and status

The main RPC server (default `127.0.0.1:8545`) exposes:

| Endpoint | Method | Auth/rate limit | Response |
|:--|:--|:--|:--|
| `/healthz` | GET | exempt | `200` plain text `ok` |
| `/livez` | GET | exempt | `200` plain text `alive` |
| `/readyz` | GET | exempt | `200 ready` or `503 not ready` |
| `/api/status` | GET, HEAD, OPTIONS | enforced when configured | JSON status with `Cache-Control: no-store` |
| `/` | POST | enforced | JSON-RPC 2.0 |
| Rosetta routes | POST | enforced | Rosetta 1.4.14 |

`/readyz` requires the consensus engine to report height greater than zero and
both block and state databases to be open.

`/api/status` returns:

```json
{
  "version": "v1.0.0",
  "network": "mainnet",
  "chain_height": 42,
  "peer_count": 3,
  "pending_tx": 0,
  "state_root": "0x...",
  "timestamp": 1764489600,
  "online": true
}
```

`online:true` means the endpoint responded; it does not prove the node is
synced. Combine it with `/readyz`, peer count, and height progression.

The `healthcheck` binary POSTs `onxc_blockHeight` to the RPC endpoint and only
checks for HTTP 200. It does not inspect the JSON-RPC error field. Kubernetes
manifests use `/readyz` and `/livez` directly.

## 2. Metrics server

Metrics are disabled by default. Enable with:

- CLI: `oenexa-node start --metrics --metrics-addr 127.0.0.1:9090`
- Config: `[metrics] enabled = true`, `listen_addr = "127.0.0.1:9090"`

The metrics server exposes `/metrics`, `/healthz`, and `/livez`. It has no Bearer
auth or rate-limit wrapper; bind it to loopback or a private network.

Exported `onxc_*` metrics:

| Metric | Meaning |
|:--|:--|
| `onxc_chain_height` | Current chain height |
| `onxc_peer_count` | Connected P2P peers |
| `onxc_mempool_size` | Pending transactions |
| `onxc_blocks_produced_total` | Blocks produced by this node |
| `onxc_transactions_processed_total` | Processed transactions |
| `onxc_fee_burned_nano_onxc_total` | Cumulative burned fees |
| `onxc_base_fee_nano_onxc` | Current base fee |
| `onxc_block_production_duration_seconds` | Block production timing |
| `onxc_rpc_requests_total{method}` | RPC requests by bounded known method label (`"unknown"` bucket for invalid names) |
| `onxc_rpc_errors_total{method}` | RPC errors by bounded known method label |
| `onxc_consensus_round` | Current consensus round |
| `onxc_latest_block_timestamp_seconds` | Timestamp of latest block |

Prometheus scrape example:

```yaml
scrape_configs:
  - job_name: oenexa-node
    static_configs:
      - targets: ["127.0.0.1:9090"]
```

Do not write alerts against `http_requests_total{service="oenexa-node"}`; the
node does not export that metric or label. Use `onxc_rpc_requests_total` and
`onxc_rpc_errors_total` with the `method` label. `up` is supplied by Prometheus
itself and has no `service` label unless you add one in the scrape config.

## 3. Logging

The node configures `slog` JSON logging to stderr with log levels
`debug|info|warn|error` from `[node] log_level`. Some lifecycle messages still
use prefixed standard-library logging with timestamps.

Recommended collector fields:

- service: `oenexa-node`
- network: from `/api/status`
- chain height: from `onxc_chain_height`
- peer count: from `onxc_peer_count`

## 4. Useful checks

```bash
# Liveness
curl -fsS http://127.0.0.1:8545/healthz

# Readiness
curl -fsS http://127.0.0.1:8545/readyz

# Status summary
curl -fsS http://127.0.0.1:8545/api/status

# Height via JSON-RPC (POST required)
curl -fsS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}'

# Metrics
curl -fsS http://127.0.0.1:9090/metrics | grep '^onxc_'
```

A plain `GET http://127.0.0.1:8545/` is not a valid JSON-RPC health check; the
root endpoint is POST-only.

## 5. Shipped Prometheus alert rules (`monitoring/prometheus/rules.yaml`)

`oenexa-node/monitoring/prometheus/rules.yaml` ships **7 production alert rules** backed strictly by exported `onxc_*` metrics:

| Alert Name | Severity | PromQL Expression | For | Meaning |
|:--|:--|:--|:--|:--|
| `ServiceDown` | `critical` | `up{service="oenexa-node"} == 0` | `1m` | Prometheus target unreachable |
| `BlockProductionStalled` | `critical` | `(time() - onxc_latest_block_timestamp_seconds) > 30` | `1m` | No new committed block for `> 30s` (target `2s`) |
| `ConsensusRoundEscalation` | `warning` | `onxc_consensus_round >= 2` | `30s` | Proposer timeouts or network partition view-changes |
| `LowPeerCount` | `warning` | `onxc_peer_count < 2` | `5m` | Eclipse or peer isolation risk |
| `HighRPCErrorRatio` | `warning` | `(sum(rate(onxc_rpc_errors_total[5m])) / clamp_min(sum(rate(onxc_rpc_requests_total[5m])), 1e-6)) > 0.05 and sum(rate(onxc_rpc_requests_total[5m])) > 0.1` | `2m` | JSON-RPC error ratio `> 5%` |
| `MempoolSaturation` | `warning` | `onxc_mempool_size > 80000` | `2m` | Mempool exceeded `80%` of `100,000` tx cap |
| `SlowBlockProduction` | `warning` | `histogram_quantile(0.95, sum(rate(onxc_block_production_duration_seconds_bucket[5m])) by (le)) > 5` | `3m` | `p95` block interval exceeded `5s` |

Tune thresholds per network; a validator with no peers and a fresh syncing node
have different normal states. Public Caddy gateways (`oenexa-infra/caddy/Caddyfile`)
block `/metrics*` and `/actuator/*` with HTTP `403`.

> [!TIP]
> Do not write alert rules targeting `http_requests_total{service="oenexa-node"}`; monitor `onxc_rpc_requests_total{method}` and `onxc_rpc_errors_total{method}` instead.

## Next Steps

- **Immediate degradation triage:** [`../runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md)
- **Node startup, backup & config reference:** [`NODE_OPERATIONS_GUIDE.md`](./NODE_OPERATIONS_GUIDE.md)
