# OENEXA Node Testing Evidence

This appendix records the exact verification commands that exist in the
repository, what each one proves, and what artifacts or output to expect. It is
evidence-oriented: a control is not described as tested unless a command or
test file exists. Snapshot scope: current `oenexa-node` (`Go 1.27.5`, `2026-12-27` `feat/mainnet-production-readiness`).

Source of truth: `oenexa-node/.github/workflows/ci.yml`, `oenexa-node/Makefile`,
`go.mod`, package tests, and the companion test documents under
`oenexa-docs/tests/`.

## 1. Test layers and what they prove

| Layer | Location | Proves | Does not prove |
|:--|:--|:--|:--|
| Unit | `internal/**/*_test.go`, `cmd/**/*_test.go` | Cryptographic primitives, state transitions, storage key behavior, consensus quorum/math, mempool policy, upgrade parsing/scheduler rules, VM metering, RPC request limits and auth | Multi-host deployment, real network adversary, external service behavior |
| Integration | `internal/p2p/libp2p_integration_test.go`, `internal/vm/vm_integration_test.go`, `internal/state/parallel_processor_test.go`, `internal/rosetta/*_test.go`, node lifecycle tests | Two or more real subsystems wired in one Go process; ephemeral TCP ports and in-memory LevelDB are allowed | Separately deployed cluster reliability |
| E2E / BDD | `test/real_scenario_test.go`, `test/bdd/*_test.go` | In-process lifecycle: wallets, genesis, mempool, BFT proposal/vote/commit, JSON-RPC, transfers, shield/Turnstile/unshield, nullifier replay rejection, equivocation/slashing | Docker/Kubernetes orchestration, WAN partition tolerance |
| Fuzz smoke | Six CI targets in §5 | Short deterministic parsing/instrumentation robustness checks | Continuous long-running fuzzing or proof of absence of all parser bugs |
| Race | `go test -race ./...` plus extraction module | Concurrent data races in exercised paths | Absence of races in unexercised paths |
| Static/security | `go vet`, `gosec`, `govulncheck`, tracked-secret checks | Language-level issues, common insecure patterns, known dependency vulnerabilities, committed secret patterns | Architecture-level security properties |
| Build/container | `go build`, Docker Buildx, GHCR push | Compilability and image production | Runtime readiness of a deployed cluster |

## 2. Authoritative CI pipeline

`.github/workflows/ci.yml` triggers on `workflow_dispatch`, pushes to
`main`/`develop`, and pull requests to `main`/`develop`, with per-ref
concurrency cancellation. Jobs run on `ubuntu-latest` using `scripts/delta-check.sh` to run delta checks on PRs and full gates on branch pushes.

### 2.1 Quality and tests job

Exact commands in order:

```bash
go mod verify
go build -mod=readonly -trimpath ./...
(cd deploy/extractions/oenexa-identity && go mod verify && go build -mod=readonly -trimpath ./...)

# Enforce single-responsibility <385 line ceiling on every .go file
go vet -mod=readonly ./...

golangci-lint run ./...   # @v2.15.0
gosec ./...               # @v2.30.0
govulncheck ./...         # @latest

# Tracked secret + Law-5 boundary checks
git ls-files | grep -E '(^|/)\.env($|\.)|\.pem$|\.key$|keystore\.json$' | grep -vE '(^|/)\.env\.(example|sample|template|dist)$'
git grep -n -E 'context:[[:space:]]*\.\./oenexa-' -- 'docker-compose*.yml'

CGO_ENABLED=1 go test -mod=readonly -race -count=1 -timeout 5m ./...
(cd deploy/extractions/oenexa-identity && CGO_ENABLED=1 go test -mod=readonly -race -count=1 ./...)

go test -mod=readonly -run='^$' -fuzz=FuzzTransactionValidate -fuzztime=5s ./internal/core
go test -mod=readonly -run='^$' -fuzz=FuzzBinaryBlockDecode -fuzztime=5s ./internal/storage
go test -mod=readonly -run='^$' -fuzz=FuzzP2PPacketDecode -fuzztime=5s ./internal/p2p
go test -mod=readonly -run='^$' -fuzz=FuzzJSONRPCDispatch -fuzztime=5s ./internal/rpc
go test -mod=readonly -run='^$' -fuzz=FuzzWASMInstrumentGas -fuzztime=5s ./internal/vm
go test -mod=readonly -run='^$' -fuzz=FuzzTransactionGobDecode -fuzztime=5s ./test
```

Expected output and artifacts:

- `go mod verify` prints module verification success; no output means the
  command still exited zero. A dependency mismatch fails the job.
- `go build -mod=readonly ./...` exits zero and produces no committed artifact;
  the CI workspace holds compiled cache entries only.
