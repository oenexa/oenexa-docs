# Lab 2: Querying JSON-RPC (`onxc_*`) & Exchange Rosetta API

> **Lab Goal**
> Learn how wallets, block explorers, Python/JavaScript apps, and exchanges talk to `oenexa-node` via **JSON-RPC 2.0 (`onxc_*`)** and **Rosetta API v1.4.14** — complete with sample request/response payloads!

> **Implementation reference:** This lab is a walkthrough. For the current
> authoritative 42-method list, aliases, `*_nano_str` precision fields, `ONXTX01`
> Go/TypeScript SDKs, and Rosetta v1.4.14 details, use
> [`../api/JSON_RPC_REFERENCE.md`](../api/JSON_RPC_REFERENCE.md),
> [`../api/ROSETTA_REFERENCE.md`](../api/ROSETTA_REFERENCE.md), and
> [`../api/SDK_AND_EXCHANGE_INTEGRATION.md`](../api/SDK_AND_EXCHANGE_INTEGRATION.md).

---

## 1. JSON-RPC 2.0 API (`http://127.0.0.1:8545`)

Every JSON-RPC call sends an HTTP `POST` with `Content-Type: application/json`:
```json
{ "jsonrpc": "2.0", "id": 1, "method": "<METHOD_NAME>", "params": [...] }
```

### Complete `onxc_*` Reference Table

| Method                       | Parameters          | Purpose & Key Returned Fields                                                                                      |
|:-----------------------------|:--------------------|:-------------------------------------------------------------------------------------------------------------------|
| `onxc_chainInfo`             | `[]`                | `chain_id` (`1`), `height`, `tip_hash`, `peer_count`, `mempool_len`, `base_fee`, `gas_limit`, `ticker` (`"ONXC"`). |
| `onxc_blockHeight`           | `null`              | Latest finalized block height integer.                                                                             |
| `onxc_blockByHeight`         | `[height]`          | Full block header + transactions at `height`.                                                                      |
| `onxc_blockByHash`           | `[blockHashHex]`    | Block header + transactions by 32-byte block hash.                                                                 |
| `onxc_recentBlocks`          | `[count]`           | Latest `count` blocks (also aliased as `onxc_getLatestBlocks`).                                                    |
| `onxc_getBalance`            | `[addressHex]`      | `balance_nano_onxc`, `balance_nano_str` (exact string), `balance_onxc`, `balance`.                                 |
| `onxc_getAddressTransactions`| `[addressHex, lim?]`| Finalized inbound/outbound/self tx history from persistent `atx:` index (default `25`, max `100`).                 |
| `onxc_getTransactionCount`   | `[addressHex]`      | Current `nonce` needed for your next transaction.                                                                  |
| `onxc_sendRawTransaction`    | `[rawTxHex]`        | Broadcasts a signed `ML-DSA-65` transaction (`ONXTX01` canonical binary or legacy `gob`); returns `tx_hash`.       |
| `onxc_getTransactionByHash`  | `[txHashHex]`       | Transaction metadata (or JSON-RPC `null` if unknown); use `onxc_getTransactionReceipt` for inclusion & status.     |
| `onxc_getTransactionReceipt` | `[txHashHex]`       | Execution receipt (`blockHash`, `blockNumber`, `gasUsed`, `status`) or JSON-RPC `null` if unknown.                 |
| `onxc_verifyPayment`         | `[verifyReqObject]` | Atomic L1 payment finality verifier (recipient, min amount, optional memo, min confirmations; fails closed).       |
| `onxc_verifyWalletBindingSignature` | `[pub, msg, sig]` | Verifies domain-separated `OENEXA:WALLET_BINDING:v1:` ML-DSA-65 proof-of-possession signature.               |
| `onxc_call`                  | `[callObject]`      | Read-only dry-run call to a WASM smart contract (no state writes).                                                 |
| `onxc_gasPrice`              | `null`              | Current `base_fee` in `nano-ONXC/gas`.                                                                             |
| `onxc_feeEstimate`           | `null`              | `base_fee` + `transfer_ultra_low_nano_onxc`, `transfer_standard_nano_onxc`, `transfer_fast_nano_onxc`.             |
| `onxc_getShieldedBalance`    | `null`              | `shielded_balance_nano_onxc`, `tree_leaf_count`, `tree_root`.                                                      |
| `onxc_getShieldedWitness`    | `[commitmentHex]`   | Depth-`32` Merkle inclusion proof (`path`, `index`, `root`) for shielded Groth16 proving.                          |
| `onxc_getTurnstileStatus`    | `null`              | Transparent supply, shielded supply, total supply, and `invariant_preserved`.                                      |
| `onxc_getQuantumSecurityReport` | `null`           | `ML-DSA-65`/`ML-KEM-768` algorithm status, ZK verifier fail-closed state, and consensus summary (`onxc_getConsensusStatus` alias). |
| `onxc_getCirculatingSupply`  | `null`              | Current circulating supply & `100,000,000 ONXC` cap (`ticker: "ONXC"`).                                            |
| `onxc_getTotalSupply`        | `null`              | Total emitted, shielded pool, and hard cap metrics.                                                                |
| `onxc_getTokenomics`         | `null`              | Current `BlockReward`, Halving Era, countdown, genesis allocations, and APY.                                       |
| `onxc_getStakingInfo`        | `null`              | Target bonded ratio (`0.67`), APY estimates at `50%`/`67%`/`80%`, unbonding period.                                |
| `onxc_getDelegations`        | `[addressHex]`      | Delegations belonging to `addressHex`.                                                                             |
| `onxc_getTotalDelegated`     | `[]`                | `total_delegated` (`nano-ONXC`) and `total_delegated_onxc`.                                                        |

