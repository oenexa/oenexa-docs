# Go & TypeScript SDKs, `ONXTX01` Wire Codec & Exchange Listing Guide

> **Audience:** Exchange custody engineers, institutional wallet teams, backend developers, and dApp builders integrating **ONX Chain** (`Chain ID: 1`, native coin `ONXC`, `9` decimals) via `github.com/oenexa/oenexa/pkg/sdk`, `@oenexa/onx-sdk`, JSON-RPC 2.0, or Coinbase Rosetta v1.4.14.
> **Disclosure Notice:** External commercial, market, audit, and regulatory fields remain **`UNAVAILABLE / BLOCKED`** until completed and signed off by independent third parties.

---

## 1. Canonical Cross-Language Wire Format (`ONXTX01`)

To eliminate Go-only `encoding/gob` coupling across polyglot exchanges and TypeScript applications, `oenexa-node` (`internal/core/tx_codec.go`) defines the deterministic big-endian binary transaction format **`ONXTX01`**. `onxc_sendRawTransaction`, `eth_sendRawTransaction`, and Rosetta `/construction/combine` accept `ONXTX01` while remaining backward-compatible with legacy `gob` payloads.

```mermaid
flowchart LR
    Build["1. Construct Unsigned Tx\n(ChainID=1, Nonce, NanoONXC)"] --> Payload["2. Serialize SigningPayload\n(Big-Endian Canonical Bytes)"]
    Payload --> Sign["3. Air-Gapped ML-DSA-65 Sign\n(3,309B Signature, Key Zeroized)"]
    Sign --> Hash["4. Compute TxHash\nSHA-3-256(SigningPayload || Sig)"]
    Hash --> Wire["5. Encode ONXTX01 Binary\nMagic + Fields + PubKey + Sig + Hash"]
    Wire --> Broadcast["6. Broadcast Once\nonxc_sendRawTransaction / Rosetta submit"]
```

### Byte Layout of `ONXTX01`

| Offset / Field | Size | Encoding | Notes |
|:---|:---|:---|:---|
| `Magic` | `7 bytes` | ASCII `"ONXTX01"` | Canonical binary codec header |
| `Version` | `1 byte` | `uint8` (`1`) | Protocol transaction version |
| `Type` | `1 byte` | `uint8` (`0x01`–`0x08`) | `TxTransfer = 0x01`, `TxStake = 0x04`, etc. |
| `ChainID` | `8 bytes` | Big-endian `uint64` | Mainnet `1`, Testnet `2`, Devnet `1337` |
| `Nonce` | `8 bytes` | Big-endian `uint64` | Strict per-sender monotonic counter |
| `From` | `32 bytes` | Raw bytes | `SHA-3-256(ML-DSA-65 PublicKey)` |
| `To` | `32 bytes` | Raw bytes | 32-byte recipient address |
| `Amount` | `8 bytes` | Big-endian `uint64` | Atomic `nano-ONXC` (`1 ONXC = 10^9`) |
| `GasLimit` | `8 bytes` | Big-endian `uint64` | e.g., `21` for standard transfer |
| `GasPrice` | `8 bytes` | Big-endian `uint64` | `nano-ONXC` per gas (`>= BaseFee`) |
| `Timestamp` | `8 bytes` | Signed big-endian `int64` | Unix nanoseconds |
| `DataLen` + `Data` | `4B + N` | `uint32` BE + bytes | Calldata or payment memo (`<= 1 MiB`) |
| `PubKeyLen` + `PubKey` | `4B + 1952B` | `uint32` BE + bytes | NIST FIPS 204 `ML-DSA-65` public key |
| `SigLen` + `Sig` | `4B + 3309B` | `uint32` BE + bytes | NIST FIPS 204 `ML-DSA-65` signature |
| `Hash` | `32 bytes` | `SHA-3-256` | `SHA-3-256(SigningPayload \|\| Signature)` |

