# OENEXA Node Threat Model

Scope: the current `oenexa-node` process, its local LevelDB stores, its
operator-controlled configuration, its libp2p mesh, its JSON-RPC/Rosetta HTTP
surfaces, and its release-upgrade path. This is a retrospective, code-backed
model. It describes implemented controls, partial controls, test-only controls,
and open gaps. It does not assume a hardware wallet, a secret manager, or a
formal ADR process exists unless current code proves it.

Scope boundary: `oenexa-node` (`Go 1.27.5`, Phase `7.10` codebase).

## 1. Assets and adversarial goals

| Asset | Why it matters | Current protection state | Closest code anchors |
|:--|:--|:--|:--|
| Validator ML-DSA-65 private key | Signs blocks, votes, and upgrade proposals; libp2p identity is deterministically derived from it, so theft also yields the peer identity. | **Partial**: encrypted keystore with Argon2id + AES-256-GCM; optional password via `ONXC_PASSWORD`; local signing with persistent anti-slashing high-water marks; optional `[kms] enabled = true` HTTP KMS signer (`OpenPersistentKMSSigner`). | `internal/keystore/keystore.go`, `internal/consensus/signer.go`, `internal/node/init_consensus.go`, `internal/p2p/node.go` |
| Consensus correctness | BFT commit order and state root must agree across validators. | **Implemented / Partial**: 2s blocks, 4s round timeout, >2/3 quorum, `ValidateForChain`, proposal replay, deterministic evidence/slashing, plus wired `DelegationManager` (`DefaultEpochBlocks = 100`). Baseline validator admission still starts from `[chain].validators`. | `internal/consensus/engine.go`, `internal/consensus/validator.go`, `internal/node/init_consensus.go`, `internal/config/config.go` |
| LevelDB block and state data | Contains canonical chain, indexes, receipts, account trie, code, shielded commitments/nullifiers. | **Implemented**: schema version gate, synced writes at commit, checksummed backups, offline verify/reindex. Backups exclude keys and signer HWM. | `internal/storage/blockchain.go`, `internal/storage/statestore.go`, `internal/storage/db.go` (`Backup`, `RestoreBackup`), `internal/node/maintenance.go` |
| RPC/Rosetta availability and integrity | Client-facing query and transaction submission path. | **Partial**: optional static Bearer token, per-IP token bucket, body/batch limits, timeouts, security headers, probes. Shipped mainnet config leaves token empty and CORS wildcard. | `internal/rpc/server.go`, `internal/rpc/api.go`, `internal/rosetta/handler.go`, `configs/mainnet.toml` |
| WASM execution isolation | Contracts must not exhaust host memory/CPU or mutate state outside deterministic rules. | **Partial**: 512 KiB bytecode cap, 16 MiB memory page limit, deterministic gas instrumentation, 5s watchdog, snapshot rollback. Module cache has no eviction policy. | `internal/vm/vm.go`, `internal/vm/metering.go`, `internal/vm/host.go`, `internal/state/transition.go` |
| Upgrade authenticity | Replace the running binary only with verified code. | **Partial**: SHA3-256 required and rechecked; optional detached ML-DSA-65 signature only when maintainer keys are configured; timelock/quorum scheduler exists but has no production proposal ingress; shipped mainnet config sets no trusted key and `auto_apply = false`. | `internal/upgrade/manager.go`, `internal/upgrade/downloader.go`, `internal/upgrade/scheduler.go`, `configs/mainnet.toml` |
| Shielded-pool invariants | Turnstile conservation (`transparent + shielded == total`) and nullifier uniqueness must hold. | **Implemented (Fail-Closed Default)**: state accounting, BN254 Groth16 circuits (`internal/zk`), and `require_audit_manifest` ML-DSA-65 verification gate (`init_zk.go`) exist; defaults keep `[zk] enabled = false` (fail-closed) pending external audit & public MPC ceremony. | `internal/state/transition.go` (`ErrShieldedPoolDisabled`), `internal/node/init_zk.go`, `internal/zk/*.go`, `internal/shielded/note.go` |
| Operational observability | Operators need to detect stalls, peer loss, and bad upgrades. | **Partial**: probes/status and separate optional Prometheus server; no distributed traces, no formal chaos harness, no published TPS SLA. | `internal/rpc/server.go`, `internal/metrics/metrics.go`, `cmd/healthcheck/main.go` |

