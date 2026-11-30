# 07 — Testing, Performance, and Operations

**Snapshot date:** 2026-11-30  
**Scope:** OENEXA node (`oenexa-node`) testing, performance evidence, and operational procedures.  
**Authority:** Current code, tests, CI, configs, deployment assets, scripts, and docs in `oenexa-node` and `oenexa-docs`. This volume does not invent formal SLOs, benchmark certifications, or capabilities not evidenced by code/assets.

## Status labels

| Label | Meaning |
|---|---|
| **Implemented** | Present in code/config/CI/assets and directly evidenced. |
| **Partial** | Present but incomplete, environment-dependent, or not a hard gate/end-to-end guarantee. |
| **Test-only** | Exercised by tests/harnesses; not a production feature or operational control. |
| **Not implemented** | No code/asset evidence for the capability as requested. |
| **No code evidence** | The repo does not provide evidence to claim the capability/metric. |
| **Open gap** | Known limitation/risk; requires owner decision or future work. |

## Evidence snapshot

| Metric | Value (2026-11-30 snapshot) | Source |
|---|---:|---|
| Go test files | 141 (`internal` 122, `cmd` 13, `test` 4, nested identity 2) | `Get-ChildItem -Recurse -Filter *_test.go` |
| `Test*` functions | 627 | regex scan of `*_test.go` |
| `Fuzz*` functions | 18 | regex scan of `*_test.go` |
| `Benchmark*` functions | 20 | regex scan of `*_test.go` |
| CI fuzz smoke targets | 6 | `.github/workflows/ci.yml` |
| Theoretical max tx/block | 10,000 | `internal/consensus/engine.go` |
| Block interval target | 2s | `internal/consensus/engine.go` |
| Theoretical ceiling | ~5,000 tx/s | `10,000 / 2s`; **not measured throughput/SLA** |

---

## PART 14 — TESTING

### 14.1 Test strategy

| Layer | Status | Scope | Evidence |
|---|---|---|---|
| Unit/package tests | **Implemented** | Colocated `*_test.go` across `internal/**`, `cmd/**`, package-level behavior, edge cases, regressions. | `oenexa-docs/tests/README.md`, `tests/unit/README.md`, file inventory |
| Integration tests | **Implemented** | Multi-subsystem in-process wiring: P2P gossip/sync, VM+state, rollup+state, storage/state, node lifecycle/RPC, upgrade flows. | `tests/integration/README.md`, `internal/p2p/libp2p_integration_test.go`, `internal/vm/vm_integration_test.go`, `internal/rollup/rollup_integration_test.go` |
| End-to-end/BDD tests | **Partial** | In-process full lifecycle and Ginkgo BDD specs; **not** Docker/Kubernetes multi-node cluster E2E. | `tests/e2e/README.md`, `test/real_scenario_test.go`, `test/bdd/suite_test.go`, `test/bdd/transaction_bdd_test.go` |
| Race detection | **Implemented** in CI/local command; **Partial** portability | `go test -race` in CI and Make target; requires `CGO_ENABLED=1` and C compiler. | `.github/workflows/ci.yml`, `Makefile test-race`, `tests/README.md` |
| Fuzz smoke | **Implemented** | 6 targets, 5s each, `-run='^$'` in CI. | `.github/workflows/ci.yml` |
| Extended fuzz corpus/long fuzz | **Partial / Open gap** | Additional fuzz targets exist but are not CI smoke-fuzzed; no checked-in corpus. | `tests/README.md` fuzz table |
| Security/static analysis | **Partial** | `go vet`, `gosec`, `govulncheck`, secret scan in CI; `golangci-lint` best-effort/non-gating. | `.github/workflows/ci.yml` |
| Chaos/fault injection | **Partial / Test-only evidence** | Targeted chaos/concurrency/regression tests exist; no formal chaos-engineering harness, no fault-injection platform, no published resilience SLA. | see §14.5 |
| Load/performance testing | **Partial** | `cmd/loadtest` exists for RPC submission load; benchmarks exist; no published TPS SLA or certified benchmark environment. | `cmd/loadtest/main.go`, benchmark files |

### 14.2 Exact CI commands

Source: `.github/workflows/ci.yml` (authoritative).

#### CI workflow shape

```mermaid
flowchart TD
    A[push main/develop or PR or workflow_dispatch] --> B[quality-and-tests]
    B --> B1[checkout + setup-go from go.mod]
    B1 --> B2[go mod verify]
    B2 --> B3[go build -mod=readonly ./...]
    B3 --> B4[go vet -mod=readonly ./...]
    B4 --> B5[gosec + govulncheck + conditional golangci-lint]
    B5 --> B6[secret / hardcoded credential grep checks]
    B6 --> B7[go test -race ./... + nested identity module]
    B7 --> B8[6 fuzz smoke tests]
    B8 --> C{push event?}
    C -- yes --> D[build-and-push GHCR :latest and :sha]
    C -- no --> E[stop]
    D --> F{ref == refs/heads/main?}
    F -- yes --> G[deploy on VPS 62.210.92.60: git reset --hard origin/main; docker compose build/up oenexa-node; ps]
    F -- no --> H[no deploy]
```

#### Exact commands by CI step

