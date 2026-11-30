# OENEXA Node — Overview, Vision, and Fundamentals

This volume is a code-backed description of `C:\workspace\oenexarepo\oenexa-node`. The authority is current Go source, configuration, CI, Docker/Kubernetes/Compose assets, scripts, and tests. Markdown files such as `README.md`, `ROADMAP.md`, `API.md`, `ARCHITECTURE.md`, `EVENTS.md`, `DEPLOYMENT.md`, `docs/*`, and `security/threat-model.md` are treated only as context or as evidence of staleness. Sibling repositories are inspected only for ecosystem mapping; they do not prove that the node implements a capability.

**Evidence legend**

- `Implemented` — current production code path exists in this repository.
- `Partial` — some code exists, but the full feature is not wired, not end-to-end, or has a documented gap.
- `Test-only` — the capability exists only in tests or fixtures and must not be described as a deployed control.
- `Not implemented / no code evidence` — no supporting production code was found.

**Two important evidence rules**

1. Rationale that is not recorded in an ADR, commit message, design note, or code comment is described as *inferred*, never as fact.
2. Intentional rename references are preserved exactly as written, including `https://api.github.com/repos/oenexa/oenexa-explore/releases/latest` and `ghcr.io/oenexa/oenexa-explore:v1.0.0`. They are not defects to correct in this document.

---

## System context

```mermaid
flowchart LR
    subgraph Actors[People and external systems]
        VAL[Validator operator<br/>ML-DSA-65 validator key]
        APP[Application backend<br/>wallet / exchange / payment service]
        ROS[Rosetta consumer]
        OPS[Operator / SRE / auditor]
        PEER[Peer nodes and seed nodes]
        GH[GitHub Releases API]
    end

    subgraph Node[OENEXA Node process]
        CLI[cmd/node + Cobra<br/>start / run commands]
        CFG[internal/config<br/>TOML defaults and validation]
        WAL[internal/keystore + crypto<br/>Argon2id / AES-256-GCM wallet]
        CORE[internal/core<br/>tx, block, genesis, fees, tokenomics]
        MP[internal/mempool<br/>per-sender queues, RBF, state checks]
        CONS[internal/consensus<br/>propose, prevote, precommit, commit]
        STATE[internal/state + internal/mpt<br/>account trie, snapshots, receipts]
        VM[internal/vm<br/>wazero WASM + deterministic gas]
        STORE[internal/storage<br/>LevelDB blocks, state, receipts, tip]
        P2P[internal/p2p<br/>GossipSub + sync/PEX streams]
        SYNC[internal/sync<br/>IBD and catch-up validation]
        RPC[internal/rpc<br/>JSON-RPC 2.0, probes, status]
        ROSETTA[internal/rosetta<br/>Rosetta 1.4.14]
        MET[internal/metrics<br/>optional Prometheus]
        UP[internal/upgrade<br/>release checks + scheduler]
        SH[internal/shielded<br/>notes, nullifiers, tree, turnstile]
        OR[internal/oracle<br/>package only]
        RU[internal/rollup<br/>sequencer + L1 bridge types]
    end

    VAL --> CLI
    APP -->|JSON-RPC 2.0| RPC
    ROS -->|Rosetta 1.4.14| ROSETTA
    OPS -->|healthz / livez / readyz / api/status / metrics| RPC
    CLI --> CFG --> WAL --> CONS
    CFG --> STORE
    CFG --> RPC
    CFG --> UP
    APP -.->|submitted tx| RPC --> MP --> CONS
    CONS --> STATE
    CONS --> VM
    CONS --> STORE
    CONS --> P2P
    P2P <--> PEER
    SYNC <--> P2P
    SYNC --> STATE
    SYNC --> STORE
    RPC --> STATE
    ROSETTA --> RPC
    RPC --> MET
    UP --> GH
    UP -->|OnBlock height| CONS
    SH -.->|fail-closed verifier hook| STATE
    OR -.->|no direct node wiring found| APP
    RU -.->|dev proof path| APP
```

The diagram shows the current boundary. Dotted lines are extension points or ecosystem concepts without a complete production integration.

---

# PART 1 — Definition, purpose, and fundamentals

## 1. What is OENEXA Node?

**Junior definition.** OENEXA Node is the daemon that implements the OENEXA Layer-1 blockchain. It keeps a copy of the ledger, checks transactions and blocks, participates in consensus, stores data locally, talks to other nodes, and answers application requests over HTTP APIs.

**Senior / auditor definition.** It is a Go full-node executable assembled in `internal/node/node.go` and exposed through `cmd/node/main.go`. The node combines:

- **Canonical protocol types** in `internal/core`: transactions, blocks, genesis, fee rules, tokenomics, and chain constants.
- **Round-based BFT-style consensus** in `internal/consensus`: round-robin proposer selection, `StepPropose`, `StepPrevote`, `StepPrecommit`, `StepCommit`, voting-power-weighted `> 2/3` quorum, persistent signer high-water marks, equivocation evidence, and slashing.
- **Account-based world state** in `internal/state` and `internal/mpt`: balances, nonces, contract code hashes, shielded pool/nullifier/commitment state, snapshots, dirty buffers, and sparse Merkle state roots.
- **Local LevelDB persistence** in `internal/storage`: blocks, receipts, indexed transactions, account/code/shielded state, schema-version migration, and the canonical tip pointer.
- **Mempool and execution** in `internal/mempool`, `internal/vm`, and `internal/state/transition.go`: per-sender queues, replacement-by-fee, state validation, WASM deployment/call, gas metering, and fee burn/tip splitting.
- **Networking and synchronization** in `internal/p2p` and `internal/sync`: libp2p GossipSub topics, framed sync/PEX streams, initial block download, catch-up, and block/state verification before commit.
- **Application interfaces** in `internal/rpc` and `internal/rosetta`: JSON-RPC 2.0 `onxc_*` methods plus selected `eth_*` aliases, Rosetta 1.4.14 Data and Construction routes, `/healthz`, `/livez`, `/readyz`, `/api/status`, and optional Prometheus `/metrics`.
- **Upgrade machinery** in `internal/upgrade`: release polling, SHA-3 checksum verification, optional detached ML-DSA-65 signature verification, and a validator-signed activation scheduler.

**Status:** `Implemented` for the node runtime, consensus, storage, sync, and current APIs. `Partial` for staking power propagation, shielded verification, upgrade proposal ingress, oracle, and rollup.

**What it is not.** It is not a wallet, exchange matching engine, payment processor, identity provider, cloud database, or a REST/gRPC `/v1` service. Those capabilities are either in sibling repositories or absent.

---

## 2. Why was OENEXA Node created?

There is no committed decision log or ADR in this repository that records a founding moment. The honest answer is therefore an evidence-backed reconstruction from code, comments, configuration, and sibling ecosystem artifacts.

The node exists to provide the **settlement and validation substrate** that the rest of OENEXA can assume:

1. **A sovereign native asset with deterministic monetary rules.** `internal/core/types.go` defines `ONXC`, 9 decimals, `OneONXC = 1_000_000_000`, and `MaxSupply = 100_000_000 * OneONXC`. `internal/core/tokenomics.go` defines premine, halving, and circulating supply helpers. `Status: Implemented` for arithmetic helpers; `Partial` for monetary-policy governance because no live on-chain monetary voting path is wired.

2. **Post-quantum authentication at the base layer.** Normal account ownership is derived from ML-DSA-65 public keys and signatures: `Transaction.Sign()`, `Transaction.Verify()`, `crypto.DeriveAddress()`, and `crypto.AddressSize`/`PublicKeySize` semantics. `Status: Implemented` for transaction signing; `Partial` for shielded cryptography because no production verifier is registered.

3. **A deterministic shared state machine.** Canonical big-endian `signingPayload()` includes `ChainID`; blocks commit to `MerkleRoot` and `StateRoot`; `ProcessProposal()` previews state with `PreviewRoot()` before voting. `Status: Implemented`.

4. **A network that applications can query without understanding LevelDB or P2P.** JSON-RPC 2.0 and Rosetta 1.4.14 expose balances, blocks, transactions, supply, fees, and construction flows. `Status: Implemented` with deliberate limitations such as `HistoricalBalanceLookup: false`.

5. **A base layer for OENEXA products.** Sibling repositories model ONXC pairs, RPC URLs, native payment rails, and identity allowlists, but mostly without completed node clients. `Status: Partial` as ecosystem evidence; the node itself is `Implemented`.

6. **An upgrade and governance hook that is safer than ad hoc binary replacement.** The scheduler requires signed proposals, a minimum activation delay, and `> 2/3` validator agreement; the manager verifies checksums and optionally signatures. `Status: Partial` because no production P2P/RPC/CLI ingress for proposals was found.

---

## 3. What problems does it solve?

| Problem | Current mechanism | Status | Auditor-visible anchor |
|---|---|---|---|
| Double-spending of a native bearer asset | Account balances plus strict nonce checks in `ApplyTransaction()` | `Implemented` | `internal/state/transition.go`, `ApplyTransaction()` |
| Unauthorized state changes | Canonical transaction hash, ML-DSA-65 signature verification, address derived from public key | `Implemented` | `internal/core/transaction.go`, `BasicValidate()`, `Verify()` |
| Chain-ID confusion and replay across networks | `ChainID` is inside `signingPayload()`; `ValidateForChain()` rejects mismatches | `Implemented` | `internal/core/transaction.go`, `internal/core/genesis.go` |
| Divergent validator state | Deterministic execution, `StateRoot`, `ProcessProposal()` preview before voting | `Implemented` | `internal/consensus/engine.go`, `ProcessProposal()` |
| Validator equivocation | Votes are height/round scoped; conflicting signed votes become evidence; evidence is verified and slashed on commit | `Implemented` | `internal/consensus/engine.go`, `ProcessVote()`, `commitWithResultsLocked()` |
| Transaction spam and unbounded memory | Mempool size/byte caps, per-sender queue cap, RBF bump, base-fee floor, 1 MiB tx data cap | `Implemented` | `internal/mempool/mempool.go`, `internal/core/types.go` |
| Congestion pricing and fee burn | Base fee adjusts around 50% utilization; base fee is burned, tip goes to validator | `Implemented` | `internal/core/fee.go`, `internal/state/transition.go` |
| Local persistence and restart | Two LevelDB databases, block/receipt/state writes, tip recovery, schema migration | `Implemented` | `internal/storage/statestore.go`, `internal/storage/blockchain.go`, `internal/node/node.go` |
| Keeping a new node in sync | P2P sync stream with block signature, parent hash, Merkle/gas/state-root validation before apply | `Implemented` | `internal/sync/syncer.go` |
| Application integration | JSON-RPC 2.0, Rosetta 1.4.14, status/probes, optional metrics | `Implemented` | `internal/rpc/server.go`, `internal/rosetta/handler.go` |
| Release supply-chain diligence | SHA-3 checksum and optional detached ML-DSA-65 signature before apply | `Partial` | `internal/upgrade/manager.go`, `applyRelease()` |
| Validator delegation bookkeeping | `TxStake`/`TxUnstake` move balance into deterministic bond accounts | `Partial` | `internal/state/transition.go`, `applyStake()`, `applyUnstake()` |
| Privacy | Shielded note/nullifier/tree primitives and fail-closed verifier hook exist | `Partial` | `internal/shielded/*`, `internal/state/transition.go` |

