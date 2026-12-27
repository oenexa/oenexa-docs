# Mainnet Production-Readiness Upgrade Release Note (2026-12-27)

> **Release Scope:** Cross-ecosystem mainnet hardening (`feat/mainnet-production-readiness`) across **5 repositories**: `oenexa-node`, `oenexa-explorer`, `oenexa-contracts`, `oenexa-liquidity`, and `oenexa-infra` — plus synchronized Academy & Enterprise Architecture documentation (`oenexa-docs`, `oenexa-architecture`).
> **Status:** **READY FOR EXTERNAL SECURITY AUDIT & CONTROLLED TESTNET VALIDATION** — Live public mainnet launch, ZK shielded activation (`[zk] enabled = false`), cross-chain bridge deployment, and public trading remain **BLOCKED** pending independent third-party audits, legal/MiCA review, and explicit governance authorization.

---

## 1. Executive Upgrade Summary

The `2026-12-27` upgrade closes critical Layer-1 consensus, disaster recovery, monetary invariant, API conformance, explorer precision, cross-chain token, AMM safety, and edge-proxy gaps across the OENEXA ecosystem without breaking backward compatibility or altering the core post-quantum architecture.

| Repository | Commit | Key Deliverables |
|:---|:---|:---|
| **`oenexa-node`** | `8a1c899` | BFT polka re-proposal liveness, `OENEXA_VOTE_V1 \|\| ChainID` vote domain separation, `>2/3` `CommitVotes` quorum certs on block & snapshot sync, streaming DB backup/restore pre-verification, pruned restart fix, `EnsureHWMFloor`, exact `99,999,999.969 ONXC` supply invariants + `5M/3M/2M` mainnet genesis split, canonical `ONXTX01` wire codec, public Go SDK (`pkg/sdk`), strict TypeScript SDK (`sdk/typescript`), shared vectors, Rosetta v1.4.14 conformance, `42`-method OpenAPI 3.1 parity, `config validate`, 7 Prometheus alert rules, bridge spec & exchange dossier |
| **`oenexa-explorer`** | `a753c73` | Finalized address history (`onxc_getAddressTransactions`) in `AccountOverviewCard`, exact `*_nano_str` `BigInt` precision across balances & Proof-of-Reserves, and `42`-method OpenAPI 3.1 parity |
| **`oenexa-contracts`** | `830dbc7` | Dedicated 18-decimal `WrappedONXC.sol` (`wONXC`, exact `10^9` scaling, replay protection, rate caps, dust-rejecting burns), hardened `OenexaLiquidityPool.sol` (`removeLiquidity`, `nonReentrant`, `MINIMUM_LIQUIDITY`, deadline, slippage, balance deltas), and security fixes across `ONXCToken`, `OenexaMpcVault`, `OenexaProofOfReserves`, and `OenexaSolvencyCircuitBreaker` |
| **`oenexa-liquidity`** | `7aba3cd` | Migrated `AmmLiquidityService` & `AmmDoubleEntryBridge` to exact `BigInt` nano-ONXC arithmetic with monotonic constant-product $k$ invariant, swap deadlines, and `addLiquidityNano`/`removeLiquidityNano` tests |
| **`oenexa-infra`** | `164d957` | Replaced HTTP `301` redirect on `rpc.oenexa.com`, `node.oenexa.com`, and `chain.oenexa.com` with direct TLS reverse proxy to `oenexa-node:8545` (preserving JSON-RPC `POST` bodies and blocking public `/metrics`) |

---

## 2. Upgraded End-to-End Architecture Map

```mermaid
flowchart TB
    Clients["Wallets, Exchanges & dApps"] -->|"Go pkg/sdk · TS @oenexa/onx-sdk · Rosetta v1.4.14"| Edge["Caddy TLS Edge Proxy (oenexa-infra)"]
    Edge -->|"Direct POST / & /ws (metrics 403)"| RPC["oenexa-node RPC & Rosetta (:8545, 42 Methods)"]
    Explorer["oenexa-explorer (Stateless SPA)"] -->|"BigInt *_nano_str + onxc_getAddressTransactions"| Edge
    RPC --> Codec["ONXTX01 Canonical Codec + Legacy Gob"]
    Codec --> BFT["BFT Consensus (Polka Liveness + OENEXA_VOTE_V1 + CommitVotes)"]
    BFT --> State["StateDB + 256-bit SMT + Exact Tokenomics (<= 100M ONXC)"]
    State --> Store["LevelDB ONXBLK02 + Streaming DR + validator_hwm.json"]
    Prom["Prometheus (7 Alert Rules)"] -->|"Loopback :9090/metrics"| RPC
    BridgeSpec["Cross-Chain Spec (GATED / BLOCKED)"] -.->|"1:1 Reserve Invariant"| Wrapped["WrappedONXC.sol (18 dec, 1e9 Scale)"]
    Wrapped -.-> DEX["Hardened OenexaLiquidityPool.sol & BigInt AMM"]
```

---

## 3. Detailed Technical Changes by Pillar

