# Rosetta API Reference

`oenexa-node` implements the Coinbase Rosetta **v1.4.14** Data API and
Construction API on the same HTTP server as JSON-RPC (default port `8545`).
Rosetta is the preferred integration surface for exchanges and custodians.

See [`README.md`](./README.md) for auth, rate limits, and probe behavior. This
reference follows the current implementation in `internal/rosetta/handler.go`.

## Network and currency identity

| Property | Value |
|:--|:--|
| `blockchain` | `oenexa` |
| `network` | `mainnet` by default; `testnet` when `chain.network_id == 2` |
| Currency | `{ "symbol": "ONXC", "decimals": 9 }` |
| Rosetta version | `1.4.14` |
| Reported node version | `v1.0.0` |
| Operation statuses | `SUCCESS` (successful), `REVERTED` (not successful) |
| Operation types | `TRANSFER`, `FEE`, `STAKE`, `UNSTAKE`, `SHIELD`, `UNSHIELD` |
| Historical balance lookup | `false` |
| Mempool coins | `false` |

All endpoints are registered as `POST` routes and accept a JSON body capped at
4 MiB. The implementation does not reject other HTTP methods at the route
level; clients should still use `POST`.

## Error model

Rosetta errors are JSON objects:

```json
{
  "code": 2,
  "message": "Block not found",
  "retriable": false
}
```

HTTP status is **`500`** for Rosetta v1.4.14 domain errors (carrying a structured
JSON `Error` payload per Rosetta specification, verified by `internal/rosetta/conformance_v14_test.go`).
Note: internal conformance tests pass, while official external Coinbase Rosetta CLI
certification remains **`UNAVAILABLE / BLOCKED`**.

| Code | Message | Retriable | Typical cause |
|--:|:--|:--|:--|
| 1 | Invalid network identifier | no | Wrong `blockchain` or `network` |
| 2 | Block not found | no | Missing block or unsupported historical lookup |
| 3 | Transaction not found | no | Hash not in block/mempool |
| 4 | Invalid account address | no | Address parser rejected account |
| 5 | Invalid transaction payload | no | Malformed operation, key, signature, or tx bytes |
| 6 | Failed to submit transaction to mempool | yes | Mempool rejected the transaction |
| 500 | Internal node error | yes | Encoding/state failure |

## Implemented endpoints

### Data API

| Endpoint | Purpose |
|:--|:--|
| `/network/list` | List supported network identifiers |
| `/network/status` | Current/genesis block, timestamp, and peer list |
| `/network/options` | Version, statuses, types, errors, and capability flags |
| `/account/balance` | Transparent balance for an account at the current block |
| `/block` | Block with Rosetta-formatted transactions |
| `/block/transaction` | One transaction within a block |
| `/mempool` | Pending transaction identifiers (up to 1000) |
| `/mempool/transaction` | One transaction from the mempool |

### Construction API

| Endpoint | Purpose |
|:--|:--|
| `/construction/derive` | Derive an address from a public key |
| `/construction/preprocess` | Find the sender operation and required public key |
| `/construction/metadata` | Fetch nonce, gas price, gas limit, and suggested fee |
| `/construction/payloads` | Build unsigned transaction and signing payload |
| `/construction/parse` | Parse unsigned or signed transaction hex and verify exact integer amounts without mutating state |
| `/construction/combine` | Attach an ML-DSA-65 signature and recompute hash |
| `/construction/hash` | Return the deterministic transaction hash |
| `/construction/submit` | Add the signed transaction to the mempool and broadcast it |

All **16** Rosetta Data & Construction endpoints (`RegisterRoutes` in `internal/rosetta/handler.go`) are active on the main HTTP server.

## Data API details

### `/network/list`

No request body is required. Returns:

```json
{
  "network_identifiers": [
    { "blockchain": "oenexa", "network": "mainnet" }
  ]
}
```

### `/network/status`

Request:

```json
{
  "network_identifier": { "blockchain": "oenexa", "network": "mainnet" }
}
```

Returns `current_block_identifier`, `current_block_timestamp` (milliseconds),
`genesis_block_identifier`, `oldest_block_identifier`, `sync_status`, and a
non-null `peers` array populated with real sorted libp2p peer IDs (`SetPeerIDsFn`).

### `/network/options`

No network identifier is required. Returns the version, allowed statuses and
operation types, the error catalog, and capability flags listed above.

### `/account/balance`

Request:

```json
{
  "network_identifier": { "blockchain": "oenexa", "network": "mainnet" },
  "account_identifier": { "address": "0x..." },
  "block_identifier": { "index": 0, "hash": "0x..." }
}
```

`block_identifier` is optional. If supplied, it must match the current tip;
historical balance lookup is not supported. The response contains the tip
`block_identifier` and one `ONXC` balance whose `value` is a decimal string in
nano-ONXC.

### `/block`

Request uses `block_identifier` with either `index` or `hash`. Returns the
block, parent block, timestamp in milliseconds, and transactions.

Each transfer is represented by **three operations**:

1. `TRANSFER` from sender, negative amount.
2. `TRANSFER` to recipient, positive amount.
3. `FEE` from sender, negative `gasLimit * gasPrice`.