The node does **not** solve every problem a production blockchain ecosystem normally has. The gaps are listed next.

---

## 4. What problems does it not solve?

| Problem not solved | Honest status | Closest current behavior |
|---|---|---|
| Custodial wallet UX, seed phrases shown to users, transaction construction UX | `Not implemented / no code evidence` in the node | `internal/keystore/keystore.go` protects the node's validator key; wallet products are separate |
| Exchange order books, matching, settlement netting, or custody accounting | `Not implemented / no code evidence` in the node | Exchange repo models ONXC pairs but no node client was found |
| FIAT payment orchestration, chargebacks, merchant onboarding | `Not implemented / no code evidence` in the node | Payment repo models `ONXC_NATIVE`; no broadcast/query path found |
| Identity issuance, JWT/RFC 9068 validation, SPIFFE enforcement | `Not implemented / no code evidence` in the node | RPC has optional static Bearer token auth; identity repo has allowlist entries only |
| REST/gRPC `/v1` APIs | `Not implemented / no code evidence` | Current APIs are JSON-RPC 2.0 at `/`, Rosetta routes, probes/status, optional Prometheus |
| PostgreSQL, MongoDB, Cassandra, Kafka, CloudEvents, Vault, ArgoCD, Cosign | `Not implemented / no code evidence` | Current storage is LevelDB; deployment is Compose/Docker/K8s assets; upgrade checks use SHA-3 and optional ML-DSA-65 |
| Production shielded transactions | `Partial` / effectively `Not implemented / no code evidence` in production wiring | Verifier is nil by default; shielded paths return `ErrShieldedPoolDisabled`; tests inject stubs |
| Production rollup proofs | `Partial` | `internal/rollup/sequencer.go` defaults to `ComputeDevBatchProof` |
| Oracle price feeds consumed by consensus or contracts | `Not implemented / no code evidence` for direct integration | `internal/oracle/node.go` exists but no node/API wiring was established |
| On-chain DAO governance or monetary-policy voting | `Not implemented / no code evidence` | Upgrade proposals exist; monetary constants are compiled code |
| Automatic chain reorganization / fork-choice recovery | `Not implemented / no code evidence` | Sync rejects divergent blocks; no rollback or reorg algorithm exists |
| Formal adversarial safety proof or benchmarked throughput guarantee | `Not implemented / no code evidence` | `FeeComparisonTable()` and `TPSLimit` are illustrative, not benchmark results |
| Database encryption, mTLS, TLS 1.3 enforcement inside the node process | `Not implemented / no code evidence` | Keystore encryption and optional Caddy TLS termination exist; stale threat-model claims are not authority |

Stale documents in the repository claim several of these as current controls. Those claims are explicitly rejected here unless current code proves them.

---

## 5. Who are the intended users?

This is inferred from the interfaces and configuration surface. The repository does not include a formal user-persona document.

| User | What they need from the node | Evidence | Status |
|---|---|---|---|
| Validator operator | Run a validator, protect an ML-DSA-65 key, vote, receive tips/rewards | `internal/node/node.go`, `internal/consensus/signer.go`, `configs/mainnet.toml` | `Implemented` |
| Full-node operator | Store and serve the chain without validating with a validator key | `cmd/node/main.go`, `internal/sync/syncer.go`, `configs/testnet.toml` | `Implemented` |
| Application / backend developer | Query balances, blocks, receipts, supply, fees; submit signed transactions | `internal/rpc/api.go`, `internal/rpc/types.go` | `Implemented` |
| Rosetta integrator | Use standardized Data and Construction APIs | `internal/rosetta/handler.go` | `Implemented` with limitations |
| Exchange / custody engineer | Deposit detection, withdrawal broadcast, supply visibility | Node has transaction and balance APIs; exchange repo has pair models only | `Partial` |
| Wallet engineer | Address balance, nonce, gas price, broadcast | Node has RPC methods; wallet repo has an RPC URL but no found use in `src` | `Partial` |
| SRE / auditor | Health probes, status endpoint, optional metrics, reproducible config | `internal/rpc/server.go`, `internal/metrics/metrics.go`, CI and deployment assets | `Partial` because alerting/RBAC/HPA are not implemented |
| Protocol researcher | Inspect deterministic rules, BFT steps, post-quantum primitives | Core/consensus/state packages | `Implemented` as code evidence; not a formal specification |

---

## 6. What are the primary use cases?

1. **Join a network and validate blocks.** `Start()` loads config, opens LevelDB, hydrates state, loads the chain, constructs the validator set, creates the consensus engine with a persistent signer, wires P2P, and starts loops. `Status: Implemented`.

2. **Submit a transfer or contract transaction.** `onxc_sendRawTransaction` / `eth_sendRawTransaction` accept gob-encoded hex transactions, validate basic structure and state, add to the mempool, and broadcast over P2P. `Status: Implemented` for the node path; client encoding support outside the node is `Partial`.

3. **Query account and chain state.** Methods such as `onxc_getBalance`, `onxc_getTransactionCount`, `onxc_blockHeight`, `onxc_blockByHeight`, `onxc_getTransactionReceipt`, and supply/fee helpers are dispatched in `internal/rpc/api.go`. `Status: Implemented`.

4. **Use Rosetta-compatible integrations.** Data routes expose network, account, block, and mempool information; construction routes support payloads and signed transactions. `Status: Implemented` with `HistoricalBalanceLookup: false`, `MempoolCoins: false`, gob-encoded transaction blobs, and `SignatureType: "dilithium"`.

5. **Deploy and call WASM contracts.** `TxDeploy` and `TxCall` execute through `internal/vm` using wazero with deterministic gas instrumentation and host functions. `Status: Implemented` in code; ecosystem tooling is `Partial`.

6. **Stake and unstake ONXC.** `TxStake` and `TxUnstake` move funds into deterministic bond accounts. `Status: Partial`: bonded balances are implemented, but validator voting power is initialized from config and not derived from those bonds.

7. **Perform shielded operations.** Transaction types and state hooks exist; verifier is nil by default and tests use stubs. `Status: Partial`, production privacy is `Not implemented / no code evidence`.

8. **Synchronize a new or lagging node.** P2P sync requests blocks, verifies each block before applying, persists receipts and state, updates the tip, purges committed transactions, and injects blocks into the consensus window. `Status: Implemented`.

9. **Observe and upgrade a deployment.** Probes/status, optional Prometheus, Docker/K8s assets, CI, and release polling exist. `Status: Partial` because auto-apply is risky, proposal ingress is unwired, and no complete rebuild/backup/alerting system is in code.

---

## 7. What are the non-goals?

These are inferred from the architecture boundary, not from a signed product charter.

- **Do not become an application-layer product.** The node provides primitives; UX and business logic belong in wallet, exchange, payment, and AI services.
- **Do not externalize consensus correctness to a database cluster.** LevelDB is local and deterministic; there is no replicated SQL/NoSQL state backend.
- **Do not accept informal client encodings as canonical.** Canonical hashing and signatures are protocol-critical; gob is an API transport representation, not the canonical signature payload.
- **Do not treat roadmap claims as deployed controls.** JWT, Kafka, Vault, ArgoCD, Cosign, REST/gRPC `/v1`, mTLS, HPA, and RBAC are not current node behavior.
- **Do not make privacy automatic.** Shielded operations fail closed when no verifier is registered.
- **Do not guarantee fair transaction ordering.** The proposer orders transactions; fee priority influences selection but is not a fairness or MEV-resistance guarantee.
- **Do not provide automatic reorgs.** The node advances a single canonical tip and rejects divergent blocks; recovery from a corrupted or forked disk is an operator problem.
- **Do not benchmark performance from constants.** Block gas limit and illustrative TPS fields are design parameters, not measured throughput.

---

## 8. What principles guided the design?

1. **Canonical determinism.** `signingPayload()`, `BlockHeader.Encode()`, `MerkleRoot`, `StateRoot`, and integer arithmetic are explicit and big-endian where consensus-critical. `Status: Implemented`.

2. **Validate at every boundary.** `BasicValidate()`, `ValidateForChain()`, `ProcessProposal()`, sync validation, mempool `ValidateTxState()`, and RPC body/batch caps all reject malformed or unsafe input. `Status: Implemented`.

3. **Fail closed on missing security dependencies.** Shielded transactions return `ErrShieldedPoolDisabled` when the verifier is nil. `Status: Implemented`.

4. **Post-quantum-first identity.** Addresses are SHA-3-256 of ML-DSA-65 public keys; signatures are ML-DSA-65; upgrade releases can use detached ML-DSA-65 signatures. `Status: Implemented` for normal signing, `Partial` for broader ecosystem coverage.

5. **Local, inspectable durability.** Two LevelDB directories separate blocks/receipts from state; the tip pointer and schema version are explicit keys. `Status: Implemented`.

6. **Pay for execution.** Intrinsic gas, base fee, priority tip, gas refunds, burn accounting, and block gas limits are enforced in state transition. `Status: Implemented`.

