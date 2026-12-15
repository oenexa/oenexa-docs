# Chapter 1: How a Blockchain Works — Deep End-to-End Architecture & ONX Protocol

> **Learning Objectives**
> By the end of this chapter, you will master how a sovereign Layer-1 blockchain operates from cryptographic first principles to disk persistence:
> - Understand the **5 Core Invariants** that solve trust, double-spending, and distributed agreement without any central server.
> - Trace all **8 Sequential Protocol Steps** that transform a signed user intent into an irreversible block in `2.0 seconds`.
> - Walk through the exact cryptographic data structures (**Hash Chaining**, **Merkle Trees**, **Sparse Merkle Tries**, **`ML-DSA-65`**, and **EIP-1559 Gas**) with real numbers.
> - Understand why **Byzantine Fault Tolerant (`BFT`) quorum intersection** makes forks and silent history edits mathematically impossible on ONX Chain.
>
> **Try It Visually:** Launch [**Visual Lab Tab 1 — Blockchain & Hash Simulator**](../visual-lab/index.html#blockchain) while reading to test block tampering and 256-bit avalanche bit-flips live!

---

## 1. First Principles: Why Blockchains Exist (The Shared State Problem)

Traditional digital ledgers (banks, payment apps, cloud databases) rely on a **Single Source of Authority**: one private database owned by one organization. That creates three structural weaknesses:

| Property | Traditional Centralized Database | Sovereign Layer-1 Blockchain (`ONX Chain`) |
|:---|:---|:---|
| **Who Holds Truth?** | One company server (`CRUD` mutate/delete at will) | Every participating full node holds an independently verified identical copy |
| **Authorization Model** | Username/password + admin override | Asymmetric post-quantum signature (`ML-DSA-65`) — **math replaces permission** |
| **History Mutability** | Rows can be updated silently without trace | Append-only cryptographic hash chain (`PrevHash`); editing Block `k` invalidates Blocks `k+1..tip` |
| **Failure / Outage Risk** | Single datacenter outage stops access | Replicated P2P mesh (`libp2p`); continues operating as long as quorum (`> 2/3`) lives |
| **Auditability** | Trust periodic private audits | Anyone can independently replay Genesis Block `0` $\to$ Tip to verify every coin |

A blockchain is therefore best defined as a **replicated, deterministic, Byzantine-fault-tolerant state machine** protected by cryptography:

$$\text{State}_{n} = \Upsilon(\text{State}_{n-1}, \text{Block}_{n})$$

Given identical starting balances ($\text{State}_{n-1}$) and an identical ordered block ($\text{Block}_{n}$), **every node on Earth computes the exact same resulting state hash (`StateRoot`) down to the last bit**.

---

## 2. The 5 Cryptographic & Consensus Pillars of Every Blockchain

```mermaid
flowchart LR
    P1["1. Identity & Auth\nSHA-3-256 + ML-DSA-65"] --> P2["2. Transaction Ordering\nNonce + Priority Mempool"]
    P2 --> P3["3. Block & Merkle Proofs\nPrevHash + TxRoot + StateRoot"]
    P3 --> P4["4. BFT Consensus Loop\nPropose -> Prevote -> Precommit"]
    P4 --> P5["5. Atomic Disk Commit\nFsynced LevelDB + Tip"]
```

### Pillar A: Collision-Resistant Hashing (`SHA-3-256`)
A cryptographic hash maps any arbitrary-length payload into a fixed **`32`-byte (`256`-bit)** digital fingerprint ($2^{256}$ possibilities — roughly the number of atoms in the observable universe squared):
- **Preimage Resistance:** Given output $H(x)$, recovering $x$ requires brute-forcing $2^{256}$ inputs classically ($2^{128}$ under Grover's quantum algorithm — infeasible).
- **Avalanche Effect:** Flipping **1 bit** (changing `250` to `251`) scrambles roughly **50% (`~128/256`)** of all output bits unpredictably.

### Pillar B: Post-Quantum Signatures (`ML-DSA-65`)
Rather than trusting an IP address or bank login, every account is anchored in lattice mathematics (FIPS 204 **`ML-DSA-65`**):
- Private keys (`4,032 B`, sealed on disk under `Argon2id` + `AES-256-GCM`) never leave the signer.
- Public keys (`1,952 B`) verify signatures in **~77 microseconds** and hash via `SHA-3-256` to form deterministic **`32`-byte addresses (`onxc...`)**.

### Pillar C: Sequential Nonces & Exact Integer Accounting
- **`Nonce` (`0, 1, 2...`):** Forces every sender's transactions to run strictly once in order, preventing anyone from re-broadcasting an intercepted transfer twice (**Replay Protection**).
- **`nano-ONXC` Integers ($1\text{ ONXC} = 10^9\text{ nano-ONXC}$):** Eliminates CPU floating-point rounding discrepancies (`0.1 + 0.2 != 0.3` in IEEE-754) so consensus never splits.

### Pillar D: Authenticated Block Linking (`PrevHash`, `TxRoot`, `StateRoot`)
Every block header binds **both backward history and current world state**:

| Block Section | Field | Size / Constraint | Cryptographic & Consensus Role |
| :--- | :--- | :--- | :--- |
| **Header** | `Height` | `uint64` (`0 = Genesis`) | Sequential ledger height enforced by BFT & Syncer |
| **Header** | `PrevHash` | `32 B` (`SHA-3-256`) | Links irreversibly to `Block (Height - 1).Hash` |
| **Header** | `Timestamp` | `int64` (nanoseconds) | Monotonically ordered; bounded by `MaxFutureBlockDrift = 15s` |
| **Header** | `TxRoot` | `32 B` Merkle root | Commits every transaction hash in the Block Body |
| **Header** | `StateRoot` | `32 B` `256`-bit SMT root | Commits every account balance, nonce, storage slot & shielded root |
| **Header** | `BaseFee` | `uint64` (`>= 1` nano-ONXC/gas) | Dynamic EIP-1559 burned fee per unit of gas |
| **Header** | `GasUsed` | `uint64` (`<= 500,000,000`) | Total compute gas consumed across executed block transactions |
| **Header** | `ValidatorAddr` | `32 B` address | Deterministically selected round proposer address |
| **Header** | `Signature` | `3,309 B` `ML-DSA-65` | Proposer's post-quantum signature authenticating the block header |
| **Body** | `Txs` | `<= 10,000` txs/block | Ordered verified transactions (`TxTransfer`, `TxCall`, `TxStake`, `TxShield`, ...) |

### Pillar E: Byzantine Fault Tolerant Finality (`Q = floor(2N/3) + 1`)
Blockchains must reach single agreed ordering even when nodes crash or malicious validators lie (**Byzantine Generals Problem**):
- With $N$ total voting weight, supermajority quorum is $Q = \lfloor 2N/3 \rfloor + 1$, safely tolerating up to $f = \lfloor (N-1)/3 \rfloor$ malicious or offline nodes.
- **No-Fork Proof (`N = 4, f = 1, Q = 3`):** Any two quorums $S_1, S_2$ of size `3` share at least $|S_1 \cap S_2| \ge 3 + 3 - 4 = 2$ validators. Since at most `1` validator is malicious, at least **1 honest validator** sits in both sets — and honest signers enforce persistent anti-slashing High-Water Marks (`LocalSigner`) refusing to sign two differing blocks at `(height, round)`!

---

## 3. Complete Step-by-Step Lifecycle: From User Click to Finality (`~2s`)

Follow every step a transaction takes across the distributed ONX Network:

```mermaid
flowchart LR
    S1["1. Build & Sign\n(ML-DSA-65)"] --> S2["2. Admit & Gossip\n(RPC / libp2p)"]
    S2 --> S3["3. Priority Mempool\n(GasPrice Max-Heap)"]
    S3 --> S4["4. Proposer Execute\n(StateDB + WASM)"]
    S4 --> S5["5. BFT Agreement\n(Prevote + Precommit)"]
    S5 --> S6["6. Fsynced Commit\n(LevelDB + Purge)"]
```

1. **Step 1 — Intent Construction & Offline Signing:** The user's wallet fetches its current `Nonce` (`onxc_getTransactionCount`) and current dynamic fee (`onxc_feeEstimate`), constructs canonical deterministic bytes via `SigningPayload()`, and produces a `3,309`-byte `ML-DSA-65` signature using the decrypted local key (`keystore.json`).
2. **Step 2 — Edge Admission & P2P Gossip:** The wallet submits serialized bytes (`gob`) to a node over `JSON-RPC 2.0` (`onxc_sendRawTransaction`) or `Rosetta` (`/construction/submit`). The node checks protocol version, verifies `ChainID == 1`, authenticates the signature against `SHA-3-256(PublicKey) == From`, and broadcasts it over `libp2p` GossipSub (`/oenexa/tx/1.0.0`).
3. **Step 3 — Mempool Queuing & Anti-Spam:** Receiving nodes verify sender `Nonce >= currentNonce` and `Balance >= Amount + GasLimit * GasPrice`, admitting the tx into an in-memory priority max-heap (`DefaultMaxSize = 100,000`, `MaxSenderQueueLen = 10,000`) ordered by highest `GasPrice` first and earliest `Timestamp` on ties.
4. **Step 4 — Round-Robin Block Proposal (`StepPropose`):** Every `2` seconds, proposer `(height + round) % N` selects highest-paying transactions up to `500,000,000` block gas / `10,000` txs, snapshots `StateDB` in memory, executes transfers/WASM contracts sequentially, deducts and **burns `GasUsed * BaseFee`**, awards `PriorityTip` + halving `BlockReward`, hashes transactions into `TxRoot` and accounts into the `256`-bit Sparse Merkle Trie (`StateRoot`), signs the header, and gossips the block (`/oenexa/block/1.0.0`).
5. **Step 5 — Independent Deterministic Re-Execution (`StepPrevote`):** Every peer validator independently verifies `PrevHash == tipHash`, block signature, gas limits, and **re-executes every transaction locally** against its own `StateDB`. Only if its own computed `StateRoot` matches byte-for-byte does it broadcast a signed `Prevote` (`/oenexa/vote/1.0.0`).
6. **Step 6 — Quorum Commitment & Anti-Slashing (`StepPrecommit`):** Upon observing `>= Q` matching `Prevotes`, validators persist their `(height, round)` high-water mark lock and broadcast `Precommit`. If a malicious validator double-signs two competing hashes at the same `(height, round)`, cryptographic equivocation evidence strips **`10%` of its stake**.
7. **Step 7 — Fsynced Persistence & Instant Finality (`StepCommit`):** Once `>= Q` matching `Precommits` arrive, nodes flush blocks + receipts + tx indexes in Batch 1 (`fsync`), updated accounts + trie nodes in Batch 2 (`fsync`), advance the `tip` pointer cleanly, and purge mined txs from Mempool. Finality is immediate and permanent (`0` reorgs ever).
8. **Step 8 — Catch-Up Sync & Elastic Fee Feedback:** Newly joined or rebooted nodes automatically verify cryptographic headers and catch up missing history in `64`-block batches via `libp2p` (`Syncer` polling every `5s`), while `NextBaseFee` adjusts by up to `±12.5%` relative to `250M` target gas for the next height.

---

## 4. Tamper Detection Example: Why Editing History Fails Immediately

Suppose Block `0`, Block `1`, and Block `2` hold these genuine `SHA-3-256` fingerprints:

| Block | Stored `PrevHash` | Block Data | Computed `SHA-3-256` Hash | Chain Status |
|:---|:---|:---|:---|:---|
| **Block 0** | `0000...0000` | `Genesis (10M ONXC)` | `43fdef2f90a2813b...` | Valid |
| **Block 1** | `43fdef2f90a2813b...` | `Alice->Bob:250` | `187244180b90c4a6...` | Valid |
| **Block 2** | `187244180b90c4a6...` | `Carol stakes 1000` | `a3f0384123db24c6...` | Valid |

If an attacker alters Block `1`'s amount from `250` to `999`:
1. **Hash Avalanche Triggers:** Recomputing Block `1`'s header produces **`8227a61e167ec44a...`** (~50% bits flipped).
2. **Broken Backlink Breaks Tip Proof:** Block `2`'s header still cryptographically commits to `PrevHash = 187244180b90c4a6...`. Because **`8227a61e... != 18724418...`**, **every block from Height `2` onward breaks immediately**, and every honest peer holds immutable finalized history + signed BFT Precommits!

```mermaid
flowchart LR
    T1["Tampered Block 1\nData edited: 250 -> 999\nNew Hash: 8227a61e..."] -.->|"MISMATCH! 8227 != 1872"| T2["Block 2 BREAKS!\nExpected PrevHash: 18724418...\nStatus: REJECTED"]
```

---

## 5. Layer-1 (`ONX Chain`) vs. Legacy Classical Blockchains & Layer-2 Rollups

- **Layer-1 (`ONX Chain` / `oenexa-node`):** Sovereign base settlement chain managing native `ONXC` tokenomics, `2s` BFT validators, post-quantum cryptography (`ML-DSA-65` + `ML-KEM-768`), `256`-bit Sparse Merkle Trie state, `OenexaVM` WASM contracts, and embedded LevelDB persistence (`internal/node`).
- **Layer-2 (`internal/rollup`):** Off-chain high-frequency execution sequencers that batch thousands of transactions into compressed state roots (`PreRoot -> PostRoot`) and periodically anchor validity/settlement commitments onto Layer-1 security.

| Capability | Legacy Classical Layer-1s | ONX Chain (`oenexa-node`) |
|:---|:---|:---|
| **Quantum Resistance** | Vulnerable ECDSA / Ed25519 (`secp256k1`) | Built-in Day 1 (**`ML-DSA-65`** + **`ML-KEM-768`** + **`SHA-3-256`**) |
| **Block Time & Finality** | `12s–600s` + probabilistic confirmation wait | **`~2s`** deterministic BFT 1-block finality (**0 reorgs**) |
| **Transfer Fee Mechanics** | Variable high congestion spikes (`$0.01–$5+`) | Deterministic `21` gas × burned `BaseFee` (`210 nano-ONXC` baseline) |
| **Privacy Engine** | Public plaintext balances only | Dual-Pool **Shielded Notes + NullifierSet + Turnstile Guard** |
| **Supply Schedule** | Unbounded or inflation-tail | Strict **`100,000,000 ONXC`** mathematical hard cap (1M-block halvings) |

> **Key Takeaways**
> - A Layer-1 blockchain is a replicated, deterministic state machine ($\text{State}_n = \Upsilon(\text{State}_{n-1}, \text{Block}_n)$) where every full node reaches identical state roots.
> - **ONX Chain** (`oenexa-node`) enforces post-quantum `ML-DSA-65` authentication, EIP-1559 burned base fees, and `> 2/3` BFT single-block finality (`~2s` blocks, zero reorgs).

## Next Steps

- **Explore native coin economics:** Continue to [**Chapter 2: What Is ONXC Coin & Tokenomics?**](./02_what_is_onxc_coin_and_tokenomics.md).
- **Test hash linking visually:** Launch [**Visual Lab — Blockchain & Hash Simulator**](../visual-lab/index.html#blockchain).
