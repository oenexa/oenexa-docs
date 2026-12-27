# A-to-Z Blockchain & ONXC Student Glossary

Plain-language definitions and exact protocol parameters for every core term used across **ONX Chain**, **ONXC**, **`oenexa-node`**, and the interactive [**Visual Learning Studio**](../visual-lab/index.html). Use each table's **Filter** or column headers to jump quickly to any term.

---

## 1. Network, Blocks & BFT Consensus

| Term | Exact Spec / Constant | Plain-Language Explanation |
|:---|:---|:---|
| **BFT (Byzantine Fault Tolerance)** | Quorum $Q = \lfloor 2N/3 \rfloor + 1$ | Consensus protocol ensuring all honest validators agree on the exact same finalized block even if up to $f = \lfloor (N-1)/3 \rfloor$ validators crash or act dishonestly. |
| **Block** | `2s` interval • `MaxTx = 10,000` | Numbered batch of verified transactions plus signed header (`Height`, `PrevHash`, `TxRoot`, `StateRoot`, `BaseFee`, `GasUsed`, proposer `Signature`). |
| **CommitVotes (Quorum Certificate)** | `> 2/3` precommit ML-DSA-65 sigs | Cryptographic finality proof attached to committed blocks and verified during block and snapshot synchronization (`internal/consensus/commit_cert.go`). |
| **Consensus Loop** | 4 steps • `4s` round timeout | Ordered round loop (`StepPropose` $\to$ `StepPrevote` $\to$ `StepPrecommit` $\to$ `StepCommit`) achieving deterministic instant finality. |
| **Delegation** | Min `0.001 ONXC` • `500 bps` default fee | Locking ONXC (`1,000,000 nano-ONXC` minimum) behind an active validator to earn pro-rata rewards minus validator commission (`5%` default). |
| **Equivocation** | Conflicting votes at `(height, round)` | Cheating offense where a validator signs two differing block hashes for the same height and round — punished automatically by **`10%` stake slashing** (`val.Stake / 10`). |
| **Finality** | `1` block (~`2` seconds) | Moment a committed transaction can never be reversed. ONX Chain provides instant single-block finality with zero chain reorganizations. |
| **Genesis Block** | Height `0` • `10,000,000 ONXC` | Initial block allocating `5M` Treasury, `3M` Liquidity Reserve, and `2M` Staking Bootstrap before validator emission begins at Height `1`. |
| **Layer-1 (L1) / Layer-2 (L2)** | `ChainID = 1` (`OENEXA`) | L1 (`ONX Chain`) is the base settlement ledger; L2 (`Rollup Sequencer`) bundles off-chain transactions (`PreRoot -> PostRoot`) and settles batches on L1. |
| **OENEXA / ONX Chain** | `ProtocolVersion = 1` | Sovereign post-quantum Layer-1 blockchain platform built in pure Go (`oenexa-node`). |
| **Slashing** | `10%` validator penalty | Automatic stake reduction triggered when cryptographic equivocation evidence proves a validator double-signed conflicting consensus votes. |
| **Validator** | Round-robin (`height % N`) | Staked node operator responsible for assembling blocks, validating peers' proposals, and casting BFT Prevotes and Precommits. |

---

## 2. Post-Quantum Cryptography & Keystore

| Term | Exact Spec / Constant | Plain-Language Explanation |
|:---|:---|:---|
| **Address** | `32 bytes` (`64 hex` / `onxc...`) | Canonical account ID computed as `SHA-3-256(PublicKey)`. Accepted as bare hex, `0x...`, or `onxc...` (20-byte `0x` inputs right-align cleanly into `addr[12:32]`). |
| **Argon2id** | `64 MiB` RAM • `3` passes • `4` threads | Memory-hard password KDF with `16`-byte salt protecting `keystore.json` against GPU/ASIC brute-force attacks and cache-timing side channels. |
| **Avalanche Effect** | ~`50%` bits flipped per 1-bit edit | Cryptographic property of `SHA-3-256` where changing a single input bit unpredictably scrambles half of the 256-bit output digest. |
| **Hash (`SHA-3-256`)** | FIPS 202 • `1088b` Rate / `512b` Cap | Keccak-`f[1600]` sponge function running 24 mixing rounds (`Theta, Rho, Pi, Chi, Iota`) to output a one-way `32`-byte fingerprint. |
| **Keystore (`keystore.json`)** | File mode `0o600` (atomic `.tmp` write) | On-disk encrypted wallet file sealed using an `Argon2id`-derived `32`-byte key under `AES-256-GCM` (`12 B` IV + `16 B` GHASH authentication tag). |
| **M-LWE & M-SIS** | Ring $R_q = \mathbb{Z}_q[X]/(X^{256}+1)$ | Hard post-quantum Euclidean lattice problems (*Module Learning With Errors* and *Module Short Integer Solution*) securing `ML-DSA-65` and `ML-KEM-768`. |
| **ML-DSA-65** | `1,952 B` PK • `4,032 B` SK • `3,309 B` Sig | NIST FIPS 204 post-quantum lattice signature algorithm resistant to Shor's quantum algorithm (~`77 µs` NTT verification). |
| **ML-KEM-768** | NIST FIPS 203 Key Encapsulation | Post-quantum lattice key-encapsulation scheme used alongside `AES-256-GCM` to seal private Shielded Pool note payloads (`Value`, `Memo`, trapdoors). |
| **Rejection Sampling** | Fiat-Shamir with Aborts | Signing loop inside `ML-DSA-65` that retries whenever candidate vector `z = y + c*s1` falls near a boundary that would statistically leak secret vector `s1`. |

