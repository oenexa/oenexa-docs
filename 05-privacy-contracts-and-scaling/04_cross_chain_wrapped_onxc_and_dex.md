# Chapter 13: Cross-Chain Interoperability, Wrapped ONXC (`wONXC`) & Hardened DeFi Liquidity

> **Learning Objectives**
> By the end of this chapter, you will be able to:
> - Distinguish clearly between **native ONXC** (`9` decimals on ONX Chain), **internal L1↔L2 rollup prototypes** (`l1_bridge.go`), **standalone ERC-20 tokens** (`ONXCToken.sol`), and **bridge-backed Wrapped ONXC** (`WrappedONXC.sol`, `18` decimals).
> - Compare the three cross-chain bridge trust models and explain why **Phase 1 uses Validator-Attested Threshold ECDSA / Multi-Sig** instead of raw on-chain ML-DSA-65 verification.
> - Perform exact `9 ↔ 18` decimal conversions (`1 nano-ONXC = 10^9 wONXC wei`) and prove why `burnToNative` rejects fractional dust.
> - Trace how `OenexaLiquidityPool.sol` and `oenexa-liquidity` enforce exact `BigInt` constant-product ($x \cdot y = k$) security defenses (`removeLiquidity`, `nonReentrant`, `MINIMUM_LIQUIDITY`, slippage, and deadlines).

> **Deployment Gate Notice**
> Live cross-chain bridge activation, mainnet `WrappedONXC` deployment, and public DEX liquidity funding remain **BLOCKED** pending executive custody-model sign-off, destination EVM chain selection, and independent third-party smart contract & bridge security audits.

---

## 1. Everyday Analogy: The Vault Receipt at a Currency Exchange

Imagine depositing **100 gold bars** (native `ONXC`) into a high-security bank vault on **ONX Chain** so you can trade them inside a busy marketplace across the ocean (**Ethereum / Arbitrum / Base**).
- The vault locks your `100` native bars so nobody can spend them twice.
- Across the ocean, a specialized mint issues exactly `100` **Wrapped ONXC (`wONXC`)** vault receipts.
- Whenever someone wants real gold back on ONX Chain, they **burn** their `wONXC` receipts on the destination chain, and the ONX Chain vault unlocks the exact matching native `ONXC`.
- **Golden Solvency Law:** At every second, the locked native `ONXC` inside the escrow vault must cover 100% of all circulating `wONXC`:

$$\text{EscrowBalance}_{\text{nano-ONXC}} \;\ge\; \frac{\text{TotalSupply}_{\text{wONXC wei}}}{10^9}$$

### Avoiding False Assumptions in the OENEXA Codebase

| File & Repository | What It Actually Is | Bridge-Backed Native ONXC? |
|:---|:---|:---|
| `oenexa-node/internal/rollup/l1_bridge.go` | In-memory L1↔L2 rollup batch verification prototype (unwired) | **No** |
| `oenexa-node/cmd/onx-wallet-wasm/wallet_bridge.go` | Browser WebAssembly bridge for `ML-DSA-65` wallet signing | **No** |
| `oenexa-contracts/contracts/ONXCToken.sol` | Standalone fixed-cap 18-decimal ERC-20 contract | **No** |
| `oenexa-contracts/contracts/OenexaProofOfReserves.sol` | ECDSA-signed off-chain auditor solvency attestation registry | Monitoring only |
| `oenexa-contracts/contracts/WrappedONXC.sol` | Dedicated role-separated 18-decimal ERC-20 bridge token (`wONXC`) | **Yes (once audited & wired to L1 escrow)** |

---

## 2. Bridge Architecture & Trust Model Comparison

