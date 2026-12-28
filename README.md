# OENEXA Academy — ONX Chain, ONXC Coin & `oenexa-node` Visual Guide

Welcome to the official **OENEXA Blockchain & ONXC Coin Visual Learning System**.

This repository is written from scratch for **students, first-time blockchain learners, and visual thinkers**. Every single protocol rule ("logic") is taught in four clear layers:
1. **Everyday Analogy** — zero jargon at the start.
2. **Visual Diagram** — see how the pieces connect using diagrams and step-by-step layouts.
3. **Worked Concrete Example** — real numbers, valid flows, and error/attack cases traced step by step.
4. **Interactive Visual Studio** — open [`visual-lab/index.html`](./visual-lab/index.html) offline in any web browser to test hashing, halvings, dynamic fees, Merkle proofs, BFT voting, slashing, the privacy Turnstile, and WASM contracts with your own inputs!

> **Core Names to Remember**
> - **OENEXA** — The parent technology ecosystem.
> - **ONX Chain / ONX Network** — The sovereign, quantum-resistant **Layer-1 Blockchain Network** (`ChainID = 1`) governed by **ONX Protocol** rules and run by `oenexa-node`.
> - **ONXC** — **Open Network for the Next Generation Coin**, the native currency of ONX Chain.
> - **nano-ONXC** — The smallest indivisible unit ($1\text{ ONXC} = 1,000,000,000\text{ nano-ONXC}$).

> **Latest Release (`2026-12-27` — `feat/mainnet-production-readiness`):** Read the [**Mainnet Production-Readiness Upgrade Release Note**](./operations/MAINNET_UPGRADE_RELEASE_NOTE.md), the [**Go & TypeScript SDKs + Exchange Listing Guide**](./api/SDK_AND_EXCHANGE_INTEGRATION.md), and [**Chapter 13: Cross-Chain, Wrapped ONXC & Hardened DeFi Liquidity**](./05-privacy-contracts-and-scaling/04_cross_chain_wrapped_onxc_and_dex.md).

---

## Zero-to-Expert Study & Node Engineering Track

This repository contains **exclusively** blockchain study materials and `oenexa-node` engineering documentation (`70` indexed documents), ordered cleanly from first principles to production validator engineering:

| Level | Audience | Modules & Engineering Suites | Start Here |
|:------|:---------|:-----------------------------|:-----------|
| **1. Beginner (Zero → Core)** | Students & newcomers | Modules 1–3: Blockchain basics, ONXC tokenomics (`99,999,999.969` cap + `5M/3M/2M` genesis), Math deep dive, SHA-3, ML-DSA-65, Transactions & Sparse Merkle Tries | [**Chapter 1**](./01-foundations/01_what_is_blockchain_and_oenexa.md) |
| **2. Protocol & Lab Builder** | Developers & protocol learners | Modules 4–6: BFT `CommitVotes`, Staking/Slashing, Turnstile/Groth16 privacy, `OenexaVM` WASM, P2P/Rollups/Oracles, Cross-Chain `WrappedONXC` & DeFi AMMs, CLI & 42-Method RPC Labs | [**Chapter 8**](./04-consensus-and-validators/01_bft_consensus_and_finality.md) · [**Chapter 13**](./05-privacy-contracts-and-scaling/04_cross_chain_wrapped_onxc_and_dex.md) |
| **3. Advanced → Expert Dev** | Contract, dApp & core devs | Stages 1 & 3–11: Go/WASM stack, `ONXTX01` Go/TS SDKs, UTXO vs Account, EVM/Solidity bridge, Security, BigInt DeFi AMMs, `oenexa-node` internals & Build Your Own Blockchain | [**Stage 1**](./00-developer-roadmap/01_programming_languages_and_oenexa_depth.md) · [**SDK & Exchange Guide**](./api/SDK_AND_EXCHANGE_INTEGRATION.md) |
| **4. Core Engineer & Auditor** | Node maintainers, SREs & auditors | Authoritative `oenexa-node` Runtime Architecture, 20-part Node Volumes (`01`–`08` + ADRs `001`–`009` + Threat Model), 42-Method OpenAPI/Rosetta/CLI, 7 Prometheus Alerts & Release Note | [**Upgrade Note**](./operations/MAINNET_UPGRADE_RELEASE_NOTE.md) · [**Node Suite**](./node/README.md) |

---

## Interactive Visual Learning Studio (Open in Any Browser!)

