# Stage 5: Solidity Smart Contracts & How They Map to `OenexaVM`

> **Where You Are in the Blockchain Developer Path**
> Programming Languages $\to$ Cryptography $\to$ Bitcoin Basics $\to$ Ethereum $\to$ **`[5. Solidity]`** $\to$ Smart Contracts $\to$ Web3 Projects $\to$ Security $\to$ DeFi $\to$ Blockchain Core $\to$ Build Your Own Blockchain

---

## 1. Everyday Analogy: Writing Rules in High-Level English Before Compiling to Machine Gear

Solidity is the world's most popular high-level language for learning **smart contract mental models**. Even when you deploy WebAssembly (`OenexaVM`) contracts written in Rust/TinyGo/WAT, every core Solidity design pattern maps 1-to-1 onto OENEXA's VM host functions!

---

## 2. Walkthrough: Your First Complete Smart Contract (Club Piggy Bank)

Read every line of this annotated Solidity contract (`ClubVault.sol`):

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract ClubVault {
    // 1. PERSISTENT ON-CHAIN STORAGE (Committed into StateDB StorageRoot!)
    address public owner;
    mapping(address => uint256) public deposits;
    uint256 public totalVault;

    // 2. EVENT LOG (Indexed by explorers and dApp frontends)
    event Deposited(address indexed member, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);

    // 3. CONSTRUCTOR (Runs ONCE during TxDeploy!)
    constructor() {
        owner = msg.sender; // Whoever deployed this contract owns it
    }

    // 4. MODIFIER (Reusable gatekeeper check)
    modifier onlyOwner() {
        require(msg.sender == owner, "Not club owner");
        _;
    }

    // 5. PAYABLE FUNCTION (Receives native coin via msg.value)
    function deposit() external payable {
        require(msg.value > 0, "Must send > 0");
        deposits[msg.sender] += msg.value;
        totalVault += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    // 6. VIEW FUNCTION (Read-only dry run — zero state mutation!)
    function getMemberDeposit(address member) external view returns (uint256) {
        return deposits[member];
    }

    // 7. PRIVILEGED PAYOUT
    function withdrawAll(address payable recipient) external onlyOwner {
        uint256 amount = totalVault;
        require(amount > 0, "Empty vault");
        totalVault = 0; // Update state BEFORE transfer (reentrancy defense!)
        (bool ok, ) = recipient.call{value: amount}("");
        require(ok, "Transfer failed");
        emit Withdrawn(recipient, amount);
    }
}
```

### Concrete Worked Trace of `ClubVault`
1. **Deploy (`TxDeploy`)**: Alice deploys `ClubVault`. Constructor sets `owner = Alice`. `totalVault = 0`.
2. **Alice calls `deposit()` attaching `50 ONXC`**:
   - `msg.sender = Alice`, `msg.value = 50`.
   - `deposits[Alice]` becomes `50`, `totalVault` becomes `50`, event `Deposited(Alice, 50)` fires.
3. **Bob calls `withdrawAll(Bob)`**:
   - `onlyOwner` checks `msg.sender (Bob) == owner (Alice)` $\implies$ **FAILS (`"Not club owner"`) and reverts!**
4. **Alice calls `withdrawAll(Carol)`**:
   - `onlyOwner` passes! `totalVault` zeros to `0`, `50 ONXC` transfers cleanly to Carol!

---

## 3. Compilation & Execution Flow: Source Code to `OenexaVM`

```mermaid
flowchart LR
    Src["High-Level Logic\n(TinyGo / Rust / WAT)"] --> Wasm["Compile to .wasm Bytecode\n(<= 512 KiB Cap)"]
    Wasm --> Deploy["Step 2: TxDeploy (5,000 gas)\nStores code:<hash> in StateDB"]
    Deploy --> Call["Step 3: TxCall (500+ gas)\nwazero Sandbox + 16 MiB Limit"]
    Call -->|"env.onxc_get / onxc_set / onxc_transfer"| Commit["Step 4: Gas OK -> Atomic StateRoot\n(Reverts cleanly on OOG!)"]
```

### Step-by-Step Smart Contract Deployment & Execution Lifecycle
1. **Compile Contract Bytecode:** Write contract logic in Rust, TinyGo (`cmd/multisig`), or WebAssembly Text (`WAT`) importing the `"env"` host module (`onxc_get`, `onxc_set`, `onxc_caller`, `onxc_value`, `onxc_block_height`, `onxc_balance`, `onxc_transfer`, `onxc_log`), bounded under the `512 KiB` code-size limit.
2. **Deploy via `TxDeploy` (`0x02`):** Broadcast the compiled `.wasm` binary inside a `TxDeploy` transaction (`5,000` gas base). The node hashes the bytecode with `SHA-3-256`, stores immutable code under `"code:" + codeHash`, and initializes the contract account's deterministic address.
3. **Invoke via `TxCall` (`0x03`) or Dry-Run `onxc_call`:** Callers attach target contract address, function selector/data, optional `Value` (`nano-ONXC`), and `GasLimit`. `OenexaVM` fetches cached compiled `wazero` code, creates a reversible `StateDB` snapshot, and enforces the `16 MiB` RAM page limit and `5`-second execution watchdog.
4. **Host ABI State Check & Atomic Settlement:** Every persistent mutation invokes `env.onxc_set(slot, val)` and burns metered gas; if execution succeeds (`exit == 0`), writes commit into the `256`-bit Sparse Merkle Trie (`StorageRoot`), whereas any Out-of-Gas or `revert` rolls back the snapshot completely while preserving block integrity.

## 4. Side-by-Side: Solidity Concepts $\leftrightarrow$ `OenexaVM` WASM Host ABI

Notice that Solidity's globals are not magic — every single one translates directly into an **`OenexaVM` `"env"` host call** inside `internal/vm/vm.go`:

| Solidity Construct | What It Means | Equivalent `OenexaVM` Host Call (`internal/vm`) |
| :--- | :--- | :--- |
| State variable read (`totalVault`) | Read persistent storage slot | `env.onxc_get(slot i32) -> i64` |
| State variable write (`totalVault = 0`) | Mutate persistent storage slot | `env.onxc_set(slot i32, value i64)` |
| `msg.sender` | Address calling the contract | `env.onxc_caller() -> i64` (`CallerAddr`) |
| `msg.value` | Native coin attached to the call | `env.onxc_value() -> i64` (`ExecutionContext.Value`) |
| `block.number` | Current chain block height | `env.onxc_block_height() -> i64` |
| `address(x).balance` | Query coin balance of address `x` | `env.onxc_balance(addr_ptr i32) -> i64` |
| `payable(to).transfer(amt)` | Transfer native `nano-ONXC` from contract | `env.onxc_transfer(to_ptr i32, amt i64) -> i64` |
| `emit Deposited(...)` | Record verifiable event log | `env.onxc_log(ptr i32, len i32)` |
| `revert(...)` / `require(...)` | Abort & undo all writes cleanly | Returns non-zero exit / atomic StateDB rollback |

Look at `CounterContractWASM` inside `internal/vm/contract.go` — its WAT implementation of `increment()` literally runs:
```wat
(func (export "increment")
  i32.const 0
  i32.const 0
  call $get        ;; env.onxc_get(0) -> reads uint256 slot equivalent
  i64.const 1
  i64.add
  call $set        ;; env.onxc_set(0, count + 1)
)
```
Once you understand Solidity's storage/caller/value/revert rules, you already understand **100% of the mental model** behind `OenexaVM`, Move, CosmWasm, and Anchor/Rust contracts!

> **Key Takeaways**
> - Smart contract state variables, caller authentication (`msg.sender`), payable deposits (`msg.value`), and revert rollbacks map directly to `OenexaVM` WASM host calls (`env.onxc_get`, `env.onxc_set`, `env.onxc_caller`, `env.onxc_value`, `StateDB` snapshots).

## Next Steps

- **Stage 6 (`OenexaVM` WASM Runtime):** Open [**Chapter 11: Smart Contracts & `OenexaVM`**](../05-privacy-contracts-and-scaling/02_smart_contracts_wasm_vm.md), or advance directly to [**Stage 7: Web3 Projects**](./04_web3_projects_and_dapp_architecture.md).