- `go vet`, `gosec`, and `govulncheck` exit zero with no findings that the job
  treats as fatal. Reports exist only in the job log; no SARIF upload is
  configured.
- The tracked-secret checks produce no `ERROR:` line and no matching file/key
  text.
- Race tests print `ok` lines for exercised packages and no
  `WARNING: DATA RACE`.
- Fuzz targets print elapsed/progress lines for the 5-second run and end with
  `PASS`; a crasher fails the job and Go writes the failing input under the
  package's `testdata/fuzz/<FuzzName>/` directory.
- Durable artifact: CI job log. No JUnit, coverage, or SARIF artifact is
  uploaded by this workflow.

### 2.2 Build and push job

Runs only when `github.event_name == 'push'`, after quality/tests pass. It uses
Docker Buildx and GHCR login with `GITHUB_TOKEN`, then pushes:

```text
ghcr.io/<repository>:latest
ghcr.io/<repository>:<github.sha>
```

Expected artifact: two registry tags (`ghcr.io/oenexa/oenexa-node:latest` and `ghcr.io/oenexa/oenexa-node:<github.sha>`), matching `docker-compose.prod.yml` and `.github/workflows/release.yml`.

### 2.3 Deploy job

Runs only for `refs/heads/main` after build/push. Exact behavior:

```bash
set -e
cd /opt/oenexa/src/oenexa-node   # if present
git fetch origin main
git reset --hard origin/main
cd /opt/oenexa
docker compose -f docker-compose.prod.yml build oenexa-node
docker compose -f docker-compose.prod.yml up -d --no-deps oenexa-node
docker compose -f docker-compose.prod.yml ps oenexa-node
```

Expected output/artifact: a running `oenexa-node` Compose service and a `ps`
table in the job log. This is a direct VPS deploy, not ArgoCD or Kubernetes
GitOps. Do not claim otherwise.

## 3. Local verification

From the node repository root. `GOWORK=off` is required in the monorepo because
the parent `go.work` omits `oenexa-node`; `GOTOOLCHAIN=local` prevents surprise
toolchain downloads. `go.mod` declares `go 1.27.5`.

```bash
GOWORK=off GOTOOLCHAIN=local go mod verify
GOWORK=off GOTOOLCHAIN=local go build -mod=readonly ./...
GOWORK=off GOTOOLCHAIN=local go vet -mod=readonly ./...
GOWORK=off GOTOOLCHAIN=local go test -mod=readonly -count=1 -timeout=180s ./...
```

Expected output: commands exit zero; tests print `ok` for each package. This
matches `Makefile` targets `verify`, `test`, `test-v`, and `vet`.

Standard build artifacts from `make all`:

```bash
make all
```

Expected output shape:

```bash
Running tests...
Building bin/oenexa-node (<goos>/<arch>) -> OK
Building bin/oenexa-cli (<goos>/<arch>) -> OK
Building bin/healthcheck (<goos>/<arch>) -> OK
```

Additional local targets:
- `make chaos` & `make soak` (`scripts/run-chaos-soak.sh`) — multi-node partition healing (`HasOneThirdPlusPower`), rolling validator restarts, snapshot fast-sync & RPC soak campaigns.
- `make bench-suite` (`cmd/onx-bench` via `scripts/run-benchmarks.sh`) — Policy Sec. 21 reproducible benchmark report written to `docs/BENCHMARKS.md`.

Artifacts: `bin/oenexa-node`, `bin/oenexa-cli`, `bin/healthcheck`. Production
builds use `CGO_ENABLED=0`, `-mod=readonly`, `-trimpath`, and inject the version
into `internal/upgrade.version` via `-ldflags`. `make release` adds cross-builds:
`bin/oenexa-node-linux-amd64`, `bin/oenexa-node-darwin-arm64`, and
`bin/oenexa-node-windows-amd64.exe`.

Coverage artifact, if run locally:

```bash
GOWORK=off GOTOOLCHAIN=local go test -mod=readonly \
  -coverprofile=coverage/coverage.out -timeout=180s ./...
GOWORK=off GOTOOLCHAIN=local go tool cover -html=coverage/coverage.out \
  -o coverage/coverage.html
```

Expected artifacts: `coverage/coverage.out` and `coverage/coverage.html`. No
coverage threshold is enforced by CI.

Benchmark evidence (not an SLA):

```bash
GOWORK=off GOTOOLCHAIN=local go test -mod=readonly -bench=. -benchmem -timeout=60s ./...
```

This runs `BenchmarkTPS_ApplyBlock_500Tx` and
`BenchmarkTPS_ApplyBlockParallel_500Tx` from
`internal/state/tps_benchmark_test.go` among others. Expected output is Go
benchmark lines such as `BenchmarkTPS_ApplyBlock_500Tx-...  N  ns/op  B/op
allocs/op` with no pass/fail SLA.

