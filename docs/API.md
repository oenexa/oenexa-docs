# API Specification: `oenexa-node`

> **Prerequisites & Audience:** Application developers, exchange integrators, explorer builders, and operators connecting to **ONX Chain** via [`oenexa-node`](https://github.com/oenexa/oenexa-node). Default bind is `127.0.0.1:8545` (local) or behind TLS termination in production.

`oenexa-node` exposes a unified HTTP/WebSocket API surface alongside an isolated optional Prometheus metrics listener.

## Supported API Surfaces

| Surface | Transport & Endpoint | Default Bind | Auth & Rate Limit |
| :--- | :--- | :--- | :--- |
| **JSON-RPC 2.0** | `POST /` (`39` method names / `26` handlers) | `127.0.0.1:8545` | Optional static Bearer token + `100 RPS` / `250` burst per-IP bucket |
| **Streaming Events** | `GET /ws` (WebSocket) & `GET /api/events` (SSE) | `127.0.0.1:8545` | Protected by RPC auth & rate limit (`max 128` subscribers) |
| **Coinbase Rosetta `1.4.14`** | `16` Data & Construction REST endpoints | `127.0.0.1:8545` | Same auth & `4 MiB` request limit |
| **Health & Node Status** | `GET /healthz`, `/livez`, `/readyz`, `/api/status` | `127.0.0.1:8545` | Probes exempt from auth & rate limits; `/api/status` respects auth |
| **Prometheus Metrics** | `GET /metrics`, `/healthz`, `/livez` | `0.0.0.0:9090` (off by default) | Separate server (`--metrics`); no auth wrapper — firewall or bind locally |

> [!NOTE]
> Authentication uses a constant-time static Bearer token configured via `[rpc] auth_token` (`--rpc-token` or `ONXC_RPC_TOKEN` on CLI clients), **not** JWT. REST/gRPC `/v1` routes with identity-provider JWTs are not part of `oenexa-node`.

## Authoritative API Guides

| Guide | What It Covers | Link |
| :--- | :--- | :--- |
| **API Overview & Headers** | Auth, CORS, `4 MiB` body / `100`-entry batch limits, security headers | [`api/README.md`](../api/README.md) |
| **JSON-RPC 2.0 Reference** | All `onxc_*` & `eth_*` methods, `/ws`, `/api/events`, and live examples | [`api/JSON_RPC_REFERENCE.md`](../api/JSON_RPC_REFERENCE.md) |
| **Rosetta 1.4.14 Reference** | Exchange Data & offline Construction workflow across all `16` endpoints | [`api/ROSETTA_REFERENCE.md`](../api/ROSETTA_REFERENCE.md) |
| **CLI Reference** | `oenexa-node`, `oenexa-cli`, `zk`, `release`, `db`, `healthcheck`, `loadtest`, `onx-bench` | [`api/CLI_REFERENCE.md`](../api/CLI_REFERENCE.md) |
| **OpenAPI 3.1 Schema** | Machine-readable schema for REST/HTTP routes | [`api/v1/openapi.json`](../api/v1/openapi.json) |

## Quick Verification Command

```bash
curl -fsS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_chainInfo","params":[]}'
```

> **Key Takeaways**
> - Use `POST /` for all JSON-RPC 2.0 queries, `/ws` or `/api/events` for live block heads, and the `16` Rosetta routes for exchange custody.
> - Always configure `[rpc] auth_token`, restrict `cors_origins`, and place TLS termination in front of any non-loopback endpoint.

## Next Steps

- **Full API contract:** Continue to [`api/README.md`](../api/README.md) or browse method schemas in [`api/JSON_RPC_REFERENCE.md`](../api/JSON_RPC_REFERENCE.md).
- **Hands-on RPC & Rosetta tutorial:** Try [`06-hands-on-guides/02_rpc_and_rosetta_api_guide.md`](../06-hands-on-guides/02_rpc_and_rosetta_api_guide.md).