| CI step | Status | Exact command(s) |
|---|---|---|
| Verify module graph and build | **Implemented** | `go mod verify`  <br>`go build -mod=readonly ./...` |
| Go vet | **Implemented** | `go vet -mod=readonly ./...` |
| Static analysis/security install | **Implemented** | `go install github.com/golangci/golangci-lint/v2/cmd/golangci-lint@v2.1.6 || true`  <br>`go install github.com/securego/gosec/v2/cmd/gosec@v2.22.4`  <br>`go install golang.org/x/vuln/cmd/govulncheck@latest` |
| Security scanners | **Implemented** | `"$(go env GOPATH)/bin/gosec" ./...`  <br>`"$(go env GOPATH)/bin/govulncheck" ./...` |
| golangci-lint | **Partial / best-effort** | `if command -v golangci-lint >/dev/null 2>&1; then golangci-lint run ./...; elif [ -x "$(go env GOPATH)/bin/golangci-lint" ]; then "$(go env GOPATH)/bin/golangci-lint" run ./...; fi` |
| Secret/key scan | **Implemented** | `if git ls-files \| grep -E '(^|/)\.env($|\.)|\.pem$|\.key$'; then echo "ERROR: secret or key file tracked in repository"; exit 1; fi`  <br>`if git grep -n -E 'BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|ONXC_PASSWORD:[[:space:]]*"[^$]' deploy configs; then echo "ERROR: hardcoded credential or private key detected in deploy/configs"; exit 1; fi` |
| Race tests | **Implemented** | `go test -mod=readonly -race -count=1 -timeout 5m ./...`  <br>`(cd deploy/extractions/oenexa-identity && go test -mod=readonly -race -count=1 ./...)` |
| Fuzz smoke | **Implemented** | `go test -mod=readonly -run='^$' -fuzz=FuzzTransactionValidate -fuzztime=5s ./internal/core`  <br>`go test -mod=readonly -run='^$' -fuzz=FuzzBinaryBlockDecode -fuzztime=5s ./internal/storage`  <br>`go test -mod=readonly -run='^$' -fuzz=FuzzP2PPacketDecode -fuzztime=5s ./internal/p2p`  <br>`go test -mod=readonly -run='^$' -fuzz=FuzzJSONRPCDispatch -fuzztime=5s ./internal/rpc`  <br>`go test -mod=readonly -run='^$' -fuzz=FuzzWASMInstrumentGas -fuzztime=5s ./internal/vm`  <br>`go test -mod=readonly -run='^$' -fuzz=FuzzTransactionGobDecode -fuzztime=5s ./test` |
| Docker build/push (push only) | **Implemented** | Docker Buildx + GHCR login; `docker/build-push-action@v6` pushes `${{ env.REGISTRY }}/${{ env.IMAGE_NAME }}:latest` and `:${{ github.sha }}` |
| Deploy (main only) | **Implemented / environment-specific** | `cd /opt/oenexa/src/oenexa-node && git fetch origin main && git reset --hard origin/main`  <br>`cd /opt/oenexa && docker compose -f docker-compose.prod.yml build oenexa-node`  <br>`docker compose -f docker-compose.prod.yml up -d --no-deps oenexa-node`  <br>`docker compose -f docker-compose.prod.yml ps oenexa-node` |

### 14.3 Local commands and caveats

| Command / concern | Status | Details |
|---|---|---|
| `make all` | **Implemented** | Runs tests then builds node, CLI, healthcheck. `Makefile`: `test build build-cli build-healthcheck`. |
| `make test` | **Implemented** | `go test $(GOFLAGS) -count=1 -timeout=180s ./...` (`GOFLAGS=-mod=readonly`, `GOWORK?=off`). |
| `make test-race` | **Partial** | `go test $(GOFLAGS) -race -count=1 -timeout=300s ./...`; requires `CGO_ENABLED=1` and C compiler. |
| `make test-submodules` | **Implemented** | `cd deploy/extractions/oenexa-identity && go test $(GOFLAGS) -count=1 -timeout=60s ./...` |
| `make verify` | **Implemented** | `vet test test-submodules` then `go mod verify`. |
| `GOWORK=off` | **Required locally** | Monorepo `../go.work` omits `oenexa-node`; CI clean checkout does not need it. |
| Go version | **Implemented constraint** | `go.mod` requires Go `1.26.2`; CI uses `go-version-file: go.mod`. |
| CGO for race | **Required for race** | Production builds `CGO_ENABLED=0`; race needs `CGO_ENABLED=1`. |
| golangci-lint gate | **Partial / not hard gate** | CI installs with `|| true` and runs conditionally. |

### 14.4 Test inventory and naming conventions

#### Inventory

| Area | Files | Notes |
|---|---:|---|
| `internal/**` | 122 | Core packages: consensus, state, storage, vm, p2p, rpc, upgrade, node, etc. |
| `cmd/**` | 13 | CLI/loadtest/healthcheck/node command tests. |
| `test/**` | 4 | E2E scenario, BDD suite, fuzz tests. |
| `deploy/extractions/oenexa-identity/**` | 2 | Nested Go module; not covered by root `./...` unless run in that module. |
| **Total** | **141** | 627 `Test*`, 18 `Fuzz*`, 20 `Benchmark*` by regex scan on 2026-11-30. |

#### Naming conventions

| Pattern | Status | Purpose | Examples/evidence |
|---|---|---|---|
| `*_test.go` | **Implemented** | Baseline unit/package tests. | widespread |
| `*_extended_test.go`, `*_more_test.go` | **Implemented** | Additional coverage. | `core_extended_test.go`, `rpc_more_test.go` |
| `*_hardening_test.go`, `*_security_regression_test.go`, `*_mainnet_audit_test.go` | **Implemented** | Adversarial/audit-driven regressions. | `consensus_hardening_test.go`, `security_regression_test.go`, `mainnet_audit_test.go` |
| `chaos_*_test.go`, `*_concurrent_test.go` | **Implemented** | Fault injection/concurrency. | `chaos_equivocation_test.go`, `chaos_corruption_test.go`, `mempool_concurrent_test.go` |
| `*_integration_test.go`, `real_scenario_test.go`, `test/bdd/` | **Implemented** | Integration/E2E/BDD. | `p2p/libp2p_integration_test.go`, `test/real_scenario_test.go` |
| `bench_test.go`, `tps_benchmark_test.go` | **Implemented** | Benchmarks/perf measurements. | `state/tps_benchmark_test.go`, `mpt/bench_test.go` |
| `fuzz_test.go`, `instrument_fuzz_test.go` | **Implemented** | Go fuzz targets. | `core/fuzz_test.go`, `vm/instrument_fuzz_test.go` |

