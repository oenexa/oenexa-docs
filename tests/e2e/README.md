# End-to-End and BDD Tests

The end-to-end layer lives in `oenexa-node/test/`. It is **in-process**: the
test binary starts real node subsystems (engine, mempool, state, storage, and
an `httptest` JSON-RPC server) rather than orchestrating a Docker/Kubernetes
cluster. Do not treat it as a multi-node network test.

## Suites

| File | Coverage |
|:--|:--|
| `test/real_scenario_test.go` | Full blockchain lifecycle: wallets, genesis, mempool, BFT proposal/vote/commit, JSON-RPC queries, transfers, shield, Turnstile invariant, unshield, nullifier double-spend rejection, nonce/signature replay, 4-validator quorum, equivocation, and slashing |
| `test/bdd/suite_test.go` | Ginkgo v2 entry point |
| `test/bdd/transaction_bdd_test.go` | Transaction lifecycle BDD: signing/tamper detection, deterministic hashing, validation, constructor field checks |
| `test/fuzz_test.go` | Top-level fuzz targets: `FuzzTransactionGobDecode`, `FuzzHexToAddress`, `FuzzHexToHash`, `FuzzRosettaPublicKeyDerive` |

Notable scenario boundaries in `real_scenario_test.go`:

- lifecycle setup: `:24-37`;
- block persistence and receipts via `CommitWithResults`: `:119`;
- unshield / nullifier replay / nonce / signature replay: `:411-416`;
- 4-validator quorum, equivocation, slashing: `:553-558`.

## Running

```bash
# From oenexa-node/
GOWORK=off GOTOOLCHAIN=local go test -count=1 ./test/...

# One full lifecycle scenario
GOWORK=off GOTOOLCHAIN=local go test -count=1 -v ./test -run TestRealScenario

# BDD suite only
GOWORK=off GOTOOLCHAIN=local go test -count=1 -v ./test/bdd

# Top-level fuzz target
GOWORK=off GOTOOLCHAIN=local go test -mod=readonly -run='^$' \
  -fuzz=FuzzTransactionGobDecode -fuzztime=5s ./test
```

## What is not covered here

- Real multi-node P2P convergence across machines — use the integration-style
  libp2p tests documented in [`../integration/README.md`](../integration/README.md).
- Live external RPC endpoints, public GitHub release checks, or cloud KMS —
  those are either stubbed with `httptest`/injected functions or deliberately
  avoided in tests.
- CI race/fuzz parity and environment caveats are in
  [`../README.md`](../README.md).