7. **Small, reproducible deployment unit.** Pinned builder, scratch runtime, non-root UID, static binary, Compose/K8s manifests, and CI checks support a narrow supply chain. `Status: Implemented` for assets; `Partial` for end-to-end GitOps.

8. **Graceful extension points.** VM, shielded verifier, delegation manager, oracle, and rollup packages exist as hooks. `Status: Partial` where not wired into the node runtime.

9. **Do not advertise unproven controls.** This document rejects stale threat-model and roadmap claims unless code backs them. `Status: Implemented` as documentation policy.

---

## 9. Why is this architecture chosen?

The rationale is inferred from the code shape; there is no recorded architecture decision record.

- **Monolithic full node.** Consensus, state, storage, mempool, APIs, and P2P run in one process. This reduces serialization boundaries and makes deterministic replay easier. The cost is a larger process and tighter coupling between upgrades and compatibility.
- **LevelDB local storage.** A key-value store with explicit prefixes is sufficient for an account trie, block index, and receipts. It avoids inventing a distributed database while making the node's durability boundary clear: the local disk is authoritative for that node.
- **Round-based BFT-style consensus.** A 2-second target block interval and 4-second round timeout fit a protocol that votes on block hashes and requires `> 2/3` voting power. The design favors finality-by-commit over longest-chain probabilistic confirmation.
- **Account model plus sparse Merkle state root.** Balances, nonces, code hashes, and shielded state fit a mutable account trie; `StateRoot` lets validators agree on execution results without exchanging the full state.
- **In-process WASM VM.** wazero is dependency-light and supports deterministic gas instrumentation through host functions. The wall-clock timeout is a secondary watchdog, not the source of consensus determinism.
- **JSON-RPC + Rosetta rather than a bespoke SDK-only API.** These surfaces let ordinary HTTP clients and accounting integrations consume the chain. The selected `eth_*` aliases reduce friction for Web3-style callers without claiming EVM equivalence.
- **Static bearer token rather than identity-derived JWT.** Config has a single `RPCConfig.AuthToken` compared in constant time. It is simple and auditable; it is not federated identity.
- **Release polling plus scheduler rather than fully on-chain upgrade state.** The manager can verify artifacts; the scheduler can coordinate validator intent. The missing gossip/RPC ingress makes this `Partial`, not complete governance.

---

## 10. What alternatives were considered?

**No evidence exists that a formal alternatives analysis was performed.** There is no ADR directory, decision log, or comparison document in the node repository that says “we considered X and chose Y.”

The following table lists alternatives visible in stale docs, roadmap files, or conventional blockchain designs. They are **conceptual alternatives only** and must not be read as historical decisions.

| Alternative visible in the ecosystem or stale docs | Evidence in current node repo | Status of “considered” claim |
|---|---|---|
| REST/gRPC `/v1` with OpenAPI | `API.md` mentions REST/gRPC `/v1`; current server has JSON-RPC 2.0 and Rosetta routes | `Not implemented / no code evidence` |
| JWT/RFC 9068 auth from identity service | `API.md` and stale threat model mention it; current code has static Bearer token only | `Not implemented / no code evidence` |
| Kafka/CloudEvents | Stale docs mention them; no imports or producers/consumers in runtime | `Not implemented / no code evidence` |
| Vault | Stale docs mention it; keystore is local file with Argon2id + AES-256-GCM | `Not implemented / no code evidence` |
| PostgreSQL/MongoDB/Cassandra | No such drivers in `go.mod`; LevelDB is used | `Not implemented / no code evidence` |
| ArgoCD GitOps and Cosign | Stale ROADMAP mentions GitOps; CI uses `docker compose` on VPS and GHCR push; no Cosign verification | `Not implemented / no code evidence` |
| Proof-of-work longest chain | No PoW code; consensus engine votes on hashes | `Not implemented / no code evidence` as an implemented alternative |
| EVM/Solidity contracts | WASM/wazero VM is implemented; no EVM bytecode path | `Not implemented / no code evidence` as an implemented alternative |
| UTXO accounting | Account balances/nonces are implemented | `Not implemented / no code evidence` as an implemented alternative |
| Production shielded pool with audited verifier | Types and hooks exist; verifier nil by default | `Partial` |

---

## 11. Why were alternatives rejected?

There is no recorded rejection rationale. The only defensible answer is to infer consequences from what the code chose.

| Alternative | Inferred reason it was not adopted | Evidence boundary |
|---|---|---|
| Replicated SQL/NoSQL database | Would add operational and determinism complexity; local LevelDB with explicit keys is simpler and auditable | Inference from `internal/storage` and `go.mod` |
| REST/gRPC `/v1` | Current code favors one HTTP server with JSON-RPC 2.0 plus Rosetta; stale `/v1` docs are unsupported | Inference from `internal/rpc/server.go` |
| JWT/RFC 9068 | Node has no identity-service integration; a static token avoids external trust dependencies but is not federated | Inference from `internal/config/config.go` and `internal/rpc/server.go` |
| Kafka/CloudEvents | No event bus exists; P2P topics and RPC are the only distribution mechanisms in code | Inference from `internal/p2p` |
| Vault | Local keystore is self-contained; this creates a local key-custody burden | Inference from `internal/keystore` |
| PoW longest chain | Current consensus votes and slashes equivocation; no hash-rate path exists | Inference from `internal/consensus` |
| EVM/Solidity | WASM VM with host functions and gas instrumentation is implemented instead | Inference from `internal/vm` |
| Automatic reorgs | Node advances a canonical tip and rejects divergent blocks; rollback would complicate state and receipts | Inference from `internal/sync` and `internal/node` |
| Automatic shielded transactions | Missing verifier causes fail-closed errors; this avoids accepting unverified proofs | Directly visible in `ErrShieldedPoolDisabled` |

These are architectural explanations, not a recovered vote or decision record.

---

## 12. How does it compare with Bitcoin, Ethereum, Solana, Avalanche, Polygon, Cosmos, and Hyperledger?

**Comparison caveat.** Every cell below is **conceptual and design-level**. This repository contains no benchmark suite, no cross-chain test harness, and no measured latency/throughput comparison. Numeric fields in OENEXA code such as `BlockGasLimit`, `BlockIntervalSec`, `FeeComparisonTable()`, and `TPSLimit` are parameters or illustrative helpers, not benchmark evidence. Statements about other chains are general architectural knowledge, not claims verified by this repository.

| Chain | Architecture | Consensus | State model | Smart contracts | Crypto | Governance | Deployment | Maturity |
|---|---|---|---|---|---|---|---|---|
| **OENEXA Node** (`Implemented` core; `Partial` extensions) | Single-process Go full node; JSON-RPC 2.0, Rosetta 1.4.14, libp2p; LevelDB local store | Round-robin proposer with propose/prevote/precommit/commit; voting-power `> 2/3` quorum; equivocation evidence; 2s target, 4s round timeout | Account-based balances/nonces/code hashes; sparse Merkle `StateRoot`; snapshots and dirty buffers | wazero WASM with deterministic gas instrumentation and host functions | ML-DSA-65 tx/validator signatures; SHA-3 addresses/hashes; Argon2id + AES-256-GCM keystore; ML-KEM-768 evidence in shielded note code | Signed upgrade proposals and scheduler exist, but production proposal ingress is unwired; no on-chain monetary DAO | Pinned Docker builder, scratch runtime, Compose, Caddy gateway, K8s base/prod overlays; VPS Compose deploy in CI | Early: version `1.0.0` default, protocol version 1; many extension points and stale docs; no benchmark proof |
| **Bitcoin** | Decentralized full nodes; UTXO ledger; P2P block/tx relay | Proof-of-work longest valid chain | UTXO set, not account balances | Limited scripting, not general-purpose compiled contracts | ECDSA and Schnorr/Taproot; SHA-256 PoW | BIPs and social consensus; no on-chain upgrade vote | Full nodes, miners, mining pools | Long-lived, high-assurance, conservative changes |
| **Ethereum** | Account-based world computer; EVM; diverse clients | Proof-of-stake with slots/epochs and finality gadget | Accounts with balances, nonces, storage tries, code | Solidity/Vyper compiled to EVM bytecode; extensive tooling | secp256k1, BLS validator signatures, Keccak | EIPs, core developer and community process; on-chain governance limited | Many client implementations, public and permissioned networks | Mature ecosystem, frequent upgrades, large application surface |
| **Solana** | Monolithic high-throughput runtime; parallel execution with account locks | Proof-of-History ordering with Tower BFT-style voting | Accounts with data owned by programs | Rust/C programs deployed on-chain | Ed25519 and SHA-256 variants | Foundation/validator governance plus on-chain improvements | Validators with high hardware requirements | Mature but operationally demanding; performance often benchmarked outside any single repo |
| **Avalanche** | Primary network plus subnets; EVM-compatible C-Chain | Snow family of repeated subsampling consensus protocols | Per-chain ledgers; EVM account model on C-Chain | Solidity on C-Chain; custom VMs on subnets | secp256k1, BLS in consensus layers | Subnet governance plus protocol upgrades | Validators, subnet deployments, EVM tooling | Mature multi-chain platform |
| **Polygon** | Ethereum-scaling ecosystem; PoS sidechain and zkEVM variants | PoS validator set for sidechain; ZK proof systems for zkEVM contexts | Ethereum-like account model | Solidity/EVM and ZK-oriented execution | Ethereum-style secp256k1/BLS; ZK cryptography in zkEVM | Polygon governance and EIP-aligned processes | Validators, bridges, zkEVM sequencers/provers | Mature ecosystem; architecture differs by Polygon component |
| **Cosmos** | App-chain ecosystem; Tendermint/CometBFT consensus engine; IBC | BFT consensus with validator set and finality | Application-defined state, often multistore/IAVL | CosmWasm/WASM or app-specific modules | secp256k1 commonly; Tendermint/CometBFT validator keys | On-chain proposal voting per zone | Independent app chains, validators, relayers | Mature ecosystem; security is app-chain-specific |
| **Hyperledger** | Permissioned enterprise frameworks (Fabric, Sawtooth, etc.) | Pluggable/ordering service; Raft/BFT-style options depending framework | Channel-ledger or framework-specific world state | Chaincode/smart contracts with enterprise permissions | X.509 identities and conventional crypto; no universal scheme | Consortium governance, membership service providers | Permissioned enterprise deployments | Mature in enterprise permissioned settings |