- **Signing Payload:** `Version || Type || ChainID || Nonce || From || To || Amount || GasLimit || GasPrice || Timestamp || DataLen || Data || PubKey`.
- **Shared Cross-Language Test Vectors:** `oenexa-node/sdk/test-vectors/tx-vectors.json` enforces byte-for-byte identity between the Go SDK and TypeScript SDK in CI.

---

## 2. Public Go SDK (`github.com/oenexa/oenexa/pkg/sdk`)

- **Version:** `v0.1.0` (`sdk.SDKVersion`).
- **Safety Guarantees:** Pure 64-bit integer `ParseONXC`/`FormatONXC`, `context.Context` cancellation, Bearer auth, typed `*RPCError`, exponential backoff retries **strictly on idempotent reads** (never auto-retrying `SendRawTransaction`), and mandatory `kp.Zeroize()` for offline keys.

```go
package main

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/oenexa/oenexa/pkg/sdk"
)

func main() {
	net := sdk.MainnetNetwork()
	client, err := sdk.NewClient(sdk.ClientConfig{
		Endpoint:   net.RPCEndpoint,
		Timeout:    10 * time.Second,
		MaxRetries: 2,
	})
	if err != nil {
		log.Fatal(err)
	}

	kp, err := sdk.GenerateKeypair()
	if err != nil {
		log.Fatal(err)
	}
	defer kp.Zeroize()

	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	nonce, err := client.Nonce(ctx, kp.Address())
	if err != nil {
		log.Fatal(err)
	}
	fees, err := client.FeeEstimate(ctx)
	if err != nil {
		log.Fatal(err)
	}
	amount, err := sdk.ParseONXC("12.5")
	if err != nil {
		log.Fatal(err)
	}
	recipient, err := sdk.ParseAddress("0x0000000000000000000000000000000000000000000000000000000000000001")
	if err != nil {
		log.Fatal(err)
	}

	tx := sdk.NewTransfer(net.ChainID, kp.Address(), recipient, nonce, amount, fees.BaseFee+fees.StandardTip)
	if err := tx.Sign(kp); err != nil {
		log.Fatal(err)
	}
	txHash, err := client.SendRawTransaction(ctx, tx)
	if err != nil {
		log.Fatal(err)
	}
	finality, err := client.WaitForFinality(ctx, txHash, 500*time.Millisecond)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Finalized %s at height %d (success=%v)\n", finality.TxHash, finality.BlockHeight, finality.Success)
}
```

---

## 3. Strict TypeScript SDK (`@oenexa/onx-sdk`)