### 3.1 BFT Consensus Safety, Liveness & Anti-Slashing (`oenexa-node`)
- **Cross-Chain Vote Replay Protection:** Consensus votes now sign the domain-separated payload `"OENEXA_VOTE_V1" || ChainID(8 BE) || Type || Height || Round || BlockHash || Voter` (`internal/consensus/vote.go`), preventing testnet/devnet vote replay on Mainnet (`ChainID = 1`).
- **Polka Re-Proposal Liveness:** Validators locked on a valid polka re-propose the locked block in subsequent rounds (`internal/consensus/engine_proposal.go`, `engine_votes.go`), preventing consensus stalls during partial partitions.
- **Verifiable Commit Certificates (`CommitVotes`):** Committed blocks carry `>2/3` validator precommit quorum certificates (`internal/consensus/commit_cert.go`) verified during both block sync and snapshot fast-sync (`internal/consensus/liveness_commit_cert_test.go`).
- **Anti-Slashing HWM Floor:** `EnsureHWMFloor` (`internal/consensus/signer.go`, `signer_kms.go`) enforces a monotonic disk-persisted signing floor in `validator_hwm.json` across restarts and disaster recovery restores.

### 3.2 Exact Tokenomics & Mainnet Genesis Split (`oenexa-node`)
- **Verified Integer-Shift Emission Ceiling:** Property-based tests (`internal/core/tokenomics_property_test.go`) prove across all `32` halving eras that integer right-shift rewards (`InitialBlockReward >> era`) sum strictly to `MaxEmissionNanoONXC = 89,999,999,969,000,000` nano-ONXC (`89,999,999.969 ONXC`). Combined with the `10,000,000 ONXC` genesis premine, gross issuance never exceeds `99,999,999.969 ONXC < 100,000,000 ONXC` (`0.031 ONXC` unmintable integer dust).
- **Explicit Mainnet Genesis Allocation (`5M / 3M / 2M`):** `core.NewMainnetGenesisConfig` (`internal/core/genesis.go`) enforces the `10,000,000 ONXC` premine split explicitly (`5M` Treasury + `3M` Liquidity Reserve + `2M` Staking Bootstrap = `10M`), eliminating any risk of double-allocating the `3M` liquidity reserve.
- **Exact String Monetary Fields:** JSON-RPC responses now expose exact string fields (`balance_nano_str`, `circulating_supply_nano_str`, `transparent_supply_nano_str`, `shielded_supply_nano_str`, `total_supply_nano_str`) so JavaScript/exchange consumers avoid IEEE-754 precision loss above $2^{53} - 1$.

### 3.3 Canonical `ONXTX01` Wire Codec & Dual SDKs (`oenexa-node`)
- **Cross-Language Binary Codec (`ONXTX01`):** `internal/core/tx_codec.go` introduces a deterministic big-endian binary format (`Magic "ONXTX01"` + version, type, chainId, nonce, addresses, amount, gas, timestamp, data, ML-DSA-65 pubkey, signature, and `SHA-3-256` hash) accepted alongside legacy Go `gob` on `onxc_sendRawTransaction` and Rosetta `/construction/combine`.
- **Public Go SDK (`github.com/oenexa/oenexa/pkg/sdk`, `v0.1.0`):** Typed RPC client with idempotent read retries (never auto-retrying transaction broadcast), offline ML-DSA-65 signing with `Zeroize()`, pure integer `ParseONXC`/`FormatONXC`, and `WaitForFinality`.
- **Strict Zero-Dependency TypeScript SDK (`@oenexa/onx-sdk`):** `BigInt` atomic nano-ONXC math, `AbortController` timeouts, canonical `ONXTX01` codec, and byte-for-byte parity verified via `sdk/test-vectors/tx-vectors.json`.

### 3.4 JSON-RPC 2.0, Rosetta v1.4.14 & Explorer Integration (`oenexa-node`, `oenexa-explorer`, `oenexa-infra`)
- **42-Method OpenAPI 3.1 Parity:** `oenexa-node`, `oenexa-explorer`, and `oenexa-docs` are now synchronized across all **42 JSON-RPC method names (`29` handlers)**, adding `onxc_getAddressTransactions`, `onxc_verifyPayment`, and `onxc_verifyWalletBindingSignature`.
- **RPC Hardening:** Coexistence of `rpc.auth_token` and `rpc.admin_token`, `16` max concurrent WebSocket/SSE streams per IP, bounded Prometheus method labels, explicit JSON-RPC 2.0 `"result": null` on unknown tx/receipt, and strictly read-only `onxc_call`.
- **Rosetta v1.4.14 Conformance:** `internal/rosetta/conformance_v14_test.go` verifies real sorted libp2p peer IDs, `sync_status`, `oldest_block_identifier`, standard `public_keys` handling on `/construction/metadata` and `/construction/payloads`, and structured HTTP `500` domain errors.
- **Stateless Explorer & Edge Proxy:** `oenexa-explorer` wires finalized address history (`onxc_getAddressTransactions`) and exact `*_nano_str` `BigInt` fields. `oenexa-infra/caddy/Caddyfile` now reverse-proxies `rpc.oenexa.com`, `node.oenexa.com`, and `chain.oenexa.com` directly to `oenexa-node:8545` instead of issuing an HTTP `301` redirect that dropped `POST` payloads.