**What the comparison does and does not prove.** OENEXA shares BFT and account-state ideas with Cosmos/Ethereum-like systems, uses WASM like several modern chains, and differs most clearly in this codebase by ML-DSA-65 addresses/signatures, canonical chain-ID-bound payloads, local LevelDB, and Rosetta plus `eth_*` aliases. It does **not** demonstrate better throughput, finality latency, security, or decentralization than the listed systems.

---

## 13. What makes OENEXA unique?

Uniqueness here means “distinctive in this codebase,” not a claim of global novelty.

1. **Post-quantum signing is the default account primitive.** Normal transactions use ML-DSA-65 rather than secp256k1/Ed25519. Addresses are SHA-3-256 of the public key. `Status: Implemented`.

2. **Chain identity is signed, not inferred.** `signingPayload()` includes `ChainID`, and `ValidateForChain()` rejects mismatches. `Status: Implemented`.

3. **BFT-style commit plus explicit state preview.** `ProcessProposal()` verifies proposer, linkage, evidence, tx signatures, Merkle root, gas/burn/base-fee consistency, and `PreviewRoot()` before a vote can commit. `Status: Implemented`.

4. **EIP-1559-style burn with a hard supply cap.** Base fee is burned, tip is separate, and nominal supply is capped at 100M ONXC. `Status: Implemented` for arithmetic; the written 90M/100M ideal must be distinguished from exact integer right-shift behavior in code.

5. **WASM execution with deterministic gas instrumentation.** wazero host functions expose state, balance, transfer, caller, block height, value, and gas. `Status: Implemented`.

6. **Fail-closed privacy extension.** Shielded types, notes, nullifiers, commitment tree, and turnstile exist, but unavailable verifiers block shielded state transitions instead of accepting weak proofs. `Status: Partial`.

7. **Rosetta and Web3-like aliases on one HTTP server.** Rosetta 1.4.14 routes and selected `eth_*` methods coexist with native `onxc_*` methods. `Status: Implemented`.

8. **Validator-signed upgrade scheduling plus artifact verification.** The combination of quorum/timelock/veto and checksum/signature checks is distinctive, though production proposal ingress is missing. `Status: Partial`.

---

## 14. What makes OENEXA difficult to build?

| Difficulty | Why it is hard | Evidence |
|---|---|---|
| Large post-quantum signatures | ML-DSA-65 public keys are 1952 bytes, signatures 3309 bytes; every tx/vote/upgrade signature increases bandwidth, storage, and hash work | `internal/crypto`, `internal/core/transaction.go`, `internal/consensus/vote.go` |
| Canonical serialization | A single byte-order or field-order mistake changes hashes and breaks signature verification across all nodes | `Transaction.signingPayload()`, `BlockHeader.Encode()`, `signingBytes()` |
| Deterministic state roots | Any map iteration, non-deterministic float, or host call difference produces divergent `StateRoot` | `internal/state/statedb.go`, `internal/mpt/mpt.go`, `ProcessProposal()` |
| WASM determinism | Gas must be deterministic; wall-clock timeout alone is unsafe for consensus | `internal/vm/vm.go`, `internal/vm/metering.go` |
| BFT liveness under 2s blocks | 2s target, 4s round timeout, and 15s future-drift tolerance leave little room for slow networks or clocks | `internal/consensus/engine.go` |
| Quorum and equivocation handling | Votes must be isolated by height/round; duplicate or cross-round votes must not manufacture quorum | `consensus/validator.go`, `engine.go` |
| Local persistence atomicity | Block, receipts, state, and tip must be written in a defensible order and recovered after partial writes | `internal/node/node.go`, `internal/sync/syncer.go`, `internal/storage` |
| Application compatibility | Gob-encoded transactions, 9-decimal integer amounts, and Rosetta limitations must be understood by clients | `internal/rpc/api.go`, `internal/rosetta/handler.go` |
| Upgrade trust | Auto-applying a binary is powerful; checksum helps, but signature checks are only required when trusted keys are configured | `internal/upgrade/manager.go` |
| Privacy correctness | Nullifier reuse, commitment tree consistency, and proof verification need production-grade circuits and audits | `internal/shielded`, `ErrShieldedPoolDisabled` |
| Ecosystem integration gaps | Sibling repos model ONXC but mostly lack real node clients; address formats and event assumptions differ | Sibling repo evidence in Part 2 |

---

## 15. What assumptions does OENEXA make?

| Assumption | Enforced, inferred, or open? | Consequence if false |
|---|---|---|
| Validators use ML-DSA-65 keys and derive addresses from them | `Implemented`: node config validates key length and address derivation | Node fails startup or rejects votes/blocks |
| Genesis configuration is identical across validators | `Implemented` partially: node builds genesis from config and persists it; no automated genesis hash exchange is described | Peers build different chains and fail sync/consensus |
| More than 2/3 of voting power is honest and available | `Implemented` in quorum check; trust assumption is inherent to BFT | Safety/liveness can fail; minority partitions cannot commit |
| Local clocks are loosely synchronized | `Implemented`: `MaxFutureBlockDrift = 15s` in sync/consensus validation | Valid future blocks may be rejected or liveness may degrade |
| LevelDB files are durable and not tampered with | `Implemented` dependency; physical durability is an operational assumption | State corruption or forged local history breaks the node |
| WASM execution is deterministic across supported platforms | `Implemented` design; formal cross-platform proof is `Not implemented / no code evidence` | Validators could compute different state roots |
| Applications use integer nano-ONXC and 9 decimals | `Implemented` in core constants; client discipline is required | Rounding errors or wrong amounts |
| Clients can serialize transactions in gob for APIs | `Implemented` transport behavior | RPC/Rosetta submissions fail even if signatures are valid |
| Base fee and gas rules are understood by wallets/exchanges | `Implemented` in state transition | Underpriced transactions are rejected |
| Release URL and configured trusted keys are correct | `Implemented` configuration; trust in GitHub/operator config is external | Wrong binary could be downloaded; signature check only helps if keys are configured |
| Staking balances should affect consensus power | `Open gap`: bond accounts exist, but validator power is config-initialized | Stakeholders may expect delegation to change voting power when it does not |
| Shielded proofs will be supplied by an audited verifier | `Implemented` fail-closed gate; verifier absence is production gap | Shielded transactions fail |
| No automatic reorg is needed | `Implemented` single-tip design; recovery is manual | Divergent histories require operator intervention |

---

## 16. What dependencies does OENEXA have?

**Direct Go module dependencies** from `go.mod`:

- `github.com/BurntSushi/toml` — configuration parsing (`internal/config`).
- `github.com/cloudflare/circl` — post-quantum cryptography primitives used by `internal/crypto`.
- `github.com/libp2p/go-libp2p`, `go-libp2p-pubsub`, `github.com/multiformats/go-multiaddr` — P2P networking and GossipSub.
- `github.com/syndtr/goleveldb` — local persistence.
- `github.com/tetratelabs/wazero` — WASM runtime.
- `github.com/prometheus/client_golang` — optional metrics.
- `github.com/spf13/cobra` — CLI commands.
- `golang.org/x/crypto` — supporting crypto primitives.
- `github.com/onsi/ginkgo/v2` and `github.com/onsi/gomega` — test tooling.

**Indirect dependencies** include big-integer/key-generation helpers, multiaddr codecs, secp256k1 and other libp2p transitives, Prometheus helpers, and semver parsing. They are build/runtime transitives, not evidence of EVM or JWT support.

**Runtime and operational dependencies:**

- Local writable directories for `blocks` and `state`, created with `0o700` in `internal/node/node.go`.
- A validator keystore file and password, or an ephemeral wallet when no password is supplied.
- Seed/bootstrap peers for joining the network; seed names are configured in `configs/mainnet.toml` and `configs/testnet.toml`.
- GitHub Releases API for upgrade checks when upgrade polling is enabled. The intentional default URL points to `oenexa-explore`.
- Optional Prometheus/Grafana profile in production Compose.
- Caddy gateway in `docker-compose.prod.yml` for public TLS termination.
- CI toolchain in `.github/workflows/ci.yml`: `go mod verify`, `go build -mod=readonly ./...`, `go vet`, `gosec`, `govulncheck`, optional lint, race tests, fuzz smoke tests, GHCR image push, and VPS Compose deployment.

**Not dependencies.** The node does not import sibling repos and does not require PostgreSQL, MongoDB, Cassandra, Kafka, Vault, ArgoCD, Cosign, or an identity service at runtime.

---

## 17. What would happen if OENEXA disappeared tomorrow?

This is a consequence analysis, not a code-tested scenario. Two cases matter.

**Case A — repository and maintainers disappear, but validators keep running.** Existing binaries can continue producing and validating blocks. State remains in local LevelDB. APIs continue for connected clients. However:

- No new releases means upgrade manager checks fail or report no usable release.
- Security fixes, compatibility patches, and documentation stop.
- New operators cannot reliably reproduce genesis/config unless they already have snapshots and keys.
- Sibling products lose a maintained protocol reference even if their current RPC URLs still work.

**Case B — all nodes disappear.** The chain stops. Blocks are no longer produced, RPC queries become stale or unreachable, P2P topics go quiet, and the tip pointer in each LevelDB installation becomes the last known state.

**Ecosystem consequences**

| Surface | Likely effect | Evidence basis |
|---|---|---|
| Exchange | ONXC pairs and balances cannot be settled or confirmed; withdrawal broadcast unavailable if no node client exists anyway | Exchange repo models pairs; no node client found |
| Wallet | Keys may still exist, but balance queries and broadcast fail | Wallet RPC URL declared but not used in found `src` |
| Payment services | `ONXC_NATIVE` rail loses settlement finality | Payment repo models rail; no node broadcast found |
| Identity | Allowlisting `oenexa-node` becomes meaningless without a node | Identity repo policy mention only |
| AI / OX Engine | Conceptual blockchain-oracle references lose grounding | No direct node integration found |
| Auditors/operators | Local DB snapshots become the only forensic source | Storage design is local LevelDB |

