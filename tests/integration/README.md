# Integration Tests

Integration tests in `oenexa-node` wire two or more real subsystems together
while still running inside one Go test process. They are slower than unit tests
and may bind ephemeral TCP ports or use an in-memory LevelDB instance, but they
do not require a separately deployed cluster.

## Coverage map

| Subsystem pair | Representative files | What is verified |
|:--|:--|:--|
| libp2p gossip + sync | `internal/p2p/libp2p_integration_test.go`, `security_regression_test.go` | real libp2p hosts, mesh convergence, gossip topics, reputation/ban behavior |
| VM + state | `internal/vm/vm_integration_test.go`, `internal/vm/instrument_fuzz_test.go` | WASM execution, gas metering, host functions, rollback on failure |
| Rollup + node state | `internal/rollup/rollup_integration_test.go` | batch sequencing and pre/post-root behavior |
| State + storage | `internal/state/parallel_processor_test.go`, `internal/storage/vm_code_persistence_test.go`, `internal/storage/chaos_corruption_test.go` | parallel execution, persisted VM bytecode, recovery from corrupted data |
| Node lifecycle + RPC + upgrade | `internal/node/node_extended_test.go`, `shutdown_slog_test.go`, `internal/upgrade/manager_test.go` | startup/shutdown, HTTP release fixtures, config wiring, scheduler/manager interaction |
| Shielded state + Turnstile | `internal/shielded/shielded_test.go`, `internal/state/security_regression_test.go` | note/nullifier invariants and supply conservation |

## Running

```bash
# From oenexa-node/
GOWORK=off GOTOOLCHAIN=local go test -count=1 ./internal/p2p ./internal/vm ./internal/rollup ./internal/state ./internal/storage ./internal/node ./internal/upgrade
```

For timing-sensitive libp2p tests, allow warm-up time; the suite uses a manual
connection and short sleeps to avoid mDNS flakiness. See the skip/flake table
in [`../README.md`](../README.md).

## Boundary with end-to-end tests

Integration tests stop short of a full wallet → mempool → BFT → RPC lifecycle.
For that, use the in-process scenarios documented in
[`../e2e/README.md`](../e2e/README.md). For unit-only package behavior, use
[`../unit/README.md`](../unit/README.md).
