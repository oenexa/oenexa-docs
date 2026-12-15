# OENEXA Node — Transactions, Accounts, and Networking

This volume documents the **current Go source** in `oenexa-node`. It covers the transaction system (Part 6), the account/state model (Part 7), and the libp2p network layer (Part 8). Where a requested capability does not exist, it is called out plainly as `Not implemented`, `No code evidence`, or `Open gap`; planned or aspirational behavior is not presented as deployed behavior.

## Status legend

| Label | Meaning |
|---|---|
| `Implemented` | A current code path enforces or performs the behavior. |
| `Partial` | Some mechanism exists, but it is narrower than the requested capability. |
| `Test-only` | Present in tests but not wired into production node flow. |
| `Not implemented / no code evidence` | No supporting production code was found. |

## Terminology used here

- **ONXC**: native coin. `1 ONXC = 1_000_000_000 nano-ONXC`; all on-chain balances and fees are `uint64` nano-ONXC.
- **Transaction**: a signed directive that changes world state. OENEXA uses an **account/nonce model**, not a UTXO model.
- **State root**: a SHA-3 commitment to account state (via a sparse Merkle trie) and, when active, shielded-pool state.
- **Mempool**: the bounded set of locally accepted but not-yet-committed transactions.
- **Validator**: a consensus participant with an ML-DSA-65 key and an address equal to `SHA3-256(public key)`.
- **Peer**: a libp2p transport identity; it is not automatically a validator or an authorized application actor.

---

## Part 6 — Transaction system

### 6.1 Transaction data model — `Implemented`

The authoritative structure is `core.Transaction` in `internal/core/transaction.go`.

| Field | Go type | Meaning / invariant |
|---|---:|---|
| `Version` | `uint8` | Must be `1`; `BasicValidate` rejects all other versions. |
| `ChainID` | `uint64` | Must be nonzero in `BasicValidate`. `ValidateForChain(expected)` also checks equality, but see §6.11 for the wiring gap. |
| `Type` | `core.TxType` | Must be one of `0x01`–`0x08`; see §6.3. |
| `Nonce` | `uint64` | Sender account sequence number. Execution requires `tx.Nonce == account.Nonce`. |
| `From` | `[32]byte` | Sender address. Verification requires `From == SHA3-256(PublicKey)`. |
| `To` | `[32]byte` | Recipient, contract, validator target, or zero depending on type. |
| `Amount` | `uint64` | nano-ONXC value moved or bonded; meaning depends on type. |
| `GasLimit` | `uint64` | Maximum gas the sender authorizes; must be > 0 and must not overflow when multiplied by `GasPrice`. |
| `GasPrice` | `uint64` | Effective nano-ONXC/gas price; also the maximum the sender pre-pays. Must be ≥ `core.MinGasPrice` and ≥ current base fee for state-aware admission/execution. |
| `Timestamp` | `int64` | Unix nanoseconds; must be > 0. There is no future-drift check for transactions. |
| `Data` | `[]byte` | Bytecode, call payload, note commitment/nullifier/proof data. Capped at 1 MiB. |
| `PublicKey` | `[]byte` | ML-DSA-65 public key, 1952 bytes. |
| `Signature` | `[]byte` | ML-DSA-65 signature, 3309 bytes. |
| `Hash` | `[32]byte` | `SHA3-256(signingPayload || Signature)`. A zero hash is filled in by validation/broadcast paths; a nonzero hash must match. |

Supporting constants are in `internal/core/types.go`:

- `ChainID = 1`, `ProtocolVersion = 1`, `BlockIntervalSec = 2`.
- `MaxTxDataSize = 1 MiB`.
- Gas: transfer `21`, deploy `5_000`, call `500`, stake `100`, unstake `100`, shield `50`, unshield `100`, shielded transfer `150`, block limit `500_000_000`.
- `MinGasPrice = 1` nano-ONXC/gas.

#### Canonical signing payload — `Implemented`

`Transaction.signingPayload()` / `SigningPayload()` serializes, in order:

1. `Version` (1 byte), `Type` (1 byte)
2. `ChainID`, `Nonce` (big-endian uint64 each)
3. `From`, `To` (32 bytes each)
4. `Amount`, `GasLimit`, `GasPrice`, `Timestamp` (big-endian uint64; timestamp is the canonical two's-complement bit pattern)
5. `len(Data)` as big-endian uint32
6. `Data`
7. `PublicKey`

It deliberately does **not** include `Signature` or `Hash`. `Sign` produces an ML-DSA-65 signature over this payload and then sets `Hash = ComputeHash()`. `Verify` checks address derivation and signature validity. `ComputeHash()` hashes `signingPayload || Signature`.

#### Serialization and hex encoding — `Implemented`

| Surface | Wire encoding | Evidence |
|---|---|---|
| Local/RPC submission | Go `encoding/gob` of `core.Transaction`, then lowercase hex in a JSON-RPC string parameter | `rpc.GobEncodeTx`, `API.sendRawTransaction`, `cmd/oenexa-cli transfer` |
| Rosetta construction | gob for unsigned/signed transactions; hex for unsigned tx, signing payload, signature, public key, and final hash | `rosetta.handleConstructionPayloads/Combine/Hash/Submit` |
| P2P gossip | `encoding/json` of `core.Transaction` or `core.Block`, not gob | `p2p.BroadcastTx`, `p2p.handleTxSub`, `p2p.BroadcastBlock` |
| Persistent blocks | canonical binary `ONXBLK02` v2 records; legacy gob block decode exists only for migration | `storage.encodeBlock`, `storage.decodeBlock`, `storage.Migrate` |

`onxc_sendRawTransaction` accepts `params[0]` as hex, strips an optional `0x`/`0X` prefix, hex-decodes it, gob-decodes a `core.Transaction`, validates, inserts into the mempool, optionally broadcasts, and returns `{"tx_hash": "<hex>"}`. Gob is Go-specific: external clients must either reproduce Go gob or use the Rosetta signing-payload flow and a component that can produce gob for submission.

---

### 6.2 Transaction lifecycle — `Implemented`

```mermaid
flowchart TD
    A[Create unsigned core.Transaction] --> B[Sign ML-DSA-65 over canonical payload]
    B --> C[Compute SHA3-256 tx hash]
    C --> D{Submission surface}
    D -->|CLI/RPC| E[Hex gob -> JSON-RPC sendRawTransaction]
    D -->|Rosetta| F[Construction metadata/payloads/combine/submit]
    D -->|P2P gossip| G[JSON tx on /oenexa/tx/1.0.0]
    E --> H[Stateless + state-aware validation]
    F --> H
    G --> H
    H -->|reject| X[Not admitted; no state change]
    H --> I[Mempool Add: dedupe, RBF, caps, priority]
    I -->|future nonce / queued| I2[Pending but not block-eligible]
    I --> J[PendingForBlock: current nonce, base fee, balance]
    J --> K[Proposer builds block on state snapshot]
    K --> L[Consensus proposal validation + BFT votes]
    L -->|invalid proposal| X2[No commit; no receipts]
    L --> M[Commit: apply snapshot, credit tip+reward, burn base fee]
    M --> N[Persist block + receipts + state + tip]
    N --> O[Purge committed tx; prune stale nonces]
    O --> P{Execution result}
    P -->|Success=true| Q[Receipt SUCCESS]
    P -->|Success=false| R[Receipt REVERTED/error; fees and nonce consumed]
```

#### Lifecycle states

| State | Where it exists | Meaning |
|---|---|---|
| Created / unsigned | Client, Rosetta payloads | Fields set, no valid signature/hash yet. |
| Signed | Client, `tx.Sign` | ML-DSA-65 signature and hash present. |
| Submitted | RPC/Rosetta/P2P | Ingress path has received encoded bytes. |
| Mempool accepted | `mempool.Add` | Deduped, validated, bounded, and priority-ordered. |
| Block-eligible pending | `mempool.PendingForBlock` | Current nonce, gas price ≥ base fee, intrinsic gas and balance satisfied. |
| Queued future nonce | `mempool` | Stored by `(From, Nonce)` but not selected until earlier nonces are consumed. |
| Included | Block proposal/commit | Selected into a block and committed. |
| Receipt success | `storage.TxReceipt` | `Success=true`, return data may be present. |
| Receipt reverted/failed | `storage.TxReceipt` | `Success=false`, error string recorded; fees and nonce still consumed when execution reached `ApplyTransaction`. |
| Rejected / dropped | Validation, mempool, P2P, block builder | Never committed; no canonical state change. |
| Deferred | P2P block path only | Block arrived too early; P2P neither rewards nor penalizes and does not mark it seen. |

---

### 6.3 Transaction types and state transitions — `Implemented`

`core.TxType` values come from `internal/core/types.go`; semantics come from `state.ApplyTransaction` in `internal/state/transition.go`.

| Value | Name | Gas / intrinsic gas | Data expectations | State effect |
|---:|---|---:|---|---|
| `0x01` | `TxTransfer` | 21 | none | Debits sender `Amount`, credits recipient; self-transfer is a no-op after checks. |
| `0x02` | `TxDeploy` | 5,000 + 68 bytes | WASM bytecode; optional `_init` via VM | Creates contract at `SHA3-256(deployer || nonce)`, stores code hash/bytecode, optional endowment, runs `_init`. |
| `0x03` | `TxCall` | 500 + 16 bytes | `[nameLen][name][8-byte big-endian params...]` | Calls contract code; optional value transfer; return values are big-endian uint64 words. |
| `0x04` | `TxStake` | 100 | `To` is validator address | Moves `Amount` to deterministic bond account `SHA3-256("OENEXA_BOND_V1:" || staker || validator)`. |
| `0x05` | `TxUnstake` | 100 | `To` is validator address | Moves `Amount` from bond account back to staker. |
| `0x06` | `TxShield` | 50 | first 32 bytes = note commitment, remainder = encrypted note | Requires registered verifier; debits transparent sender, credits shielded pool, appends commitment. |
| `0x07` | `TxUnshield` | 100 | first 32 bytes = nullifier, remainder = proof | Requires registered verifier; debits shielded pool, adds nullifier, credits transparent recipient. |
| `0x08` | `TxShieldedTransfer` | 150 | first 32 bytes = nullifier, next 32 bytes = new commitment | Requires registered verifier; consumes nullifier and appends commitment, both atomically. |

Shielded transactions are `Partial` in production: `state.DB` has verifier plumbing and shielded state, but the production verifier hook is nil by default. `applyShield`, `applyUnshield`, and `applyShieldedTransfer` fail closed with `ErrShieldedPoolDisabled`. Tests install stub verifiers; no audited ZK verifier is wired by `internal/node`.

`LedgerBalanceGuard` in `internal/core/double_entry_guard.go` validates debits=credits for explicit double-entry journals, but it appears only in tests (`Test-only`) and is not used by transaction execution.

---

### 6.4 Validation — `Implemented` / `Partial`

#### Stateless validation — `Implemented`

`Transaction.BasicValidate()` checks:

- non-nil transaction, version `1`, nonzero chain ID, valid type, data ≤ 1 MiB
- gas limit > 0, gas price ≥ `MinGasPrice`, `GasLimit × GasPrice` without uint64 overflow
- positive timestamp
- exact ML-DSA-65 public key and signature sizes
- `Verify()`: address derivation and ML-DSA signature validity
- hash: fill zero hash, reject mismatch otherwise

`ValidateForChain(expectedChainID)` adds chain-ID equality, but see §6.11.

#### State-aware validation — `Implemented`

`mempool.ValidateTxState(tx, st, baseFee)` checks:

- intrinsic gas ≤ `GasLimit`
- `GasPrice ≥ baseFee`
- worst-case required balance = `GasLimit × GasPrice`, plus `Amount` for transfer/deploy/call/shield/stake, without overflow
- `tx.Nonce >= account.Nonce` (stale nonces rejected; future nonces allowed into the pool)
- sufficient sender balance

`state.ApplyTransaction` repeats the intrinsic gas, remaining block gas, base fee, overflow, balance, and **exact nonce** checks immediately before execution. The state transition does not call `BasicValidate`; callers must do that first.

#### Consensus and sync validation — `Implemented`

`consensus.ProcessProposal` checks block structure, tx count, evidence count, height, proposer identity, proposer ML-DSA signature, parent hash, timestamp monotonicity and future drift, evidence signatures, every transaction via `BasicValidate`, Merkle root, replayed gas/burn/base-fee/state-root values, validator tip+reward crediting, and slashing. `sync.ApplyBlocks` performs analogous header/signature/tx/Merkle/execution/base-fee/state-root checks before persisting.

---

### 6.5 Creation and submission paths — `Implemented`

#### CLI transfer — `Implemented`

`cmd/oenexa-cli transfer`:

1. Parses recipient and amount (`ONXC` → nano-ONXC).
2. Queries `onxc_getTransactionCount` for the sender nonce.
3. Queries `onxc_gasPrice`; uses `base_fee + 5`, falling back to `MinGasPrice + 10`.
4. Calls `core.NewTransfer`, signs with the wallet/keystore private key.
5. Gob-encodes, hex-encodes, and sends via `onxc_sendRawTransaction` with optional `Authorization: Bearer <token>`.

#### RPC submission — `Implemented`

`API.sendRawTransaction` is the primary local ingress. It applies state-aware validation before `mempool.Add` and then calls the broadcast hook wired to `p2p.BroadcastTx`.

#### Rosetta construction — `Implemented`

`internal/rosetta/handler.go` implements the complete 8-endpoint Construction flow across `16` total Data & Construction routes:
derive, preprocess, metadata, payloads, parse (`/construction/parse`), combine, hash, and submit (`internal/rosetta/construction_parse.go`). Metadata returns sender nonce, `baseFee + 5`, `GasTransfer`, and suggested fee. Payloads return gob-encoded unsigned tx plus the hex signing payload. Parse decodes unsigned or signed transactions cleanly using exact `uint64` integer checks. Combine installs the signature/public key, calls `BasicValidate`, and recomputes the hash. Submit gob-decodes, calls `pool.Add`, and broadcasts.

Gap: Rosetta `/construction/submit` does **not** call `mempool.ValidateTxState`; it relies on `pool.Add` (which performs stateless validation) and any later block execution checks. RPC `sendRawTransaction` does perform state-aware validation.

#### P2P ingress — `Implemented`

`p2p.handleTxSub` ignores self-originated messages, applies reputation/rate checks, caps messages at 2 MiB, JSON-decodes, fills or checks the hash, dedupes, calls `BasicValidate`, marks seen, and hands the tx to one of 8 worker goroutines via a 2048-slot channel. The node hook performs state-aware validation and `pool.Add`; success rewards the forwarding peer, failure penalizes it.

---

### 6.6 Mempool policy — `Implemented`

#### Caps and accounting — `Implemented`

From `internal/mempool/mempool.go`:

| Limit | Default | Purpose |
|---|---:|---|
| `DefaultMaxSize` | 100,000 transactions | Entry-count cap. |
| `DefaultMaxMempoolBytes` | 64 MiB | Resident byte cap. |
| `MaxSenderQueueLen` | 10,000 per sender | Prevents one sender from filling the pool. |
| `MaxTxDataSize` | 1 MiB | Reuses core limit. |
| `txStructOverhead` | 512 bytes | Fixed accounting overhead per tx. |

Estimated memory = `512 + len(Data) + len(PublicKey) + len(Signature)`. The pool tracks total bytes, per-sender nonce maps, hash index, and max/min heaps.

#### Priority and eviction — `Implemented`

`mempool/priorityqueue.go` defines strict ordering:

1. higher `GasPrice` first
2. earlier `Timestamp` first
3. lower `Hash` first

`canEvict(incoming, victim)` requires **strictly higher gas price**. Timestamp/hash are deterministic tie-breakers only; equal-fee transactions cannot displace accepted transactions. On capacity pressure, the pool repeatedly inspects the minimum-priority entry and evicts only while `canEvict` holds. If eviction cannot make room, the insertion is rejected and already-removed victims plus the RBF-replaced entry are restored.

#### Replace-by-fee — `Implemented`

For the same `(From, Nonce)`:

- duplicate hash is rejected before expensive signature verification and again under lock.
- replacement requires `GasPrice >= old.GasPrice + max(1, old.GasPrice × 10 / 100)` (`RBFBumpPercent = 10`).
- the replacement check occurs before sender-queue and global eviction checks, so a legitimate bump can replace the old entry even when that sender is at its cap.

#### Block selection — `Implemented`

`PendingForBlock(st, baseFee, maxTx)` is state-aware and differs from the simple `Pending(n)`:

- starts each sender cursor at the on-chain nonce and balance
- admits only the current nonce for each sender, then walks sequential nonces
- requires `GasPrice >= baseFee`, sufficient intrinsic gas, and sufficient worst-case balance
- deducts worst-case pre-charge and amount from a simulated balance before considering the next nonce
- preserves global gas-price priority across senders via a frontier heap

#### Expiry, pruning, and purge — `Partial`

- **No time-based mempool expiry** exists; there is no TTL on `poolEntry`.
- `PruneStale(st)` removes transactions with nonce below the sender’s on-chain nonce. Consensus commit calls `PurgeCommitted` then `PruneStale`; sync calls only `PurgeCommitted`.
- `PurgeCommitted(committed)` removes committed hashes in `O(K log N)`.
- P2P seen caches do expire, but they are separate from the mempool: transaction seen cache prunes entries older than 5 minutes when over 50,000, and block seen cache prunes entries older than 30 minutes when over 5,000.

---

### 6.7 Execution and fee accounting — `Implemented`

#### Pre-execution — `Implemented`

`state.ApplyTransaction`:

1. computes intrinsic gas and checks `GasLimit`
2. checks remaining block gas
3. checks `GasPrice >= baseFee`
4. computes `maxCost = GasLimit × GasPrice` and required balance with `bits.Mul64`/`bits.Add64` overflow checks
5. requires exact `sender.Nonce == tx.Nonce`
6. pre-deducts `maxCost` and increments the nonce
7. snapshots state only for `TxDeploy` and `TxCall`

#### Dispatch and rollback — `Implemented`

- Transfer, stake, unstake, shield, unshield, and shielded transfer mutate accounts/pool state directly.
- Deploy/call execute against a snapshot; if execution returns an error, `st.Apply(execSnap)` restores transfers/storage mutations. Because the snapshot is taken **after** nonce increment and gas pre-deduction, the nonce and gas charge survive a contract revert.
- `gasUsed` is clamped to `GasLimit`.
- Unused gas is refunded as `(GasLimit - GasUsed) × GasPrice`, with addition overflow checked.

#### Fee split — `Implemented`

`state.TxResult` defines:

```text
FeeCollected = GasUsed × tx.GasPrice
BurnedFee    = GasUsed × baseFee
ValidatorTip = FeeCollected − BurnedFee
```

The base-fee portion is not credited to any account; the validator account is credited `ValidatorTip + blockReward` during block construction/proposal replay and sync replay. `Header.BurnedFees` is checked against the sum of receipts. Persistent `TxReceipt` records `GasUsed`, `FeeCollected`, `BurnedFee`, `ValidatorTip`, `Success`, `Error`, and `ReturnData`.

#### Failed transactions — `Implemented` / `Partial`

- Stateless/state-aware rejection: no state change.
- Execution error: nonce and fees are consumed; transfer/storage mutations may be rolled back for deploy/call; receipt records failure.
- Proposer behavior: `buildBlockWithResults` skips and rolls back failed transactions **except** failed `TxCall`, which is included with `Success=false`.
- Proposal/sync replay: a `TxResult.Error` does not invalidate the block; deterministic state root and fee fields must still match.
- Receipt fallback: `BuildReceipts` sets `Error = "execution result unavailable"` and `Success=false` if a result is missing.

---

### 6.8 Fee market — `Implemented`

#### Base fee update — `Implemented`

`core.NextBaseFee(current, gasUsed)` implements an EIP-1559-like controller:

- target = `BlockGasLimit / 2 = 250,000,000` gas
- gas at target → unchanged
- above target → increase; below target → decrease
- `maxDelta = current / 8`, with a minimum step of 1
- increases use `math/big` multiplication/division to avoid intermediate uint64 overflow, then cap at `maxDelta`
- overflow on the final `bits.Add64` saturates to `math.MaxUint64`
- decreases use `math/big` and clamp to `MinBaseFee = 1`

Initial base fee is `10` nano-ONXC/gas. Fee tiers in `FeeEstimate` are wallet helpers: ultra-low = base only, standard = base + 10%, fast = base + 50%, each with a minimum tip of 1. `TransferCostNanoONXC` uses overflow-safe arithmetic.

Important: `Transaction` has a single `GasPrice`; there is no separate `maxFeePerGas` and `priorityFeePerGas`. The effective price and the maximum pre-payment are the same value.

#### Congestion response — `Implemented`

Congestion is handled by:

- base fee rising with gas usage above target
- mempool gas-price priority and strict eviction
- per-peer message rate limits and size caps in P2P (§8.5 and §8.6)
- RPC token bucket and body caps

---

### 6.9 Spam, replay, malformed, and duplicate handling — `Implemented` / `Partial`

| Concern | Current behavior | Status |
|---|---|---|
| Zero-cost spam | `MinGasPrice = 1`, positive intrinsic gas, base-fee floor, and gas-price ≥ base fee at admission/execution. | `Implemented` |
| Mempool flooding | Count, byte, per-sender, and RBF caps; strict-fee eviction. | `Implemented` |
| P2P spam | 200 messages per 5 seconds per peer, message-size caps, worker queue cap, reputation penalties, bans. | `Implemented` |
| Replay of an executed tx | Exact nonce check in execution; nonce increments monotonically; committed hashes purged. | `Implemented` |
| Cross-network replay | `ValidateForChain` exists and tests prove it rejects a mismatched chain ID, but production ingress uses `BasicValidate` (nonzero only), not `ValidateForChain`. | `Partial` / `Open gap` |
| Timestamp replay/future txs | Only `Timestamp > 0` is enforced for transactions; no freshness window. Block timestamps have future-drift checks, but tx timestamps do not. | `Partial` |
| Malformed gob/hex | RPC/Rosetta decode errors return invalid-param errors; no state change. | `Implemented` |
| Malformed JSON P2P | JSON decode errors penalize the forwarding peer and drop the message. | `Implemented` |
| Hash/tamper detection | Zero hash is filled; nonzero mismatch is rejected; block and tx hashes are recomputed. | `Implemented` |
| Duplicate tx | P2P seen cache, mempool hash index, `PurgeCommitted`, stale nonce pruning. | `Implemented` |
| Duplicate block | P2P marks block hash seen only after successful validation; `ErrBlockDeferred` leaves it retryable. | `Implemented` |

---

### 6.10 Storage and finalization — `Implemented`

On consensus commit (`engine.commitWithResultsLocked`):

1. apply the speculative snapshot to live state
2. apply evidence slashing to the validator set
3. invoke `OnBlockCommitted`
4. purge committed tx hashes and prune stale nonces
5. append the block to the in-memory chain window
6. emit to `CommitCh` (non-blocking)

`internal/node` wires `OnBlockCommitted` to:

- `BlockStore.PutBlockWithReceipts` — writes block, height index, `tx:` locations, and `rx:` receipts in one synced LevelDB batch
- `StateStore.SaveState` — persists accounts, trie nodes, contract code/storage, and shielded state
- `BlockStore.UpdateTip` — records height/hash durably

Storage schema v2 uses `ONXBLK02` magic and prefixes `b:`, `h:`, `tx:`, `rx:`. `GetTransaction` resolves `txHash → blockHash/height/index` in O(1), then loads the containing block. Legacy gob block records are migrated by `BlockStore.Migrate`; downgrades are refused.

Sync finalization (`sync.ApplyBlocks`) persists block+receipts, applies the state snapshot, saves state, updates the tip, slashes validators, purges committed mempool entries, and injects the block into the consensus window. It rejects a block on header/signature/timestamp/Merkle/gas/burn/base-fee/state-root mismatch.

---

### 6.11 Transaction open gaps — `Open gap`

1. **Chain-ID enforcement is not wired into ingress.** `ValidateForChain` is implemented and tested, but `RPC`, `Rosetta`, P2P, consensus, and sync call `BasicValidate`, which only requires `ChainID != 0`.
2. **No transaction freshness window.** A valid old-but-never-executed signature remains valid if its nonce is still current.
3. **Rosetta submit skips state-aware validation.** It relies on `pool.Add` and later execution checks.
4. **No time-based mempool expiry.** Transactions can remain queued until capacity pressure, stale pruning, or commit.
5. **RBF bump calculation is not overflow-guarded.** `minRBFGasPrice` multiplies the old price by 10 before dividing by 100; gas-cost and refund math are overflow-safe, but this bump expression is not explicitly saturated.
6. **Shielded execution is fail-closed but not production-verified.** Type fields and plumbing exist; production node startup does not install an audited verifier.

---

## Part 7 — Account model

### 7.1 Account state, not UTXO — `Implemented`

OENEXA uses a single world-state account model. `state.Account` in `internal/state/account.go` contains:

| Field | Size | Meaning |
|---|---:|---|
| `Nonce` | 8 bytes | Number of executed transactions from this address. |
| `Balance` | 8 bytes | Transparent nano-ONXC balance. |
| `CodeHash` | 32 bytes | Hash of deployed WASM code; zero for an externally owned account. |
| `StorageRoot` | 32 bytes | Root of contract storage; zero for an EOA. |

`Serialize()` produces exactly 80 bytes: big-endian nonce, big-endian balance, code hash, storage root. Addresses are 32-byte values derived as `SHA3-256(ML-DSA-65 public key)`. There is no UTXO set, no spendable output list, and no coin-selection algorithm.

`state.DB` reads from a dirty map first, then the sparse Merkle trie, then returns a zero `Account` when absent. Production state is LevelDB-backed via `mpt.Trie`; tests can use an in-memory trie. `CommitRoot` flushes dirty accounts, storage slots, code, and shielded state and returns a state root.

### 7.2 Account creation and funding — `Implemented`

| Event | Effect | Source |
|---|---|---|
| Genesis | `GenesisConfig.Allocations` set initial balances; genesis state root is built deterministically from sorted allocations. | `core/genesis.go`, `node.New` |
| First incoming transfer | `GetAccount(To)` returns zero account; recipient gets an 80-byte state entry when set. | `state.applyTransfer` |
| Contract deploy | Contract address `SHA3-256(deployer || nonce)` receives code hash and optional endowment. | `state.applyDeploy` |
| Contract call with value | Recipient contract balance increases. | `state.applyCall` |
| Stake | Bond account address receives staked ONXC. | `state.applyStake`, `BondAccountAddress` |
| Unstake | Bond account debited; staker credited. | `state.applyUnstake` |
| Unshield | Transparent recipient credited from shielded pool, if verifier is active. | `state.applyUnshield` |

No faucet, mint transaction, or admin credit endpoint exists in production code. Emissive rewards are deterministic per block height (`core.BlockReward`) and credited to the validator.

### 7.3 Balance maintenance and reconciliation — `Implemented` / `Partial`

#### Balance mutations — `Implemented`

- Transfers and value-bearing calls use `bits.Add64` to detect recipient-balance overflow.
- Self-transfers are short-circuited after balance checks to avoid self-credit bugs.
- Sender gas is pre-deducted, nonce incremented, unused gas refunded, tip credited to validator, base fee burned.
- Stake/unstake and shield/unshield conserve value via paired debits/credits with overflow checks.
- Contract storage slots are committed into `StorageRoot`.

#### State updates and root — `Implemented`

`CommitRoot`:

1. updates contract `StorageRoot` from dirty slots
2. converts each dirty account to an `mpt.EncodeAccountHash(nonce, balance, codeHash, storageRoot)` value and updates the trie
3. writes flat `acct:` and `a:` records plus `code:` blobs in a LevelDB batch
4. writes dirty storage slots into the trie
5. commits trie nodes and batch
6. mixes `transparentRoot || shieldedPool || shieldedRoot` into the final root when shielded state is active

`PreviewRoot()` computes a read-only root over an overlay for proposal validation. `Snapshot()`/`Apply()` copy dirty buffers and shielded state without copying the entire trie.

#### Reconciliation surfaces — `Partial`

Available checks and read APIs:

- `onxc_getBalance`, `onxc_getTransactionCount`, `onxc_getShieldedBalance`
- `onxc_getTurnstileStatus` reports transparent balance, shielded supply, total supply, and `invariant_preserved`
- `onxc_getTotalSupply` and `onxc_getCirculatingSupply`
- Rosetta `/account/balance`
- `BlockStore.VerifyChainIntegrity()` checks contiguous persisted blocks from genesis
- consensus/sync verify gas, burned fees, base fee, and state root for each block

`Not implemented / no code evidence`: a general external reconciliation engine that compares node state to an external ledger, exchange, or bank journal. `LedgerBalanceGuard` is `Test-only`, and `shielded.Turnstile` is not the state authority used by `state.DB` in production.

### 7.4 Account state transitions

```mermaid
stateDiagram-v2
    [*] --> Absent: no state entry
    Absent --> ActiveEOA: genesis allocation / incoming transfer / unshield
    ActiveEOA --> ActiveEOA: transfer debit/credit, fee, nonce++
    ActiveEOA --> ContractAccount: TxDeploy with bytecode
    ContractAccount --> ContractAccount: TxCall with value/storage update
    ContractAccount --> ContractAccount: revert rolls back deploy/call payload mutations
    ActiveEOA --> BondedStaker: TxStake to validator bond account
    BondedStaker --> ActiveEOA: TxUnstake
    ActiveEOA --> ShieldedParticipant: TxShield / TxUnshield
    ActiveEOA --> ValidatorAccount: tip + block reward credit
    ValidatorAccount --> ValidatorAccount: equivocation slash decreases balance
    ActiveEOA --> ActiveEOA: key compromised -> new wallet/address; old key cannot be revoked
    note right of Absent
      No freeze, inactive flag,
      status enum, or admin revoke
      exists in state.Account.
    end note
```

### 7.5 Wallet, keystore, and recovery — `Implemented`

#### Key material — `Implemented`

`internal/crypto/wallet.go`:

- ML-DSA-65 public key: 1952 bytes
- private key: 4032 bytes
- signature: 3309 bytes
- address: 32-byte `SHA3-256(publicKey)`
- wallet generation uses CSPRNG; `WalletFromSeed` deterministically derives from a 32-byte seed
- `Wallet.Zeroize()` clears private-key bytes

#### Backup phrase — `Implemented`

`GenerateRecoverableWallet(passphrase)`:

1. generates 32 bytes of entropy
2. appends a 4-byte checksum `SHA3-256("OENEXA_BACKUP_CHK_V1:" || entropy)[:4]`
3. encodes as hex and groups into 8-character hyphen-separated chunks
4. derives the ML-DSA seed with HKDF-SHA3-256 using domain `OENEXA_WALLET_HKDF_V1` and the passphrase
5. derives the wallet from that seed

`RecoverWalletFromBackup` strips separators, verifies length and checksum in constant time, re-derives the seed with the same passphrase, and reconstructs the wallet/address.

#### Encrypted keystore — `Implemented`

`internal/keystore/keystore.go` writes a version-1 JSON file containing:

- address (hex), public key (base64, unencrypted)
- Argon2id parameters: 64 MiB memory, 3 iterations, 4 threads, 16-byte random salt
- AES-256-GCM IV and ciphertext for the private key

Files are written atomically via a temp file, `fsync`, and rename, with restrictive permissions. `Decrypt` validates version, KDF/cipher names, parameter bounds, salt/IV lengths, and authentication tag.

CLI commands:

- `oenexa-cli keygen [--keystore ... --password ...] [--backup] [--passphrase ...]`
- `oenexa-cli recover --phrase ... [--passphrase ...] [--keystore ...]`

Important boundary: recovering a wallet restores **key control and address derivation**, not on-chain balances by itself. Balances come from the state trie loaded from LevelDB or rebuilt through block sync.

### 7.6 Inactive, frozen, and compromised accounts

| Requested case | Current status | Closest current behavior |
|---|---|---|
| Inactive accounts | `Not implemented / no code evidence` | No inactivity flag, expiry, or reaping. An absent address is simply a zero account; a never-used private key yields an address with zero nonce/balance. Accounts persist as state entries once written. |
| Frozen accounts | `Not implemented / no code evidence` | `state.Account` has only nonce, balance, code hash, and storage root. No freeze bit, timelock, pause, allowlist, denylist, or admin freeze transaction exists. Any validly signed current-nonce tx is executable if balance/gas checks pass. |
| Compromised accounts | `Partial` / operational only | The only key-replacement path is to generate or recover a different wallet (new address) and move funds using the old key if still controlled. There is no revocation, key rotation at the same address, guardian, social recovery, or emergency freeze. For validators, public keys are read from `chain.validator_public_keys` at startup; changing a validator key requires configuration/keystore replacement and restart, and does not retroactively invalidate signatures made by the old key. |

Security implication: if a private key is compromised, an attacker with the current nonce can submit a higher-fee transaction or RBF replacement. Operators cannot freeze the account at the protocol layer today.

---

## Part 8 — Networking

### 8.1 Network topology

```mermaid
flowchart LR
    CLI[oenexa-cli] --> RPC[JSON-RPC 2.0 /api/status /health probes]
    Wallet[External Rosetta client] --> ROS[Rosetta 1.4.14 endpoints]
    RPC --> API[RPC API]
    ROS --> API
    API --> MP[Mempool]
    API --> ST[StateDB]
    API --> BS[BlockStore / StateStore LevelDB]

    API --> TXB[BroadcastTx]
    subgraph NodeProcess[OENEXA full node]
      TXB --> HOST[libp2p host]
      CONS[Consensus engine] --> HOST
      SYNC[Syncer 5s / 64 blocks] --> HOST
      HOST --> PS[GossipSub]
      HOST --> SS[Stream handlers]
      HOST --> RM[ReputationManager + banGater]
      MDNS[mDNS LAN discovery] --> HOST
      PEX[PEX stream loop] --> HOST
    end

    PS --> T["/oenexa/tx/1.0.0"]
    PS --> B["/oenexa/block/1.0.0"]
    PS --> V["/oenexa/vote/1.0.0"]
    PS --> SR["/oenexa/syncreq/1.0.0"]
    PS --> SRS["/oenexa/syncres/1.0.0"]
    SS --> SYNCSTR["/oenexa/sync/1.0.0 direct stream"]
    SS --> PEXSTR["/oenexa/pex/1.0.0 direct stream"]

    T --> PeerA[Peer]
    B --> PeerA
    V --> PeerA
    SYNCSTR --> PeerB[Peer]
    PEXSTR --> PeerB
    MDNS --> PeerC[LAN peer]
    BOOT[Bootstrap peers from config] --> HOST
```

### 8.2 Discovery and connections — `Implemented` / `Partial`

| Mechanism | Status | Behavior |
|---|---|---|
| Configured bootstrap peers | `Implemented` | `p2p.bootstrap_peers` multiaddresses are dialed on node start. |
| mDNS | `Implemented` | `DiscoveryServiceTag = "oenexa-network-discovery"`; discovered peers are connected unless self or banned. Failures are logged as warnings. |
| Peer exchange (PEX) | `Implemented` | `/oenexa/pex/1.0.0` returns up to 32 known multiaddresses; a 30-second loop queries one connected peer when peer count is 1–15 and stops dialing discovered peers at 20. |
| Connection manager | `Implemented` | `connmgr.NewConnManager(50, 200, WithGracePeriod(1m))`. |
| `p2p.max_peers` config | `Partial` / `Open gap` | Defined in `config.P2PConfig` and present in TOML files, but `node.New` passes only the listen port to `p2p.NewNode`; the effective bounds are the hard-coded 50/200 and PEX stop-at-20. |
| `external_addr` config | `Partial` | Defined in config but not consumed by the current P2P constructor. |

### 8.3 Protocols and why they exist — `Implemented`

#### GossipSub topics — `Implemented`

| Topic | Purpose | Why gossip |
|---|---|---|
| `/oenexa/tx/1.0.0` | Propagate signed transactions | Fast mesh diffusion to validators and listeners without a central broadcaster. |
| `/oenexa/block/1.0.0` | Propagate proposed/committed blocks | Ensures all participants see candidate and committed chain state. |
| `/oenexa/vote/1.0.0` | Propagate BFT votes | Required for prevote/precommit quorum formation. |
| `/oenexa/syncreq/1.0.0` | Legacy fallback sync request | Supports sync when direct streams have no peers. |
| `/oenexa/syncres/1.0.0` | Legacy fallback sync response | Returns bounded block batches when invoked directly. |

#### Direct stream protocols — `Implemented`

| Protocol | Purpose | Framing and limits |
|---|---|---|
| `/oenexa/sync/1.0.0` | Height-bounded block fetch from one peer | 4-byte big-endian length + JSON; request ≤ 16 KiB, response ≤ 16 MiB, 10-second deadline, `MaxCount` clamped to 128. |
| `/oenexa/pex/1.0.0` | Peer address exchange beyond LAN mDNS | 4-byte big-endian length + JSON string array, ≤ 256 KiB, 10-second deadline. |

Why both: gossip is efficient for broadcast but amplified for large historical sync. The syncer uses direct streams in normal operation (`SyncInterval = 5s`, `BatchSize = 64`, up to 8 batches per tick) and falls back to gossip only when no peers are connected. `readFramedJSON` reads incrementally with `LimitReader` so an unverified header cannot force a 16 MiB allocation.

### 8.4 Peer identity, trust, and authentication — `Partial`

#### Identity construction — `Implemented`

`internal/p2p/identity.go` defines an OENEXA `Identity` with `NodeID = SHA3-256(validator public key)`. `internal/node` constructs it from the node wallet.

`p2p.NewNode` then:

1. computes `seed = SHA3-256(local.PrivateKey)`
2. builds an Ed25519 private key from that seed
3. installs that key via `libp2p.Identity(privKey)`

Therefore:

- the **libp2p peer ID** is derived from an Ed25519 key seeded by validator private-key material;
- it is **not** the `Identity.NodeID` field and not the validator’s ML-DSA address;
- possession of the libp2p private key authenticates the transport peer identity only.

#### Application-level authorization — `Not implemented / no code evidence`

There is no mapping from a libp2p peer ID to a validator set entry for authorization, no peer allowlist, and no requirement that a gossip message be signed by an authorized validator at the transport layer. Application checks still validate:

- transaction signature/hash/state in `handleTxSub` and the node hook
- block validator signature and state root in `ProcessProposal`/sync
- vote signature through `OnVoteValidated`

GossipSub `ReceivedFrom` identifies the immediate forwarding peer, not necessarily the original author. Reputation penalties are therefore attributed to the forwarder.

#### RPC bearer token is separate — `Implemented`

`rpc.Server.SetAuthToken` enables optional static `Authorization: Bearer <token>` authentication for all non-probe HTTP routes, including JSON-RPC and Rosetta, using constant-time comparison. `/healthz`, `/livez`, and `/readyz` are exempt. This token is **HTTP API authentication only**; it is unrelated to libp2p peer identity or P2P authorization.

### 8.5 Banning and malicious peer detection — `Implemented`

`internal/p2p/reputation.go`:

| Constant | Value | Meaning |
|---|---:|---|
| `BaseReputation` | 100 | Starting score. |
| `BanThreshold` | 0 | Score at or below which a peer is banned. |
| `PenaltyInvalidSignature` | 50 | Bad signature / hook validation error. |
| `PenaltyInvalidBlock` | 100 | Bad block hash or proposal. |
| `PenaltyInvalidTxFormat` | 20 | Malformed JSON/hash format. |
| `PenaltySpam` | 10 | Rate/size/sync abuse. |
| `RewardValidBlock` | 5 | Valid block. |
| `RewardValidTx` | 1 | Valid tx hook result. |
| `maxTrackedPeers` | 10,000 | Bounded in-memory reputation table. |
| `rateWindow` / `maxMsgsPerWin` | 5s / 200 | Per-peer fixed-window message limit. |
| `syncMinInterval` | 200ms | Direct sync and PEX cooldown. |

`Penalize` reduces score, bans at `<= 0` for 24 hours, and closes the peer connection. `Reward` caps at 200. Stale entries are pruned; active bans are retained where possible. Bans are in-memory and reset on restart.

Detection points:

- oversized tx/block/vote/sync request/sync response messages
- invalid JSON in tx/block messages
- tx hash mismatch or `BasicValidate` failure
- node tx hook failure (state-aware validation or mempool rejection)
- block hash mismatch or `ProcessProposal` failure
- vote validation failure via `OnVoteValidated`
- direct sync/PEX rate-limit violation
- pubsub sync-request rate-limit violation
- banned peers rejected by mDNS, `Connect`, `RequestSync`, and the connection gater

`banGater` implements `connmgr.ConnectionGater`: it rejects banned peer IDs at dial/accept/secured/upgraded stages and limits public IPv4 `/24` subnets to 4 simultaneous peers. Loopback and private addresses are exempt.

`ErrBlockDeferred` is a deliberate correctness case: when a block height is ahead of local height, `OnBlockReceived` returns it; `ProcessIncomingBlock` neither rewards nor penalizes the peer and does not mark the block hash seen, leaving it eligible for retry after catch-up.

### 8.6 Network health, latency, congestion, and DDoS — `Implemented` / `Partial`

#### Health — `Implemented` / `Partial`

Available signals:

- `PeerCount()` via `onxc_chainInfo`, `/api/status`, and Prometheus `peer_count`
- `/healthz` (liveness), `/livez`, `/readyz` (state/database readiness predicate)
- chain height, pending tx count, state root, version, and network name in `/api/status`
- logs for discovered peers, connection failures, penalties, bans, sync progress, and peer height
- Rosetta `/network/status` includes a `peers` array, but IDs are synthesized as `peer-1`, `peer-2`, ... from the count only (`Open gap`; real libp2p IDs are not exposed there).

#### Latency monitoring — `Not implemented / no code evidence`

There is no ping/RTT probe, peer latency metric, latency histogram, or link-quality score. Timeouts and deadlines exist (10s stream I/O, 5s mDNS connect, 3s PEX dial, 5s broadcast block context, 1m connection-manager grace period) but are failure bounds, not measurements.

#### Congestion controls — `Implemented`

| Layer | Control |
|---|---|
| Fee market | Base fee rises/falls with block gas utilization. |
| Mempool | Count/byte/per-sender caps, strict higher-fee eviction, RBF, priority ordering. |
| P2P messages | Per-peer fixed-window rate limit, size caps, bounded worker channel. |
| Streams | 200ms sync/PEX cooldown, max 128 blocks per fetch, framed length caps. |
| Connections | Connection manager low/high watermarks 50/200, `/24` diversity cap, PEX stop at 20. |
| RPC | Token bucket default 100 rps / 250 burst, 4 MiB request body, batch size 100, optional Bearer token. |

#### DDoS mitigation — `Implemented`

The combined defenses are:

1. transport gating of banned peers and subnet concentration
2. bounded peer connections and reputation-based disconnection
3. message-size checks before JSON decode
4. per-peer rate windows and stream cooldowns
5. dedupe caches for tx and block hashes
6. bounded tx worker queue with drop-on-full
7. bounded mempool and strict fee-based admission
8. RPC per-IP token bucket, request-size cap, and optional authentication

Remaining risk: no application-level authorization of gossip origin, no permanent ban store, no peer-latency-based quality routing, and no configuration wiring for `max_peers`.

---

## Source anchors

| Area | Anchor | What it proves |
|---|---|---|
| Transaction fields/signing/validation | `internal/core/transaction.go` — `Transaction`, `signingPayload`, `Sign`, `Verify`, `ComputeHash`, `BasicValidate`, `ValidateForChain`, constructors | Field set, canonical payload, ML-DSA-65 checks, hash, validation. |
| Transaction types/gas | `internal/core/types.go` — `TxType`, gas constants, `MaxTxDataSize` | Actual type values and limits. |
| Fee market | `internal/core/fee.go` — `NextBaseFee`, `FeeEstimate`, `TransferCostNanoONXC` | Base-fee update, tiers, overflow behavior. |
| Blocks | `internal/core/block.go` — `BlockHeader`, `Block`, `ComputeHash`, `ValidateBasic`, `VerifyValidatorSig` | Block-level transaction commitment and signature checks. |
| Genesis state | `internal/core/genesis.go` — `GenesisConfig`, `Build`, `genesisStateRoot` | Initial allocations and genesis root. |
| Mempool | `internal/mempool/mempool.go` — caps, `ValidateTxState`, `Add`, `PendingForBlock`, `PruneStale`, `PurgeCommitted` | Admission/RBF/caps/selection/pruning. |
| Priority | `internal/mempool/priorityqueue.go` — `higherPriority`, `canEvict` | Strict higher-fee eviction and deterministic ordering. |
| State transition | `internal/state/transition.go` — `ApplyTransaction`, `TxResult`, per-type apply functions, `IntrinsicGas` | Execution, rollback, fee split, type semantics. |
| Account | `internal/state/account.go` — `Account`, `Serialize`, `DeserializeAccount` | 80-byte account model. |
| StateDB | `internal/state/statedb.go` — `GetAccount`, `CommitRoot`, `Snapshot`, `Apply`, shielded hooks | Dirty map, MPT/LevelDB, root, rollback. |
| Consensus | `internal/consensus/engine.go` — `ProcessProposal`, `buildBlockWithResults`, `commitWithResultsLocked` | Proposal validation, block building, commit/purge. |
| Storage | `internal/storage/blockchain.go` — schema v2 prefixes, `TxReceipt`, `PutBlockWithReceipts`, `GetTransaction`, `Migrate` | Durable block/tx/receipt storage. |
| Receipts | `internal/node/maintenance.go` — `BuildReceipts` | Result-to-receipt conversion. |
| RPC submission | `internal/rpc/api.go` — `sendRawTransaction`, `gobDecodeTx`, `GobEncodeTx`, fee methods | gob/hex ingress and fee APIs. |
| RPC server | `internal/rpc/server.go` — auth, rate limit, probes, `/api/status` | Bearer token, token bucket, health surfaces. |
| CLI | `cmd/oenexa-cli/main.go` — `keygen`, `recover`, `transferWithWallet` | Key backup/recovery and tx submission path. |
| Wallet | `internal/crypto/wallet.go` — `WalletFromSeed`, `GenerateRecoverableWallet`, `RecoverWalletFromBackup` | Backup phrase and wallet recovery. |
| Keystore | `internal/keystore/keystore.go` — `Encrypt`, `Decrypt` | Argon2id/AES-GCM encrypted key storage. |
| Rosetta | `internal/rosetta/handler.go` — construction pipeline, `handleNetworkStatus` | gob/hex construction, submit, synthesized peer IDs. |
| P2P identity | `internal/p2p/identity.go`, `internal/p2p/node.go` — `NewIdentity`, `NewNode` | Validator-derived key material and libp2p identity construction. |
| P2P protocols | `internal/p2p/node.go` — topic constants, stream constants, `Start`, handlers | Five topics, two streams, mDNS, workers. |
| Reputation | `internal/p2p/reputation.go` — constants, `AllowMessage`, `AllowSync`, `AllowPex`, `Penalize`, `Reward` | Scores, bans, rate limits. |
| Gater | `internal/p2p/node.go` — `banGater` | Banned-peer rejection and `/24` diversity. |
| Sync | `internal/sync/syncer.go` — `SyncInterval`, `BatchSize`, `trySync`, `ApplyBlocks` | 5s/64-block catch-up and validation. |
| Node wiring | `internal/node/node.go` — P2P setup, hooks, bootstrap dials, startup, `blockLoop` | End-to-end wiring and broadcasting. |

---

## Coverage checklist

### Part 6 — Transaction system

| Required bullet | Section(s) | Status |
|---|---|---|
| Transaction creation | §6.4, §6.5 | `Implemented` |
| Validation | §6.4, §6.9 | `Implemented` / `Partial` |
| Propagation | §6.2, §6.5, §8.3 | `Implemented` |
| Storage | §6.10 | `Implemented` |
| Execution | §6.7 | `Implemented` |
| Finalization | §6.7, §6.10 | `Implemented` |
| States | §6.2 | `Implemented` |
| Types | §6.3 | `Implemented` (`Partial` for shielded proof verification) |
| Fee calculation | §6.7, §6.8 | `Implemented` |
| Fee updates | §6.8 | `Implemented` |
| Spam prevention | §6.6, §6.8, §6.9, §8.5, §8.6 | `Implemented` |
| Replay prevention | §6.1, §6.4, §6.9, §6.11 | `Implemented` / `Partial` |
| Malformed handling | §6.4, §6.5, §6.9 | `Implemented` |
| Duplicate handling | §6.6, §6.9 | `Implemented` |
| Failed handling | §6.7, §6.10 | `Implemented` / `Partial` |

### Part 7 — Account model

| Required bullet | Section(s) | Status |
|---|---|---|
| Account creation | §7.1, §7.2 | `Implemented` |
| Funding | §7.2 | `Implemented` |
| Balance maintenance | §7.3 | `Implemented` |
| Reconciliation | §7.3 | `Partial` |
| State updates | §7.3, §7.4 | `Implemented` |
| Recovery | §7.5 | `Implemented` for keys; state recovery via LevelDB/sync |
| Inactive accounts | §7.6 | `Not implemented / no code evidence` |
| Frozen accounts | §7.6 | `Not implemented / no code evidence` |
| Compromised accounts | §7.6 | `Partial` / operational only |

### Part 8 — Networking

| Required bullet | Section(s) | Status |
|---|---|---|
| Node discovery | §8.2 | `Implemented` |
| Connections | §8.2, §8.3 | `Implemented` / `Partial` |
| Protocols | §8.3 | `Implemented` |
| Why protocols | §8.3 | Explained |
| Peer trust | §8.4, §8.5 | `Partial` / `Implemented` |
| Peer authentication | §8.4 | `Partial` |
| Banning | §8.5 | `Implemented` |
| Malicious peer detection | §8.5 | `Implemented` |
| Network health | §8.6 | `Implemented` / `Partial` |
| Latency monitoring | §8.6 | `Not implemented / no code evidence` |
| Congestion | §6.6, §6.8, §8.6 | `Implemented` |
| DDoS mitigation | §8.6 | `Implemented` with documented residual gaps |