Disappearance of the source repository is not equivalent to immediate cryptographic failure; it is a continuity, governance, and trust failure.

---

# PART 2 — Vision and ecosystem

## 18. Why does the project exist?

From an ecosystem perspective, the project exists to provide a **single, verifiable settlement layer** beneath OENEXA products. The sibling repositories model assets, payments, identity, and AI tooling, but they need a canonical chain for:

- Account balances and nonces.
- Transaction ordering and finality.
- Supply and fee facts.
- Block/receipt history.
- Validator identity and upgrade coordination.

The node is the component that turns those needs into executable rules. Its existence is justified by the gap between “products that talk about ONXC” and “a deterministic machine that commits ONXC state.” `Status: Implemented` for the base layer; `Partial` for completed product integrations.

---

## 19. What long-term vision does it support?

**Implemented foundation.** The code supports a long-term vision of a sovereign, post-quantum Layer-1 with:

- Native ONXC with hard-capped nominal supply and fee burn.
- Deterministic WASM execution.
- BFT-style validator coordination.
- Local, auditable storage.
- Standard-ish integration surfaces: JSON-RPC 2.0 and Rosetta 1.4.14.
- Upgrade scheduling and artifact verification hooks.
- Extension points for shielded transfers, delegation, oracle, and rollup.

**Aspirational / roadmap claims.** The following are not deployed controls in this repository and must not be presented as such:

- Production audited shielded pool. `Status: Partial` / production verifier `Not implemented / no code evidence`.
- Production rollup STARK proofs. Current sequencer path uses `ComputeDevBatchProof`.
- Direct oracle consumption by consensus or contracts. `Not implemented / no code evidence`.
- REST/gRPC `/v1`, JWT/RFC 9068, Kafka/CloudEvents, Vault, ArgoCD, Cosign, mTLS, HPA, RBAC. `Not implemented / no code evidence`.
- Full DAO governance or on-chain monetary policy. `Not implemented / no code evidence`.

The long-term vision is therefore credible as a **foundation**, not as a statement that every planned product is live.

---

## 20. How does it fit within the OENEXA ecosystem?

The node is the **base settlement and validation layer**. Sibling repos sit above it as clients, front ends, policy systems, or domain services.

| Ecosystem layer | Role relative to node | Current coupling |
|---|---|---|
| OENEXA Exchange | Needs chain confirmation, deposit/withdrawal finality, supply data | `Partial`: pair models exist; node RPC client not found |
| OENEXA Wallet | Needs balance/nonce/gas queries and transaction broadcast | `Partial`: RPC URL declared; found source does not use it |
| OENEXA AI | Could consume chain facts through an oracle abstraction | `Partial`: hardcoded oracle label; no node API call found |
| OX Engine | Could execute or coordinate compute tied to chain state | `Not implemented / no code evidence` for direct integration |
| Identity Service | Could govern operator access and validator identity | `Partial`: allowlist mentions node; node does not validate JWT/SPIFFE |
| Payment Services | Need native ONXC rail settlement | `Partial`: rail modeled; no node broadcast/query found |
| Explorer/indexer | Could consume blocks/receipts from RPC | `Partial`: node has data APIs; no explorer repo evidence in this volume |
| Governance tooling | Could submit upgrade proposals/votes | `Partial`: scheduler exists; ingress unwired |

The node does not import any sibling repository. Ecosystem fit is architectural and contractual, not a compiled dependency.

---

## 21. How does it support OENEXA Exchange, OENEXA Wallet, OENEXA AI, OX Engine, Identity Service, and Payment Services?

### OENEXA Exchange

- **Sibling evidence:** `oenexa-exchange/api/v1/openapi.json`, `src/service/ExchangeService.ts`, and tests model `ONXC/USDT` trading concepts.
- **Node capability:** JSON-RPC balance/supply/block/transaction methods, Rosetta block/account data, and transaction broadcast hooks exist.
- **Actual integration evidence:** pair/asset modeling only. No direct node RPC call, broadcast client, or confirmation listener was found in the inspected exchange source.
- **Status:** `Partial`.
- **Gap:** Deposit finality, withdrawal signing, hot-wallet custody, and reorg handling are not implemented against the node.

### OENEXA Wallet

- **Sibling evidence:** `oenexa-wallet/.env.example` and `docker-compose.yml` declare `OENEXA_RPC_URL=http://localhost:8545`.
- **Node capability:** `onxc_getBalance`, `onxc_getTransactionCount`, `onxc_gasPrice`, and `onxc_sendRawTransaction` align with wallet needs.
- **Actual integration evidence:** configuration variable exists; no use found in inspected `src`. `BlockchainDepositListener` expects externally emitted events rather than reading node receipts directly. `MpcVaultService` derives an EVM-like `0x...` address that does not match the node's SHA-3-256 ML-DSA-65 address derivation.
- **Status:** `Partial`; address-format alignment is `Not implemented / no code evidence`.
- **Gap:** Wallet must adopt ML-DSA-65 key handling, canonical gob transaction encoding, and node-derived addresses.

### OENEXA AI

- **Sibling evidence:** `oenexa-ai-core/application/src/main/java/com/oenexa/application/cognitive/OenexaToolExecutionEngine.java` contains a hardcoded `post_quantum_blockchain_oracle` label; repository-indexing references also mention blockchain concepts.
- **Node capability:** `internal/oracle/node.go` exists, and JSON-RPC exposes chain/supply data.
- **Actual integration evidence:** no direct node API call or oracle consumption path was established.
- **Status:** `Partial` for concept; `Not implemented / no code evidence` for integration.
- **Gap:** Define what oracle facts are signed, how they are queried, and whether consensus or WASM contracts can consume them.

### OX Engine

- **Sibling evidence:** no direct node/blockchain integration was found in the inspected repository.
- **Node capability:** WASM VM and transaction interfaces could support compute coordination.
- **Status:** `Not implemented / no code evidence`.
- **Gap:** Specify an execution contract, authentication model, and result commitment format before claiming support.

### Identity Service

- **Sibling evidence:** `oenexa-identity/src/service/ZeroTrustServiceGuard.ts` contains SPIFFE allowlist entries naming `oenexa-node`.
- **Node capability:** RPC auth is a static configured Bearer token compared with constant-time equality; no identity-service JWT validation exists.
- **Status:** `Partial`.
- **Gap:** Either keep node auth explicitly local/static or implement and document a real identity integration. Do not describe JWT/RFC 9068 as current node behavior.

### Payment Services

- **Sibling evidence:** `oenexa-pay/README.md`, `api/v1/openapi.json`, `src/domain/types.ts`, and `src/service/PaymentService.ts` model `ONXC_NATIVE`.
- **Node capability:** balance/nonce/fee/broadcast APIs can support a native rail.
- **Actual integration evidence:** rail modeling exists; no node RPC broadcast or confirmation path was found.
- **Status:** `Partial`.
- **Gap:** Payment finality rules, fee estimation, address encoding, and failed-transaction reconciliation must be implemented against real node APIs.

---

## 22. What future products depend on it?

| Future product | Dependency on node | Current node support | Status |
|---|---|---|---|
| Exchange settlement service | Finalized balances and transaction receipts | Balance/receipt/block APIs exist | `Partial` |
| Wallet and custody tooling | Nonce, gas price, address rules, broadcast | RPC methods exist; client alignment gap | `Partial` |
| Payment rails | Native ONXC transfer finality and fee predictability | Transfer execution and fee APIs exist | `Partial` |
| Explorer / indexer | Blocks, receipts, indexed transactions | Block store and RPC block methods exist | `Partial` |
| Rollup service | L1 settlement, data availability, proof verification | Sequencer types and dev proof exist; verifier integration absent | `Partial` |
| Oracle service | Signed facts consumable by contracts or apps | Oracle package exists; no node wiring | `Not implemented / no code evidence` |
| Shielded privacy product | Commitment tree, nullifiers, verifier | Primitives exist; verifier nil by default | `Partial` |
| Governance dashboard | Proposal/vote status and activation height | Scheduler exists; no public ingress/API | `Partial` |
| Identity-gated operator platform | Validator identity and access policy | Static RPC token; identity allowlist only in sibling repo | `Partial` |

---

## 23. What business risks exist?

| Risk | Why it matters | Evidence |
|---|---|---|
| Early maturity | Default version `1.0.0`, protocol version 1, stale docs, and many unwired extension points reduce confidence for regulated partners | `internal/upgrade/version.go`, `internal/core/types.go`, repo docs |
| Integration gap | Products model ONXC but do not demonstrably talk to the node | Sibling repo evidence in section 21 |
| Token perception risk | Hard cap and burn claims are strong; exact code emission differs from ideal written arithmetic | `internal/core/tokenomics.go` integer halving |
| Throughput/performance claims | No benchmark suite; illustrative TPS fields could be mistaken for guarantees | `internal/core/fee.go`, absence of cross-chain harness |
| Upgrade operational risk | Auto-apply can replace the running binary; signature enforcement depends on configured trusted keys | `internal/upgrade/manager.go` |
| Release dependency | Upgrade checks depend on a GitHub Releases URL with intentional rename path | `internal/config/config.go`, `internal/upgrade/release.go` |
| API compatibility risk | Gob transport, Rosetta limitations, and selected `eth_*` aliases may create client assumptions not covered by a formal compatibility contract | `internal/rpc`, `internal/rosetta` |
| Governance credibility | Validator-signed upgrade scheduler exists, but no production proposal ingress was found | `internal/upgrade`, `internal/p2p` |
| Documentation drift | Stale docs advertise REST/gRPC, JWT, Kafka, Vault, ArgoCD, Cosign, and controls that do not exist | `API.md`, `ROADMAP.md`, `security/threat-model.md` versus source |
| Ecosystem dependency concentration | If node maintainers disappear, apps have no canonical settlement implementation | Section 17 analysis |

---

## 24. What technical risks exist?