Adversarial goals are: sign equivocating or unauthorized consensus messages;
stop or fork liveness; exhaust RPC, P2P, or VM resources; read or tamper with
local persistent data; install an unauthenticated binary; mint shielded value
by bypassing proof verification; and hide malicious activity from operators.

## 2. Trust boundaries

```mermaid
flowchart LR
    subgraph EXT["External Trust Zones"]
        direction TB
        Wallet["Wallet / Exchange / Browser"]
        Peer["libp2p Peers & Seeds"]
        GH["GitHub Releases Host"]
    end

    subgraph EDGE["Operator Edge"]
        direction TB
        Caddy["Caddy TLS Gateway"]
        Prom["Prometheus Scraper"]
    end

    subgraph NODE["Node Trust Boundary"]
        direction TB
        HTTP["RPC / Rosetta / Probes"]
        P2P["libp2p + GossipSub + Syncer"]
        Core["BFT Engine + Mempool + wazero VM"]
        State["StateDB / 256-bit SMT"]
        DB[("LevelDB blocks + state")]
        Upgrade["Upgrade Manager + Metrics"]
        Keys["keystore.json + HWM"]
    end

    subgraph HOST["Host / Operator Zone"]
        FS["Filesystem, Env, CLI"]
    end

    Wallet --> Caddy --> HTTP
    Wallet -.->|"direct RPC if open"| HTTP
    Peer <--> P2P --> Core
    HTTP --> Core
    Core --> State --> DB
    Core --> DB
    Upgrade --> DB
    GH -.->|"release + checksum + .sig"| Upgrade
    Prom -.->|"unauth /metrics"| Upgrade
    FS --- Keys
    FS --- DB
```

Boundary B1 (external client → node HTTP) exposes JSON-RPC 2.0, Rosetta
1.4.14, probes, and status. Probes deliberately bypass auth and rate limits;
all other routes are subject to them when auth is configured. Boundary B2
(external peer → node P2P) carries GossipSub topics and direct sync/PEX
streams. Boundary B3 (release service → upgrade manager) supplies release
metadata and executable content. Boundary B4 (host/operator → process) includes
the filesystem, environment, CLI flags, TOML config, and container runtime; an
attacker with host control is already inside the highest-trust zone. Boundary
B5 (node process → Prometheus scraper) is observational only, but the separate
metrics HTTP server has no auth/rate-limit wrapper.

Source anchors: `internal/rpc/server.go` (`withSecurityAndRateLimit`,
`isProbePath`), `internal/p2p/node.go` (`Start`, `banGater`),
`internal/upgrade/downloader.go` (`Download`), `internal/metrics/metrics.go`
(`newMetricsServer`), `docker-compose.prod.yml`, `configs/mainnet.toml`.

## 3. STRIDE threats

The following table uses STRIDE: Spoofing, Tampering, Repudiation, Information
disclosure, Denial of service, and Elevation of privilege. Risk is qualitative:
**High** means plausible current path to consensus, key, or binary compromise;
**Medium** means meaningful degradation or partial bypass; **Low** means bounded
or fail-closed behavior with residual noise.