> **Real-Time Event Streaming & Web3 Compatibility:** Subscribe to live block headers without polling via `GET /ws` (WebSocket JSON-RPC `eth_subscribe` / `newHeads`) or `GET /api/events` (Server-Sent Events, `max 128` subscribers), and call `net_version`, `web3_clientVersion`, `eth_chainId`, `eth_blockNumber`, `eth_getBlockByNumber`, `eth_getBalance`, `eth_getTransactionCount`, `eth_sendRawTransaction`, `eth_call`, `eth_getTransactionReceipt`, `eth_getTransactionByHash`, and `eth_gasPrice` for Web3-compatible tooling.
>
> These aliases are partial, not full Ethereum compatibility: `eth_getBalance`
> and `eth_gasPrice` return objects, `eth_blockNumber` returns a decimal
> integer, and `eth_getTransactionByHash` does not include block inclusion
> status. Also, `onxc_getDelegations` and `onxc_getTotalDelegated` are
> compatibility stubs in normal node wiring.

### Worked Example 1: Checking Balance & Chain Info via `curl` / PowerShell

**Request (`onxc_chainInfo`):**
```bash
# Bash
curl -s -X POST http://127.0.0.1:8545/ \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_chainInfo","params":[]}'
```
```powershell
# Windows PowerShell
$body = '{"jsonrpc":"2.0","id":1,"method":"onxc_chainInfo","params":[]}'
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8545/" -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 5
```

**Sample Response:**
```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "result": {
    "chain_id": 1,
    "height": 42,
    "peer_count": 0,
    "mempool_len": 0,
    "base_fee": 10,
    "gas_limit": 500000000,
    "ticker": "ONXC"
  }
}
```

---

## 2. Rosetta API v1.4.14 (Exchange & Custody Standard)

When an exchange supports `50+` blockchains, writing custom integration code per chain is risky and slow. **Rosetta** (`internal/rosetta/handler.go`) provides one uniform REST standard (`CurrencySymbol = "ONXC"`, `CurrencyDecimals = 9`).

### Double-Entry Balance Example in `/block`
When Alice sends `250 ONXC` (`250,000,000,000 nano-ONXC`) to Bob, Rosetta reports balanced accounting operations so exchanges verify $\sum \text{Amount} = 0$:
```json
[
  { "operation_identifier": { "index": 0 }, "type": "TRANSFER", "account": { "address": "Alice..." }, "amount": { "value": "-250000000000", "currency": { "symbol": "ONXC", "decimals": 9 } } },
  { "operation_identifier": { "index": 1 }, "type": "TRANSFER", "account": { "address": "Bob..." },   "amount": { "value": "+250000000000", "currency": { "symbol": "ONXC", "decimals": 9 } } },
  { "operation_identifier": { "index": 2 }, "type": "FEE",       "account": { "address": "Alice..." }, "amount": { "value": "-<gasLimit*gasPrice>", "currency": { "symbol": "ONXC", "decimals": 9 } } }
]
```

