# ADR-006: WASM with wazero and Deterministic Gas Metering

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. wazero execution and deterministic gas instrumentation are
implemented. Gaps remain in compiled-module cache bounds, formal gas-cost
audit evidence, and the fact that the wall-clock timeout is secondary to
deterministic metering.

## Context

Smart contracts must execute deterministically across validators, cannot be
allowed to invoke arbitrary host capabilities, and must terminate under
malicious loops or memory growth. Using native Go plugins would undermine
determinism and sandboxing; using an unmetered interpreter would allow consensus
stalls.

Current code creates a wazero runtime in `internal/vm/vm.go` with
`WithCloseOnContextDone(true)` and `WithMemoryLimitPages(256)`, i.e. 16 MiB of
linear memory per instance. `MaxWASMBytes` caps deployed bytecode at 512 KiB.
Modules are validated by wazero, instrumented by `InstrumentGas`, compiled, and
cached by code hash. `internal/vm/metering.go` injects calls to
`env.__onxc_gas(i64)` at function entries and inside blocks/loops/branches.
`internal/vm/host.go` exports `env.onxc_*` host functions and charges explicit
gas costs for storage, transfer, balance, logging, caller, height, and value.
`DefaultCallTimeout` is a 5-second secondary watchdog.

State transitions use snapshots and rollback when WASM execution fails, so a
failed call cannot leave partial committed state.

## Decision

Use wazero as the WebAssembly runtime with:

- deterministic gas instrumentation rather than wall-clock gas accounting as
  the primary consensus control;
- a bounded host ABI under the `env` module (`onxc_get`, `onxc_set`,
  `onxc_transfer`, `onxc_balance`, `onxc_log`, `onxc_caller`,
  `onxc_caller_bytes`, `onxc_self_bytes`, `onxc_block_height`, `onxc_value`,
  `__onxc_gas`);
- bytecode and memory limits;
- compile/cache by code hash;
- a 5-second call timeout as a non-deterministic backstop;
- snapshot rollback tied to state execution.

This decision is implemented in `internal/vm/vm.go`, `internal/vm/metering.go`,
`internal/vm/host.go`, and integrated through `internal/state/transition.go`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| Native Go plugins | Non-deterministic, unsandboxed, and host-process coupled. | `Not implemented / no code evidence` |
| EVM interpreter | No EVM opcode set or gas schedule exists; project uses WASM bytecode. | `Not implemented / no code evidence` |
| Wasmtime / Wasmer | No dependency or runtime integration; code imports `tetratelabs/wazero`. | Rejected by current code |
| Unmetered WASM calls | Would allow loops to consume unbounded validator time; current code instruments gas. | Rejected by current code |
| Wall-clock-only timeout | Non-deterministic across validators; current code treats 5s timeout as secondary. | Rejected by current code |

## Consequences

Positive:

- Deterministic gas charges are derived from instrumented bytecode, not local
  machine speed.
- wazero is a pure-Go runtime compatible with the static `CGO_ENABLED=0` build.
- Host capabilities are explicit and charged, limiting accidental privilege.
- Memory and bytecode caps give bounded per-instance resource usage.
- Snapshot rollback protects state from failed contract execution.

Negative / accepted constraints:

- The compiled module cache is keyed by code hash with no eviction policy found;
  many distinct contracts can grow process memory.
- The gas schedule is implemented in code and tests, but this appendix does not
  claim a formal audit.
- The 5-second watchdog is non-deterministic and must not decide consensus
  outcomes.
- Host ABI changes are consensus-sensitive because they affect execution and
  gas accounting.
- No filesystem/network host functions are exported by design; future additions
  require careful review.

## Security implications

- **Implemented**: 512 KiB bytecode cap, 16 MiB memory cap, wazero validation,
  deterministic gas injection in code sections, explicit host gas costs,
  context cancellation, no filesystem host export, and state rollback on
  failure.
- **Partial**: compile cache growth is not bounded by count; invalid or hostile
  modules are covered by fuzz smoke tests rather than continuous fuzzing.
- **Residual**: an instrumentation omission or host-function gas mispricing
  could be exploited; many concurrent calls can still multiply bounded
  per-instance costs.
- Invariants that must remain true: gas is charged deterministically before
  unbounded loops complete; host functions cannot bypass the execution context;
  failed calls roll back state; consensus must not depend on wall-clock timeout.

## Operational implications

- Monitor gas-exhaustion and instantiation errors in logs.
- Treat VM changes as consensus-breaking until replay tests prove compatibility.
- Track compiled-module cache growth if many contracts are deployed.
- Keep `onxc_call` gas caps in RPC paths aligned with block execution rules.
- Do not add host functions without updating gas costs, tests, and replay
  verification.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/vm ./internal/state
go test -mod=readonly -count=1 ./internal/vm -run Integration
go test -mod=readonly -run='^$' -fuzz=FuzzWASMInstrumentGas -fuzztime=5s ./internal/vm
go test -mod=readonly -run='^$' -fuzz=FuzzExecute -fuzztime=5s ./internal/vm
```

Expected outputs: VM/state tests pass; VM integration test verifies execution,
gas metering, host functions, and rollback; `FuzzWASMInstrumentGas` ends with
`PASS`. Additional hardening/security tests cover sandbox and host-function
behavior. CI runs the full race suite and the six second WASM instrumentation
smoke fuzz target as listed in
[`TESTING_EVIDENCE.md` §5](../TESTING_EVIDENCE.md#5-six-fuzz-targets).

## Source anchors

- `go.mod` (`github.com/tetratelabs/wazero v1.12.0`)
- `internal/vm/vm.go` (`MaxMemoryPages`, `MaxWASMBytes`, `DefaultCallTimeout`,
  `NewVM`, `registerHostModule`, `Deploy`, `Call`, `Close`)
- `internal/vm/metering.go` (`InstrumentGas`, `gasImportName`)
- `internal/vm/host.go` (host gas costs and exported functions)
- `internal/vm/vm_integration_test.go`, `internal/vm/vm_hardening_test.go`,
  `internal/vm/host_security_test.go`, `internal/vm/sandbox_test.go`,
  `internal/vm/instrument_fuzz_test.go`
- `internal/state/transition.go` (`ApplyTransaction` snapshot rollback)
- `.github/workflows/ci.yml` (`FuzzWASMInstrumentGas`)

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-001](./ADR-001-go-leveldb-embedded-storage.md) for `code:`
  persistence; [ADR-005](./ADR-005-jsonrpc-rosetta.md) for `onxc_call`;
  [`THREAT_MODEL.md` §4.5](../THREAT_MODEL.md#45-wasm-resource-abuse) for the
  resource-abuse attack tree.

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