| ID | STRIDE | Threat | Current mitigations and state | Residual risk |
|:--|:--|:--|:--|:--|
| T-01 | Spoofing | Stolen validator key signs blocks/votes and impersonates validator. | **Partial**: ML-DSA-65 keystore encrypted with Argon2id/AES-256-GCM; CLI warns no recovery; persistent HWM blocks stale/conflicting votes; libp2p identity derived from the same key. `internal/keystore/keystore.go`, `internal/consensus/signer.go`. | **High** if host or password is compromised. HWM does not prevent signing new-height messages; restoring stale HWM with the key can reintroduce equivocation. No production remote signer. |
| T-02 | Tampering | Malicious block or sync response changes state root, receipts, or shielded accounting. | **Implemented**: proposal replay, tx signature/Merkle checks, gas/burned/base-fee/reward/evidence checks, exact state-root comparison, signed writes for block/receipt/state/tip. `internal/consensus/engine.go`, `internal/sync/syncer.go`. | **Medium**: static validator set and >2/3 assumption remain; no code proves on-chain validator rotation or stake-weighted quorum. |
| T-03 | Repudiation | Validator denies having signed a vote, proposal, or block. | **Partial**: ML-DSA-65 signatures over canonical payloads; deterministic evidence records and slashing; logs. `internal/consensus/signer.go`, `internal/consensus/engine.go`. | **Medium**: audit log retention and external timestamping are operator concerns; no code evidence of signed audit export. |
| T-04 | Information disclosure | Unauthenticated RPC/metrics exposes chain, peer, account, or operational data. | **Partial**: optional Bearer token on non-probe RPC routes; probes bypass; metrics server has no auth; shipped config binds RPC to `0.0.0.0` with CORS `["*"]` and no `auth_token`. `configs/mainnet.toml`, `internal/rpc/server.go`, `internal/metrics/metrics.go`. | **Medium-High** without gateway/firewall. Optional token is static Bearer, not JWT, and does not cover metrics. |
| T-05 | Denial of service | RPC request flood or expensive calls exhaust CPU/memory. | **Partial**: 100 RPS/250 burst token bucket keyed by `RemoteAddr` host, 4 MiB body cap, 100-entry batch cap, 30s timeouts, 64 KiB headers; bucket map swept at 10k entries; probes bypass rate limiting. `internal/rpc/server.go`. | **Medium**: no per-method cost accounting, no `X-Forwarded-For` trust, distributed sources evade per-IP limits, and `onxc_call`/Rosetta construction can still be expensive within the limits. |
| T-06 | Denial of service | P2P eclipse or spam isolates the node. | **Implemented / Partial**: connection manager target 50/hard ceiling 200, PEX stops at 20, four per public `/24`, 24h bans at score 0, 200 msgs/5s per peer, sync/PEX cooldowns; `ExternalAddr`, `MaxPeers`, `EnableNAT`, and optional Kademlia DHT (`EnableDHT`) pass cleanly through `init_network.go`. | **Medium**: IPv4 `/24` diversity (no ASN diversity); shipped placeholder seeds must be replaced by full libp2p multiaddrs or DHT bootnodes per deployment. |
| T-07 | Elevation of privilege / Tampering | Malicious release binary installed through upgrade path. | **Partial**: checksum required and rehashed on disk, 256 MiB/10 min caps, detached ML-DSA-65 `.sig` generation/verification (`oenexa-node release sign/verify`), timelock/quorum scheduler, `auto_apply=false` default. | **High if `auto_apply=true` without keys**: shipped `trusted_release_pubkeys` is empty by default and no production proposal ingress calls `Manager.AddProposal`; no Cosign container check. |
| T-08 | Denial of service / Tampering | WASM contract loops, allocates memory, or abuses host ABI. | **Partial**: 512 KiB bytecode cap, wazero 16 MiB memory cap, deterministic gas injection at entries/blocks/loops/branches (including safe `else`/`end` accounting), host-function gas costs, 5s watchdog, state snapshot rollback. | **Medium**: module cache growth bound relies on code-hash caching; wall-clock watchdog backs up deterministic gas. |
| T-09 | Tampering / Information disclosure | Shielded operations accepted without valid proofs. | **Implemented fail-closed**: `initZK()` attaches `StrictShieldedVerifier` only when `[zk] enabled = true` + valid Groth16 keys (+ optional ML-DSA-65 `ceremony_manifest.json`); default `enabled = false` causes `applyShield`/`applyUnshield`/`applyShieldedTransfer` to return `ErrShieldedPoolDisabled`. | **Low while `[zk] enabled = false`**; requires completed external circuit audit & verifiable public MPC ceremony before enabling in production. |
| T-10 | Denial of service / Tampering | Corrupted or rolled-back LevelDB state produces false queries or unsafe restart. | **Partial**: schema version 2 gate, checksummed snapshot backup, atomic staged restore, offline `verify`/`reindex`, synced commit writes. `internal/storage/db.go`, `internal/storage/blockchain.go`, `internal/node/maintenance.go`. | **Medium**: backups exclude `keystore.json`, config files, and `validator_hwm.json`; restore alone is not a validator-safe recovery. Backups are not encrypted by the node. |
| T-11 | Information disclosure | Logs or status leak sensitive operational detail. | **Partial**: JSON slog output, status omits secrets, security CI rejects tracked `.env`/`.pem`/`.key` and hardcoded `ONXC_PASSWORD` in deploy/configs. `internal/node/logging.go`, `internal/rpc/server.go`, `.github/workflows/ci.yml`. | **Low-Medium**: log retention and redaction at the log shipper are not defined in the repo. |
| T-12 | Repudiation / Elevation | Upgrade veto or governance decision cannot be proven or is bypassed. | **Partial**: signed `Proposal`, vote keyed by version and height, veto map with reason, >2/3 quorum, timelock. `internal/upgrade/scheduler.go`. | **Medium**: `Veto` has no production ingress in current wiring; proposal state is in-memory, not persisted or gossiped by a production handler. |