| Risk | Technical detail | Status |
|---|---|---|
| Quorum/liveness failure | Consensus requires `> 2/3` voting power; partitions below quorum cannot commit | `Implemented` behavior, inherent BFT assumption |
| Round/time sensitivity | 2s blocks, 4s round timeout, 15s future-drift limit may be brittle under latency | `Implemented` constants |
| In-memory vote state | Vote maps are round-scoped and in-memory; restart behavior for in-flight votes is not persistence-backed | `Partial` robustness |
| No reorg mechanism | Divergent blocks are rejected; no rollback/fork-choice path exists | `Not implemented / no code evidence` |
| State persistence ordering | Block/receipt/state/tip writes must remain ordered; partial failure recovery is narrow tip recovery, not general rollback | `Implemented` with operational risk |
| WASM nondeterminism | Deterministic gas exists, but `DefaultCallTimeout` is a watchdog; cross-platform determinism needs ongoing testing | `Partial` |
| Shielded verifier absence | Shielded paths fail closed; production privacy is unavailable | `Partial` |
| Staking power gap | `TxStake`/`TxUnstake` book balances, but validator voting power comes from config | `Partial` |
| Upgrade ingress gap | Scheduler and manager exist; no production P2P/RPC/CLI proposal submission found | `Partial` |
| Release signature optionality | Detached ML-DSA-65 signature is required only when trusted keys are configured | `Partial` control |
| Rosetta limitations | `HistoricalBalanceLookup: false`, `MempoolCoins: false`, gob blobs, placeholder peer IDs | `Implemented` limitations |
| RPC exposure | Mainnet config listens on `0.0.0.0:8545` with CORS `["*"]`; auth token is optional | `Implemented` configuration risk |
| Metrics exposure | Metrics are disabled by default but listen on `0.0.0.0:9090` when enabled | `Implemented` configuration risk |
| Address-format mismatch | Wallet's EVM-like address derivation conflicts with node derivation | Sibling evidence, `Partial` integration |
| Benchmark absence | No measured TPS/latency/finality comparison | `Not implemented / no code evidence` |

---

## 25. What legal risks exist?

This is risk identification, not legal advice.

| Risk | Description | Evidence boundary |
|---|---|---|
| Securities/token classification | Premine allocations, block rewards, staking concepts, and hard-supply marketing may attract regulatory scrutiny depending on jurisdiction | `internal/core/tokenomics.go`, `internal/state/transition.go` |
| Misleading post-quantum claims | ML-DSA-65 is implemented for normal signing; broad “quantum-safe system” claims would overstate shielded, identity, and release paths | Core crypto evidence versus gaps |
| Custody and key management | Validator keys are local files encrypted with Argon2id + AES-256-GCM; operational loss/theft has legal consequences | `internal/keystore/keystore.go` |
| AML/sanctions for exchange and payment rails | ONXC transfer support can be used by regulated products; node itself has no KYC/AML controls | Sibling repo models; node has no identity integration |
| Privacy regulation | Shielded primitives exist; if activated, data-retention and lawful-access obligations need analysis | `internal/shielded`, fail-closed verifier gap |
| Audit and assurance claims | No production-grade formal audit, current threat model controls, or benchmark evidence is present in code | Stale threat model versus source |
| Supply-chain liability | Auto-apply with optional signature verification creates a need for release signing policy and operator consent | `internal/upgrade/manager.go` |
| Documentation misrepresentation | Stale API/security docs could create contractual or compliance claims the node cannot meet | `API.md`, `ROADMAP.md`, `security/threat-model.md` |
| Cross-border deployment | Public P2P and RPC endpoints may trigger data-protection or infrastructure rules depending on jurisdiction | P2P/RPC configuration |

---

## 26. What operational risks exist?

| Risk | Operational detail | Current mitigation | Gap |
|---|---|---|---|
| Local disk as single source of truth | Blocks, state, receipts, and tip live in local LevelDB | Directory permissions `0o700`, schema migration, tip recovery | No built-in replication, backup, or restore tool in runtime code |
| Validator key loss or exposure | Validator identity is a local keystore file | Argon2id + AES-256-GCM, ephemeral wallet option | Password delivery and HSM/KMS production policy are not fully specified; KMS signer exists in code/tests but node startup uses local signer |
| Public RPC exposure | Mainnet config uses `0.0.0.0:8545`, CORS `*` | Optional Bearer token, rate limits, body cap, batch cap, security headers | Auth is off unless configured; no JWT/federation |
| Upgrade surprises | Manager can auto-apply verified releases | SHA-3 checksum, optional ML-DSA-65 signature, scheduler version match | Auto-apply must be governed; proposal ingress is unwired |
| Seed dependency | Bootstrapping relies on configured seed peers | Multiple seeds in mainnet/testnet configs | No decentralized discovery guarantee |
| Observability gaps | Probes/status and optional Prometheus exist | `/healthz`, `/livez`, `/readyz`, `/api/status`, `/metrics` | No alerting rules, dashboards, or SLO enforcement in node code |
| Deployment drift | CI deploys via VPS `docker compose -f docker-compose.prod.yml` | Pinned builder, scratch runtime, non-root image, Caddy gateway | K8s base/prod overlays exist but no ArgoCD/GitOps; stale docs claim otherwise |
| Resource exhaustion | Large but bounded tx/body/batch/mempool limits | 4 MiB body, batch 100, 1 MiB tx data, 64 MiB mempool bytes, 100k entries | No dynamic admission control beyond configured limits |
| Log-dependent debugging | Consensus, sync, upgrade, and node events are logged as text | Structured fields in log lines | No centralized log pipeline in code |
| Chain divergence | No reorg/fork-choice recovery | Sync rejects invalid/divergent blocks | Manual intervention required for local corruption or persistent split |

---

# PART 3 — Blockchain fundamentals in OENEXA terms

## 27. What is a blockchain?

**Junior definition.** A blockchain is a shared ledger replicated by multiple computers. Transactions are grouped into blocks; each block points to the previous block; participants use rules and consensus to agree on which blocks are valid.

**Implementation detail.** In OENEXA, the ledger is a deterministic state machine:

1. Clients submit signed transactions.
2. Validators check them against state.
3. A proposer builds a block containing ordered transactions and evidence.
4. Validators verify the block and vote by voting power.
5. On `> 2/3` precommit quorum, the block commits.
6. The node applies state transitions, writes receipts/state/tip to LevelDB, and broadcasts the block.

The chain is the hash-linked sequence of committed blocks. The state is the current result of applying all transactions in that sequence. `Status: Implemented`.

---

## 28. How does OENEXA blockchain work?

```mermaid
flowchart TD
    A[Client signs tx<br/>canonical payload includes ChainID] --> B[RPC / Rosetta submission<br/>gob-encoded hex]
    B --> C[BasicValidate + ValidateTxState<br/>signature, nonce, balance, gas, base fee]
    C --> D[Mempool<br/>per-sender queue, priority, RBF]
    D --> E[Proposer selects PendingForBlock<br/>BuildBlock]
    E --> F[BlockHeader<br/>PrevHash, MerkleRoot, StateRoot,<br/>GasUsed, BaseFee, BurnedFees]
    F --> G[ProcessProposal<br/>proposer sig, linkage, evidence, tx sigs,<br/>gas/burn/root checks, PreviewRoot]
    G --> H[Prevote quorum > 2/3 voting power]
    H --> I[Precommit quorum > 2/3 voting power]
    I --> J[Commit<br/>apply state, slash evidence, purge pool]
    J --> K[OnBlockCommitted<br/>build receipts, persist block,<br/>persist state, update tip]
    K --> L[Broadcast block + sync to peers]
    L --> M[LoadChain on restart / IBD on new node]
```

Important properties:

- **Canonical payload:** transaction hash is computed over explicit big-endian fields including `ChainID`.
- **Consensus identity:** validators sign with ML-DSA-65; addresses derive from public keys.
- **State commitment:** `StateRoot` is computed from the sparse Merkle trie preview, then persisted on commit.
- **Fee commitment:** `BaseFee` and `BurnedFees` are header fields checked during proposal and sync validation.
- **Receipts:** `BuildReceipts()` turns `TxResult` values into persisted receipts.
- **P2P:** accepted blocks are broadcast; lagging nodes validate before applying.

`Status: Implemented` for the normal path. Absent or partial pieces are shielded verification, staking power propagation, proposal ingress, oracle consumption, and reorg recovery.

---

## 29. What are blocks?

**Junior definition.** A block is a container for a batch of transactions plus metadata that links it to the previous block and proves who proposed it.

**OENEXA block anatomy** from `internal/core/block.go`:

- `EquivocationEvidence` entries: proof that a validator signed conflicting votes at the same height/round/vote type.
- `BlockHeader` fields:
  - `Version`
  - `Height`
  - `PrevHash`
  - `MerkleRoot`
  - `StateRoot`
  - `Timestamp`
  - `ValidatorAddr`
  - `GasUsed`
  - `GasLimit`
  - `BaseFee`
  - `BurnedFees`
- `Txs`: ordered transactions.
- Validator signature over `signingBytes()`, which covers the header and evidence.

`ValidateBasic()` checks version, gas limit, gas used, minimum base fee, and hash consistency. `VerifyValidatorSig()` checks the ML-DSA-65 signature. `ProcessProposal()` adds contextual checks: expected height, correct proposer, parent linkage, timestamp rules, evidence validity, transaction signatures, Merkle root, gas/burn/base-fee consistency, and state-root preview.

`Status: Implemented`.

---

## 30. What are transactions?

**Junior definition.** A transaction is a signed instruction that changes state: send value, deploy code, call code, stake, unstake, shield, unshield, or shielded-transfer.

**OENEXA transaction types** from `internal/core/types.go`:

| Value | Type | Meaning |
|---|---|---|
| `0x01` | `TxTransfer` | Transparent ONXC transfer |
| `0x02` | `TxDeploy` | Deploy WASM bytecode |
| `0x03` | `TxCall` | Call a deployed contract |
| `0x04` | `TxStake` | Bond ONXC to a validator account |
| `0x05` | `TxUnstake` | Unbond ONXC |
| `0x06` | `TxShield` | Transparent to shielded pool |
| `0x07` | `TxUnshield` | Shielded pool to transparent |
| `0x08` | `TxShieldedTransfer` | Shielded to shielded |