#### Known skip/flake/environment-sensitive cases

| Case | Status | Evidence | Notes |
|---|---|---|---|
| `internal/metrics/metrics_test.go` `TestServe_StartsAndResponds` | **Partial** | `tests/README.md` | Skips if fixed port `127.0.0.1:19999` unavailable. |
| `internal/node/node_test.go` miner timing test | **Partial** | `tests/README.md` | Skips under `-short`; waits for blocks; CI does not use `-short`. |
| `internal/p2p/libp2p_integration_test.go` | **Partial** | `tests/README.md` | Manual connect avoids mDNS flakiness; warm-up/gossip timeouts. |
| `internal/upgrade/upgrade_coverage_test.go` `TestReExecHelperTarget` | **Test-only helper** | `tests/README.md` | Returns unless `OENEXA_REEXEC_INNER=1`. |
| `internal/consensus/signer_test.go` `TestKMSSigner_RemoteIntegration` | **Test-only naming caveat** | `tests/README.md` | Uses injected local signer despite name; no external KMS dependency. |
| Repository-wide flake quarantine marker | **Not implemented** | `tests/README.md` | No quarantine marker. |

### 14.5 Chaos/fault-injection and resilience evidence

| Evidence | Status | What it proves | What it does not prove |
|---|---|---|---|
| `internal/consensus/chaos_equivocation_test.go` | **Test-only** | Minority partition cannot reach quorum; conflicting vote at same height is rejected as equivocation; round does not advance on minority. | No multi-process/network partition chaos harness; no long-running Byzantine fault campaign. |
| `internal/storage/chaos_corruption_test.go` | **Test-only** | Corrupted account record length/prefix causes `LoadState` error; benchmark for saving 1k accounts exists. | No full disk-failure/bitrot recovery automation beyond tested paths. |
| `internal/p2p/security_regression_test.go` chaos gossip partition/recovery | **Test-only** | Two-node gossip partition/recovery behavior in controlled test. | No large-scale mesh chaos, packet loss, or WAN fault injection. |
| `internal/mempool/mempool_concurrent_test.go` | **Test-only** | Concurrent add/purge/get/remove behavior. | No sustained adversarial mempool DoS proof. |
| `internal/state/statedb_concurrent_test.go` | **Test-only** | Concurrent snapshot/apply/get/set invariants. | No multi-node concurrent state race in production topology. |
| `internal/node/mainnet_audit_test.go` | **Test-only** | Backup/verify/reindex/restore and audit scenarios in test environment. | No production DR drill evidence. |
| Formal chaos platform (Chaos Mesh/Litmus/etc.) | **Not implemented / No code evidence** | — | No repo asset/config found. |

### 14.6 Fuzz inventory

| Fuzz target | CI smoke | Location/evidence |
|---|---:|---|
| `FuzzTransactionValidate` | Yes (5s) | `.github/workflows/ci.yml`, `internal/core/fuzz_test.go` |
| `FuzzBinaryBlockDecode` | Yes (5s) | CI, `internal/storage/fuzz_test.go` or storage fuzz target |
| `FuzzP2PPacketDecode` | Yes (5s) | CI, `internal/p2p/fuzz_test.go` |
| `FuzzJSONRPCDispatch` | Yes (5s) | CI, `internal/rpc/fuzz_test.go` |
| `FuzzWASMInstrumentGas` | Yes (5s) | CI, `internal/vm/instrument_fuzz_test.go` |
| `FuzzTransactionGobDecode` | Yes (5s) | CI, `test/fuzz_test.go` |
| `FuzzNextBaseFee`, `FuzzTransactionUnmarshalJSON`, `FuzzBlockUnmarshalJSON` | No | `internal/core/fuzz_test.go` |
| `FuzzNextBaseFeeOverflowBounds` | No | `internal/core/mainnet_audit_test.go` |
| `FuzzHexToHash`, `FuzzHexToAddress`, `FuzzVerify`, `FuzzHash256` | No | `internal/crypto/fuzz_test.go` and/or `test/fuzz_test.go` |
| `FuzzExecute` | No | `internal/vm/fuzz_test.go` |
| `FuzzRosettaPublicKeyDerive` | No | `test/fuzz_test.go` |

**Open gap:** No checked-in fuzz corpus; local failing inputs live in Go fuzz cache.

---

## PART 15 — PERFORMANCE

### 15.1 Performance evidence and bounds

