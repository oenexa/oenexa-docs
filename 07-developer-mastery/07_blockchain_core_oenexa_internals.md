# Stage 10: Blockchain Core — Deep Inside `oenexa-node` Internals

> **Where You Are in the Blockchain Developer Path**
> Programming Languages $\to$ Cryptography $\to$ Bitcoin Basics $\to$ Ethereum $\to$ Solidity $\to$ Smart Contracts $\to$ Web3 Projects $\to$ Security $\to$ DeFi $\to$ **`[10. Blockchain Core]`** $\to$ Build Your Own Blockchain

> **Implementation status:** This chapter is a conceptual walkthrough. The
> current authoritative runtime description is
> [`../architecture/NODE_RUNTIME_ARCHITECTURE.md`](../architecture/NODE_RUNTIME_ARCHITECTURE.md).
> Where this chapter simplifies or predates the code, defer to that document.

---

## 1. How a Full Node Boots (`node.New` in `internal/node/node.go`)

When you run `oenexa-node start`, the node wires all subsystems in strict dependency order so consensus never starts before databases and keys exist:

```mermaid
flowchart LR
    S1["1. Config & Wallet\n(TOML + Argon2id)"] --> S2["2. LevelDB Open\n(blocks + state)"]
    S2 --> S3["3. StateDB + Genesis\n(256b SMT + 10M Cap)"]
    S3 --> S4["4. Engines Init\n(Mempool + wazero VM + BFT)"]
    S4 --> S5["5. Concurrent Loops\n(P2P :8765 | BFT 2s | Sync 5s | RPC :8545)"]
```

### Every Boot Step Explained Clearly
1. **Load Configuration (`internal/config`):** Parse TOML config (`mainnet.toml` / `local-dev.toml`) merged with CLI flags (`--datadir`, `--rpc-listen`, `--p2p-listen`, `--metrics`) so chain constants (`ChainID = 1`, `GasLimit = 500M`, timeouts) load deterministically.
2. **Open Encrypted Identity (`internal/crypto` + `keystore`):** Decrypt or initialize the validator's `4,032 B` `ML-DSA-65` private key from `keystore.json` via `Argon2id` (`64 MiB`) + `AES-256-GCM`, deriving both block signing identity and `libp2p` node identity.
3. **Verify Storage & Migrate Schema (`internal/storage`):** Open two separate embedded LevelDB directories (`blocks` and `state`), verify `meta:schema_version == 2`, and recover the canonical tip pointer.
4. **Hydrate StateDB & Genesis:** Load committed `StateRoot` into the `256`-bit Sparse Merkle Trie (`internal/mpt`), or write Genesis Block `0` (`5M` Treasury, `3M` Liquidity, `2M` Staking Bootstrap) if starting from height `0`.
5. **Initialize Execution & Consensus:** Construct priority Mempool (`100k` cap), pure-Go `wazero` `OenexaVM` compiled module cache, and `consensus.Engine` with persistent anti-slashing signer high-water mark (`LocalSigner`).
6. **Launch Concurrent Daemons:** Start non-blocking goroutines in dependency order: `libp2p` GossipSub mesh (`:8765`), `5s` Syncer (`64`-block catch-up batches), `2s` BFT consensus ticker, JSON-RPC / Rosetta HTTP server (`:8545`), optional Prometheus exporter (`:9090`), and background release upgrade checker.

---

## 2. Package-by-Package Map of `oenexa-node`

Every directory inside `oenexa-node` follows **strict Layer-1 blockchain-only boundaries** (no Exchange UIs, no KYC/identity UIs, no off-chain business bloat):

