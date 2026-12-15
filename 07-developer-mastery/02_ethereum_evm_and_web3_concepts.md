# Stage 4: Ethereum, the EVM World Computer & Web3 Compatibility

> **Where You Are in the Blockchain Developer Path**
> Programming Languages $\to$ Cryptography $\to$ Bitcoin Basics $\to$ **`[4. Ethereum]`** $\to$ Solidity $\to$ Smart Contracts $\to$ Web3 Projects $\to$ Security $\to$ DeFi $\to$ Blockchain Core $\to$ Build Your Own Blockchain

---

## 1. Everyday Analogy: From Shared Calculator to Shared World Computer

Bitcoin proved a decentralized network can track *money* safely. **Ethereum** asked the next big question in 2015:
*"What if every node runs the same **shared virtual computer** so developers can deploy any unstoppable program — tokens, voting systems, decentralized exchanges, or vaults — right onto the ledger?"*

---

## 2. Core Concepts Every Ethereum & OENEXA Developer Must Know

### Concept A: Two Types of Accounts
In Ethereum and Account-based Layer-1s like OENEXA (`Account` in `internal/state/statedb.go`), every `Address` behaves as either:
1. **Externally Owned Account (EOA)**: Controlled by a human/bot with a private key (`CodeHash` is empty). Sends transfers and initiates calls.
2. **Contract Account**: Controlled strictly by its immutable stored bytecode (`CodeHash` points to deployed contract code, `StorageRoot` commits its persistent storage slots). Executes automatically whenever called by a transaction!

### Concept B: The World State Transition Function
At every block, the chain behaves like one deterministic math function:
$$\text{State}_{n+1} = \Upsilon(\text{State}_n, \text{Block}_{n+1})$$
- **`Nonce`**: Stops replay attacks (`0, 1, 2...`).
- **`Balance`**: Held in smallest integer unit (`wei` = $10^{-18}$ on Ethereum; **`nano-ONXC` = $10^{-9}$** on OENEXA).
- **`Gas` & EIP-1559 Fees**: Prevents infinite loops (`GasLimit`, burned `BaseFee` targeting `50%` block utilization, plus `PriorityTip` — which OENEXA directly implements in `internal/core/fee.go`!).

### Concept C: EVM Stack Architecture vs. `OenexaVM` WebAssembly
```mermaid
flowchart LR
    Eth["Ethereum (EVM)\n256-bit Stack Bytecode\nSolidity -> EVM Opcodes"] --> RPC1["Standard JSON-RPC\neth_chainId, eth_getBalance,\neth_sendRawTransaction, eth_call"]
    Oen["OENEXA (OenexaVM)\nPure-Go wazero WASM\nRust / TinyGo / WAT -> .wasm"] --> RPC2["Dual RPC Support\nNative onxc_* + Compatible eth_*\nSame wallet tooling works!"]
```

---

## 3. How OENEXA Bridges Web3 & Ethereum Developer Workflows (`internal/rpc/api.go`)

Notice how thoughtful OENEXA's RPC layer is for Web3 engineers:
If you already know Ethereum JSON-RPC (`eth_getBalance`, `eth_getTransactionCount`, `eth_sendRawTransaction`, `eth_call`, `eth_getTransactionReceipt`, `eth_gasPrice`, `eth_blockNumber`, `eth_chainId`), **`oenexa-node` supports BOTH**:
1. **Native sovereign `onxc_*` methods** (`onxc_chainInfo`, `onxc_getTokenomics`, `onxc_getTurnstileStatus`, `onxc_getShieldedBalance`).
2. **Web3-compatible `eth_*` / `net_*` / `web3_*` aliases** (even normalizing 20-byte `0x...` addresses right-aligned inside `HexToAddress`!).

### Worked Example: Same Concept Across Ethereum Tools & OENEXA
- **Query balance:** `eth_getBalance(["0x1122...3344"])` OR `onxc_getBalance(["onxca1b2..."])`
- **Dry-run contract view:** `eth_call` OR `onxc_call` (runs `ExecutionContext{ReadOnly: true}`!)
- **Dynamic fee check:** `eth_gasPrice` OR `onxc_gasPrice` / `onxc_feeEstimate`

---

## 4. Key Improvements OENEXA Adds Beyond Classical Ethereum

| Area | Legacy EVM Chain | OENEXA Design |
| :--- | :--- | :--- |
| **Quantum Resistance** | `secp256k1` ECDSA (vulnerable to Shor's algorithm) | Post-quantum **`ML-DSA-65`** signatures + **`ML-KEM-768`** encryption |
| **Hash & Trie** | `Keccak-256` / MPT hex nibbles | FIPS 202 **`SHA-3-256`** / Fixed `256`-bit binary **Sparse Merkle Trie** |
| **Native Privacy** | All EOA balances public | Dual-Pool **Shielded Notes + Nullifiers + Turnstile** |
| **VM Portability** | Custom EVM opcodes | Standard **WebAssembly (`wazero`)** |
## 5. Step-by-Step Web3 Transaction Lifecycle on ONX Chain

Follow every step a Web3 wallet or dApp backend triggers from key lookup to 2-second finality:

1. **Address Resolution (`HexToAddress` Normalization):** A `32`-byte native `onxc...` address maps identically to `0x` + 64 hex chars; if a legacy Web3 library passes a `20`-byte Ethereum-style address (`0x1122...3344`), `internal/crypto` automatically zero-pads and right-aligns it into bytes `addr[12:32]` of the `32`-byte SMT address slot.
2. **Nonce & BaseFee Discovery (`eth_getTransactionCount` + `onxc_feeEstimate`):** Read the sender's strict sequential `nonce` and current dynamic `BaseFee` (`>= 1 nano-ONXC/gas`, adjusted ±`12.5%` toward `250M` target block gas).
3. **Post-Quantum Transaction Signing (`ML-DSA-65`):** Instead of classical `secp256k1` `(r, s, v)`, transactions sign canonical `SigningPayload()` using NIST FIPS 204 `ML-DSA-65` (`3,309`-byte quantum-safe signature).
4. **Submission & Deterministic State Transition:** `onxc_sendRawTransaction` / `eth_sendRawTransaction` queues the signed transaction into the priority max-heap mempool (`GasPrice` desc, `Timestamp` asc). During block assembly, `StateDB` validates nonce/balance, burns `BaseFee * GasUsed`, credits `PriorityTip` to the proposer, and commits updated accounts into the `256`-bit Sparse Merkle Trie.
5. **Instant Receipt Verification (`onxc_getTransactionReceipt`):** Wait 1 block (~`2` seconds) and check `status`, `gasUsed`, and `blockNumber` — unlike `12s` slots + epoch delay, BFT Precommits finalize permanently in one block with zero reorganizations.

> **Key Takeaways**
> - ONX Chain supports EVM-familiar RPC aliases (`eth_blockNumber`, `eth_getBalance`, `eth_call`, `eth_chainId`) while enforcing post-quantum `ML-DSA-65` transaction authentication and right-aligned `32`-byte `HexToAddress` normalization.

## Next Steps

- **Move to Stage 5:** Continue to [**Stage 5: Solidity Smart Contracts & How They Map to `OenexaVM`**](./03_solidity_basics_and_wasm_bridge.md).
