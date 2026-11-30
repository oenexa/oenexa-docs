# Unit Tests

Unit tests are colocated with the package they exercise in
`oenexa-node/internal/**` and `oenexa-node/cmd/**`. They are the fastest
feedback layer and do not require an external node, database server, or
network mesh.

## What belongs here

| Category | Typical files | Examples |
|:--|:--|:--|
| Core primitives | `internal/core/*_test.go` | transaction signing, block hashing, fee updates, genesis, tokenomics |
| Cryptography | `internal/crypto/*_test.go`, `internal/keystore/*_test.go` | ML-DSA-65 sign/verify, Argon2id + AES-GCM keystore, address normalization |
| State and storage | `internal/state/*_test.go`, `internal/mpt/*_test.go`, `internal/storage/*_test.go` | transitions, SMT proofs, LevelDB batches, corruption recovery |
| Consensus | `internal/consensus/*_test.go` | quorum math, round handling, signer high-water marks, equivocation |
| Mempool | `internal/mempool/*_test.go` | priority ordering, strict-fee eviction, sender limits |
| Upgrade | `internal/upgrade/*_test.go` | version parsing, release fetch/download, scheduler quorum/timelock/veto, retry after transient failure |
| RPC / Rosetta | `internal/rpc/*_test.go`, `internal/rosetta/*_test.go` | request validation, method dispatch, auth/rate limiting, Rosetta mappings |
| CLI tools | `cmd/**/*_test.go` | node, CLI, healthcheck, loadtest, multisig argument handling |

## Naming layers

- `*_test.go` — baseline behavior.
- `*_extended_test.go` / `*_more_test.go` — additional branches and edge cases.
- `*_hardening_test.go` — adversarial inputs and resource-limit checks.
- `*_security_regression_test.go` — regressions for previously fixed vulnerabilities.
- `*_mainnet_audit_test.go` — audit-driven assertions about production-critical behavior.
- `chaos_*_test.go`, `*_concurrent_test.go` — fault injection and races.
- `bench_test.go`, `tps_benchmark_test.go` — benchmarks; run with `go test -bench=.`.

## Running

```bash
# From oenexa-node/
GOWORK=off GOTOOLCHAIN=local go test -count=1 ./internal/... ./cmd/...

# Single package with verbose output
GOWORK=off GOTOOLCHAIN=local go test -count=1 -v ./internal/upgrade

# Benchmarks
GOWORK=off GOTOOLCHAIN=local go test -run='^$' -bench=. ./internal/mempool
```

`GOWORK=off` is required locally because the parent workspace omits this
module. See [`../README.md`](../README.md) for CI parity and race/fuzz commands.

## Recently added unit regressions

The dependency-upgrade pass added or extended unit coverage for:

- equal-fee mempool eviction (`internal/mempool/mempool_test.go`);
- deferred P2P blocks remaining retryable (`internal/p2p/p2p_hardening_test.go`);
- upgrade quorum requiring the same version **and** activation height, and
  rejecting conflicting votes from one validator (`internal/upgrade/scheduler_test.go`);
- failed upgrade downloads being retryable (`internal/upgrade/manager_test.go`);
- checksum format variants and checksum-asset failure (`internal/upgrade/upgrade_hardening_test.go`);
- `release_url = ""` disabling polling (`internal/config/config_test.go`);
- missing execution results producing failed receipts (`internal/node/maintenance_test.go`).
