# ADR-009: Canonical `ONXTX01` Codec, Public SDKs & BFT `CommitVotes` Quorum Certificates

Record type: retrospective ADR aligned with the `2026-12-27` `feat/mainnet-production-readiness` hardening release.

## Status

`Accepted` (internal implementation & cross-language test vectors verified; external third-party cryptographic and consensus audit pending before public mainnet launch).

## Context

Prior to the `2026-12-27` mainnet hardening upgrade, three architectural constraints impeded external exchange integration and multi-validator security verification:

1. **Go-only wire serialization:** Transactions were serialized strictly with Go's `encoding/gob`, forcing non-Go SDKs (TypeScript, Rust, Python, exchange HSM tooling) to either run Go WebAssembly or maintain brittle custom `gob` encoders.
2. **Unimportable internal packages:** All `oenexa-node` Go packages resided under `internal/`, preventing external Go custody services from importing typed RPC clients, address parsers, or offline `ML-DSA-65` transaction builders.
3. **Sync & cross-chain vote hardening:** Block and snapshot synchronization needed explicit `>2/3` validator precommit quorum certificates (`CommitVotes`), and BFT vote signing needed explicit `ChainID` domain separation (`OENEXA_VOTE_V1`) alongside polka re-proposal liveness and a disk-enforced anti-slashing floor (`EnsureHWMFloor`).

## Decision

1. **Introduce Canonical Binary Wire Codec (`ONXTX01`):** Define a deterministic big-endian binary transaction format (`internal/core/tx_codec.go`) prefixed by 7-byte magic `"ONXTX01"`, accepted by `onxc_sendRawTransaction`, `eth_sendRawTransaction`, and Rosetta `/construction/combine`, while keeping `DecodeTransaction` backward-compatible with legacy `gob` payloads.
2. **Publish Clean Dual-Language SDK Boundaries:**
   - Export public Go SDK `github.com/oenexa/oenexa/pkg/sdk` (`v0.1.0`) wrapping `internal/{core,crypto}` without duplicating consensus rules.
   - Ship strict zero-dependency TypeScript SDK `@oenexa/onx-sdk` (`sdk/typescript/`) using `BigInt` atomic `nano-ONXC` math.
   - Lock byte-for-byte cross-language wire & hash parity via `sdk/test-vectors/tx-vectors.json`.
3. **Enforce Domain-Separated BFT Votes & `CommitVotes` Certificates:**
   - Prefix BFT vote payloads with `"OENEXA_VOTE_V1" || ChainID(8 BE)`.
   - Attach and verify `>2/3` precommit `CommitVotes` quorum certificates on block sync and snapshot fast-sync (`internal/consensus/commit_cert.go`).
   - Preserve polka re-proposal liveness and enforce `EnsureHWMFloor` on `validator_hwm.json`.

## Alternatives

| Alternative | Why Not Adopted | Status |
|:--|:--|:--|
| Keep Go `encoding/gob` exclusively | Blocks lightweight native TypeScript/Rust/Java exchange custody clients without embedding a full Go runtime | Superseded (retained as decode fallback) |
| Protobuf / RLP wire migration | Adds codegen dependencies or Ethereum-specific edge cases not needed for fixed-field ONX transactions | Rejected |
| Unsigned sync trusting single peer header | Vulnerable to eclipse/spoofed-tip attacks during IBD and snapshot fast-sync | Rejected |

## Consequences

Positive:

- Exchanges and wallet builders can integrate ONX Chain directly in Go or TypeScript with zero floating-point risk and verified cross-language test vectors.
- Existing `gob`-encoded wallets and browser `onx-wallet.wasm` clients remain backward-compatible.
- Syncing nodes cryptographically verify `>2/3` validator finality before accepting remote blocks or snapshots.
- Testnet/devnet BFT votes can never be replayed against Mainnet (`ChainID = 1`).

Negative / accepted constraints:

- Both `ONXTX01` and legacy `gob` decoding paths must remain fuzz-tested and bounded until legacy `gob` deprecation is formally scheduled.
- Large `ML-DSA-65` vote payloads (`~7.3 KB/vote`) increase `CommitVotes` wire overhead proportional to active validator count.

## Security implications

- **Implemented:** `OENEXA_VOTE_V1 || ChainID` prevents cross-chain consensus vote replay; `CommitVotes` prevents forged-tip sync attacks; `EnsureHWMFloor` blocks double-signing after DB/node restoration; `pkg/sdk` `Zeroize()` wipes key material; idempotent read retries never auto-retry `onxc_sendRawTransaction`.
- **Residual:** External third-party audit of BFT polka liveness, `CommitVotes` verification, and `ONXTX01` decoder bounds is required prior to public mainnet launch.

## Operational implications

- Operators must run `oenexa-node config validate --config configs/mainnet.toml` before startup.
- Backup/restore runbooks must preserve `validator_hwm.json` and respect `EnsureHWMFloor` when migrating validator hardware.
- Exchanges should prefer `ONXTX01` via `pkg/sdk` or `@oenexa/onx-sdk` and consume `*_nano_str` exact string fields.

## Verification

- `go test -mod=readonly ./internal/consensus -run TestLiveness` (`liveness_commit_cert_test.go`)
- `go test -mod=readonly ./pkg/sdk/...` (`pkg/sdk/sdk_test.go`)
- `cd sdk/typescript && npm test && npm run typecheck` (`sdk/typescript/tests/sdk.test.ts` validating `sdk/test-vectors/tx-vectors.json`)
- `go test -mod=readonly ./internal/node -run TestDR` (`dr_and_pruned_restart_test.go`)
- `go test -mod=readonly ./internal/rosetta/...` (`conformance_v14_test.go`)

## Source anchors

- `internal/core/tx_codec.go`
- `internal/consensus/commit_cert.go`, `internal/consensus/vote.go`, `internal/consensus/engine_proposal.go`, `internal/consensus/signer.go`
- `pkg/sdk/{client.go, tx.go, types.go, sdk_test.go}`
- `sdk/typescript/src/{client.ts, tx.ts, amount.ts, address.ts, wallet.ts}`
- `sdk/test-vectors/tx-vectors.json`

## Supersedes/Related

- Extends [ADR-003](./ADR-003-bft-pos-quorum.md) (BFT quorum & vote domain separation).
- Extends [ADR-005](./ADR-005-jsonrpc-rosetta.md) (42-method JSON-RPC, Rosetta v1.4.14 conformance & SDK surfaces).
- Complements [`../../../api/SDK_AND_EXCHANGE_INTEGRATION.md`](../../../api/SDK_AND_EXCHANGE_INTEGRATION.md).
