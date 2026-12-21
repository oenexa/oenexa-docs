# oenexa-node Test Strategy

This directory documents how the `oenexa-node` repository is tested. It is a
documentation-only companion to the node code; the executable suites live in
[`oenexa-node`](https://github.com/oenexa/oenexa-node), not in `oenexa-docs`.

| Subdirectory | Purpose |
|:--|:--|
| [`unit/`](./unit/README.md) | Colocated package tests, hardening/security regressions, benchmarks, and property tests |
| [`integration/`](./integration/README.md) | Tests that wire two or more real subsystems together |
| [`e2e/`](./e2e/README.md) | In-process full-lifecycle scenarios and Ginkgo BDD specs |

## Test inventory (`go 1.27.5`, Phases 7.1–7.10)

| Area | Tests |
|:--|--:|
| `internal/**` | 175 `*_test.go` files (`668 Test*`, `14 Fuzz*`, `24 Benchmark*`) |
| `cmd/**` | 17 `*_test.go` files (`34 Test*`) |
| `test/**` | 13 `*_test.go` files (`10 Test*`, `4 Fuzz*`, `1 Benchmark*`) |
| `deploy/extractions/oenexa-identity/**` | 2 `*_test.go` files (`10 Test*`, nested Go module) |
| **Total** | **207** test files, **722** `Test*`, **18** `Fuzz*`, and **25** `Benchmark*` functions |

Naming conventions in the node repo:

- `*_test.go` — baseline unit tests
- `*_extended_test.go`, `*_more_test.go` — additional coverage of existing code paths
- `*_hardening_test.go`, `*_security_regression_test.go`, `*_mainnet_audit_test.go` — adversarial and audit-driven cases
- `chaos_*_test.go`, `*_concurrent_test.go` — fault injection and concurrency cases
- `*_integration_test.go`, `real_scenario_test.go`, `test/bdd/` — integration and end-to-end coverage
- `bench_test.go`, `tps_benchmark_test.go` — performance measurements
- `fuzz_test.go`, `instrument_fuzz_test.go` — Go fuzz targets

There are no `//go:build` constraints on test files. Platform-specific code is
isolated in non-test files such as `internal/upgrade/reexec_unix.go` and
`reexec_windows.go`.

## Local commands

Run from the `oenexa-node` repository root. The parent workspace at
`../go.work` does not include this module, so `GOWORK=off` is required locally.

```bash
# Standard suite (what local contributors normally run)
GOWORK=off GOTOOLCHAIN=local go test -count=1 ./...
GOWORK=off GOTOOLCHAIN=local go vet ./...
GOWORK=off GOTOOLCHAIN=local go build ./...

# Race suite — requires CGO_ENABLED=1 and a working C compiler
GOWORK=off GOTOOLCHAIN=local CGO_ENABLED=1 go test -mod=readonly -race -count=1 -timeout 5m ./...
GOWORK=off GOTOOLCHAIN=local CGO_ENABLED=1 go test -mod=readonly -race -count=1 \
  ./deploy/extractions/oenexa-identity/...  # run from that directory with GOWORK=off
```

The nested identity module has its own `go.mod` and is not included by
`go test ./...` from the node root.

### Environment caveats

- `go.mod` requires Go `1.27.5`; CI uses `go-version-file: go.mod`.
- `GOWORK=off` is needed locally because `../go.work` omits `oenexa-node`.
  Docker builds and `scripts/run-local.*` already set this.
- Production builds set `CGO_ENABLED=0`. Race testing is the exception: it
  needs `CGO_ENABLED=1` plus `gcc`/Clang. A plain `go test -race` fails with
  `-race requires cgo` when CGO is disabled (as it is in some local shells).
- CI runs on a clean Linux checkout, so it does not need `GOWORK=off`.

## CI parity

Source of truth: `oenexa-node/.github/workflows/ci.yml`.

```bash
go mod verify
go build -mod=readonly -trimpath ./...
go vet -mod=readonly ./...

# Enforce <385-line single-responsibility cap, static security, and lint gates
golangci-lint run ./...
gosec ./...
govulncheck ./...

go test -mod=readonly -race -count=1 -timeout 5m ./...
(cd deploy/extractions/oenexa-identity && go test -mod=readonly -race -count=1 ./...)

# Chaos, soak & Policy Sec. 21 reproducible benchmark suite
make chaos
make soak
make bench-suite
```

CI runs on `ubuntu-latest` using `scripts/delta-check.sh` to select delta tests/fuzzing on pull requests or full verification on pushes, enforcing `< 385` lines per `.go` source file alongside `golangci-lint@v2.15.0`, `gosec@v2.30.0`, and `govulncheck`.

### Fuzz smoke tests

CI gives each of six targets five seconds with ordinary tests suppressed:

```bash
go test -mod=readonly -run='^$' -fuzz=FuzzTransactionValidate -fuzztime=5s ./internal/core
go test -mod=readonly -run='^$' -fuzz=FuzzBinaryBlockDecode -fuzztime=5s ./internal/storage
go test -mod=readonly -run='^$' -fuzz=FuzzP2PPacketDecode -fuzztime=5s ./internal/p2p
go test -mod=readonly -run='^$' -fuzz=FuzzJSONRPCDispatch -fuzztime=5s ./internal/rpc
go test -mod=readonly -run='^$' -fuzz=FuzzWASMInstrumentGas -fuzztime=5s ./internal/vm
go test -mod=readonly -run='^$' -fuzz=FuzzTransactionGobDecode -fuzztime=5s ./test
```

Additional fuzz targets are not smoke-fuzzed by CI:

| Target | Location |
|:--|:--|
| `FuzzNextBaseFee` | `internal/core/fuzz_test.go` |
| `FuzzTransactionUnmarshalJSON` | `internal/core/fuzz_test.go` |
| `FuzzBlockUnmarshalJSON` | `internal/core/fuzz_test.go` |
| `FuzzNextBaseFeeOverflowBounds` | `internal/core/mainnet_audit_test.go` |
| `FuzzHexToHash` | `internal/crypto/fuzz_test.go`, `test/fuzz_test.go` |
| `FuzzHexToAddress` | `internal/crypto/fuzz_test.go`, `test/fuzz_test.go` |
| `FuzzVerify` | `internal/crypto/fuzz_test.go` |
| `FuzzHash256` | `internal/crypto/fuzz_test.go` |
| `FuzzExecute` | `internal/vm/fuzz_test.go` |
| `FuzzRosettaPublicKeyDerive` | `test/fuzz_test.go` |

No fuzz corpus is checked in. A local failing input is written to Go's fuzz
cache and can be replayed with `go test -fuzz=<Target> -fuzzcache=<dir>`.

## Skip / flake register

| Test | Behavior | Why |
|:--|:--|:--|
| `internal/metrics/metrics_test.go:60-79` `TestServe_StartsAndResponds` | Silently skips if fixed port `127.0.0.1:19999` is unavailable | Port conflict |
| `internal/node/node_test.go:49-52` | Skips under `-short`; otherwise waits up to ~8s for three blocks | Timing-sensitive miner test; CI does not use `-short` |
| `internal/p2p/libp2p_integration_test.go:50-88` | Manual connect avoids mDNS flakiness; 1.5s warm-up + 3s gossip timeout | GossipSub mesh convergence |
| `internal/upgrade/upgrade_coverage_test.go:503-507` `TestReExecHelperTarget` | Returns immediately unless `OENEXA_REEXEC_INNER=1` | Inner process helper for the re-exec test |
| `internal/consensus/signer_test.go:100-117` `TestKMSSigner_RemoteIntegration` | Name implies remote KMS, but uses an injected local signer | No external dependency |

There is no repository-wide quarantine marker for flaky tests.

## Related notes

- The node `AUDIT.md` still describes pre-hardening CI (vet/test only). The
  current workflow includes race, six fuzz smoke jobs, gosec, govulncheck,
  secret checks, and Docker build/push. Treat `ci.yml` as authoritative.
- This Academy portal (`oenexa-docs`) executes `npm test` (`vitest run` across [src/test/academy.test.tsx](../src/test/academy.test.tsx) and [src/test/enterpriseStack.test.tsx](../src/test/enterpriseStack.test.tsx), validating docs indexing, UI rendering, KaTeX, and Mermaid parsing across every doc), `npm run lint`, `npm run build` (`tsc && vite build`), and `npm run test:e2e` (`playwright test`).

> **Key Takeaways**
> - `oenexa-node` CI enforces `-race`, six fuzz smoke targets, `golangci-lint`, `gosec`, and `govulncheck` alongside `< 385`-line single-responsibility file caps.
> - `oenexa-docs` CI validates every Mermaid diagram, KaTeX equation, WCAG 2.2 AA accessibility (`axe-core`), and multi-viewport responsiveness.

## Next Steps

- **Inspect test suites by layer:** See [Unit Tests](./unit/README.md), [Integration Tests](./integration/README.md), and [E2E Tests](./e2e/README.md).
- **Review recorded node test evidence:** Open [Testing Evidence](../node/appendices/TESTING_EVIDENCE.md).
