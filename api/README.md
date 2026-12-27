# oenexa-node API Reference

This directory is the authoritative operator/developer reference for the APIs
exposed by `oenexa-node`. The older hands-on guide remains useful as a
walkthrough; where it conflicts with this reference, this reference follows the
current code.

| Document | Contents |
|:--|:--|
| [`JSON_RPC_REFERENCE.md`](./JSON_RPC_REFERENCE.md) | All 42 JSON-RPC 2.0 methods (29 handlers), aliases, exact `*_nano_str` fields, and error codes |
| [`ROSETTA_REFERENCE.md`](./ROSETTA_REFERENCE.md) | Rosetta 1.4.14 endpoints, operation model, construction flow, conformance & errors |
| [`SDK_AND_EXCHANGE_INTEGRATION.md`](./SDK_AND_EXCHANGE_INTEGRATION.md) | Canonical `ONXTX01` wire codec, Go SDK (`pkg/sdk`), TypeScript SDK (`@oenexa/onx-sdk`) & exchange listing guide |
| [`CLI_REFERENCE.md`](./CLI_REFERENCE.md) | `oenexa-node` (incl. `config validate`), `oenexa-cli`, `healthcheck`, and `loadtest` commands |
| [`v1/openapi.json`](./v1/openapi.json) | Machine-readable OpenAPI 3.1 description of the 42-method HTTP surface |

## HTTP surfaces

| Surface | Default bind | Routes | Notes |
|:--|:--|:--|:--|
| Main RPC server | `127.0.0.1:8545` (`[rpc] listen_addr` in both defaults and hardened `configs/mainnet.toml`) | `POST /`, Rosetta routes (16 endpoints), `GET /ws`, `GET /api/events`, `GET /wasm/{asset}`, `GET /healthz`, `GET /livez`, `GET /readyz`, `GET\|HEAD\|OPTIONS /api/status` | Optional Bearer `auth_token` + `admin_token` coexistence; rate limiting applies to non-probe routes (`max 16` concurrent subscribers per IP on `/ws` and `/api/events`) |
| Metrics server | `127.0.0.1:9090` in `configs/mainnet.toml` when `[metrics] enabled=true` or `--metrics` | `GET /metrics`, `GET /healthz`, `GET /livez` | Separate server; bounded Prometheus RPC method labels; no auth/rate-limit wrapper |

Public gateways (`rpc.oenexa.com`, `node.oenexa.com`, `chain.oenexa.com` via `oenexa-infra/caddy/Caddyfile`)
reverse-proxy directly to `oenexa-node:8545` (preserving JSON-RPC `POST` bodies) and return `403` on `/metrics*` and `/actuator/*`.

## Authentication

Authentication is an **optional static Bearer token** (plus optional separate `admin_token` / `admin_methods` scope), not JWT:

```toml
[rpc]
auth_token  = "replace-with-a-long-random-token"
admin_token = "replace-with-a-separate-admin-token"
```

- Client sends `Authorization: Bearer <token>`. `auth_token` and `admin_token` coexist cleanly: administrative diagnostics require `admin_token` when configured.
- Unknown transactions/receipts return explicit JSON-RPC 2.0 `"result": null`.
- Comparison uses `subtle.ConstantTimeCompare`; wrong or missing token returns
  `401` with `WWW-Authenticate: Bearer`.
- `OPTIONS` requests bypass auth for CORS preflight.
- Probes (`/healthz`, `/livez`, `/readyz`) bypass auth and rate limiting.
- CLI clients accept `--rpc-token` or `ONXC_RPC_TOKEN`.

Do not expose the RPC port publicly without auth and TLS termination at a
reverse proxy.

## Rate limits and request limits

| Limit | Value | Behavior |
|:--|:--|:--|
| Per-IP token bucket | 100 requests/sec, burst 250 | `429 rate limit exceeded` |
| JSON-RPC body | 4 MiB | Malformed/oversize requests are rejected |
| JSON-RPC batch | 100 entries | Larger batches are rejected |
| Rosetta body | 4 MiB | Oversize requests rejected |
| Rate-limit key | `RemoteAddr` host | `X-Forwarded-For` is not trusted |

There is currently no TOML setting for rate limits; `SetRateLimit` is used only
in tests. Deployments that need different limits must change the server or put
limiting at the gateway.

## CORS and security headers

`Access-Control-Allow-Origin` is emitted by JSON-RPC and `/api/status` using
`[rpc] cors_origins` (default `http://localhost:3000` and
`http://127.0.0.1:3000`). No wildcard is emitted when auth is enabled.

All main-server responses include:

- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`

## Health, readiness, and status

| Endpoint | Response |
|:--|:--|
| `GET /healthz` | `200` plain text `ok` |
| `GET /livez` | `200` plain text `alive` |
| `GET /readyz` | `200 ready`; `503 not ready` until engine height > 0 and block/state DBs exist |
| `GET /api/status` | JSON with `version`, `network`, `chain_height`, `peer_count`, `pending_tx`, `state_root`, `timestamp`, `online`, `Cache-Control: no-store` |
| `GET /metrics` (metrics port) | Prometheus exposition |

Export metric names include `onxc_chain_height`, `onxc_peer_count`,
`onxc_mempool_size`, `onxc_blocks_produced_total`,
`onxc_transactions_processed_total`, `onxc_fee_burned_nano_onxc_total`,
`onxc_base_fee_nano_onxc`, `onxc_block_production_duration_seconds`,
`onxc_rpc_requests_total{method}`, `onxc_rpc_errors_total{method}`,
`onxc_consensus_round`, and `onxc_latest_block_timestamp_seconds`.

## JSON-RPC error codes

| Code | Meaning |
|--:|:--|
| `-32700` | Parse error |
| `-32600` | Invalid request |
| `-32601` | Method not found |
| `-32602` | Invalid params |
| `-32603` | Internal error (including VM reverts) |

See the linked references for method-by-method details.

> **Key Takeaways**
> - `oenexa-node` exposes JSON-RPC 2.0, Rosetta 1.4.14, WebSocket (`/ws`), SSE (`/api/events`), and health probes on port `8545`, while Prometheus `/metrics` runs isolated on port `9090`.
> - Static Bearer authentication uses constant-time comparison (`subtle.ConstantTimeCompare`), and rate limiting keys on `RemoteAddr` (`100 req/s`, burst `250`).

## Next Steps

- **Inspect every RPC method:** Read [JSON-RPC Reference](./JSON_RPC_REFERENCE.md) or [Rosetta Reference](./ROSETTA_REFERENCE.md).
- **Integrate Go or TypeScript SDKs:** Follow [SDKs, `ONXTX01` Codec & Exchange Listing Guide](./SDK_AND_EXCHANGE_INTEGRATION.md).
- **Run CLI commands locally:** Follow [CLI Reference](./CLI_REFERENCE.md) or [Lab 2: Querying JSON-RPC & Rosetta](../06-hands-on-guides/02_rpc_and_rosetta_api_guide.md).