| Item | Status | Evidence | Bound / caveat |
|---|---|---|---|
| Theoretical throughput ceiling | **Documented theoretical bound, not measured SLA** | `internal/consensus/engine.go`: `MaxTxPerBlock = 10_000`, `BlockInterval = 2 * time.Second` | `10,000 tx / 2s = ~5,000 tx/s` theoretical ceiling only. Not a measured throughput, not a production SLO, not network-certified. |
| Block gas limit / target | **Implemented** | `internal/core/types.go`: `BlockGasLimit = 50_000_000`, `TargetBlockGas = 25_000_000` | Throughput also bounded by gas, tx size/type, execution cost, and state/storage costs. |
| Max tx bytes | **Implemented** | `internal/core/types.go`: `MaxTxBytes = 128 * 1024` | Large txs reduce effective count. |
| Consensus round timeout | **Implemented** | `internal/consensus/engine.go`: `RoundTimeout = 4 * time.Second` | Timeout affects liveness/latency under adverse conditions. |
| Sync batch size | **Implemented** | `internal/sync/syncer.go`: `BatchSize = 64`, `SyncInterval = 5 * time.Second` | Sync throughput bounded by batch, validation, disk fsync, and peer availability. |
| Mempool capacity defaults | **Implemented** | `internal/mempool/mempool.go`: `DefaultMaxTxs=4096`, `DefaultMaxBytes=32MB`, `MaxTxsPerSender=64` | Admission/eviction limits affect burst handling. |
| VM limits | **Implemented** | `internal/vm/vm.go`: `MaxMemoryPages=256` (16 MiB), `MaxWASMBytes=512*1024`, `DefaultCallTimeout=5s` | WASM execution bounded by gas metering and watchdog. |
| Benchmarks | **Partial / Test-only evidence** | 20 benchmark functions across core/crypto/mempool/mpt/state/storage. | Benchmarks are micro/component benchmarks; no published baseline hardware/environment matrix. |
| TPS benchmark | **Test-only** | `internal/state/tps_benchmark_test.go`: `BenchmarkTPS_ApplyBlock_500Tx`, `BenchmarkTPS_ApplyBlockParallel_500Tx` | Measures state/block application paths, not end-to-end network TPS. |
| Load test tool | **Partial** | `cmd/loadtest/main.go` | Measures RPC submission acceptance/latency; not committed block throughput. |

### 15.2 Loadtest tool: exact flags, behavior, and bounds

Source: `cmd/loadtest/main.go`.

| Flag / behavior | Status | Exact detail |
|---|---|---|
| `-rpc` | **Implemented** | Default `http://127.0.0.1:8545`. |
| `-keystore` | **Implemented** | Default `keystore.json`. |
| `-duration` | **Implemented** | Default `10*time.Second`. |
| `-workers` | **Implemented** | Default `10`. |
| Password | **Implemented** | Requires `ONXC_PASSWORD` env var; fatal if missing. |
| Nonce source | **Implemented** | `fetchNonce` calls `onxc_getTransactionCount`. |
| Tx construction | **Implemented** | Self-transfer `core.NewTransfer(w.Address, w.Address, w.PublicKey, n, 1, core.InitialBaseFee)`, sequential nonce/timestamp increments. |
| Submission | **Implemented** | `onxc_sendRawTransaction` with hex gob-encoded tx. |
| Reported metrics | **Implemented** | `Duration`, `Sent`, `Failed`, `TPS`, `Avg Lat.` |
| TPS definition | **Partial / bounded interpretation** | `TPS = sent / elapsed` where `sent` increments on successful RPC response. This is **accepted RPC submissions**, not committed/ finalized throughput. |
| Latency definition | **Partial** | Average of per-request milliseconds over sent+failed; coarse integer ms accumulation. |
| Safety/realism limits | **Open gap** | Single sender wallet, self-transfers, fixed amount/gas price, no block-inclusion confirmation, no mempool saturation profile, no distributed generators. |

### 15.3 Observed bottlenecks and performance-sensitive paths

| Bottleneck / hot path | Status | Evidence | Operational implication |
|---|---|---|---|
| Sequential block application in consensus build path | **Implemented code behavior / performance risk** | `internal/consensus/engine.go` `buildBlockWithResults`: pulls `PendingForBlock(..., MaxTxPerBlock)`; iterates txs sequentially, `applyTxFunc` per tx, snapshot/apply on reject. | CPU-bound execution and state access can cap block fill before theoretical tx-count ceiling. |
| Mempool selection under lock | **Implemented** | `internal/mempool/mempool.go` `PendingForBlock` takes `RLock`, builds per-sender cursors/frontier, checks base fee, intrinsic gas, nonce, balance. | Contention or large pools can increase block-build latency. |
| LevelDB sync writes / fsync | **Implemented durability cost** | `internal/storage/db.go`: `syncWrite = &opt.WriteOptions{Sync: true}`, `PutSync`, `WriteSync`. `blockchain.go` `PutBlockWithReceipts`/`UpdateTip` atomic+fsync. `statestore.go` batch writes use sync write. | Durability improves crash safety but increases write latency; disk fsync is a likely throughput limiter. |
| WASM metering and watchdog | **Implemented** | `internal/vm/vm.go`: `WithCloseOnContextDone(true)`, memory limit `MaxMemoryPages`, deterministic gas instrumentation, `DefaultCallTimeout=5s`; `vm/context.go` gas/step gas; `metering.go` injects `__onxc_gas`. | Contract execution cost is bounded for safety; heavy contracts hit gas/time/memory ceilings. |
| P2P gossip decode/validation and duplicate suppression | **Implemented** | `internal/p2p/node.go` gossip topics, tx workers, seen caches, JSON marshal/unmarshal, reputation hooks. | Gossip CPU/network overhead grows with peer/message rate; JSON encoding and validation are non-trivial. |
| Sync validation and replay | **Implemented** | `internal/sync/syncer.go`: `SyncInterval=5s`, `BatchSize=64`, header/sig/tx/root/basefee/gas validation, sequential apply, optional state flush. | IBD/catch-up limited by peer quality, signature checks, execution, and fsync. |
| In-memory chain window | **Implemented bound** | `internal/consensus/engine.go`: `MaxInMemoryChainBlocks=1024`, `RetainedChainTailBlocks=256`. | Bounds memory; historical access may rely on store lookups. |
| No published perf baseline/SLA | **No code evidence** | No benchmark CI artifact, no certified hardware profile, no TPS SLO doc. | Do not treat theoretical ceiling or benchmarks as production commitment. |

### 15.4 Performance test evidence matrix