## 4. Attack trees

Notation: `OR` means any child suffices; `AND` means all children are required.
Each leaf states the current mitigation state and residual risk.

### 4.1 Validator key theft

```mermaid
flowchart TD
    G1["GOAL: Sign blocks/votes/upgrade proposals as a validator"] --> OR1{"OR"}
    OR1 --> K1{"Obtain key material (OR)"}
    K1 --> K1a["Read keystore.json on host<br/>Mitigation: Argon2id + AES-256-GCM, 0o600 [Partial]<br/>Residual: Root host compromise [High]"]
    K1 --> K1b{"Recover password (OR)"}
    K1b --> K1b1["Inspect ONXC_PASSWORD env<br/>Residual: Privileged process memory [High]"]
    K1b --> K1b2["Offline brute force<br/>Mitigation: 64 MiB Argon2id KDF [Implemented]"]
    K1 --> K1c["Local memory vs remote KMS<br/>Mitigation: Optional HTTP KMS signer [kms.enabled]"]
    OR1 --> K2{"Reuse stolen identity (OR)"}
    K2 --> K2a["Sign new-height equivocations<br/>Mitigation: HWM blocks same-height conflict [Implemented]"]
    K2 --> K2b["Rollback validator_hwm.json<br/>Residual: Host disk snapshot tampering [High]"]
    K2 --> K2c["Impersonate libp2p peer ID<br/>Note: Peer ID derives from validator key [Implemented]"]
    OR1 --> K3{"Reach chain impact (AND)"}
    K3 --> K3a["Collect proposer turn or >2/3 quorum"]
    K3 --> K3b["Broadcast via GossipSub<br/>Mitigation: Replay checks & 10pct slashing"]
```

Source anchors: `internal/keystore/keystore.go`, `cmd/node/main.go`, `internal/node/init_consensus.go`, `internal/consensus/signer.go`, `internal/p2p/node.go`, `internal/consensus/engine.go`.

### 4.2 RPC abuse

```mermaid
flowchart TD
    G2["GOAL: Exhaust or misuse JSON-RPC / Rosetta surface"] --> OR2{"OR"}
    OR2 --> R1{"Flood requests (OR)"}
    R1 --> R1a["Single IP flood<br/>Mitigation: 100 RPS / 250 burst RemoteAddr bucket [Implemented]"]
    R1 --> R1b["Distributed IP flood<br/>Mitigation: 4 MiB body, 100-item batch, 30s timeouts [Partial]"]
    R1 --> R1c["Permissive browser CORS<br/>Residual: Review cors_origins in mainnet config [Medium]"]
    OR2 --> R2{"Expensive calls (OR)"}
    R2 --> R2a["Heavy onxc_call WASM<br/>Mitigation: Gas limit & 5s watchdog [Partial]"]
    R2 --> R2b["Rosetta 16-route endpoints<br/>Mitigation: Shared rate/body limits [Implemented]"]
    OR2 --> R3{"Unauthenticated access (OR)"}
    R3 --> R3a["Omit Bearer auth_token<br/>Residual: Set [rpc] auth_token & TLS gateway [Medium]"]
    R3 --> R3b["Scrape separate /metrics (:9090)<br/>Mitigation: Keep loopback/private [Partial]"]
    OR2 --> R4["Submit invalid transactions<br/>Mitigation: ValidateForChain + sig check before Mempool [Implemented]"]
```