The third operation is required for balanced accounting. Integrations that
assume the older two-operation example will miscompute balances.

### `/block/transaction` and `/mempool/transaction`

Require `network_identifier`, a `block_identifier` (for block lookups), and a
`transaction_identifier`. Hashes are compared case-insensitively with an
optional `0x` prefix.

### `/mempool`

Returns up to 1000 pending transaction identifiers. No pagination is provided.

## Construction API details

```mermaid
flowchart LR
    Derive["1. /construction/derive<br/>(Offline: PubKey -> Addr)"] --> Prep["2. /construction/preprocess<br/>(Extract Sender + Options)"]
    Prep --> Meta["3. /construction/metadata<br/>(Online: Nonce + BaseFee)"]
    Meta --> Pay["4. /construction/payloads<br/>(Build SigningPayload)"]
    Pay --> Parse1["5. /construction/parse<br/>(Offline Verify Unsigned)"]
    Parse1 --> Sign["6. ML-DSA-65 Offline Sign<br/>(Air-Gapped Vault)"]
    Sign --> Comb["7. /construction/combine<br/>(Assemble Gob SignedTx)"]
    Comb --> Parse2["8. /construction/parse<br/>(Verify Signed Intent)"]
    Parse2 --> Hash["9. /construction/hash<br/>(Log TxID Pre-Broadcast)"]
    Hash --> Sub["10. /construction/submit<br/>(Online: Admit + Gossip)"]
```

The supported construction flow is:

1. `/construction/derive`
2. `/construction/preprocess`
3. `/construction/metadata` (online)
4. `/construction/payloads` (offline)
5. `/construction/parse` (offline unsigned check)
6. Sign with ML-DSA-65 in an air-gapped signer
7. `/construction/combine` (offline)
8. `/construction/parse` (offline signed check)
9. `/construction/hash` (offline)
10. `/construction/submit` (online)

### `/construction/derive`

Requires `network_identifier` and `public_key.hex_bytes`. The decoded key must
be exactly `crypto.PublicKeySize` bytes. `curve_type` is documented as
`dilithium`; the implementation does not validate the string.

Returns `account_identifier.address` as a hex string.

### `/construction/preprocess`

Takes `operations[]`. It scans for the first operation with a negative amount
and sets:

```json
{
  "options": { "from": "<sender address>" },
  "required_public_keys": [{ "address": "<sender address>" }]
}
```

It does **not** validate that amounts sum to zero. That check belongs in the
integration or signer.

### `/construction/metadata`

Pass `options.from` from preprocess, and optionally `public_keys` (standard
Rosetta v1.4.14 array) or `options.public_key`. Returns:

- `metadata.nonce` — current account nonce;
- `metadata.gas_price` — `max(tipBaseFee + 5, MinGasPrice)`;
- `metadata.gas_limit` — `GasTransfer`;
- `metadata.public_key` — echoed when supplied;
- `suggested_fee` — `gas_price * gas_limit` in `ONXC/9`.

### `/construction/payloads`

Requires operations and metadata (`nonce`, `gas_price`, optional `public_keys`
array or `public_key`, optional `timestamp`). Builds a transfer transaction and returns:

- `unsigned_transaction` — hex-encoded transaction (`ONXTX01` / gob-compatible);
- `payloads[0].hex_bytes` — hex-encoded canonical signing payload;
- `payloads[0].signature_type` — `"dilithium"`.

If a valid public key is supplied in metadata, the sender address is derived
from it. Otherwise a zero-length key placeholder is used, so integrators should
supply the public key.

### `/construction/combine`

Requires `unsigned_transaction` and at least one signature with `hex_bytes`
and `public_key.hex_bytes`. The node:

1. decodes the gob transaction;
2. attaches the signature and public key;
3. derives `from` from the public key;
4. runs basic transaction validation;
5. recomputes the transaction hash.

Returns hex-encoded `signed_transaction`.

### `/construction/hash`

Decodes `signed_transaction` and returns its embedded `transaction_identifier`.

### `/construction/submit`

Decodes `signed_transaction`, adds it to the mempool, invokes the P2P broadcast
hook, and returns the transaction identifier. Mempool rejection maps to error
code `6` (retriable).

## Minimal network bootstrap

```bash
curl -sS -X POST http://127.0.0.1:8545/network/list \
  -H 'Content-Type: application/json' \
  -d '{}'

curl -sS -X POST http://127.0.0.1:8545/network/options \
  -H 'Content-Type: application/json' \
  -d '{}'
```

> [!TIP]
> When `[rpc] auth_token` is enabled, include `Authorization: Bearer <token>` on all Rosetta requests. Probe routes (`/healthz`, `/livez`, `/readyz`) remain exempt.

## Next Steps

- **Full JSON-RPC & Streaming Reference:** [`JSON_RPC_REFERENCE.md`](./JSON_RPC_REFERENCE.md)
- **Interactive Custody Walkthrough:** [`../06-hands-on-guides/02_rpc_and_rosetta_api_guide.md`](../06-hands-on-guides/02_rpc_and_rosetta_api_guide.md)