| Evidence | Type | Status | File(s) | Caveat |
|---|---|---|---|---|
| `BenchmarkTransactionComputeHash` | Microbenchmark | **Test-only** | `internal/core/security_regression_test.go` | Hash cost only. |
| `BenchmarkMempoolAdd/PurgeCommitted` | Microbenchmark | **Test-only** | `internal/mempool/bench_test.go` | In-memory mempool behavior. |
| `BenchmarkMPT*` | Microbenchmark | **Test-only** | `internal/mpt/bench_test.go` | Trie operations; depends on backend/config. |
| `BenchmarkStateDB*` | Microbenchmark | **Test-only** | `internal/state/bench_test.go` | State operations/root costs. |
| `BenchmarkApplyBlockSequential/Parallel` | Benchmark | **Test-only** | `internal/state/parallel_processor_test.go` | State apply comparison; not end-to-end. |
| `BenchmarkTPS_ApplyBlock_500Tx`, `BenchmarkTPS_ApplyBlockParallel_500Tx` | Benchmark | **Test-only** | `internal/state/tps_benchmark_test.go` | Block-apply throughput proxy. |
| `BenchmarkStateStoreSave1kAccounts` | Benchmark | **Test-only** | `internal/storage/chaos_corruption_test.go` | Storage save path. |
| `BenchmarkMLDSASign/Verify` | Microbenchmark | **Test-only** | `internal/crypto/bench_test.go` | Crypto primitive cost. |
| `cmd/loadtest` | Manual/load tool | **Partial** | `cmd/loadtest/main.go` | RPC acceptance TPS, not committed TPS. |

---

## PART 16 — OPERATIONS

### 16.1 Deployment matrix

| Deployment mode | Status | Key assets | Network/exposure | Operational notes |
|---|---|---|---|---|
| Local native devnet | **Implemented** | `configs/local-dev.toml`, `scripts/run-local.sh`, `scripts/run-local.ps1`, `run-local.*`, `Makefile run-local` | RPC/metrics loopback; P2P local; `release_url=""` | Dev-only; generated `data/local-devnet`, default `devpassword`. |
| Docker simple/dev | **Implemented** | `Dockerfile`, `docker-compose.yml`, `configs/mainnet.toml` mounted | P2P `8765` public, RPC `127.0.0.1:8545:8545`, metrics `9090:9090`; optional monitoring profile | `ONXC_PASSWORD` required. Compose includes explorer service; review before production use. |
| Docker production compose | **Implemented** | `docker-compose.prod.yml`, `Caddyfile` expected externally by compose | RPC/metrics bound to loopback, P2P public, Caddy 80/443, external `oenexa-net` | Uses GHCR image tag in compose; healthcheck depends on `/healthcheck`. |
| Docker testnet compose | **Implemented / Test-only** | `docker-compose.testnet.yml`, `deploy/k8s/testnet-config.toml`, testnet keys | 4 nodes, RPC mapped 8545-8548 | Hardcoded `testnet-password`; test keys committed/generated; not production-safe. |
| Kubernetes base | **Partial** | `deploy/base/deployment.yaml`, `service.yaml`, `kustomization.yaml` | ClusterIP RPC 8545; probes `/readyz`,`/livez` on 8545 | Base has 2 replicas but no PVC/keystore/config wiring shown; production overlay patches env/replicas only. |
| Kubernetes production overlay | **Partial** | `deploy/overlays/production/kustomization.yaml` | namespace `oenexa-production`, 3 replicas | Adds `NODE_ENV`, `LOG_LEVEL`; does not itself prove storage/secret/config readiness. |
| Kubernetes staging overlay | **Partial** | `deploy/overlays/staging/kustomization.yaml` | namespace `oenexa-staging`, 1 replica | Dev/staging posture. |
| Kubernetes single-node manifest | **Implemented** | `deploy/k8s/oenexa-node.yaml` | PVC 50Gi, secret `ONXC_PASSWORD`, RPC/P2P/metrics ports, `/readyz`,`/livez` | Single replica; requires out-of-band secret creation. |
| Kubernetes 4-validator testnet | **Implemented / Test-only** | `deploy/k8s/testnet.yaml`, `scripts/setup-k8s-testnet.sh`, `scripts/generate_testnet_keys.go` | StatefulSet 4 replicas, headless P2P, RPC service, metrics enabled | Deterministic test keys/password; not production. |
| systemd | **Implemented** | `configs/oenexa-node.service` | User `oenexa`, config `/etc/oenexa/config.toml`, datadir `/var/lib/oenexa` | Reads `EnvironmentFile=-/etc/oenexa/environment`; hardening flags set. |
| Scaleway cloud-init | **Implemented** | `scaleway-cloud-init.yaml` | UFW allows 22/8765/80/443; RPC/metrics loopback in compose; Caddy/explorer public | Installs Docker, creates `/opt/oenexa`, deploys compose, generates `ONXC_PASSWORD` if blank, creates `oenexa-ctl`. |
| Scaleway deploy script | **Implemented** | `scaleway-deploy.sh` | Same exposure model; interactive/root deployment | Mirrors cloud-init stack; builds from cloned repos. |
| CI deploy target | **Implemented / environment-specific** | `.github/workflows/ci.yml` deploy job | VPS `62.210.92.60`, `/opt/oenexa` | Main-only; `git reset --hard origin/main`, rebuild/recreate `oenexa-node` only. |

#### Deployment topology (representative)

```mermaid
flowchart LR
    subgraph Internet
        U[Users / RPC clients]
        P2P[Other P2P nodes]
    end

    subgraph Host["Production host / VM"]
        Caddy[Caddy :80/:443]
        RPC[oenexa-node RPC :8545 loopback]
        P2PPort[P2P :8765 public]
        Metrics[Prometheus metrics :9090 loopback/private]
        Data[( /data or /var/lib/oenexa\nblocks + state + keystore + hwm )]
    end

    U -->|HTTPS/HTTP| Caddy
    Caddy -->|proxy/internal| RPC
    P2P -->|TCP 8765| P2PPort
    RPC --- Data
    P2PPort --- RPC
    Metrics --- RPC
```