### 3.5 Cross-Chain Architecture, `WrappedONXC` & Hardened DeFi (`oenexa-contracts`, `oenexa-liquidity`)
- **Cross-Chain Architecture Blueprint:** Published `docs/CROSS_CHAIN_BRIDGE_ARCHITECTURE.md` documenting why `internal/rollup/l1_bridge.go` (L1↔L2 prototype) and `ONXCToken.sol` (standalone ERC-20) are not native-backed bridges, recommending Phase 1 Validator-Attested Threshold ECDSA / Multi-Sig with native L1 escrow (`TxBridgeLock`/`TxBridgeUnlock` gated behind approval).
- **Dedicated `WrappedONXC.sol` (`wONXC`):** 18-decimal ERC-20 with exact `10^9` scaling (`1 nano-ONXC = 10^9 wONXC wei`), `MAX_SUPPLY = 100M * 10^18`, two-step `admin`, separated `bridge` and `pauser` roles, `processedNativeDeposits` replay protection, per-tx and 24-hour epoch mint caps, and dust-rejecting `burnToNative` (`amountWei % 1e9 == 0`).
- **Hardened AMM & BigInt Liquidity:** `OenexaLiquidityPool.sol` adds `removeLiquidity`, `nonReentrant`, `MINIMUM_LIQUIDITY` first-depositor lock, swap `deadline`, `amountOutMin` slippage bounds, actual balance-delta accounting, and constant-product $k$ checks; `oenexa-liquidity` migrated all AMM math to exact `BigInt` nano-ONXC arithmetic.

### 3.6 Operations, Config Validation, DR & 7 Prometheus Alerts (`oenexa-node`)
- **`oenexa-node config validate`:** Rejects bare `host:port` bootstrap placeholders, malformed `/p2p/<PeerID>` multiaddrs, unsafe public bindings, and invalid validator key maps (`configs/mainnet.toml` now defaults to `bootstrap_peers = []`, `127.0.0.1:8545`, `127.0.0.1:9090`, `cors_origins = []`, `[zk] enabled = false`, `require_audit_manifest = true`).
- **Streaming DR & Pruned Restarts:** Pre-verified streaming `db backup`/`db restore` and clean pruned-mode restarts (`internal/node/dr_and_pruned_restart_test.go`).
- **7 Production Prometheus Alerts:** Expanded `monitoring/prometheus/rules.yaml` to `ServiceDown`, `BlockProductionStalled`, `ConsensusRoundEscalation`, `LowPeerCount`, `HighRPCErrorRatio`, `MempoolSaturation`, and `SlowBlockProduction`.

---

## 4. Release Gates & Remaining External Blockers

| Release Gate | Current Status | Blocking Requirement |
|:---|:---|:---|
| Independent L1 Security & Crypto Audit | **BLOCKED** | External third-party audit of BFT consensus, `ML-DSA-65`/`ML-KEM-768`, SMT/LevelDB, WASM metering & P2P |
| ZK Shielded Circuit Audit & Public MPC Ceremony | **BLOCKED** | External R1CS audit + public multi-party ceremony + signed `ceremony_manifest.json` (`[zk] enabled = false` remains fail-closed) |
| Cross-Chain Bridge & `WrappedONXC` Audit | **BLOCKED** | Executive custody approval (Option A vs B), destination chain selection, native escrow activation & external Solidity audit |
| Legal, Regulatory & MiCA Assessment | **BLOCKED** | Independent legal classification of ONXC, `5M/3M/2M` allocations, privacy compliance & open-source license review |
| Mainnet Genesis Ceremony & Public Seed Peers | **BLOCKED** | Production validator key ceremony & verified `/dns4/.../tcp/8765/p2p/<PeerID>` seed multiaddrs |
| Liquidity Funding & Public Exchange Trading | **BLOCKED** | Governance approval, external audits, and exchange listing sign-off (Coinbase/Binance/Kraken) |

> **Key Takeaways**
> - All five runtime repositories now align on exact integer `nano-ONXC` accounting, `42`-method OpenAPI 3.1 parity, BFT `CommitVotes` finality proofs, and canonical `ONXTX01` cross-language SDKs.
> - Production safety defaults remain strictly fail-closed (`[zk] enabled = false`, loopback RPC/metrics, `bootstrap_peers = []`, and no live bridge or liquidity deployment without external audit sign-off).

## Next Steps

- **Integrate SDKs or prepare exchange custody:** Read [Go & TypeScript SDKs, ONXTX01 Wire Codec & Exchange Listing Guide](../api/SDK_AND_EXCHANGE_INTEGRATION.md).
- **Study Wrapped ONXC & DeFi liquidity math:** Open [Chapter 13: Cross-Chain Interoperability, Wrapped ONXC & Hardened DeFi Liquidity](../05-privacy-contracts-and-scaling/04_cross_chain_wrapped_onxc_and_dex.md).
- **Review alert rules & disaster recovery:** See [Node Observability](./OBSERVABILITY.md) and [Node Operations Guide](./NODE_OPERATIONS_GUIDE.md).
