# API Specification: oenexa-node

The node exposes JSON-RPC 2.0, Coinbase Rosetta 1.4.14, health/status probes,
and optional Prometheus metrics over HTTP. It does **not** expose a REST/gRPC
`/v1` API with id.oenexa.com JWT authentication.

## Authoritative references

- [API reference index](./api/README.md)
- [JSON-RPC methods](./api/JSON_RPC_REFERENCE.md)
- [Rosetta endpoints](./api/ROSETTA_REFERENCE.md)
- [CLI commands](./api/CLI_REFERENCE.md)
- [OpenAPI 3.1 description](./api/v1/openapi.json)

## Default surfaces

| Surface | Address | Notes |
|:--|:--|:--|
| JSON-RPC / Rosetta / probes / status | `127.0.0.1:8545` | Shipped mainnet config binds `0.0.0.0:8545` |
| Prometheus metrics | `0.0.0.0:9090` | Disabled unless `--metrics` or `[metrics] enabled=true` |

Authentication is an optional static Bearer token configured with
`[rpc] auth_token`, not JWT. CLI clients use `--rpc-token` or `ONXC_RPC_TOKEN`.
Per-IP rate limiting is 100 requests/sec with burst 250.