### 16.2 Operational configuration and startup controls

| Control | Status | Evidence | Notes |
|---|---|---|---|
| Config precedence | **Implemented** | `cmd/node/main.go` `loadConfig`, flags; docs | Explicit `--config` wins; `--testnet` honored only when `--config` omitted. |
| Key startup flags | **Implemented** | `cmd/node/main.go` | `--config`, `--datadir`, `--keystore`, `--password`, `--rpc`, `--rpc-token`, `start --miner --rpc-listen --p2p-listen --metrics --metrics-addr --testnet`. |
| Keystore password env | **Implemented** | `ONXC_PASSWORD` | Preferred over CLI password; required by loadtest and compose setups. |
| Graceful shutdown | **Implemented** | `cmd/node/main.go` signal context SIGINT/SIGTERM; `internal/node/node.go` shutdown closes RPC, P2P, waits WG with timeout, closes VM/DBs. | DB close happens after subsystem drain/timeout. |
| Readiness/liveness | **Implemented** | RPC `/healthz`, `/livez`, `/readyz`; metrics server `/healthz`,`/livez`; K8s probes use `/readyz`,`/livez`. | `/api/status` `online:true` means endpoint responded, not synced. |
| Metrics auth/rate limit | **Not implemented** | `internal/metrics/metrics.go` | No auth/rate-limit wrapper; bind loopback/private. |
| RPC auth/CORS/rate limiting | **Implemented / config-dependent** | `internal/rpc` hardening tests, config fields, docs | `mainnet.toml` has permissive CORS `*` and no auth token; do not expose directly. |

### 16.3 Backup, restore, verification, reindex, and DR

| Procedure | Status | Exact command / behavior | Evidence |
|---|---|---|---|
| Offline backup | **Implemented** | `oenexa-node db backup --out <dir>`; creates checksummed snapshots of `blocks.backup` and `state.backup`; SHA3-256 trailer, fsync, atomic rename. | `cmd/node/main.go`, `internal/node/maintenance.go`, `internal/storage/db.go` |
| Offline verify | **Implemented** | `oenexa-node db verify`; verifies chain integrity and tip state root agreement. | `maintenance.go VerifyNodeData`, `storage.VerifyChainIntegrity` |
| Offline restore | **Implemented** | `oenexa-node db restore --from <dir>`; verifies checksums before staged restore/swap. | `maintenance.go RestoreNodeData`, `storage.RestoreBackup` |
| Reindex | **Implemented** | `oenexa-node db reindex`; migrates schema, rebuilds indexes, verifies chain integrity. | `maintenance.go ReindexNodeData`, `storage.RebuildIndexes/Migrate` |
| Backup contents | **Implemented** | Includes `blocks.backup`, `state.backup`. | `NODE_OPERATIONS_GUIDE.md`, maintenance code |
| Backup exclusions | **Implemented / operator responsibility** | Excludes `keystore.json`, config files, `validator_hwm.json`. | `NODE_OPERATIONS_GUIDE.md` |
| DR drill/runbook automation | **No code evidence** | No automated DR orchestration/playbook test. | docs/assets absence |

#### Recovery flow

```mermaid
flowchart TD
    A[Detect incident: stalled height / not ready / corruption / bad upgrade] --> B{Node type?}
    B -->|Validator| C[Coordinate validator impact; avoid uncoordinated restart during consensus]
    B -->|Non-validator| D[Proceed with operator triage]
    C --> E[Collect evidence: logs, /readyz, /api/status, metrics, peer count]
    D --> E
    E --> F{Failure class}
    F -->|Process/service degradation| G[Restart service after graceful stop; verify /livez then /readyz]
    F -->|DB integrity suspected| H[Stop node; backup current data; run db verify]
    F -->|Bad upgrade/binary| I[Stop node; restore .old or previous release; restore DB backup if needed]
    F -->|Corrupt/migrated data unrecoverable| J[Restore blocks.backup + state.backup; restore keystore/config/hwm separately]
    H --> K{Verify passes?}
    K -->|No| J
    K -->|Yes| L[Run db reindex if needed; restart]
    J --> M[Restart node; monitor sync, peers, readiness]
    I --> M
    G --> M
    L --> M
    M --> N{Healthy?}
    N -->|Yes| O[Resume traffic/validator duties]
    N -->|No| P[Escalate with logs, config, version, db verify output]
```

### 16.4 Upgrade, rollback, and release controls

| Control | Status | Evidence | Notes |
|---|---|---|---|
| Release polling disabled by empty URL | **Implemented** | `config.Upgrade.ReleaseURL == ""` -> `Disabled`; `manager.Run` logs disabled. | Local/devnet configs set `release_url=""`. |
| Poll interval | **Implemented** | Default 1h; config `check_interval`. | `config.Default`, `upgrade.Config.defaults`. |
| Auto-apply | **Implemented but risky for validators** | `AutoApply` gates download/apply. | Manual approval recommended for production validators. |
| Release asset naming | **Implemented** | `node-<goos>-<arch>` (+ `.exe` on Windows), checksum `<asset>.sha3sum`. | `internal/upgrade/release.go`. |
| Checksum verification | **Implemented** | SHA3-256 normalize/compare; missing checksum fails closed. | `downloader.go`, `release.go`. |
| Download bounds | **Implemented** | 10-minute timeout, 256 MiB cap. | `downloader.go`. |
| Detached signature | **Implemented conditional** | ML-DSA-65 `<DownloadURL>.sig` verified only when `trusted_release_pubkeys` configured; missing/invalid sig fails closed in that mode. | `manager.go`, `downloader.go`. No default trusted key configured. |
| Atomic binary swap | **Implemented** | Rename current to `.old`, move new into place, rollback on failure; re-exec platform-specific. | `applier.go`. |
| Old binary cleanup | **Implemented** | `cleanOldBinary()` on startup. | `manager.go`, `applier.go`. |
| Retry after transient failure | **Implemented** | Failed download/check/sig does not permanently disable future checks. | `manager_test.go`/hardening tests, manager logic. |
| On-chain scheduler quorum | **Implemented** | Requires >2/3 quorum; validator-only proposer; veto; timelock. | `scheduler.go`. |
| Quorum key | **Implemented** | Votes keyed by version **and** activation height. | `proposalKey`, `voterHeight` in `scheduler.go`. |
| Min activation delay | **Implemented** | `min_activation_delay`; default 86400 (~48h at 2s/block). `0` disables timelock. | `config.Default`, scheduler checks. |
| Rollback | **Partial / procedural** | Restore `.old` or previous binary; restore DB backup if migration/incompatibility; restart and verify. | No automated rollback orchestrator. |