| Package                                | Core Responsibilities                   | Key Types & Guarantees                                                                                                       |
|:---------------------------------------|:----------------------------------------|:-----------------------------------------------------------------------------------------------------------------------------|
| `internal/core`                        | Blocks, Transactions, Fees, Tokenomics  | `Block`, `Transaction`, `NextBaseFee`, `BlockReward`, `MaxSupply = 100M ONXC`.                                               |
| `internal/crypto`                      | Quantum-safe Keys, Hashes, Addresses    | `Wallet`, `ML-DSA-65`, `SHA-3-256` (`Hash256`, `HashMany`), `HexToAddress`.                                                  |
| `internal/keystore`                    | On-disk Password Encryption             | `Argon2id` (`64 MiB`) + `AES-256-GCM` `keystore.json`.                                                                       |
| `internal/mempool`                     | Priority Waiting Room & Flood Caps      | Max-heap by `GasPrice` desc + `Timestamp` asc; `DefaultMaxSize = 100k`, `MaxSenderQueueLen = 10k`.                           |
| `internal/mpt`                         | Authenticated Account State Tree        | `256`-bit Sparse Merkle Trie, `zeroHash` compression, `"t:"` DB prefix, order-independent `StateRoot`.                       |
| `internal/state`                       | Transaction Execution & Block Processor | Balance updates, `Nonce` verification, `BaseFee` burn, `PriorityTip` payout, atomic state commits.                           |
| `internal/shielded` & `zk`               | Dual-Pool Privacy & Groth16 SNARKs      | `Note`, `"OENEXA_NOTE_CM"`, `"OENEXA_NULLIFIER"`, `NullifierSet`, `ML-KEM-768`, `Turnstile`, BN254 `gnark` circuits (`ShieldCircuit`, `UnshieldCircuit`, `ShieldedTransferCircuit`, `RollupTxStepCircuit`), `zk audit`/`mpcsetup` & fail-closed default (`[zk] enabled = false`). |
| `internal/vm`                          | Sandboxed Smart Contract Runtime        | Pure-Go `wazero` WebAssembly, compiled module cache, `ExecutionContext` (`ReadOnly` + GasLimit), 8 `env.onxc_*` ABI calls.   |
| `internal/consensus`                   | BFT Engine, Staking & Slashing          | `StepPropose -> Prevote -> Precommit -> Commit`, `LocalSigner` anti-slashing, `10%` equivocation slash, `DelegationManager`. |
| `internal/storage`                     | Persistent Key-Value Storage            | LevelDB `BlockStore` & `StateStore` with atomic write batches (`NewBatch() -> Write()`), `archive`/`pruned` pruning, offline backup/restore/verify/reindex. |
| `internal/p2p`                         | Peer Mesh, DHT & Anti-Spam              | `libp2p` host, mDNS discovery, optional Kademlia XOR DHT (`/oenexa/dht/1.0.0`), 5 gossip topics (`/oenexa/tx`, `block`, `vote`, `syncreq`, `syncres`), WAN NAT/relay & `/24` Sybil gater. |
| `internal/sync`                        | Block Catch-Up & State Snapshots        | `Syncer` polling every `5s` in `64`-block verified batches plus `/oenexa/snapshot/1.0.0` fast-sync with `SetPrunedBelow` integrity markers. |
| `internal/rpc` & `rosetta`             | External APIs & Streaming               | JSON-RPC 2.0 (`39` method names / `26` handlers across `onxc_*` & `eth_*`), `/ws` WebSocket (`newHeads`/`eth_subscribe`), `/api/events` SSE (`128` subscribers max), Rosetta v1.4.14 + air-gapped construction. |
| `internal/rollup`, `oracle`, `upgrade` | L2 Bridge, Valuation & Signed Upgrades  | L2 batch sequencer (`ChallengeBatchWithProof` & `RollupTxStepCircuit`), median `ONXC-*` oracles, `SHA-3-256` (`.sha3sum`) + `ML-DSA-65` (`.sig`) verified binary upgrades + `Scheduler`. |

---

## 3. End-to-End Block Production Pipeline (Every 2 Seconds)

Trace what happens inside the core engine during a single `2`-second block tick:
1. **Mempool Fetch & Ordering:** Elected proposer `validators[(height + round) % N]` pops valid pending transactions via `mempool.PendingForBlock(...)`, ordered strictly by highest `GasPrice` and earliest submission `Timestamp` under the `500M` gas / `10,000` tx block limits.
2. **Pre-Execution Snapshot Guard:** `StateDB` snapshots account state and Turnstile counters in memory *before* executing transaction `#0` so an invalid block candidate can abort atomically without touching disk.
3. **Deterministic Transaction Execution:** Each transaction validates `tx.Nonce == sender.Nonce` and balance sufficiency, deducts `gasUsed * BaseFee` (**permanently burned**), credits `gasUsed * tip` to the validator pool, executes `0x01–0x08` handlers (`OenexaVM` / Staking / fail-closed Shielded checks), and increments `Nonce++`.
4. **Root Computation (`256`-Bit SMT):** Updated account states flush through the Sparse Merkle Trie (`internal/mpt`), computing a deterministic order-independent `32`-byte `StateRoot` verified by every validator.
5. **Byzantine Agreement & Anti-Slashing:** Proposer signs header (`3,309 B` `ML-DSA-65`); peers verify and run `Prevote` $\to$ `Precommit` (`Q = floor(2N/3) + 1`), enforcing single-hash HWM protection and recording `10%` slashing evidence on equivocation.
6. **Three-Phase Fsynced Persistence & Purge:** Commit writes `blocks` + `tx_index` + `receipts` in Batch 1 (fsync), updated `state` + `t:` trie nodes in Batch 2 (fsync), canonical `tip` record in Batch 3 (fsync), and finally purges included transactions from the Mempool.

> **Key Takeaways**
> - Every 2-second block cycle coordinates Mempool prioritization, snapshot-guarded `StateDB`/`OenexaVM` execution, `256`-bit Sparse Merkle Trie commitments, BFT precommit quorum, and three-phase fsynced LevelDB persistence.

## Next Steps

- **Move to Stage 11 (Final Project):** Build your own chain in [**Stage 11: Build Your Own Blockchain**](./08_build_your_own_blockchain.md).
- **Inspect production engineering specs:** Explore [**Runtime Architecture**](../architecture/NODE_RUNTIME_ARCHITECTURE.md), [**API Reference**](../api/README.md), and the exhaustive [**Node Engineering Suite**](../node/README.md).