Located in `oenexa-node/sdk/typescript/` with **zero runtime dependencies** and strict compiler enforcement (`strict`, `noImplicitAny`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`):

- **Exact `BigInt` Money Math (`src/amount.ts`):** `parseOnxcToNano("12.5")` and `formatNanoToOnxc(12_500_000_000n)` handle the full `10^17 nano-ONXC` supply ceiling without precision loss.
- **Canonical Codec (`src/tx.ts`):** Matches Go `ONXTX01` byte-for-byte against `sdk/test-vectors/tx-vectors.json`.
- **Browser / Node ML-DSA-65 Signing:** Pairs with `onx-wallet.wasm` (`cmd/onx-wallet-wasm`) for client-side Argon2id keystores and ML-DSA-65 offline signing.
- **Resilient JSON-RPC Client (`src/client.ts`):** `AbortController` timeouts, Bearer auth, idempotent read retries, and BFT finality polling.

```typescript
import { OnxRpcClient, parseOnxcToNano, formatNanoToOnxc } from '@oenexa/onx-sdk'

const client = new OnxRpcClient({
  endpoint: 'http://127.0.0.1:8545',
  timeoutMs: 10_000,
  maxRetries: 2,
})

const balance = await client.getBalance('0x0000000000000000000000000000000000000000000000000000000000000001')
const depositNano = parseOnxcToNano('250.000000000')
console.log('Balance:', formatNanoToOnxc(balance.balanceNano), 'Deposit:', depositNano.toString())
```

---

## 4. Institutional Exchange Custody & Listing Blueprint

Exchanges (Binance, Coinbase, Kraken, and Rosetta/JSON-RPC compatible venues) should run dedicated **non-validating observer nodes** (`miner_enabled = false`, `pruning_mode = "archive"`, `rpc.auth_token` enabled, private VPC/loopback bind):

| Custody Workflow | Recommended Interface | Mandatory Safety Invariant |
|:---|:---|:---|
| **Config Pre-Flight** | `oenexa-node config validate --config configs/mainnet.toml` | Rejects placeholder `host:port` seeds or malformed keys before boot |
| **Address Generation** | Offline `ML-DSA-65` keygen + `SHA-3-256(pubKey)` or Rosetta `/construction/derive` | Private keys never enter online hosts; zero address disallowed |
| **Deposit Detection** | Sequential `onxc_blockByHeight` (or Rosetta `/block`) + `onxc_getTransactionReceipt` / `onxc_verifyPayment` | **Never credit unconfirmed mempool txs or `status == "0x0"` reverts** |
| **Finality Policy** | Instant deterministic BFT finality (`>2/3` `CommitVotes`) | `1–3` finalized blocks (`~2–6s`) retail; `10` blocks (`~20s`) high-value |
| **Balance Precision** | `balance_nano_str`, `circulating_supply_nano_str`, Rosetta string values | Store integer `nano-ONXC` (`BigInt` / `uint64` / `DECIMAL(38,0)`) only |
| **Withdrawals** | Hot/cold signing via `pkg/sdk` (`ONXTX01`) or Rosetta 8-stage Construction API | Monotonic per-hot-wallet nonce; never re-broadcast with new nonce before checking prior `tx_hash` finality |
| **Supply Audits** | `onxc_getCirculatingSupply`, `onxc_getTotalSupply`, `onxc_getTokenomics`, `onxc_getTurnstileStatus` | Verify gross cap `<= 99,999,999.969 ONXC` minus burned fees; `3M` Liquidity Reserve is inside the `10M` premine |

### Exchange Listing Readiness Disclosure Matrix

| Requirement | Current Status |
|:---|:---|
| Node runtime, BFT `CommitVotes`, `ONXTX01`, Go & TS SDKs, Rosetta v1.4.14 internal conformance | **IMPLEMENTED (Pre-Audit Candidate)** |
| Technical Listing Dossier (`oenexa-node/docs/EXCHANGE_LISTING_DOSSIER.md`) | **AVAILABLE** |
| Independent 3rd-Party L1 / ZK / Bridge Security Audit Reports | **UNAVAILABLE / BLOCKED** |
| Official Coinbase Rosetta CLI Certification & Legal/MiCA Opinion | **UNAVAILABLE / BLOCKED** |
| Live Mainnet Genesis Hash, Seed Multiaddrs, Market Cap, Volume & Holder Counts | **UNAVAILABLE / BLOCKED** |

> **Key Takeaways**
> - `ONXTX01` establishes a single byte-for-byte binary transaction wire format verified across Go (`pkg/sdk`) and TypeScript (`@oenexa/onx-sdk`) via `sdk/test-vectors/tx-vectors.json`.
> - Exchanges must consume exact `*_nano_str` integer fields, verify finalized `status == "0x1"` receipts (or `onxc_verifyPayment`), and never credit mempool transactions.

## Next Steps

- **Full JSON-RPC method details (42 methods):** [`JSON_RPC_REFERENCE.md`](./JSON_RPC_REFERENCE.md)
- **Rosetta v1.4.14 Data & Construction specification:** [`ROSETTA_REFERENCE.md`](./ROSETTA_REFERENCE.md)
- **Full 2026-12-27 release summary:** [`../operations/MAINNET_UPGRADE_RELEASE_NOTE.md`](../operations/MAINNET_UPGRADE_RELEASE_NOTE.md)