---

## 3. Transactions, Tokenomics & State Storage

| Term | Exact Spec / Constant | Plain-Language Explanation |
|:---|:---|:---|
| **Base Fee (`BaseFee`)** | Starts `10` nano/gas • min `1` • `±12.5%` | Dynamic per-gas fee adjusted automatically after every block relative to a `50%` (`250M` gas) target; **every Base Fee is permanently burned**. |
| **Gas** | Max `500,000,000` gas / block | Fixed compute metering units: `21` transfer, `50` shield, `100` unshield, `150` shielded transfer, `500` contract call, `5,000` deploy. |
| **Halving** | Every `1,000,000` blocks (~`23.15` days) | Cuts validator reward `BlockReward >> era` in half (`45` $\to$ `22.5` $\to$ `11.25 ONXC`), proving circulating supply never exceeds `100,000,000 ONXC`. |
| **Mempool** | `100k` global cap • `10k` per sender | Priority max-heap sorting verified pending transactions by highest `GasPrice` first and earliest `Timestamp` on ties. |
| **nano-ONXC** | $1\text{ ONXC} = 10^9\text{ nano-ONXC}$ | Exact indivisible `uint64` integer accounting unit preventing floating-point (`float64`) consensus rounding mismatches across CPUs. |
| **Nonce** | Sequential counter (`0, 1, 2...`) | Per-account monotonic integer preventing duplicate transaction replay attacks. |
| **ONXC** | `100,000,000 ONXC` Hard Cap | Native currency of ONX Chain (**Open Network for the Next Generation Coin**) with `9` decimal precision (`99,999,999.969 ONXC` exact integer-shift gross ceiling). |
| **ONXTX01** | Canonical big-endian binary codec | Cross-language transaction wire format shared byte-for-byte between Go (`pkg/sdk`) and TypeScript (`@oenexa/onx-sdk`), accepted alongside legacy `gob`. |
| **Priority Tip** | Optional gas fee above `BaseFee` | Extra fee paid directly to the proposing validator pool without altering coin supply. |
| **Sparse Merkle Trie (SMT)** | `256`-bit key tree • `"t:"` prefix | Fixed binary state tree compressing empty slots with `zeroHash` so `StateRoot` stays order-independent and inclusion/non-membership proofs fit in `~1 KB`. |
| **StateRoot** | `32`-byte trie root hash | Single deterministic hash committed in every block header authenticating all account balances, nonces, and contract storage roots. |

---

## 4. Privacy Engine, Smart Contracts & External APIs

| Term | Exact Spec / Constant | Plain-Language Explanation |
|:---|:---|:---|
| **Commitment (`Note`)** | Prefix `"OENEXA_NOTE_CM"` | One-way `SHA-3-256` cryptographic commitment hiding a private note's value and recipient behind a 256-bit blinding factor (`Rcm`). |
| **Dual-Pool & Turnstile** | `Transparent + Shielded == TotalSupply` | Architecture pairing transparent accounts with private notes; fail-closed Turnstile accounting verifies zero hidden inflation across every block. |
| **Multisig (`M-of-N`)** | TinyGo WASM contract (`cmd/multisig`) | Threshold wallet requiring `M` distinct `ML-DSA-65` owner signatures out of `N` registered public keys before transferring funds. |
| **Nullifier** | Prefix `"OENEXA_NULLIFIER"` | Deterministic unique tag recorded once inside `NullifierSet` upon spending a shielded note, blocking double-spends without linking sender identity. |
| **OenexaVM** | Pure-Go `wazero` WASM • `512 KiB` max | Sandboxed WebAssembly contract engine (`16 MiB` memory limit, compiled module cache, `8` `env.onxc_*` host ABI calls, atomic snapshot rollback on revert/OOG). |
| **Oracle** | Multi-reporter median (`ONXC-USD`) | Price feed aggregation filtering outlier/offline feeds using Byzantine-resistant median calculation. |
| **Rosetta API (`v1.4.14`)** | REST Data & Construction endpoints | Universal exchange and custody integration API enabling offline signing in air-gapped vaults (`CurrencySymbol = "ONXC"`, `CurrencyDecimals = 9`). |
| **Viewing Key** | `SHA-3-256("OENEXA_VIEWING_KEY" \|\| sk)` | Read-only audit key permitting selective decryption/inspection of incoming shielded notes without revealing private spending authority. |
| **Wrapped ONXC (`wONXC`)** | `18` decimals (`10^9` exact scale) | Dedicated role-separated ERC-20 bridge token (`WrappedONXC.sol`) with replay protection, per-tx/24h rate caps, and dust-rejecting burns (`amountWei % 1e9 == 0`). |

> **Key Takeaways**
> - All balance accounting on **ONX Chain** uses exact `uint64` integers in `nano-ONXC` ($10^9$ per `ONXC`) with zero floating-point rounding drift.
> - Core cryptography is post-quantum from genesis (`SHA-3-256`, `ML-DSA-65`, `ML-KEM-768`, `Argon2id`, `AES-256-GCM`).

## Next Steps

- **Put these terms in action:** Open [**Lab 1: Running Your First OENEXA Node**](../06-hands-on-guides/01_run_a_node_and_cli_tutorial.md) or [**Visual Learning Studio**](../visual-lab/index.html).
- **Trace math proofs in depth:** Read [**Mathematical Foundations (Deep Guide)**](../02-cryptography/00_mathematical_foundations_deep_dive.md).