### End-to-End Air-Gapped Cold-Wallet Flow (7 Sequential Steps)

Notice how **Steps 1, 2, 4, 5, and Signing** execute inside a completely disconnected **air-gapped vault**, while only **Step 3** (read Nonce/BaseFee) and **Step 7** (broadcast finished signed bytes) touch an online node:

```mermaid
flowchart LR
    S1["1. derive"] --> S2["2. preprocess"]
    S2 --> S3["3. metadata (ONLINE)"]
    S3 --> S4["4. payloads"]
    S4 -->|"USB/QR Sign Offline"| S5["5. combine"]
    S5 --> S6["6. hash"]
    S6 --> S7["7. submit (ONLINE)"]
```

| Step | Endpoint | Environment | Inputs -> Outputs & Security Role |
|:---|:---|:---|:---|
| **1** | `POST /construction/derive` | Offline Vault | Public key hex -> Canonical `onxc...` / `0x...` address via `SHA-3-256`. |
| **2** | `POST /construction/preprocess` | Offline Vault | Transfer operations (`TRANSFER` sender `-amt`, recipient `+amt`) -> `options` metadata request. |
| **3** | `POST /construction/metadata` | Online Node | Account address + options -> Live account `nonce` and current `suggested_fee` (`base_fee`). |
| **4** | `POST /construction/payloads` | Offline Vault | Operations + live metadata -> Unsigned transaction blob + `SigningPayload` bytes ready for `ML-DSA-65`. |
| **5** | `POST /construction/combine` | Offline Vault | Unsigned transaction + `3,309`-byte `ML-DSA-65` signature -> Final broadcastable signed transaction hex. |
| **6** | `POST /construction/hash` | Offline Vault | Signed transaction -> Deterministic `32`-byte `tx_hash` so custody systems can log receipts beforehand. |
| **7** | `POST /construction/submit` | Online Node | Signed transaction -> Admits transaction into Mempool for 2-second BFT inclusion and returns `tx_hash`. |

### Step-by-Step Transaction Verification Lifecycle Over JSON-RPC
When integrating a custom backend without Rosetta, always execute these 4 ordered RPC steps:
1. **Fetch Safe Fee & Nonce (`onxc_feeEstimate` + `onxc_getTransactionCount`):** Read current `base_fee` tiers and the sender's sequential `nonce` before signing.
2. **Sign Locally (`SigningPayload`):** Sign the canonical serialized payload with your `ML-DSA-65` private key (`3,309`-byte signature); never send private keys over RPC.
3. **Broadcast (`onxc_sendRawTransaction`):** Submit `gob`-encoded signed transaction hex; receiving `tx_hash` confirms Mempool admission only.
4. **Confirm Finality (`onxc_getTransactionReceipt`):** Query receipt after ~`2` seconds to confirm `blockNumber`, `gasUsed`, and `status == 1`.

> **Key Takeaways**
> - Use `POST /` for JSON-RPC 2.0 (`39` method names / `26` handlers), `GET /ws` or `GET /api/events` for live block heads, and the `16` Rosetta endpoints for air-gapped exchange custody.
> - Keep offline signing strictly inside your wallet/vault (`SigningPayload` / `/construction/payloads`); never transmit private keys over JSON-RPC or Rosetta.

## Next Steps

- **Full API specifications:** Explore [`../api/JSON_RPC_REFERENCE.md`](../api/JSON_RPC_REFERENCE.md), [`../api/ROSETTA_REFERENCE.md`](../api/ROSETTA_REFERENCE.md), and [`../api/v1/openapi.json`](../api/v1/openapi.json).
- **Continue the 11-stage Developer Mastery track:** Read [**Stage 3: Bitcoin Basics & UTXO vs. Accounts**](../07-developer-mastery/01_bitcoin_basics_and_utxo_vs_accounts.md).