## 4. Race detector prerequisites

The race detector requires cgo and a working C compiler. CI runs on Linux with
that toolchain available. Local commands should use:

```bash
CGO_ENABLED=1 GOWORK=off GOTOOLCHAIN=local \
  go test -mod=readonly -race -count=1 -timeout=5m ./...
CGO_ENABLED=1 GOWORK=off GOTOOLCHAIN=local \
  go test -mod=readonly -race -count=1 ./deploy/extractions/oenexa-identity/...
```

Windows operators need a compatible cgo toolchain (for example MinGW-w64 or
another supported C compiler); without it, `-race` will fail before tests run.
This requirement is distinct from production builds: `Makefile` sets
`CGO_ENABLED=0` for shipped binaries, and the Docker `scratch` runtime is
statically built.

Known race-sensitive subsystems with dedicated tests include node lifecycle,
consensus engine/signer, mempool, P2P reputation/gossip, state parallel
processor, upgrade manager/scheduler, and RPC server. Source anchors:
`internal/node/shutdown_slog_test.go`, `internal/consensus/security_regression_test.go`,
`internal/p2p/security_regression_test.go`, `internal/state/parallel_processor_test.go`,
`internal/upgrade/upgrade_hardening_test.go`, `internal/rpc/server_test.go`.

## 5. Six fuzz targets

These are the exact six targets invoked by CI. They are smoke fuzz runs of five
seconds each, with ordinary tests disabled by `-run='^$'`.

| # | Target | Package | Test source | What it exercises |
|:--|:--|:--|:--|:--|
| 1 | `FuzzTransactionValidate` | `./internal/core` | `internal/core/fuzz_test.go` | Transaction validation from structured seeds |
| 2 | `FuzzBinaryBlockDecode` | `./internal/storage` | `internal/storage/*_test.go` | Binary block decode and canonical structure handling |
| 3 | `FuzzP2PPacketDecode` | `./internal/p2p` | `internal/p2p/fuzz_test.go` | P2P framed packet decoding |
| 4 | `FuzzJSONRPCDispatch` | `./internal/rpc` | `internal/rpc/*_test.go` | JSON-RPC request dispatch from arbitrary JSON |
| 5 | `FuzzWASMInstrumentGas` | `./internal/vm` | `internal/vm/instrument_fuzz_test.go` | WASM instrumentation parser/rewriter |
| 6 | `FuzzTransactionGobDecode` | `./test` | `test/fuzz_test.go` | Transaction gob decoding |

Exact commands are in §2.1. Expected output per target is a `fuzz:` progress
line, `PASS`, and no new `testdata/fuzz` crasher. Additional fuzz targets exist
(`FuzzHexToHash`, `FuzzHexToAddress`, `FuzzVerify`, `FuzzHash256`,
`FuzzNextBaseFee`, `FuzzTransactionUnmarshalJSON`, `FuzzBlockUnmarshalJSON`,
`FuzzExecute`, `FuzzRosettaPublicKeyDerive`), but they are not part of the six CI
smoke commands.

## 6. Scenario and regression evidence

Representative in-process scenario evidence:

| Evidence | Command pattern | Expected assertion |
|:--|:--|:--|
| Full lifecycle | `go test -mod=readonly -run Test... ./test` | `test/real_scenario_test.go` completes wallet/genesis → mempool → proposal/vote/commit → RPC → transfer/shield/unshield → Turnstile/nullifier checks → 4-validator quorum/equivocation/slashing. |
| BDD transaction lifecycle | `go test -mod=readonly ./test/bdd/...` | Ginkgo v2 suite passes signing/tamper, deterministic hash, validation, and constructor field checks. |
| Consensus chaos-named regression | `go test -mod=readonly -run TestChaos_ThreeValidatorPartitionEquivocationAndRecovery ./internal/consensus` | Passes in-process partition/equivocation/recovery assertions. |
| P2P gossip partition regression | `go test -mod=readonly -run TestChaos_TwoNodeGossipPartitionAndRecovery ./internal/p2p` | Passes two-host gossip partition/recovery assertions. |
| Storage corruption regression | `go test -mod=readonly -run TestChaos_StateStoreCorruptedRecordsRecovery ./internal/storage` | Passes corrupted-record recovery assertions. |
| Security regressions | `go test -mod=readonly ./internal/rpc ./internal/upgrade ./internal/vm ./internal/p2p ./internal/consensus` | Auth/rate-limit, upgrade checksum/timelock/veto, VM sandbox/host-function, P2P reputation/ban, and signer anti-equivocation tests pass. |
| Mainnet hardening (`2026-12-27`) | `go test -mod=readonly ./internal/consensus ./internal/core ./internal/config ./internal/node ./internal/rosetta ./pkg/sdk` | `liveness_commit_cert_test.go` (`OENEXA_VOTE_V1` + `CommitVotes`), `tokenomics_property_test.go` (`99,999,999.969 ONXC`), `validate_test.go`, `dr_and_pruned_restart_test.go`, `conformance_v14_test.go`, and `pkg/sdk/sdk_test.go`. |
| Cross-repo parity (`2026-12-27`) | `sdk/typescript`, `oenexa-explorer`, `oenexa-contracts`, `oenexa-liquidity` (`npm test`) | Shared `sdk/test-vectors/tx-vectors.json` parity, explorer `addressHistoryPrecision.test.ts` + 42-method OpenAPI parity, `WrappedONXC` + hardened AMM (`wrappedAndDex.test.ts`), and `BigInt` AMM invariants (`bigintInvariants.test.ts`). |

