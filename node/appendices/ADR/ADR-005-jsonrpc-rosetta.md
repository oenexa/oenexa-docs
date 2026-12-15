# ADR-005: JSON-RPC 2.0 plus Rosetta APIs

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. The node serves JSON-RPC 2.0, Rosetta 1.4.14, probes,
status, and optional Prometheus metrics from current HTTP code. Gaps remain in
default exposure, optional static authentication, CORS policy, compatibility
stubs, and the absence of JWT or REST/gRPC `/v1` APIs.

## Context

Wallets, exchanges, explorers, and operators need machine-readable access to
chain state and transaction submission. The node must expose both native OENEXA
methods and an integration surface suitable for exchange reconciliation.
Deployment assets show a Caddy reverse proxy in front of the node and loopback
binding in production Compose, while the shipped mainnet TOML currently binds
RPC publicly with permissive CORS.

Current code in `internal/rpc/server.go` registers a single `http.ServeMux`
with:

- `POST /` for JSON-RPC 2.0;
- `GET /healthz`, `GET /livez`, `GET /readyz`;
- `GET|HEAD|OPTIONS /api/status`;
- Rosetta Data and Construction routes registered by
  `internal/rosetta/handler.go`.

`internal/rpc/api.go` dispatches native `onxc_*` methods and Web3-compatible
aliases. The OpenAPI 3.1 artifact exists under `oenexa-docs/api/v1/openapi.json`
as documentation, not as a runtime-generated schema.

## Decision

Expose one main HTTP server with:

- JSON-RPC 2.0 as the primary native API;
- Rosetta 1.4.14 Data and Construction APIs on the same server;
- explicit probes and a status endpoint;
- optional static Bearer token authentication on non-probe routes;
- per-IP token-bucket rate limiting, body/batch limits, timeouts, and security
  headers applied by shared middleware;
- a separate metrics server, recorded in [ADR-008](./ADR-008-separate-metrics-server.md).

This decision is implemented in `internal/rpc/server.go`, `internal/rpc/api.go`,
and `internal/rosetta/handler.go`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| REST `/v1` | No REST API router is registered in the node; OpenAPI is a doc artifact only. | `Not implemented / no code evidence` |
| gRPC `/v1` | No gRPC server, protobuf service, or grpc-go dependency is present. | `Not implemented / no code evidence` |
| JWT / RFC 9068 auth | Current auth is a static Bearer token compared in constant time; no JWT parser or issuer exists. | `Not implemented / no code evidence` |
| WebSocket & SSE streaming | RFC 6455 `GET /ws` (`eth_subscribe` / `newHeads`) and SSE `GET /api/events` (`max 128` subscribers) implemented in `internal/rpc/stream.go`. | `Implemented` |
| Rosetta-only API | Native wallet/CLI methods require JSON-RPC; Rosetta lacks native quantum telemetry and some OENEXA methods. | Rejected by current code |

## Consequences

Positive:

- Familiar JSON-RPC and Web3-compatible method names lower client integration
  cost.
- Rosetta Construction routes support exchange-style offline signing flows.
- Probes bypass auth/rate limits so container orchestration can check liveness.
- Shared middleware gives one place for limits, headers, and token checks.
- Error codes follow JSON-RPC 2.0 conventions.

Negative / accepted constraints:

- Shipped `configs/mainnet.toml` sets `listen_addr = "0.0.0.0:8545"`,
  `cors_origins = ["*"]`, and no `auth_token`; gateway/firewall enforcement is
  required.
- Bearer auth is a single static token, not per-client credentials or JWT.
- Rate limiting is keyed by `RemoteAddr`, not `X-Forwarded-For`; distributed
  clients evade per-IP limits.
- Delegation queries (`onxc_getDelegations`, `onxc_getTotalDelegated`) query the live `DelegationManager` wired by `init_consensus.go` (`init_network.go:294`).
- Shielded state-changing paths require explicit `[zk] enabled = true` and valid pinned `VerifyingKeys` (plus ML-DSA-65 `ceremony_manifest.json` verification when `require_audit_manifest = true`); defaults remain fail-closed (`enabled = false`) until external audit & MPC ceremony completion.
- All 16 Rosetta endpoints including `/construction/parse` are mounted in `internal/rosetta/handler.go`.
- `/api/status` `online:true` only means the endpoint answered; it does not
  prove sync.