Launch **[`visual-lab/index.html`](./visual-lab/index.html)** directly in Chrome, Edge, Firefox, or Safari (works 100% offline with real `SHA-3-256` math!):

| Interactive Lab Tab                                                  | What You Can Experiment With Visually                                                                                                                                   | Related Chapters  |
|:---------------------------------------------------------------------|:------------------------------------------------------------------------------------------------------------------------------------------------------------------------|:------------------|
| [**1. Blockchain & Hash Lab**](./visual-lab/index.html#blockchain)   | Edit Block 1 transactions to see chain links break red, inspect 256-bit `SHA-3-256` avalanche bit-flips, and derive `onxc...` addresses live.                           | Ch. 1, Ch. 3      |
| [**2. ONXC Tokenomics Lab**](./visual-lab/index.html#tokenomics)     | Scrub across Block Heights `0` to `8,000,000+`, watch the supply curve approach the `100,000,000 ONXC` hard cap, convert `nano-ONXC`, and calculate staking APY.        | Ch. 2             |
| [**3. Mempool & Gas Lab**](./visual-lab/index.html#fees)             | Drag block fullness (`0%` to `100%`) to watch EIP-1559 `BaseFee` surge/cool, pack priority-queue transactions, and see burned vs. validator tip fees.                   | Ch. 5, Ch. 6      |
| [**4. Merkle Trie Proof Lab**](./visual-lab/index.html#trie)         | Change Alice/Bob/Carol/Dave balances, highlight exact Merkle sibling proof paths, prove empty accounts via `zeroHash`, and verify order independence.                   | Ch. 7             |
| [**5. BFT & Slashing Lab**](./visual-lab/index.html#bft)             | Toggle validators (`Honest`, `Offline`, `Double-Sign`), step through `Propose -> Prevote -> Precommit -> Commit`, watch `10%` slashing fire, and split staking rewards. | Ch. 8, Ch. 9      |
| [**6. Privacy Turnstile & VM Lab**](./visual-lab/index.html#privacy) | Shield and unshield ONXC notes, trigger a live double-spend nullifier rejection, inspect `Transparent + Shielded == TotalSupply`, and trace OenexaVM gas rollbacks.     | Ch. 10, Ch. 11    |
| [**7. Dev Path & DeFi AMM Lab**](./visual-lab/index.html#devlab)     | Swap ONXC inside a live `x * y = k` DeFi pool, compare UTXO bills vs. OENEXA accounts, and simulate a Reentrancy attack vs. Checks-Effects-Interactions defense.        | Developer Mastery |

---

## Complete 11-Stage Blockchain Developer Learning Path

Follow this end-to-end engineering progression to go from programming fundamentals all the way to building your own post-quantum Layer-1 blockchain:

```mermaid
flowchart LR
    P1["1. Languages\n(Go & WASM)"] --> P2["2. Cryptography\n(SHA-3 & ML-DSA-65)"]
    P2 --> P3["3. Bitcoin Basics\n(UTXO & PoW)"]
    P3 --> P4["4. Ethereum\n(World Computer)"]
    P4 --> P5["5. Solidity\n(Contract Logic)"]
    P5 --> P6["6. Smart Contracts\n(OenexaVM WASM)"]
    P6 --> P7["7. Web3 Projects\n(RPC & dApps)"]
    P7 --> P8["8. Security\n(Attacks & Fixes)"]
    P8 --> P9["9. DeFi\n(AMMs & Oracles)"]
    P9 --> P10["10. Blockchain Core\n(oenexa-node)"]
    P10 --> P11["11. Build Your Own\nMini Blockchain"]
```

| Stage | Guide | Core Focus |
|:------|:------|:-----------|
| **1** | [**Stage 1: Programming Languages In-Depth & How OENEXA Uses Go + WASM**](./00-developer-roadmap/01_programming_languages_and_oenexa_depth.md) | Go, WebAssembly, Rust, JS/TS, Solidity, and `oenexa-node` stack |
| **2** | [**Chapter 3: Cryptographic Hashing (SHA-3-256 Keccak Sponge) & Addresses**](./02-cryptography/01_hashing_and_addresses.md), [**Chapter 4: Post-Quantum Signatures (ML-DSA-65) — Full Internal Mechanics**](./02-cryptography/02_post_quantum_signatures_mldsa65.md) & [**Chapter 4B: ML-KEM-768, Encrypted Keystores (Argon2id + AES-256-GCM) & Whole-System Crypto Map**](./02-cryptography/03_whole_system_crypto_kem_and_keystore.md) | `SHA-3-256` Sponge, `ML-DSA-65`, `ML-KEM-768`, `Argon2id` + `AES-256-GCM` |
| **3** | [**Stage 3: Bitcoin Basics & UTXO vs. Account Models**](./07-developer-mastery/01_bitcoin_basics_and_utxo_vs_accounts.md) | UTXO bills vs. accounts, PoW vs. BFT |
| **4** | [**Stage 4: Ethereum, the EVM World Computer & Web3 Compatibility**](./07-developer-mastery/02_ethereum_evm_and_web3_concepts.md) | Accounts, World State, EIP-1559 & Web3 compatibility |
| **5** | [**Stage 5: Solidity Smart Contracts & How They Map to OenexaVM**](./07-developer-mastery/03_solidity_basics_and_wasm_bridge.md) | State, modifiers, events & mapping to `OenexaVM` |
| **6** | [**Chapter 11: Smart Contracts & The OenexaVM WebAssembly Runtime**](./05-privacy-contracts-and-scaling/02_smart_contracts_wasm_vm.md) | `OenexaVM` WASM runtime & M-of-N multisig |
| **7** | [**Stage 7: Web3 Projects — End-to-End dApp & Integration Blueprint**](./07-developer-mastery/04_web3_projects_and_dapp_architecture.md) | Full-stack dApp, treasury & Rosetta architecture |
| **8** | [**Stage 8: Blockchain & Smart Contract Security (Attacks & Defenses)**](./07-developer-mastery/05_blockchain_and_contract_security.md) | Reentrancy, overflow, replay, double-sign & nullifiers |
| **9** | [**Stage 9: DeFi Primitives (AMMs, Lending, Oracles & Staking)**](./07-developer-mastery/06_defi_primitives_amm_oracles_staking.md) | `x*y=k` AMMs, lending LTV, median oracles & staking yield |
| **10** | [**Stage 10: Blockchain Core — Deep Inside oenexa-node Internals**](./07-developer-mastery/07_blockchain_core_oenexa_internals.md) | Inside `oenexa-node` architecture & block pipeline |
| **11** | [**Stage 11: Build Your Own Blockchain (Complete Hands-On Go Project)**](./07-developer-mastery/08_build_your_own_blockchain.md) | Complete runnable Go blockchain project |

---

## Step-by-Step Learning Curriculum

### Module 1: Foundations — How Blockchain & ONXC Money Work
1. [**Chapter 1: How a Blockchain Works — Deep End-to-End Architecture & ONX Protocol**](./01-foundations/01_what_is_blockchain_and_oenexa.md)  
   *Shared notebooks vs. banks, block headers, cryptographic hash linking (with a real tamper example), L1 vs. L2, and OENEXA's node architecture.*
2. [**Chapter 2: What Is ONXC Coin & Tokenomics?**](./01-foundations/02_what_is_onxc_coin_and_tokenomics.md)  
   *Why `nano-ONXC` integers prevent rounding bugs, genesis allocations (`5M + 3M + 2M`), bit-shift halvings every 1M blocks, geometric-series `100M` cap proof, fee burns, and staking APY math.*

### Module 2: Cryptography — How Security & Wallets Work Without Banks
- [**Mathematical Foundations of Blockchains & Post-Quantum Cryptography (Deep Guide)**](./02-cryptography/00_mathematical_foundations_deep_dive.md)  
  *Step-by-step proofs for Modular Polynomial Rings ($R_q$), `ML-DSA-65` (`M-LWE`/`M-SIS` + Rejection Sampling + Verifier Cancellation), `NTT` `~77 µs` speedup, `ML-KEM-768` noise cancellation, Shor QFT vs Grover $\sqrt{N}$, Keccak $\chi$ non-linearity, $\text{GF}(2^{128})$ GHASH, EIP-1559, BFT overlap, AMM slippage, and SMT proofs.*
3. [**Chapter 3: Cryptographic Hashing (SHA-3-256 Keccak Sponge) & Addresses**](./02-cryptography/01_hashing_and_addresses.md)  
   *Bitwise logic, Keccak-f[1600] Sponge (`Rate`, `Capacity`, `0x06...0x80` padding, `Theta/Rho/Pi/Chi/Iota`), why `Chi` stops reversal, `53.1%` avalanche bit-flips, and `HexToAddress` normalization.*
4. [**Chapter 4: Post-Quantum Signatures (ML-DSA-65) — Full Internal Mechanics**](./02-cryptography/02_post_quantum_signatures_mldsa65.md)  
   *How classical discrete logs work, how Shor's quantum algorithm breaks ECC/RSA, lattice `M-LWE`/`M-SIS` intuition, and a complete pencil-and-paper `KeyGen -> Rejection Sign -> Verify` trace.*
- [**Chapter 4B: ML-KEM-768, Encrypted Keystores (Argon2id + AES-256-GCM) & Whole-System Crypto Map**](./02-cryptography/03_whole_system_crypto_kem_and_keystore.md)  
  *How `ML-KEM-768` seals private notes, how `Argon2id` (`64 MiB`) + `AES-256-GCM` (`CTR` + `GHASH`) lock `keystore.json`, and how all 5 crypto engines interlock across `oenexa-node`.*

### Module 3: Transactions, Fees & Network State
5. [**Chapter 5: How Transactions Work Step-by-Step**](./03-transactions-and-state/01_how_transactions_work.md)  
   *All 8 native `TxType` operations (`0x01`–`0x08`) each with a concrete scenario, Nonce replay protection examples, `SigningPayload()` byte layout, and tracing a `250 ONXC` payment end to end.*
6. [**Chapter 6: The Mempool (Waiting Room) & Dynamic Fees (EIP-1559)**](./03-transactions-and-state/02_mempool_and_dynamic_fees.md)  
   *Admission checks, priority max-heap tie-breaking & sender flood caps, dynamic `NextBaseFee` busy/target/quiet numeric cases, `$0.00000021` transfers, and 3 `onxc_feeEstimate` tiers.*
7. [**Chapter 7: Global Account State & The Sparse Merkle Trie**](./03-transactions-and-state/03_state_and_sparse_merkle_trie.md)  
   *Block Store vs. State Store in LevelDB, Merkle proof walkthrough, `256`-bit binary routing, `zeroHash` compression, order-independent `StateRoot`, and non-membership proofs.*

### Module 4: Consensus, Validators & Staking
8. [**Chapter 8: BFT Consensus & Instant Finality**](./04-consensus-and-validators/01_bft_consensus_and_finality.md)  
   *Byzantine Generals worked quorum tables (`N=4, 7, 10`), round-robin proposers, `Propose -> Prevote -> Precommit -> Commit` state machine, timeout recovery, and concrete `N=4` no-fork overlap proof.*
9. [**Chapter 9: Staking, Delegation & Slashing**](./04-consensus-and-validators/02_staking_delegation_and_slashing.md)  
   *Minimum `0.001 ONXC` delegation, commission & pro-rata payout worked example, unbonding delay timeline, stake conservation, and `10%` equivocation slashing across validator + delegators.*

### Module 5: Privacy, Smart Contracts, P2P & Scaling
10. [**Chapter 10: The Dual-Pool Privacy Engine (Shielded Pool & Turnstile)**](./05-privacy-contracts-and-scaling/01_shielded_privacy_pool.md)  
    *Public vs. private balances, `ML-KEM-768` encrypted notes, `NullifierSet` double-spend blocking, Viewing Keys, Turnstile `Transparent + Shielded == TotalSupply`, and `internal/zk` BN254 Groth16 circuits (`zk audit` / `zk mpc` fail-closed ceremony gate).*
11. [**Chapter 11: Smart Contracts & The OenexaVM WebAssembly Runtime**](./05-privacy-contracts-and-scaling/02_smart_contracts_wasm_vm.md)  
    *Vending machine model, `wazero` sandboxing, all 8 `env.onxc_*` host functions with a worked counter contract, out-of-gas atomic rollback, read-only `onxc_call`, and M-of-N `ML-DSA-65` multisig walkthrough.*
12. [**Chapter 12: P2P Networking, Block Sync, Layer-2 Rollups, Oracles & Self-Upgrades**](./05-privacy-contracts-and-scaling/03_p2p_sync_rollups_oracles_and_upgrades.md)  
    *5 `libp2p` gossip topics, optional Kademlia DHT, `64`-block catch-up & snapshot fast-sync (`/oenexa/snapshot/1.0.0`), L2 rollup fraud proofs (`ChallengeBatchWithProof`) & `RollupTxStepCircuit`, median oracle outlier filtering (`ONXC-USD`), and `SHA-3-256` + `ML-DSA-65` `.sig` upgrades.*
13. [**Chapter 13: Cross-Chain Interoperability, Wrapped ONXC (`wONXC`) & Hardened DeFi Liquidity**](./05-privacy-contracts-and-scaling/04_cross_chain_wrapped_onxc_and_dex.md)  
    *Bridge trust models (Phase 1 Threshold ECDSA/Multi-Sig vs Phase 2 ZK Light Client), native L1 escrow vs `OenexaVM`, `WrappedONXC.sol` `9 ↔ 18` decimal `10^9` scaling & dust-rejecting burns, hardened `OenexaLiquidityPool.sol`, and `BigInt` AMM invariants.*

### Module 6: Hands-On Student Labs & Reference
13. [**Lab 1: Running Your First OENEXA Node & Using the CLI**](./06-hands-on-guides/01_run_a_node_and_cli_tutorial.md)
14. [**Lab 2: Querying JSON-RPC (onxc_*) & Exchange Rosetta API**](./06-hands-on-guides/02_rpc_and_rosetta_api_guide.md)
15. [**A-to-Z Blockchain & ONXC Student Glossary**](./docs/GLOSSARY.md)

---

## Node Implementation Reference

The following documents describe the current `oenexa-node` implementation rather than the beginner curriculum:

- **[Mainnet Production-Readiness Upgrade Release Note (2026-12-27)](./operations/MAINNET_UPGRADE_RELEASE_NOTE.md)** — unified cross-repo release summary (`oenexa-node`, `oenexa-explorer`, `oenexa-contracts`, `oenexa-liquidity`, `oenexa-infra`) and release gates
- **[Exhaustive node documentation suite](./node/README.md)** — 20-part, code-backed reference (`01`–`08` + `ADR-001`–`ADR-009`); start with the [coverage map](./node/DOCUMENTATION_COVERAGE.md)
- [Node runtime architecture](./architecture/NODE_RUNTIME_ARCHITECTURE.md) — lifecycle, BFT `CommitVotes`, state/storage, P2P, APIs, SDKs, and upgrades
- [API & SDK reference](./api/README.md) — [JSON-RPC (42 methods)](./api/JSON_RPC_REFERENCE.md), [Rosetta 1.4.14](./api/ROSETTA_REFERENCE.md), [Go/TS SDKs & Exchange Guide](./api/SDK_AND_EXCHANGE_INTEGRATION.md), [CLI](./api/CLI_REFERENCE.md), [OpenAPI 3.1](./api/v1/openapi.json)
- [Operations guide](./operations/README.md) — `config validate`, startup, streaming DR backups, upgrades, and 7 Prometheus alerts
- [Test strategy](./tests/README.md) — unit, integration, e2e/BDD, race, and fuzz commands
- [RB-001 service degradation](./runbooks/RB-001-service-degradation.md) — incident triage

---

## Big-Picture Visual Map of `oenexa-node`

```mermaid
flowchart TB
    User["Student / Wallet / App"] -->|"CLI or JSON-RPC (onxc_*)"| RPC["RPC & Rosetta API Layer"]
    RPC --> Mempool["Mempool (Priority Max-Heap)"]
    Mempool -->|"Top GasPrice Txs"| Consensus["BFT Consensus Engine (2s Blocks)"]
    P2P["libp2p Gossip & Syncer"] <-->|"Blocks, Txs, Votes"| Consensus
    Consensus -->|"Execute Block"| State["State Machine + OenexaVM (WASM)"]
    State --> Transparent["Transparent Pool (256-bit Sparse Merkle Trie)"]
    State --> Shielded["Shielded Pool (Notes + NullifierSet)"]
    Transparent <-->|"Turnstile Supply Check"| Shielded
    State -->|"Atomic Batch Write"| Storage["LevelDB Disk Storage"]
    Oracle["Median Price Oracles"] --> State
    Rollup["L2 Rollup Sequencer"] -->|"Batch + Proof"| Consensus
```

> **Key Takeaways**
> - Start with **Module 1 (Chapter 1)** for a visual first-principles tour, or jump to **API Reference / Node Suite** if you already build on Go nodes or RPC endpoints.
> - Pair reading with the offline **Visual Learning Studio (`visual-lab/index.html`)** to manipulate real hashes, halvings, EIP-1559 fees, Merkle proofs, BFT quorums, and AMMs.

## Next Steps

- **New to blockchain & ONXC?** Begin with [**Chapter 1: How a Blockchain Works — Deep End-to-End Architecture & ONX Protocol**](./01-foundations/01_what_is_blockchain_and_oenexa.md).
- **Deploying or integrating right away?** Explore [**node/README.md**](./node/README.md) or [**api/README.md**](./api/README.md).