### 16.5 Observability and incident operations

| Capability | Status | Evidence | Notes |
|---|---|---|---|
| Health probes | **Implemented** | `/healthz`, `/livez`, `/readyz` on RPC server; `/healthz`,`/livez` on metrics server. | K8s uses RPC `/readyz`,`/livez`. |
| Status endpoint | **Implemented** | `/api/status` JSON with version, network, chain_height, peer_count, pending_tx, state_root, timestamp, online. | `online:true` means endpoint responded, not synced. |
| Prometheus metrics | **Implemented (opt-in)** | `onxc_*` metrics in `internal/metrics/metrics.go`; disabled unless enabled. | No auth/rate-limit. |
| Healthcheck binary | **Implemented / limited** | Posts `onxc_blockHeight`, checks HTTP 200 only. | Does not inspect JSON-RPC error field. |
| Structured logging | **Partial** | `slog` JSON to stderr configured; some stdlib prefixed logs remain. | Docs note mixed logging styles. |
| Alert rules packaged | **No code evidence in node runtime** | Ops docs suggest starting points only. | Tune per network. |
| Runbooks | **Partial / stale risk** | `RB-001-service-degradation.md` exists but contains stale/invalid references. | See §16.6. |

### 16.6 Runbook and documentation staleness

| Document | Status | Finding |
|---|---|---|
| `oenexa-docs/runbooks/RB-001-service-degradation.md` | **Stale / invalid for current node operations** | Contains references to `ArgoCD`, `Redis`, database connectivity, `/api/health/ready`, and `/api/health/live`. These are **not current oenexa-node capabilities/paths** and must not be presented as current capability. Use `/healthz`, `/livez`, `/readyz`, `/api/status`, `onxc_*` metrics, node logs, and node DB procedures instead. |
| Root legacy ops/deploy/runbook templates in node/docs | **Partial / superseded** | `NODE_OPERATIONS_GUIDE.md`, `UPGRADES.md`, `OBSERVABILITY.md`, and this volume are authoritative where conflicts exist. |

### 16.7 Security/operations gaps

| Gap | Status | Impact | Evidence |
|---|---|---|---|
| Metrics endpoint unauthenticated | **Open gap** | Exposure risk if bound publicly. | `internal/metrics/metrics.go` no auth wrapper. |
| `mainnet.toml` permissive CORS/auth posture | **Open gap** | Unsafe if exposed directly. | `configs/mainnet.toml`, ops docs. |
| Bootstrap peers in `host:port` form | **Open gap** | libp2p expects multiaddr `/ip4/.../tcp/.../p2p/<PeerID>`; automatic peering may fail. | `NODE_OPERATIONS_GUIDE.md` caution. |
| No default trusted release pubkeys | **Open gap** | Release verification relies on SHA3-256 asset unless operator configures ML-DSA-65 trusted keys. | `UPGRADES.md`, upgrade code. |
| No formal chaos/DR certification | **No code evidence** | Resilience claims must remain bounded to tests. | test inventory. |
| No published TPS/SLO | **No code evidence** | Cannot claim production throughput commitment. | loadtest/benchmarks only. |

---

## Source anchor table