## Security implications

- **Implemented**: 4 MiB request body cap, 100-entry JSON-RPC batch cap, 100
  RPS/250 burst token bucket, 30s read/write timeouts, 5s header timeout, 64 KiB
  max headers, constant-time Bearer comparison, `nosniff`, frame-deny, and
  referrer policy headers.
- **Partial**: auth is optional and probes bypass it; CORS is permissive by
  shipped config; metrics are outside this middleware.
- **Residual**: expensive `onxc_call`/Rosetta requests are not separately costed;
  public exposure without gateway controls can leak chain/account data or permit
  resource abuse.
- Invariants that must remain true: probes must stay cheap and unauthenticated
  for orchestrators; non-probe routes must pass the same middleware; receipts
  must not report success when execution results are unavailable; no client
  identity claim from headers should bypass `RemoteAddr` limiting.

## Operational implications

- Bind RPC to loopback or enforce equivalent gateway/firewall policy.
- Set `auth_token` before any non-loopback exposure; rotate it through the
  operator secret channel.
- Restrict `cors_origins` to known browser origins.
- Monitor HTTP 401/429 rates and `onxc_call` latency.
- Use `healthcheck` for RPC-level smoke checks and `/readyz` for readiness;
  never rely on `online:true` alone.
- Exchanges using Rosetta pin the supported network identifier and can use all 16 endpoints including `/construction/parse` to validate unsigned and signed transactions.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/rpc ./internal/rosetta
go test -mod=readonly -run='^$' -fuzz=FuzzJSONRPCDispatch -fuzztime=5s ./internal/rpc
curl -fsS http://127.0.0.1:8545/healthz
curl -fsS -X POST -H 'Content-Type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}' \
  http://127.0.0.1:8545/
healthcheck http://127.0.0.1:8545/
```

Expected outputs: RPC/Rosetta tests pass; fuzz run ends with `PASS`; health
returns `ok`; block-height call returns a JSON-RPC result; healthcheck exits 0.
Security regression tests cover auth/rate limits. CI runs the full race suite.

## Source anchors

- `internal/rpc/server.go` (`NewServer`, `withSecurityAndRateLimit`,
  `authorized`, `allowIP`, `clientIP`, probe handlers, `/api/status`)
- `internal/rpc/api.go` (method dispatcher, `SendRawTransaction`, `Call`)
- `internal/rpc/server_test.go`, `internal/rpc/security_test.go`
- `internal/rosetta/handler.go` (`RegisterRoutes`)
- `internal/rosetta/mainnet_audit_test.go`, `internal/rosetta/rosetta_hardening_test.go`
- `internal/rpc/quantum_telemetry.go`
- `configs/mainnet.toml`, `Caddyfile`, `docker-compose.prod.yml`
- `oenexa-docs/api/JSON_RPC_REFERENCE.md`,
  `oenexa-docs/api/ROSETTA_REFERENCE.md`,
  `oenexa-docs/api/v1/openapi.json`
- `.github/workflows/ci.yml` (`FuzzJSONRPCDispatch`)

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-008](./ADR-008-separate-metrics-server.md) for the separate
  metrics port; [`DIAGRAMS.md` §12](../DIAGRAMS.md#12-api-surface-specification-map)
  for the full surface map; [`THREAT_MODEL.md` §4.2](../THREAT_MODEL.md#42-rpc-abuse)
  for RPC abuse.

## Coverage checklist

| Required ADR section | Section |
|:--|:--|
| Status | Status |
| Context | Context |
| Decision | Decision |
| Alternatives | Alternatives |
| Consequences | Consequences |
| Security implications | Security implications |
| Operational implications | Operational implications |
| Verification | Verification |
| Source anchors | Source anchors |
| Supersedes/Related | Supersedes/Related |