Source anchors: `internal/rpc/server.go`, `internal/rpc/api.go`, `internal/rosetta/handler.go`, `internal/mempool/mempool.go`, `configs/mainnet.toml`, `docker-compose.prod.yml`.

### 4.3 P2P eclipse

```mermaid
flowchart TD
    G3["GOAL: Isolate or spoof node peer view"] --> OR3{"OR"}
    OR3 --> P1{"Saturate peer slots (OR)"}
    P1 --> P1a["Same IPv4 /24 flood<br/>Mitigation: banGater max 4 per /24 [Implemented]"]
    P1 --> P1b["Multi-subnet flood<br/>Mitigation: connmgr & MaxPeers passed in init_network [Implemented]"]
    P1 --> P1c["LAN mDNS injection<br/>Mitigation: Banned peers skipped + 5s dial timeout [Partial]"]
    OR3 --> P2{"Starve honest mesh (OR)"}
    P2 --> P2a["Trigger false bans<br/>Mitigation: Penalty requires invalid sig/block/spam [Partial]"]
    P2 --> P2b["Break seed bootstrap<br/>Mitigation: Configure live multiaddrs or EnableDHT [Partial]"]
    OR3 --> P3{"Feed false chain data (AND)"}
    P3 --> P3a["Send malformed block/sync batch"]
    P3 --> P3b["Must pass sig, Merkle & StateRoot replay<br/>Mitigation: ProcessProposal & Syncer verify [Implemented]"]
```

Source anchors: `internal/p2p/node.go`, `internal/p2p/reputation.go`, `internal/node/init_network.go`, `internal/config/config.go`, `internal/sync/syncer.go`.

### 4.4 Upgrade supply-chain compromise

```mermaid
flowchart TD
    G4["GOAL: Execute unverified binary via node updater"] --> OR4{"OR"}
    OR4 --> U1{"Compromise release assets (OR)"}
    U1 --> U1a["Tamper binary or checksum<br/>Mitigation: Constant-time SHA3-256 + 256 MiB cap [Partial]"]
    U1 --> U1b["Forge release signature<br/>Mitigation: ML-DSA-65 .sig verify via release sign/verify [Partial]"]
    OR4 --> U2{"Bypass scheduler timelock (OR)"}
    U2 --> U2a["Forge proposal or non-validator vote<br/>Mitigation: ML-DSA-65 & validator check [Implemented]"]
    U2 --> U2b["Activate early<br/>Mitigation: ErrTimelockViolation & version@height lock [Implemented]"]
    OR4 --> U3["Enable auto_apply without keys<br/>Mitigation: auto_apply=false default; pin trusted_release_pubkeys [Partial]"]
    OR4 --> U4["Persist bad swap<br/>Mitigation: Rename to .old rollback helper [Partial]"]
```

Source anchors: `internal/upgrade/manager.go`, `internal/upgrade/downloader.go`, `internal/upgrade/applier.go`, `internal/upgrade/scheduler.go`, `cmd/node/release_cmd.go`.

### 4.5 WASM resource abuse