ONX Chain commits blocks with **NIST FIPS 204 `ML-DSA-65`** (`1,952`-byte public keys, `3,309`-byte signatures) and **FIPS 202 `SHA-3-256`** (distinct from Ethereum's Keccak-256). Verifying raw `ML-DSA-65` validator quorums directly in Solidity costs tens of millions of gas per header.

```mermaid
flowchart LR
    User["User on ONX Chain"] -->|"1. Lock Native ONXC\n(TxBridgeLock / Escrow)"| Escrow["ONX Chain L1 Escrow\n(9 Decimals, BFT Finality)"]
    Escrow -->|"2. CommitVotes >2/3 Proof"| Guardians["Validator / HSM Threshold Committee\n(t-of-n Attestation, Zero Single EOA)"]
    Guardians -->|"3. mintFromNative(depositId, to, nano)"| WONXC["WrappedONXC.sol (wONXC)\n(18 Decimals, Rate Caps + Pause)"]
    WONXC -->|"4. Trade wONXC / USDC"| DEX["Audited EVM DEX or\nHardened OenexaLiquidityPool.sol"]
    WONXC -->|"5. burnToNative(wei % 1e9 == 0)"| Guardians
    Guardians -->|"6. ML-DSA-65 Quorum Unlock"| Escrow
```

| Architecture Option | Verification Mechanism | Security Trade-Off | OENEXA Decision |
|:---|:---|:---|:---|
| **Option A: ZK Light Client** | Verify ONX BFT `>2/3` `ML-DSA-65` `CommitVotes` + `SHA-3-256` SMT proof via ZK-SNARK on EVM | Minimizes trust to BFT consensus + ZK soundness | **Phase 2 target** (after ZK circuit audit & MPC ceremony) |
| **Option B: Validator-Attested Threshold ECDSA / Multi-Sig** | `t-of-n` (`>= 2/3`) independent validator/HSM signers attest finalized ONX deposits on EVM and ML-DSA-65 releases on ONX | Low EVM gas; bounded by rate limits, timelocks & `OenexaProofOfReserves` | **Recommended Phase 1 architecture** (pending governance sign-off) |
| **Option C: Single Custodian / Hot Relayer** | One hot private key mints and unlocks freely | Catastrophic single point of compromise | **REJECTED** |

### Why Native Escrow Belongs in a Native L1 Module
`OenexaVM` (`internal/vm/host.go`) currently exposes minimal scalar storage (`u32 -> u64`) without cross-contract calls or cryptographic precompiles, and `onxc_log` writes diagnostic logs rather than structured indexed receipt topics. Therefore, production native escrow is architected as a **native L1 state-transition module** (`TxBridgeLock` / `TxBridgeUnlock`) with deterministic `deposit_id = SHA-3-256(chain_id || block_height || tx_hash || log_index)`, gated behind explicit architecture approval.

---

## 3. Exact `9 ↔ 18` Decimal Math in `WrappedONXC.sol`

Native `ONXC` uses **`9` decimals** (`nano-ONXC`), while EVM DeFi infrastructure expects **`18` decimals** (`wei`). `WrappedONXC.sol` enforces a constant scale factor of $\text{DECIMAL\_SCALE} = 10^9$:

$$\text{amount}_{\text{wONXC wei}} = \text{amount}_{\text{nano-ONXC}} \times 10^9$$

$$\text{Valid Redemption Condition:} \quad \text{amount}_{\text{wONXC wei}} \bmod 10^9 = 0$$

### Worked Mint & Dust-Rejection Examples
1. **Valid Deposit (`2.5 ONXC`):**
   - User locks `2,500,000,000 nano-ONXC` on ONX Chain.
   - Bridge mints $2,500,000,000 \times 10^9 = 2,500,000,000,000,000,000\text{ wONXC wei}$ (`2.5 wONXC`).
   - `processedNativeDeposits[nativeDepositId]` flips to `true`, permanently blocking replay.
2. **Invalid Fractional Redemption (Dust Attack / Precision Loss):**
   - A caller attempts `burnToNative(1_000_000_005, nativeRecipient)`.
   - Because $1,000,000,005 \bmod 10^9 = 5 \ne 0$, the contract **reverts immediately** instead of silently truncating `5 wei`!
3. **Role Separation & Blast-Radius Controls:**
   - **`admin`:** Two-step `transferAdmin`/`acceptAdmin` ownership transfer; configures `bridge`, `pauser`, `maxMintPerTx`, and sliding 24-hour `maxMintPerEpoch`.
   - **`bridge`:** Exclusive caller of `mintFromNative`; must be an audited multi-sig/TSS verifier contract, never a single relayer EOA.
   - **`pauser`:** Automated circuit-breaker / guardian that halts mint/burn immediately if `wrapped_supply_nano > escrow_nano`.

---

## 4. Hardened DeFi Liquidity: `OenexaLiquidityPool.sol` & BigInt AMM

Because Solidity contracts do not execute directly on `OenexaVM` (`wazero`), initial decentralized liquidity follows **Option B** (pairing audited `wONXC` with USDC/USDT on an established EVM DEX or the hardened `OenexaLiquidityPool.sol`).

### Security Hardening Completed (`oenexa-contracts@830dbc7` & `oenexa-liquidity@7aba3cd`)

| Vulnerability / Defect | Hardened Fix Applied |
|:---|:---|
| **Trapped LP Funds** | Added full `removeLiquidity(liquidity, amount0Min, amount1Min, to, deadline)` burning LP shares and returning proportional reserves |
| **First-Depositor Share Inflation** | Locked `MINIMUM_LIQUIDITY = 1000` LP units permanently on initial mint |
| **Reentrancy & Fee-on-Transfer Skew** | Added `nonReentrant` guard and actual balance-delta accounting (`balanceAfter - reserveBefore`) |
| **Sandwich / Stale Transaction Attacks** | Added mandatory `amountOutMin` slippage floors and `deadline` expiry checks |
| **JavaScript Float Rounding Drift** | Migrated `oenexa-liquidity` (`AmmLiquidityService` & `AmmDoubleEntryBridge`) to exact `BigInt` nano-ONXC math enforcing monotonic $k_{\text{after}} \ge k_{\text{before}}$ |

### Worked Exact `BigInt` Constant-Product Swap (`0.3%` Fee)
Suppose a pool holds $R_0 = 100,000\text{ wONXC}$ and $R_1 = 50,000\text{ USDC}$ ($k = 5 \times 10^9$). A trader swaps $\Delta x = 1,000\text{ wONXC}$:

$$\Delta y = \left\lfloor \frac{(\Delta x \cdot 997) \cdot R_1}{(R_0 \cdot 1000) + (\Delta x \cdot 997)} \right\rfloor = \left\lfloor \frac{997,000 \times 50,000}{100,997,000} \right\rfloor = 493.579\dots \text{ USDC}$$

After execution, the invariant strictly increases because the `0.3%` fee remains inside the pool:
$$k_{\text{after}} = (100,000 + 1,000) \times (50,000 - 493.579) \approx 5.000148 \times 10^9 > k_{\text{before}}$$

> **Key Takeaways**
> - Never confuse `internal/rollup/l1_bridge.go` or `ONXCToken.sol` with a native-backed cross-chain bridge; `WrappedONXC.sol` (`wONXC`) is the dedicated 18-decimal bridge token with exact `10^9` scaling and dust-rejecting burns.
> - Both `OenexaLiquidityPool.sol` and `oenexa-liquidity` now enforce exact integer/BigInt constant-product invariants, `removeLiquidity`, `nonReentrant`, `MINIMUM_LIQUIDITY`, slippage, and deadline protections.
> - Live bridge activation and public DEX liquidity remain strictly gated behind external audit completion and multi-sig governance approval.

## Next Steps

- **Review the full 2026-12-27 multi-repo upgrade:** [Mainnet Production-Readiness Upgrade Release Note](../operations/MAINNET_UPGRADE_RELEASE_NOTE.md).
- **Explore SDKs & Exchange Custody:** [Go & TypeScript SDKs, ONXTX01 Wire Codec & Exchange Listing Guide](../api/SDK_AND_EXCHANGE_INTEGRATION.md).
- **Try the interactive AMM & Reentrancy simulator:** [Visual Lab Tab 7 — DeFi AMM & Security](../visual-lab/index.html#devlab).
