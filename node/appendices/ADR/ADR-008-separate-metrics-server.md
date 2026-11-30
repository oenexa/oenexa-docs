# ADR-008: Separate Metrics HTTP Server

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. Prometheus metrics are served by a separate HTTP server
that is disabled by default. Gaps remain in authentication/rate limiting,
shipped default bind address, and the absence of distributed tracing.

## Context

Operators need counters and gauges for height, peers, mempool size, produced
blocks, transactions, fees, base fee, consensus round, and latest block
timestamp. Putting `/metrics` on the main RPC mux would couple observability to
RPC authentication, rate limiting, CORS handling, and client-facing route
changes. A separate server allows metrics to be bound to a private interface or
disabled entirely.

Current code in `internal/metrics/metrics.go` registers Prometheus collectors
with `promauto`, builds a small mux with `/metrics`, `/healthz`, and `/livez`,
and starts it with `Serve(ctx, addr)` when `cfg.Metrics.Enabled` is true.
`internal/config/config.go` defaults metrics to disabled on `0.0.0.0:9090`.
`docker-compose.prod.yml` publishes node metrics only on loopback and uses a
monitoring profile for Prometheus/Grafana. `Caddyfile` blocks public `/metrics*`
paths at the edge.

There is no OpenTelemetry, Jaeger, Zipkin, or trace-ID propagation in the Go
source.

## Decision

Serve observability metrics from a dedicated HTTP server:

- metrics disabled by default;
- `GET /metrics` via `promhttp.Handler()`;
- lightweight `/healthz` and `/livez` on the metrics mux;
- optional startup through `[metrics] enabled` or `--metrics`;
- bind address configurable via `[metrics] listen_addr` or `--metrics-addr`;
- no dependency on the main RPC server's middleware or lifecycle.

This decision is implemented in `internal/metrics/metrics.go`, configured in
`internal/config/config.go`, and started in `internal/node/node.go` (`Start`).

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| `/metrics` on the main RPC mux | Would couple metrics to JSON-RPC/Rosetta middleware and auth policy. | Rejected by current code |
| Prometheus Pushgateway | No push client or gateway config exists; scraping is used. | `Not implemented / no code evidence` |
| OpenTelemetry Collector / distributed tracing | No OTel dependencies or trace propagation exist. | `Not implemented / no code evidence` |
| Log-only observability | Logs exist, but current code also exposes Prometheus counters/gauges. | Rejected by current code |
| Metrics always enabled | Current default is disabled, requiring explicit operator opt-in. | Rejected by current code |

## Consequences

Positive:

- Metrics can be kept on a private network while RPC uses a different exposure
  policy.
- Disabling metrics does not affect consensus, P2P, or RPC.
- The mux is minimal and predictable: `/metrics`, `/healthz`, `/livez`.
- Container deployment can publish metrics on loopback and block it at Caddy.

Negative / accepted constraints:

- The metrics server has no auth/rate-limit wrapper.
- Default bind address is `0.0.0.0:9090`; operators must bind loopback or use
  network policy.
- Metrics are counters/gauges only; there are no distributed traces or spans.
- No published TPS SLA or alert threshold is enforced.
- `/healthz` on the metrics mux always returns `ok` and is not a readiness
  signal for consensus.

## Security implications

- **Implemented**: opt-in startup, configurable bind address, separate mux with
  only observability routes, short timeouts (5s header/read, 10s write).
- **Partial**: production Compose binds metrics to loopback, but shipped
  `configs/mainnet.toml` uses `0.0.0.0:9090` and the server itself has no auth.
- **Residual**: exposing metrics can reveal peer count, height, mempool size,
  fees, and operational state; unauthenticated scrapes consume resources.
- Invariants that must remain true: metrics must not feed consensus decisions;
  metrics exposure must be treated as an operator-controlled trust boundary;
  the metrics liveness route must not be mistaken for `/readyz`.

## Operational implications

- Prefer `--metrics-addr 127.0.0.1:9090` or a private scrape network.
- Keep Caddy `/metrics*` deny rules if the gateway is public.
- Scrape `onxc_*` metrics and alert on height stagnation, peer loss, and
  abnormal mempool/fee behavior.
- Use the main RPC `/readyz` for readiness, not the metrics `/healthz`.
- Do not describe logs, probes, and metrics as distributed tracing.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/metrics
curl -fsS http://127.0.0.1:9090/metrics | grep '^onxc_'
curl -fsS http://127.0.0.1:9090/healthz
curl -fsS http://127.0.0.1:9090/livez
```

Expected outputs: metrics tests pass; `/metrics` exposes `onxc_*` series when
enabled; health/live return `ok`. CI runs the full race suite, which exercises
metrics updates in node lifecycle tests. Container verification uses
`docker-compose.prod.yml` with the `monitoring` profile and loopback mappings.

## Source anchors

- `internal/metrics/metrics.go` (collector definitions, `newMetricsServer`,
  `Serve`)
- `internal/config/config.go` (`MetricsConfig`, `Default`)
- `internal/node/node.go` (`Start` metrics spawn, `blockLoop` metric updates)
- `configs/mainnet.toml`, `configs/prometheus.yml`
- `docker-compose.prod.yml`, `Caddyfile`
- `internal/metrics/metrics_test.go`, `internal/metrics/metrics_hardening_test.go`
- `oenexa-docs/operations/OBSERVABILITY.md`

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-005](./ADR-005-jsonrpc-rosetta.md) for the main HTTP surface;
  [`TESTING_EVIDENCE.md` §8](../TESTING_EVIDENCE.md#8-evidence-explicitly-absent)
  for absent distributed traces; [`THREAT_MODEL.md` §2](../THREAT_MODEL.md#2-trust-boundaries)
  for the metrics trust boundary.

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