### 6.1 Post-Hardening Benchmarks (`2026-12-27`, `docs/BENCHMARKS.md` §5)

Measured on `windows/amd64` (`12th Gen Intel Core i9-12900H`, 20 logical CPUs, `go1.27.5`, `GOWORK=off`, `CGO_ENABLED=0`, single-host loopback `0ms` WAN RTT):

| Benchmark | Measured Result | Memory / Allocs |
|:--|:--|:--|
| `core/BenchmarkTransactionComputeHash` | `5,739 ns/op` | `2,304 B/op`, `1 allocs/op` |
| `crypto/BenchmarkMLDSASign` / `Verify` | `0.58 ms` sign / `80.6 µs` verify | `77.6 KB` / `41.4 KB` |
| `state/BenchmarkTPS_ApplyBlock_500Tx` | `569,593 tx/s` (`0.88 ms / 500 tx`) | `1.53 MB/op`, `19,860 allocs/op` |
| `consensus/BenchmarkBFT_ConsensusFinality_4Validators` | `17.29 ms/finality` (`1,446 tx/s`) | `6.83 MB/op`, `3,284 allocs/op` |
| `storage/BenchmarkStorage_SnapshotExportVerify` | `88,596 accounts/s` (`1.13 ms/op`) | `974 KB/op`, `6,924 allocs/op` |

These `TestChaos_*` names are in-process regression tests, not a formal chaos
engineering program. Source anchors: `test/real_scenario_test.go`,
`test/bdd/suite_test.go`, `internal/consensus/chaos_equivocation_test.go`,
`internal/p2p/security_regression_test.go`,
`internal/storage/chaos_corruption_test.go`.

## 7. Runtime smoke evidence

After starting a local node, these commands produce operator-visible evidence:

```bash
curl -fsS http://127.0.0.1:8545/healthz
curl -fsS http://127.0.0.1:8545/livez
curl -fsS http://127.0.0.1:8545/readyz
curl -fsS http://127.0.0.1:8545/api/status
healthcheck http://127.0.0.1:8545/
oenexa-node db backup --out /tmp/oenexa-evidence-backup
oenexa-node db verify
```

Expected outputs: `ok`, `alive`, `ready` once height > 0, JSON status, healthcheck
exit code 0, `✓ Database backup written to ...`, and
`✓ Chain & state database integrity verified`. `/api/status` with `online:true`
alone is not proof of sync; combine with `/readyz`, peer count, and height
progression.

## 8. Evidence explicitly absent

The following capabilities are **Not implemented / no code evidence** in the
current repository and must not be claimed as tested:

- **Chaos & external fault-injection cluster platforms** — `make chaos` / `make soak` and `TestChaos_*` provide multi-node local chaos and soak campaigns, though no hosted Chaos Mesh/Litmus multi-region Kubernetes cluster controller exists in CI.
- **Published TPS SLA** — `cmd/loadtest` prints a measured TPS value and
  `internal/state/tps_benchmark_test.go` provides benchmarks, but no service
  level objective, threshold, or CI gate is published. A benchmark is not an
  SLA.
- **Distributed traces** — no OpenTelemetry, Jaeger, Zipkin, `traceparent`, or
  trace-ID propagation code exists in the Go source. Observability consists of
  logs, probes/status, and Prometheus counters/gauges only.
- **Long-running fuzzing** — only five-second CI smoke fuzz runs are configured;
  no continuous fuzzing service or corpus seeding job is present.
- **Uploaded test reports** — CI does not publish JUnit, coverage, or SARIF
  artifacts; evidence is job logs plus registry/deploy results.

## Coverage checklist

| Required evidence item | Section |
|:--|:--|
| Exact CI commands | §2 |
| Expected outputs and artifacts from CI | §2 |
| Local verification commands | §3 |
| Race prerequisites | §4 |
| Six fuzz targets | §5 |
| Formal chaos evidence absent | §8 |
| Published TPS SLA absent | §8 |
| Distributed traces absent | §8 |