```mermaid
flowchart TD
    G5["GOAL: Hang VM execution or escape StateDB sandbox"] --> OR5{"OR"}
    OR5 --> W1{"Pathological bytecode (OR)"}
    W1 --> W1a["Oversized / malformed WASM<br/>Mitigation: MaxWASMBytes 512 KiB & CompileModule [Implemented]"]
    W1 --> W1b["Infinite loop or branch gas bypass<br/>Mitigation: AST gas metering incl. else/end blocks [Implemented]"]
    OR5 --> W2{"Memory / ABI abuse (OR)"}
    W2 --> W2a["Linear memory spike<br/>Mitigation: wazero 256 pages = 16 MiB cap [Implemented]"]
    W2 --> W2b["Host ABI abuse<br/>Mitigation: Metered env.onxc_* bounds checks [Partial]"]
    OR5 --> W3["Wall-clock overrun<br/>Mitigation: 5s watchdog backs deterministic gas [Partial]"]
    OR5 --> W4["Partial state mutation<br/>Mitigation: Snapshot & atomic rollback on error [Implemented]"]
```

Source anchors: `internal/vm/vm.go`, `internal/vm/metering.go`, `internal/vm/host.go`, `internal/state/transition.go`.

### 4.6 Shielded Verifier and SNARK Circuit Risks

```mermaid
flowchart TD
    G6["GOAL: Mint unbacked shielded value or reuse nullifiers"] --> OR6{"OR"}
    OR6 --> Z1["Submit invalid ZK proof under default config<br/>Mitigation: [zk] enabled=false fail-closed ErrShieldedPoolDisabled [Implemented]"]
    OR6 --> Z2{"Enable un-audited keys in production (AND)"}
    Z2 --> Z2a["Operator sets [zk] enabled = true"]
    Z2 --> Z2b["Missing require_audit_manifest gate<br/>Mitigation: Default requires ML-DSA-65 ceremony_manifest.json [Implemented]"]
    OR6 --> Z3["Replay existing note nullifier<br/>Mitigation: NullifierSet uniqueness check + rollback [Implemented]"]
    OR6 --> Z4["Break Turnstile conservation<br/>Mitigation: Checked uint64 Transparent+Shielded invariant [Implemented]"]
```

Source anchors: `internal/state/statedb.go`, `internal/state/transition.go`, `internal/node/init_zk.go`, `internal/zk/*.go`, `internal/shielded/note.go`.

## 5. Residual-risk register and required invariants

| Risk | Current residual | What must remain true |
|:--|:--|:--|
| Validator key compromise | High if host/password compromised | Keystore remains encrypted and excluded from DB backup; HWM persists before vote/block exposure; use `[kms] enabled = true` where HSM/remote signer is available. |
| Open RPC exposure | Medium-High without gateway | Bind loopback or enforce gateway/firewall; set `auth_token` before any non-loopback exposure; keep probes unauthenticated. |
| Release metadata compromise | High if `auto_apply` is enabled without trusted keys | Keep `auto_apply = false` and pin `trusted_release_pubkeys` (`oenexa-node release sign/verify`); checksum alone is not authenticity. |
| P2P view control | Medium | Configure full libp2p multiaddrs or `enable_dht = true`, monitor `peer_count` and `chain_height`. |
| WASM cache growth | Medium | Retain bytecode/memory/gas caps and deterministic metering; add cache eviction bounds before high multi-tenant load. |
| Shielded ZK external audit gate | Low while `[zk] enabled = false` | Keep production `[zk] enabled = false` (fail-closed) until independent third-party circuit audit and verifiable public MPC ceremony sign-off. |
| Backup incompleteness | Medium | Keep DB backup separate from key/HWM/config backup; never restore a validator from DB backup alone. |

## Coverage checklist

| Required threat-model item | Section |
|:--|:--|
| Assets | §1 |
| STRIDE threats | §3 |
| Trust boundaries | §2 with Mermaid boundary map |
| Validator key theft attack tree | §4.1 |
| RPC abuse attack tree | §4.2 |
| P2P eclipse attack tree | §4.3 |
| Upgrade supply-chain compromise attack tree | §4.4 |
| WASM resource abuse attack tree | §4.5 |
| Shielded verifier absence attack tree | §4.6 |
| Current mitigations marked | §1, §3, §4 (each leaf has `MITIGATION`) |
| Residual risk marked | §1, §3, §4 (each leaf has `RESIDUAL`), §5 |