**Rules:**

- `signingPayload()` is canonical big-endian and includes `ChainID`.
- `Sign()` uses ML-DSA-65.
- `Verify()` derives `From` as SHA-3-256 of the public key.
- `ValidateForChain(expectedChainID)` rejects wrong-chain transactions.
- `BasicValidate()` enforces version 1, positive chain ID, valid type, data cap, gas floor/overflow, positive timestamp, key/signature sizes, signature validity, and hash consistency.
- `MaxTxDataSize` is 1 MiB; `MinGasPrice` is 1 nano-ONXC/gas; transfer gas is 21.

**Transport note.** RPC/Rosetta accept gob-encoded hex transactions. Gob is an API representation, not the canonical signed byte sequence.

`Status: Implemented` for the transaction model; shielded execution is `Partial` in production.

---

## 31. What is state?

**Junior definition.** State is the current snapshot of all balances, nonces, contract code references, and protocol-specific records that the chain agrees on.

**OENEXA state contains:**

- Accounts with `Balance`, `Nonce`, and `CodeHash` (`internal/state/account.go`).
- Contract bytecode stored by code hash (`internal/state/statedb_vm.go`).
- A sparse Merkle trie (`internal/mpt/mpt.go`) used to compute `StateRoot`.
- Bond accounts derived from staker and validator addresses (`BondAccountAddress()`).
- Shielded pool balance, nullifiers, and note commitments in the same state layer.
- Dirty buffers and snapshots so execution can be speculative or reverted without writing LevelDB.

State is not the blockchain history. History is blocks and receipts; state is the latest computed result. `Status: Implemented`.

---

## 32. How is state stored?

The node opens two LevelDB databases in `internal/node/node.go`:

- `blocks` directory: blocks, receipts, transaction index, `tip`, `meta:schema_version`.
- `state` directory: account/code/shielded prefixes managed by `internal/storage/statestore.go`.

Mechanics:

- `state.DB` keeps dirty accounts/code in memory and flushes through `CommitAndFlush()` or `StateStore.SaveState()`.
- `StateStore.LoadState()` hydrates the trie on restart.
- `Migrate()` and `meta:schema_version` provide schema checks/migrations.
- `PreviewRoot()` computes a state root without persistent writes, used by proposal validation.
- Shielded pool fields are serialized alongside state; no external database is involved.

`Status: Implemented`. There is no database encryption, replication, or remote storage in the node.

---

## 33. How are balances tracked?

- Unit: 1 ONXC = 1,000,000,000 nano-ONXC (`OneONXC`), with 9 decimals.
- Nominal cap: `MaxSupply = 100_000_000 * OneONXC`.
- Genesis: premine split among genesis validators; aggregate does not exceed `GenesisPremine` (`internal/core/genesis.go`).
- Account balances are `uint64`; transfer, refund, fee, and bond arithmetic uses `bits.Add64`/`bits.Mul64` overflow checks.
- Emission helpers: `BlockReward()`, `CirculatingSupply()`, halving by integer right-shift. The written 90M/100M ideal is a mathematical description; exact code emission is slightly lower because of integer truncation.
- Fees: `gasUsed * tx.GasPrice` is collected; `gasUsed * baseFee` is burned; the remainder is `ValidatorTip` (`internal/state/transition.go`).
- Staking: bond accounts hold staked balances; validator voting power is still config-initialized, not derived from bonds.
- Shielded pool: state tracks a separate pool balance and commitments/nullifiers.

`Status: Implemented` for balance arithmetic; `Partial` for staking power and shielded usability.

---

## 34. How are transfers processed?

1. Client signs a `TxTransfer` with canonical payload and ML-DSA-65.
2. RPC decodes gob hex and calls `sendRawTransaction`; `BasicValidate()` runs.
3. `mempool.ValidateTxState()` checks balance/nonce/gas/base fee; `Mempool.Add()` enforces size, bytes, per-sender queue, and RBF rules.
4. Proposer selects transactions through `PendingForBlock()` and builds a block.
5. Validators run `ProcessProposal()`, including `PreviewRoot()`.
6. On commit, `ApplyTransaction()`:
   - checks intrinsic gas and remaining block gas;
   - rejects gas price below base fee;
   - checks overflow, balance, and nonce;
   - pre-deducts max gas cost and increments nonce;
   - calls `applyTransfer()`;
   - refunds unused gas;
   - splits burned fee and validator tip;
   - returns a `TxResult` used to build the receipt.
7. Block, receipts, state, and tip are persisted.

`Status: Implemented`.

---

## 35. How is transaction ordering guaranteed?

**Junior definition.** Ordering means everyone agrees on which transaction comes before another, because order affects balances and nonces.

In OENEXA:

- The proposer chooses transactions from the mempool. `PendingForBlock()` prioritizes by fee-related ordering and per-sender constraints.
- The ordered list is committed to the block's `MerkleRoot`.
- Validators vote on the block hash; a block only commits after precommit quorum.
- The block hash therefore binds the transaction order.

**What is not guaranteed:**

- No global fair-ordering protocol.
- No MEV mitigation.
- No claim that fee priority is the only ordering rule.
- No replay of a different order for an already committed block.

`Status: Implemented` for deterministic intra-block ordering; fair ordering is `Not implemented / no code evidence`.

---

## 36. How is consistency guaranteed?

Consistency relies on several layers:

1. **Same inputs.** All validators must use the same genesis, chain ID, validator keys, and protocol rules.
2. **Canonical bytes.** Transactions and headers are serialized deterministically before hashing/signing.
3. **Deterministic execution.** State transition rules, integer arithmetic, and WASM instrumentation are designed to produce identical roots.
4. **Proposal validation.** `ProcessProposal()` rejects bad linkage, proposer, evidence, signatures, roots, and fee fields before voting.
5. **Quorum.** Blocks commit only after `> 2/3` voting-power precommits.
6. **Sync validation.** Syncing nodes independently verify signatures, parent hash, timestamps, transaction basics, Merkle root, gas/burn/base fee, and state root before applying.
7. **Persistence discipline.** State flush and tip update are ordered, with narrow recovery of an uncommitted tip pointer.

**Limits.** This is not a formal proof. It assumes honest `> 2/3` voting power, clock drift within configured bounds, deterministic WASM across deployments, and compatible configs/binaries.

`Status: Implemented` with stated assumptions.

---

## 37. How is data integrity protected?

| Data | Protection | Status |
|---|---|---|
| Transactions | Canonical hash, ML-DSA-65 signature, `ChainID`, `BasicValidate()` | `Implemented` |
| Blocks | Hash, `PrevHash`, `MerkleRoot`, `StateRoot`, validator signature | `Implemented` |
| Votes | Signed votes, height/round scoping, equivocation detection | `Implemented` |
| State | Sparse Merkle root, preview before commit, LevelDB persistence | `Implemented` |
| Receipts | Built from execution results and persisted with blocks | `Implemented` |
| Release artifacts | SHA-3 checksum; optional detached ML-DSA-65 signature when trusted keys configured | `Partial` |
| Validator key file | Argon2id + AES-256-GCM keystore | `Implemented` |
| Wallet backup | Checksummed hex with HKDF-SHA3-256 passphrase derivation | `Implemented` |
| RPC access | Optional static Bearer token with constant-time compare, rate limits, body/batch caps, security headers | `Implemented` with optional auth |
| Public transport | Caddy TLS gateway in production Compose | `Implemented` deployment asset; internals are not mTLS |

There is no Cosign verification, no database encryption, and no JWT/RFC 9068 validation in the node.

---

## 38. How is immutability achieved?

Immutability is practical, not physical:

- Each block commits to `PrevHash`, so changing an old block changes every descendant hash.
- `MerkleRoot` binds transaction contents and order.
- `StateRoot` binds execution results.
- Validator signatures and quorum votes make a different history require new signatures from `> 2/3` voting power.
- Syncing nodes re-verify these commitments instead of trusting the sender.
- Receipts are persisted with blocks for auditability.

A local operator with filesystem access could edit LevelDB bytes, but the edited node would fail its own consistency checks or disagree with peers. `Status: Implemented` as consensus-level immutability; `Not implemented / no code evidence` for hardware-backed or append-only storage immutability.

---

## 39. How are forks handled?

**Junior definition.** A fork occurs when different valid-looking histories exist at the same height.

In OENEXA:

- Competing proposals at the same height are handled inside consensus rounds. Validators vote for one hash; a block commits only after precommit quorum.
- Votes are isolated by height, round, and vote type; cross-round votes cannot be combined.
- Equivocation evidence is deterministic: if a validator signs conflicting votes, evidence is queued, verified, included in a block, and slashed on commit.
- Sync rejects blocks whose parent hash, state root, signature, timestamp, gas fields, or Merkle root do not match the local canonical tip.

**What is not implemented:** a longest-chain rule, fork-choice function, automatic branch switch, or user-facing fork resolution tool.

`Status: Partial` — consensus prevents many forks from committing, but persistent fork recovery is not implemented.

---

## 40. How are chain reorganizations handled?

**Explicit answer:** `Not implemented / no code evidence`.

There is no reorg algorithm in the node:

- No cumulative difficulty or fork-choice score is maintained.
- Vote maps are in-memory and round-scoped.
- The engine advances a canonical chain via `appendChainLocked()`.
- Sync only accepts the next block when `PrevHash` matches the persisted tip; divergent next blocks are rejected.
- Startup `loadChain()` follows the persisted tip; `node.go` can recover an uncommitted tip when `tip+1` already matches parent hash and state root, but that is not a reorganization.
- No API or CLI is present to roll back blocks and recompute state.

Operational consequence: if a node has persisted a bad-but-self-consistent branch, or if validators split persistently, recovery requires coordinated manual intervention outside the implemented node behavior.

---

## 41. How are chain upgrades handled?

There are three distinct mechanisms.

### 41.1 Version and artifact upgrade path

`internal/upgrade/manager.go`:

- Polls the configured release URL, defaulting to `https://api.github.com/repos/oenexa/oenexa-explore/releases/latest`.
- Compares semantic versions with compiled `Current()`.
- If `AutoApply` is enabled, downloads the release, recomputes the on-disk SHA-3 checksum, checks it against metadata, optionally fetches `<DownloadURL>.sig` and verifies ML-DSA-65 against configured trusted keys, then applies the binary.
- If no trusted keys are configured, the detached signature check is not required.
- `AllowDowngrade` is available but off by default.

`Status: Partial`: verification code exists, but operational safety depends on configuration.

### 41.2 Validator-scheduled activation

`internal/upgrade/scheduler.go`:

- Proposals are signed with ML-DSA-65 and keyed by target version and activation height.
- Validators are checked against the authorized validator set.
- Vetoed versions are rejected.
- One height per version per voter is enforced.
- Quorum is strictly `3*count > 2*totalVoters`.
- `MinActivationDelay` prevents immediate activation; default config sets 86,400 seconds.
- `OnBlock(height)` triggers the ready callback at the target height.
- `Manager.OnUpgradeReady()` applies only a release whose version matches the scheduled proposal.

`Status: Partial`: scheduler and tests exist; no production P2P topic, RPC method, or CLI command for submitting proposals/votes was found. `Manager.AddProposal()` is referenced in tests, not in the wired node path.

### 41.3 Storage and protocol changes

- `internal/storage.BlockStore.Migrate()` and `meta:schema_version` handle local schema migration.
- `ProtocolVersion = 1` and `ChainID = 1` are compiled constants.
- A hardfork registry exists in `internal/contracts/mainnet`, but no production node path consults `IsHardforkActive()`. `Status: Test-only` for node behavior.

The node does not currently implement height-gated protocol forks as part of consensus or state execution.

---

## 42. How is version compatibility maintained?

**Junior definition.** Version compatibility means nodes only accept data produced by rules they understand.

Current compatibility controls:

- **Transaction version:** `BasicValidate()` accepts version 1; canonical payload includes `ChainID`.
- **Chain identity:** `ValidateForChain()` and config validator-key checks reduce wrong-network acceptance.
- **Block version:** `ValidateBasic()` checks block version.
- **Genesis continuity:** node persists genesis and loads chain from persisted tip rather than rebuilding blindly on restart.
- **Storage schema:** `Migrate()` and `meta:schema_version` support local migration.
- **Release semantics:** scheduled upgrades match semantic versions before applying.
- **API surface:** selected `eth_*` aliases and Rosetta 1.4.14 give clients stable-looking entry points, but no formal compatibility matrix exists.
- **Intentional rename references:** release URL and Compose image names are preserved exactly.

**Gaps:**

- No production hardfork activation path is wired from `internal/contracts/mainnet`.
- No compatibility negotiation between peers is described.
- No automated rule for rejecting peers running an incompatible protocol version beyond block/transaction validation.
- Mismatched genesis or validator keys will usually produce rejected blocks/votes or a stalled network.

`Status: Partial` — compatibility is maintained by strict validation and stable constants, not by a full negotiated versioning system.

---

## Source anchors

| Area | Anchor | What it proves |
|---|---|---|
| Runtime assembly | `internal/node/node.go`, `New()`, `Start()`, `OnBlockCommitted`, `loadChain()` | Storage, genesis, VM, consensus, P2P, RPC wiring |
| CLI | `cmd/node/main.go`, Cobra commands | Node entrypoint and command surface |
| Config | `internal/config/config.go`, `Config`, `RPCConfig`, `UpgradeConfig` | Defaults, auth, rate limits, upgrade URL, intentional rename |
| Network configs | `configs/mainnet.toml`, `configs/testnet.toml`, `configs/docker-devnet.toml` | Chain IDs, ports, peers, metrics, upgrade settings |
| Core units | `internal/core/types.go`, `NanoONXC`, `OneONXC`, `MaxSupply`, gas constants, `ProtocolVersion`, `ChainID` | Native asset and protocol constants |
| Transactions | `internal/core/transaction.go`, `signingPayload()`, `Sign()`, `Verify()`, `ValidateForChain()`, `BasicValidate()` | Canonical signing and validation |
| Blocks | `internal/core/block.go`, `BlockHeader`, `EquivocationEvidence`, `ValidateBasic()`, `VerifyValidatorSig()` | Block structure and integrity |
| Genesis | `internal/core/genesis.go`, `DefaultGenesisConfig()`, `Build()` | Premine allocation and validator bootstrap |
| Fees | `internal/core/fee.go`, `NextBaseFee()`, `FeeComparisonTable()` | Fee adjustment; illustrative comparison helper |
| Tokenomics | `internal/core/tokenomics.go`, `BlockReward()`, `CirculatingSupply()` | Emission helpers and integer halving |
| Consensus engine | `internal/consensus/engine.go`, `ProcessProposal()`, `ProcessVote()`, `commitWithResultsLocked()` | Proposal validation, voting, commit |
| Quorum | `internal/consensus/validator.go`, `HasQuorum()` | Strict `> 2/3` voting-power quorum |
| Signer | `internal/consensus/signer.go`, `LocalSigner`, `KMSSigner`, high-water marks | Vote signing and equivocation prevention |
| Delegation | `internal/consensus/delegation.go`, `DelegationManager` | Delegation/reward logic largely unwired in runtime |
| State | `internal/state/statedb.go`, `account.go`, `transition.go`, `statedb_vm.go` | Accounts, snapshots, execution, shielded hooks |
| Staking bookkeeping | `internal/state/transition.go`, `BondAccountAddress()`, `applyStake()`, `applyUnstake()` | Bond accounts; no consensus-power derivation |
| Trie | `internal/mpt/mpt.go` | Sparse Merkle state root |
| Storage | `internal/storage/blockchain.go`, `statestore.go`, `Migrate()` | LevelDB keys, receipts, tip, schema version |
| Mempool | `internal/mempool/mempool.go`, `ValidateTxState()`, `Add()`, `PendingForBlock()` | State checks, RBF, caps, ordering input |
| VM | `internal/vm/vm.go`, `internal/vm/metering.go`, `NewVM()`, `Deploy()`, `Call()` | wazero WASM, host functions, gas instrumentation |
| P2P | `internal/p2p/node.go`, topic constants, `BroadcastVote()` | GossipSub topics, streams, peer gating |
| Sync | `internal/sync/syncer.go`, `New()`, `SetValidatorSet()`, block validation path | IBD/catch-up validation and commit |
| RPC server | `internal/rpc/server.go`, `NewServer()`, auth/rate/CORS/probes | JSON-RPC HTTP surface and controls |
| RPC methods | `internal/rpc/api.go`, `Dispatch()` | Current `onxc_*` and `eth_*` methods |
| Rosetta | `internal/rosetta/handler.go`, routes and options | Rosetta 1.4.14 behavior and limitations |
| Metrics | `internal/metrics/metrics.go` | Optional Prometheus instrumentation |
| Upgrade manager | `internal/upgrade/manager.go`, `check()`, `applyRelease()`, `OnUpgradeReady()` | Release verification and auto-apply |
| Upgrade scheduler | `internal/upgrade/scheduler.go`, `Proposal`, `AddProposal()`, `OnBlock()` | Quorum, timelock, veto, activation |
| Shielded | `internal/shielded/note.go`, `turnstile.go`, `nullifier.go`, `tree.go`; `internal/state/transition.go`, `ErrShieldedPoolDisabled` | Shielded primitives and fail-closed gate |
| Oracle / rollup | `internal/oracle/node.go`, `internal/rollup/sequencer.go`, `internal/rollup/l1_bridge.go` | Package-level extensions; dev proof path |
| CI | `.github/workflows/ci.yml` | Build, vet, security scans, tests, GHCR push, VPS deploy |
| Deployment | `Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml`, `deploy/base/*`, `deploy/overlays/production/*` | Static image, non-root runtime, Caddy, K8s manifests |
| Sibling evidence | `oenexa-exchange/api/v1/openapi.json`, `oenexa-wallet/.env.example`, `oenexa-ai-core/.../OenexaToolExecutionEngine.java`, `oenexa-identity/src/service/ZeroTrustServiceGuard.ts`, `oenexa-pay/api/v1/openapi.json` | Ecosystem context only; not node integration proof |

---

## Coverage checklist

| Assigned question | Section |
|---|---|
| What is OENEXA Node? | 1 |
| Why was OENEXA Node created? | 2 |
| What problems does it solve? | 3 |
| What problems does it not solve? | 4 |
| Who are the intended users? | 5 |
| What are the primary use cases? | 6 |
| What are the non-goals? | 7 |
| What principles guided the design? | 8 |
| Why is this architecture chosen? | 9 |
| What alternatives were considered? | 10 |
| Why were alternatives rejected? | 11 |
| How does it compare with Bitcoin, Ethereum, Solana, Avalanche, Polygon, Cosmos, and Hyperledger? | 12 |
| What makes OENEXA unique? | 13 |
| What makes OENEXA difficult to build? | 14 |
| What assumptions does OENEXA make? | 15 |
| What dependencies does OENEXA have? | 16 |
| What would happen if OENEXA disappeared tomorrow? | 17 |
| Why does the project exist? | 18 |
| What long-term vision does it support? | 19 |
| How does it fit within the OENEXA ecosystem? | 20 |
| How does it support OENEXA Exchange, OENEXA Wallet, OENEXA AI, OX Engine, Identity Service, and Payment Services? | 21 |
| What future products depend on it? | 22 |
| What business risks exist? | 23 |
| What technical risks exist? | 24 |
| What legal risks exist? | 25 |
| What operational risks exist? | 26 |
| What is a blockchain? | 27 |
| How does OENEXA blockchain work? | 28 |
| What are blocks? | 29 |
| What are transactions? | 30 |
| What is state? | 31 |
| How is state stored? | 32 |
| How are balances tracked? | 33 |
| How are transfers processed? | 34 |
| How is transaction ordering guaranteed? | 35 |
| How is consistency guaranteed? | 36 |
| How is data integrity protected? | 37 |
| How is immutability achieved? | 38 |
| How are forks handled? | 39 |
| How are chain reorganizations handled? | 40 |
| How are chain upgrades handled? | 41 |
| How is version compatibility maintained? | 42 |