| Area | Source anchor | Notes |
|---|---|---|
| CI workflow | `.github/workflows/ci.yml` | Exact commands, fuzz smoke, build/push, deploy. |
| Local build/test targets | `Makefile` | `GOWORK=off`, `-mod=readonly`, build/test/race/security targets. |
| Test strategy docs | `oenexa-docs/tests/README.md`, `tests/unit/README.md`, `tests/integration/README.md`, `tests/e2e/README.md` | Inventory, naming, skips, caveats. |
| Ops docs | `oenexa-docs/operations/NODE_OPERATIONS_GUIDE.md`, `UPGRADES.md`, `OBSERVABILITY.md`, `README.md` | Startup, backup, probes, upgrade, warnings. |
| Stale runbook | `oenexa-docs/runbooks/RB-001-service-degradation.md` | Contains stale ArgoCD/Redis/old health paths; not current. |
| Loadtest | `cmd/loadtest/main.go` | Flags/defaults, nonce fetch, sendRawTransaction, TPS/latency calculation. |
| Healthcheck | `cmd/healthcheck/main.go` | POST `onxc_blockHeight`, HTTP 200 only. |
| Metrics | `internal/metrics/metrics.go` | `onxc_*` metrics, `/metrics`,`/healthz`,`/livez`, no auth. |
| Consensus bounds/build path | `internal/consensus/engine.go` | `BlockInterval=2s`, `RoundTimeout=4s`, `MaxTxPerBlock=10_000`, sequential `buildBlockWithResults`, pending selection. |
| Mempool selection | `internal/mempool/mempool.go` | `PendingForBlock` nonce/baseFee/balance/intrinsic gas checks, sender cursors. |
| Storage durability/backup | `internal/storage/db.go`, `internal/storage/blockchain.go`, `internal/storage/statestore.go` | `syncWrite`, `PutSync/WriteSync`, atomic block+receipts, SHA3-256 backup trailer, fsync, restore. |
| DB maintenance CLI | `cmd/node/main.go`, `internal/node/maintenance.go` | `db backup/restore/verify/reindex`, checksum restore, integrity checks. |
| VM bounds/metering | `internal/vm/vm.go`, `internal/vm/context.go`, `internal/vm/metering.go`, `internal/vm/host.go` | 256 pages, 512 KiB WASM, 5s timeout, deterministic gas, host gas costs. |
| P2P gossip | `internal/p2p/node.go` | Topics, tx workers, seen cache, broadcast handlers, sync/pex streams. |
| Sync | `internal/sync/syncer.go` | `SyncInterval=5s`, `BatchSize=64`, validation/apply. |
| Node lifecycle/shutdown | `internal/node/node.go` | Startup wiring, block loop, graceful shutdown with timeout. |
| Config defaults | `internal/config/config.go`, `configs/*.toml` | RPC/metrics/P2P/upgrade defaults, devnet/testnet/mainnet profiles. |
| Upgrade manager/release | `internal/upgrade/manager.go`, `downloader.go`, `applier.go`, `release.go`, `scheduler.go` | Polling, checksum/signature, size cap, `.old` swap, quorum/timelock/veto. |
| Docker/K8s/systemd/Scaleway | `Dockerfile`, `docker-compose*.yml`, `deploy/**`, `configs/oenexa-node.service`, `scaleway-cloud-init.yaml`, `scaleway-deploy.sh` | Deployment matrix and exposure. |
| Chaos/concurrency evidence | `internal/consensus/chaos_equivocation_test.go`, `internal/storage/chaos_corruption_test.go`, `internal/p2p/security_regression_test.go`, `internal/mempool/mempool_concurrent_test.go`, `internal/state/statedb_concurrent_test.go` | Test-only resilience evidence. |

---

## Coverage checklist

| Requested item | Status | Section |
|---|---|---|
| **PART 14 TESTING** |  |  |
| 14.1 Test strategy (unit/integration/e2e/race/fuzz/security/chaos/load) | **Covered** | §14.1 |
| 14.2 Exact CI commands | **Covered** | §14.2 |
| 14.3 Local commands and environment caveats (`GOWORK=off`, CGO/race, Go 1.26.2) | **Covered** | §14.3 |
| 14.4 Test inventory (141 files, 627/18/20 by scan) and location split | **Covered** | §14.4, Evidence snapshot |
| 14.4 Naming conventions | **Covered** | §14.4 |
| 14.4 Skip/flake/environment-sensitive tests | **Covered** | §14.4 |
| 14.5 Chaos/fault-injection evidence and bounds | **Covered** | §14.5 |
| 14.6 Fuzz inventory and CI smoke coverage | **Covered** | §14.6, §14.2 |
| **PART 15 PERFORMANCE** |  |  |
| 15.1 Performance evidence and bounds; theoretical ceiling labeled non-SLA | **Covered** | §15.1, Evidence snapshot |
| 15.2 Loadtest exact flags/defaults/reported metrics/interpretation bounds | **Covered** | §15.2 |
| 15.3 Bottlenecks: consensus sequential build, mempool selection, LevelDB fsync, WASM metering/watchdog, P2P gossip, sync batches | **Covered** | §15.3 |
| 15.4 Benchmark/perf test evidence matrix | **Covered** | §15.4 |
| **PART 16 OPERATIONS** |  |  |
| 16.1 Deployment matrix (local, Docker, compose prod/testnet, K8s base/overlays/manifests, systemd, Scaleway, CI deploy) | **Covered** | §16.1 |
| 16.1 Deployment topology Mermaid diagram | **Covered** | §16.1 |
| 16.2 Operational config/startup controls, graceful shutdown, probes | **Covered** | §16.2 |
| 16.3 Backup/restore/verify/reindex/DR procedures and exclusions | **Covered** | §16.3 |
| 16.3 Recovery flow Mermaid diagram | **Covered** | §16.3 |
| 16.4 Upgrade, rollback, release controls (polling, checksum, SHA3, 10-min/256MiB, ML-DSA-65 sig, `.old` swap, quorum/timelock/veto/version+height) | **Covered** | §16.4 |
| 16.5 Observability and incident operations (`/healthz`,`/livez`,`/readyz`,`/api/status`, metrics, healthcheck limits) | **Covered** | §16.5 |
| 16.6 Runbook staleness: RB-001 invalid references called out | **Covered** | §16.6 |
| 16.7 Security/operations gaps and open decisions | **Covered** | §16.7 |
| **Cross-cutting requirements** |  |  |
| Status labels used (`Implemented/Partial/Test-only/Not implemented/No code evidence/Open gap`) | **Covered** | Status labels table + all sections |
| Exact CI commands included | **Covered** | §14.2 |
| Test inventory and naming conventions included | **Covered** | §14.4 |
| Chaos/fault-injection evidence included | **Covered** | §14.5 |
| Loadtest bounds included | **Covered** | §15.2 |
| Bottlenecks included | **Covered** | §15.3 |
| Deployment matrix included | **Covered** | §16.1 |
| Upgrade/rollback/DR procedures included | **Covered** | §16.3, §16.4 |
| Mermaid diagrams included (CI, deployment topology, recovery flow) | **Covered** | §14.2, §16.1, §16.3 |
| Source-anchor table included | **Covered** | Source anchor table |
| Final coverage checklist included | **Covered** | This checklist |
| No invented SLO/benchmark/capability claims | **Covered** | §15.1, §15.2, §15.3, §16.7, Evidence snapshot |
| No commit/push; only assigned file created | **Covered** | Operational constraint observed |