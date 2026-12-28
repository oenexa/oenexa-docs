# JSON-RPC 2.0 Reference

> [!NOTE]
> **Audience & Service Endpoint:** Wallet, explorer, dApp, and exchange engineers connecting to `POST /` on the main RPC server (default and hardened `configs/mainnet.toml` bind `127.0.0.1:8545`, `cors_origins = []`). Auth supports optional static Bearer `auth_token` and separate `admin_token`; batch calls allow up to `100` requests (`4 MiB` max body), and `/ws` + `/api/events` enforce `16` concurrent streams per IP. See [`README.md`](./README.md), [`ROSETTA_REFERENCE.md`](./ROSETTA_REFERENCE.md), and [`SDK_AND_EXCHANGE_INTEGRATION.md`](./SDK_AND_EXCHANGE_INTEGRATION.md).

## Request and response envelope

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "onxc_chainInfo",
  "params": []
}
```

- `id` may be a JSON number or string and is echoed in the response.
- `params` is an array or `null`; methods below list the expected array items.
- Batch requests are accepted as a top-level array of up to **100** entries.
- Request bodies are capped at **4 MiB**.

Success response:

```json
{"jsonrpc":"2.0","id":1,"result":{}}
```

Error response:

```json
{"jsonrpc":"2.0","id":1,"error":{"code":-32602,"message":"invalid params"}}
```

### Units and naming conventions

- Integer token amounts are **nano-ONXC** unless the field name ends in
  `_onxc` or `_onxc_total`. Because `MaxSupply = 10^17` exceeds JavaScript's
  `Number.MAX_SAFE_INTEGER` ($2^{53}-1$), prefer exact string fields
  (`balance_nano_str`, `circulating_supply_nano_str`, `transparent_supply_nano_str`,
  `shielded_supply_nano_str`, `total_supply_nano_str`, `amount_nano_onxc`) in
  exchanges, explorers, and TypeScript clients.
- Gas prices are nano-ONXC per gas.
- Hashes are 32-byte hex strings. Addresses are hex strings accepted by the
  node's address parser (`onxc...`, `0x...`, and right-aligned 20-byte forms).
- Several results intentionally emit both `snake_case` and `camelCase` keys for
  Web3-compatible clients. The `camelCase` variants are marked `omitempty`.
- `blockNumber`, `gasUsed`, and similar receipt fields are hex-quantity
  strings; chain height and most OENEXA-native fields are JSON numbers.

## Method index

The implementation accepts **42 method names mapping to 29 handlers** (synchronized across `oenexa-node`, `oenexa-explorer`, and `oenexa-docs` OpenAPI 3.1 schemas).

| Native method | Accepted aliases |
|:--|:--|
| `onxc_chainInfo` | — |
| `onxc_blockHeight` | `eth_blockNumber` |
| `onxc_blockByHeight` | `eth_getBlockByNumber` |
| `onxc_blockByHash` | — |
| `onxc_recentBlocks` | `onxc_getLatestBlocks` |
| `onxc_getBalance` | `eth_getBalance` |
| `onxc_getAddressTransactions` | — |
| `onxc_getTransactionCount` | `eth_getTransactionCount` |
| `onxc_sendRawTransaction` | `eth_sendRawTransaction` |
| `onxc_call` | `eth_call` |
| `onxc_getTransactionReceipt` | `eth_getTransactionReceipt` |
| `onxc_getTransactionByHash` | `eth_getTransactionByHash` |
| `onxc_verifyPayment` | — |
| `onxc_verifyWalletBindingSignature` | — |
| `onxc_getShieldedBalance` | — |
| `onxc_getShieldedWitness` | — |
| `onxc_getTurnstileStatus` | — |
| `onxc_getCirculatingSupply` | `eth_circulatingSupply` |
| `onxc_getTotalSupply` | `eth_totalSupply` |
| `onxc_getTokenomics` | — |
| `onxc_getStakingInfo` | — |
| `onxc_getDelegations` | — |
| `onxc_getTotalDelegated` | — |
| `onxc_feeEstimate` | — |
| `onxc_gasPrice` | `eth_gasPrice` |
| `onxc_getQuantumSecurityReport` | `onxc_getConsensusStatus` |
| `eth_chainId` | — |
| `net_version` | — |
| `web3_clientVersion` | — |

## Chain and node status

### `onxc_chainInfo`

Params: `[]` or `null`.

Returns an object with:

| Field | Type | Meaning |
|:--|:--|:--|
| `chain_id` | number | Chain ID (`1` for mainnet) |
| `chainId` | string | Same value as a decimal string |
| `network_id` | number | Network ID |
| `height` | number | Next height; the engine reports committed height + 1 semantics |
| `tip_hash` / `tipHash` | string | Hash of block `height - 1` |
| `peer_count` | number | Connected P2P peers |
| `mempool_len` / `mempoolSize` | number | Pending transaction count |
| `validators` | number | Validator count (at least 1) |
| `validator_addr` | string | Local validator address |
| `round` | number | Current consensus round |
| `base_fee` / `baseFee` | number | Tip block base fee, or initial base fee before genesis |
| `gas_limit` / `gasLimit` | number | Tip block gas limit |
| `gas_target_ratio` / `gasTargetRatio` | number | Gas target ratio (`0.5`) |
| `version` | string | Node binary version |
| `ticker` | string | `ONXC` |

### `onxc_getQuantumSecurityReport` / `onxc_getConsensusStatus`

Params: `[]` or `null`.

| Field | Meaning |
|:--|:--|
| `network` | `oenexa-<network-label>-<chain-id>` |
| `chain_id`, `height` | Chain identity and current height |
| `quantum_security_level` | Human-readable NIST/FIPS posture |
| `supported_algorithms` | `ML-DSA-65`, `ML-KEM-768`, `SHA3-256`, `AES-256-GCM` |
| `validator_consensus_state` | Consensus status label (`HEALTHY_BFT_POS`) |
| `active_validators`, `validator_address` | Validator telemetry |
| `mempool_size`, `mempool_capacity` | Mempool telemetry |
| `anti_mev_protection`, `dynamic_fee_eviction`, `shielded_pool_active` | Feature flags |

This is telemetry from the local node, not a cross-validator security proof.

### `eth_chainId`, `net_version`, `web3_clientVersion`

- `eth_chainId` → `"0x1"`
- `net_version` → `"1"`
- `web3_clientVersion` → `"Oenexa/<version>"`

## Blocks

### `onxc_blockHeight` / `eth_blockNumber`

Params: none/`null`.

Returns a bare JSON number. **This is not a hex quantity**, unlike Ethereum's
`eth_blockNumber`.

### `onxc_blockByHeight` / `eth_getBlockByNumber`

Params: `[height]`. Accepts:

- a JSON number;
- a decimal string (`"42"`); or
- a hex string (`"0x2a"`).

For `eth_getBlockByNumber`, the usual second `fullTransactions` boolean is
accepted but ignored: OENEXA always returns the transaction list as `TxInfo`
objects.

Returns `BlockInfo` or an internal error if the block is not found.

| Field | Meaning |
|:--|:--|
| `height`, `hash` | Block height and hash |
| `prev_hash`, `parentHash` | Parent hash (both names emitted) |
| `state_root`, `merkle_root` | State and transaction Merkle roots |
| `timestamp` | Block timestamp in nanoseconds |
| `validator_addr`, `proposer` | Proposer address (both names emitted) |
| `gas_used`, `gas_limit`, `base_fee`, `burned_fees` | Gas/fee metrics |
| `tx_count` | Number of transactions |
| `transactions` | Array of [`TxInfo`](#txinfo) |

### `onxc_blockByHash`

Params: `[hashHex]`. Returns `BlockInfo`. Hashes may include an optional `0x`
prefix.

### `onxc_recentBlocks` / `onxc_getLatestBlocks`

Params: `[count]`. Optional; default `10`, capped at `50`. Returns newest-first
`BlockInfo[]`.

## Accounts and transactions

### `onxc_getBalance` / `eth_getBalance`

Params: `[addressHex]`.

Returns an object, **not** a hex quantity:

```json
{
  "balance_nano_onxc": 1000000000,
  "balance_nano_str": "1000000000",
  "balance_onxc": 1,
  "balance": 1000000000
}
```

### `onxc_getAddressTransactions`

Params: `[addressHex, limit?]` (default `25`, max `100`). Returns newest
finalized inbound, outbound, and self transactions for `addressHex` from the
persistent LevelDB `atx:` index, including `direction`, `status`, `amount_nano_onxc`
(exact string), `block_height`, `confirmations`, and optional payment memo metadata.

### `onxc_verifyPayment`

Params: `[{ "tx_hash", "expected_to", "min_amount_nano", "expected_memo_utf8"?, "expected_memo_hex"?, "min_confirmations"? }]`.
Atomically verifies L1 payment finality and fails closed if the receipt is missing,
execution reverted (`status != "0x1"`), recipient/amount/memo mismatches, or
confirmations are below threshold.

### `onxc_verifyWalletBindingSignature`

Params: `[{ "publicKeyHex", "challengeMessage", "signatureHex" }]` (or positional
3-element array). Verifies a domain-separated `OENEXA:WALLET_BINDING:v1:` proof-of-possession
`ML-DSA-65` signature and returns `{ "valid", "canonicalAddress", "algorithm": "ML-DSA-65", "bindingVersion": "v1" }`.

### `onxc_getTransactionCount` / `eth_getTransactionCount`

Params: `[addressHex]`. Returns `{"nonce": <number>}`.

### `onxc_sendRawTransaction` / `eth_sendRawTransaction`

Params: `[rawTxHex]`. The payload is hex-encoded canonical **`ONXTX01`** binary
wire format (`internal/core/tx_codec.go`, emitted by Go `pkg/sdk` and TypeScript
`@oenexa/onx-sdk`) or legacy `gob`-serialized `core.Transaction`, with optional
`0x` prefix.

The node decodes the transaction, validates it against state and the tip base
fee, adds it to the mempool, and invokes the P2P broadcast hook. Returns
`{"tx_hash": "0x..."}`.

Errors include `-32602` for invalid hex/gob/state validation and `-32603` when
the mempool rejects the transaction.

### `TxInfo`

Returned by block and transaction-by-hash methods.

| Field | Meaning |
|:--|:--|
| `hash` | Transaction hash with `0x` prefix |
| `type`, `version` | Transaction type/version |
| `nonce` | Sender nonce |
| `from`, `to` | Addresses with `0x` prefix |
| `amount` | Value in nano-ONXC |
| `gas_limit`, `gas_price` | Gas fields in nano-ONXC |
| `timestamp` | Block timestamp in nanoseconds |
| `data` | `0x`-prefixed hex call data; omitted when empty |

### `onxc_getTransactionByHash` / `eth_getTransactionByHash`

Params: `[txHashHex]`. Returns `TxInfo` or explicit JSON-RPC 2.0 `"result": null` when unknown.

This method does **not** provide `blockHash`, `blockNumber`, or an inclusion
status field. Use `onxc_getTransactionReceipt` for inclusion and execution
status.

### `onxc_getTransactionReceipt` / `eth_getTransactionReceipt`

Params: `[txHashHex]`. Returns a receipt or `null`.

| Field | Meaning |
|:--|:--|
| `transactionHash` | Transaction hash (`0x`-prefixed) |
| `transactionIndex` | Index within the block as a hex quantity |
| `blockHash`, `blockNumber` | Inclusion block as hex quantities |
| `from`, `to` | Addresses (`0x`-prefixed) |
| `gasUsed`, `effectiveGasPrice` | Hex quantities |
| `status` | `"0x1"` success, `"0x0"` failure |
| `error` | Error text when present |

Receipts are read from the block store; failed execution results are persisted
as failed receipts rather than fabricated successes.

### `onxc_call` / `eth_call`

Params: `[callObject, ignoredBlock]`. `callObject`:

```json
{
  "from": "0x...optional...",
  "to": "0x...",
  "value": "1000",
  "data": "0x..."
}
```

- `value` accepts decimal or `0x` hex.
- `data` accepts hex with or without `0x`.
- The second parameter is ignored.
- Execution uses a state snapshot with a 10,000,000 gas cap and cannot mutate
  committed state.
- Reverts or execution errors return `-32603` with `execution reverted: ...`.

Returns `"0x<returnData>"`.

## Fees

### `onxc_gasPrice` / `eth_gasPrice`

Params: none/`null`. Returns `{"base_fee": <number>}`. Before the first
committed block, the initial base fee is returned. This is an object, not a hex
quantity.

### `onxc_feeEstimate`

Params: none/`null`. Returns:

| Field | Meaning |
|:--|:--|
| `base_fee` | Tip block base fee |
| `ultra_low_tip`, `standard_tip`, `fast_tip` | Priority tips per tier |
| `transfer_ultra_low_nano_onxc` | Total transfer cost at ultra-low tier |
| `transfer_standard_nano_onxc` | Total transfer cost at standard tier |
| `transfer_fast_nano_onxc` | Total transfer cost at fast tier |

Requires at least one committed block; otherwise returns `-32603`.

## Shielded pool and Turnstile

### `onxc_getShieldedBalance`

Params: none. Returns:

- `shielded_balance_nano_onxc`
- `tree_leaf_count`
- `tree_root`

### `onxc_getShieldedWitness`

Params: `[leafIndexOrCommitmentHex]`. Accepts an integer leaf index or 32-byte
note commitment hex (`0x...`) and returns the depth-32 Merkle inclusion proof for
Groth16 `TxUnshield` / `TxShieldedTransfer` proving:

- `leaf_index`, `commitment`
- `proof` (`[32]string` sibling hashes)
- `root`, `tree_size`

## Real-time block streaming (`/ws` & `/api/events`)

In addition to `POST /`, the main RPC HTTP listener exposes real-time block
subscription endpoints (subject to Bearer auth when `auth_token` is configured;
capped at `16` concurrent subscribers per client IP):

- **`GET /ws` (RFC 6455 WebSocket):** Send `{"jsonrpc":"2.0","id":1,"method":"eth_subscribe","params":["newHeads"]}` to receive `eth_subscription` notifications carrying newly committed `BlockInfo` headers.
- **`GET /api/events` (Server-Sent Events):** Streams `event: block` payloads serialized as `BlockInfo` JSON with `Content-Type: text/event-stream`.

### `onxc_getTurnstileStatus`

Params: none. Returns:

- `transparent_supply_nano_onxc` / `transparent_supply_nano_str`
- `shielded_supply_nano_onxc` / `shielded_supply_nano_str`
- `total_supply_nano_onxc` / `total_supply_nano_str`
- `invariant_preserved` (boolean)
- `status` (`"SECURE"`)

## Supply, tokenomics, staking

### `onxc_getCirculatingSupply` / `eth_circulatingSupply`

Returns `height`, `circulating_supply_nano`, `circulating_supply_nano_str`,
`gross_circulating_supply_nano`, `burned_fees_nano`, `circulating_supply_onxc`,
`max_supply_onxc`, `ticker`, and `coin_name`.

### `onxc_getTotalSupply` / `eth_totalSupply`

Returns `total_supply_nano`, `total_supply_onxc`, `state_supply_nano`, `max_supply_onxc`,
`shielded_supply_nano`, `ticker`, and `coin_name`.

### `onxc_getTokenomics`

Returns `height`, `current_block_reward`, `current_block_reward_onxc`,
`halving_era`, `halving_countdown_blocks`, `genesis_premine_onxc`,
`treasury_allocation_onxc`, `liquidity_reserve_onxc`,
`staking_bootstrap_onxc`, `circulating_supply_onxc`, `max_supply_onxc`,
`ticker`, `coin_name`, and `staking_yield_apy_67pct`.

### `onxc_getStakingInfo`

Returns `height`, `target_bonded_ratio` (`0.67`), `estimated_apy_at_50pct`,
`estimated_apy_at_67pct`, `estimated_apy_at_80pct`, `active_validators`, and
`unbonding_period_blocks` (`100` blocks per `consensus.DefaultUnbondingDelayBlocks`).

## Delegation endpoints (`DelegationManager`)

> [!NOTE]
> `internal/node/init_consensus.go` constructs `consensus.NewDelegationManager(vs, 0)` and restores persisted consensus snapshots on startup, and `internal/node/init_network.go` wires `api.SetDelegationManager(n.delegationMgr)` into RPC dispatch. If a test harness constructs an isolated `rpc.API` without a `DelegationManager`, these methods gracefully return empty/zero values.

- `onxc_getDelegations` (`params: [address]`) returns active delegation entries for `address`.
- `onxc_getTotalDelegated` returns `{"total_delegated":<nano>,"total_delegated_onxc":<onxc>}`.

## Examples

### Bash

```bash
curl -sS -X POST http://127.0.0.1:8545/ \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer <token-if-auth-enabled>' \
  -d '{"jsonrpc":"2.0","id":1,"method":"onxc_chainInfo","params":[]}'
```

### PowerShell

```powershell
$body = '{"jsonrpc":"2.0","id":1,"method":"onxc_getBalance","params":["0x...address..."]}'
Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8545/" -ContentType "application/json" `
  -Headers @{ Authorization = "Bearer <token-if-auth-enabled>" } -Body $body | ConvertTo-Json -Depth 6
```

## Next Steps

- **Exchange Custody API (16 endpoints):** [`ROSETTA_REFERENCE.md`](./ROSETTA_REFERENCE.md)
- **HTTP Transport, Auth & Error Codes:** [`README.md`](./README.md) · [`v1/openapi.json`](./v1/openapi.json)
