# OENEXA Node Threat Model

Scope: the current `oenexa-node` process, its local LevelDB stores, its
operator-controlled configuration, its libp2p mesh, its JSON-RPC/Rosetta HTTP
surfaces, and its release-upgrade path. This is a retrospective, code-backed
model. It describes implemented controls, partial controls, test-only controls,
and open gaps. It does not assume a hardware wallet, a secret manager, or a
formal ADR process exists unless current code proves it.

Document date: 2026-11-30.

## 1. Assets and adversarial goals

| Asset | Why it matters | Current protection state | Closest code anchors |
|:--|:--|:--|:--|
| Validator ML-DSA-65 private key | Signs blocks, votes, and upgrade proposals; libp2p identity is deterministically derived from it, so theft also yields the peer identity. | **Partial**: encrypted keystore with Argon2id + AES-256-GCM; optional password via `ONXC_PASSWORD`; local signing with persistent anti-slashing high-water marks. No remote-signer integration is wired in production. | `internal/keystore/keystore.go`, `internal/consensus/signer.go` (`LocalSigner`, `OpenPersistentLocalSigner`, `KMSSigner`), `internal/p2p/node.go` (`NewNode`) |
| Consensus correctness | BFT commit order and state root must agree across validators. | **Partial**: 2s blocks, 4s round timeout, >2/3 quorum, proposal replay, deterministic evidence/slashing, static config validator set. No on-chain validator-set rotation or bonded stake weighting in the current wiring. | `internal/consensus/engine.go`, `internal/consensus/validator.go`, `internal/config/config.go` (`ChainConfig`) |
| LevelDB block and state data | Contains canonical chain, indexes, receipts, account trie, code, shielded commitments/nullifiers. | **Implemented**: schema version gate, synced writes at commit, checksummed backups, offline verify/reindex. Backups exclude keys and signer HWM. | `internal/storage/blockchain.go`, `internal/storage/statestore.go`, `internal/storage/db.go` (`Backup`, `RestoreBackup`), `internal/node/maintenance.go` |
| RPC/Rosetta availability and integrity | Client-facing query and transaction submission path. | **Partial**: optional static Bearer token, per-IP token bucket, body/batch limits, timeouts, security headers, probes. Shipped mainnet config leaves token empty and CORS wildcard. | `internal/rpc/server.go`, `internal/rpc/api.go`, `internal/rosetta/handler.go`, `configs/mainnet.toml` |
| WASM execution isolation | Contracts must not exhaust host memory/CPU or mutate state outside deterministic rules. | **Partial**: 512 KiB bytecode cap, 16 MiB memory page limit, deterministic gas instrumentation, 5s watchdog, snapshot rollback. Module cache has no eviction policy. | `internal/vm/vm.go`, `internal/vm/metering.go`, `internal/vm/host.go`, `internal/state/transition.go` |
| Upgrade authenticity | Replace the running binary only with verified code. | **Partial**: SHA3-256 required and rechecked; optional detached ML-DSA-65 signature only when maintainer keys are configured; timelock/quorum scheduler exists but has no production proposal ingress; shipped mainnet config sets no trusted key and `auto_apply = false`. | `internal/upgrade/manager.go`, `internal/upgrade/downloader.go`, `internal/upgrade/scheduler.go`, `configs/mainnet.toml` |
| Shielded-pool invariants | Turnstile conservation (`transparent + shielded == total`) and nullifier uniqueness must hold. | **Partial**: state accounting and tests exist, but no audited proof verifier is registered in production wiring; shielded operations fail closed. | `internal/state/transition.go` (`ErrShieldedPoolDisabled`), `internal/state/statedb.go` (`SetShieldedVerifier`), `internal/shielded/note.go`, `test/real_scenario_test.go` |
| Operational observability | Operators need to detect stalls, peer loss, and bad upgrades. | **Partial**: probes/status and separate optional Prometheus server; no distributed traces, no formal chaos harness, no published TPS SLA. | `internal/rpc/server.go`, `internal/metrics/metrics.go`, `cmd/healthcheck/main.go` |

Adversarial goals are: sign equivocating or unauthorized consensus messages;
stop or fork liveness; exhaust RPC, P2P, or VM resources; read or tamper with
local persistent data; install an unauthenticated binary; mint shielded value
by bypassing proof verification; and hide malicious activity from operators.

## 2. Trust boundaries

```mermaid
flowchart TB
    subgraph EXT_CLIENT[\"External client zone\"]
        Wallet[\"Wallet / exchange / browser\"]
    end
    subgraph EXT_PEER[\"External peer zone\"]
        Peer[\"libp2p peer\"]
        Seed[\"Bootstrap / mDNS discovery\"]
    end
    subgraph EXT_RELEASE[\"Release zone\"]
        GH[\"GitHub Releases API / asset host\"]
    end
    subgraph EDGE[\"Operator-controlled edge\"]
        Caddy[\"Caddy TLS gateway\"]
        Prom[\"Prometheus scraper\"]
    end
    subgraph NODE[\"Node trust boundary\"]
        HTTP[\"RPC / Rosetta / probes\"]
        P2P[\"libp2p + GossipSub + streams\"]
        Sync[\"Syncer\"]:::inner
        Engine[\"BFT engine\"]:::inner
        Pool[\"Mempool\"]:::inner
        VM[\"wazero VM\"]:::inner
        State[\"StateDB / SMT\"]:::inner
        DB[(\"LevelDB blocks + state\")]:::inner
        Upgrade[\"Upgrade manager\"]:::inner
        Metrics[\"Metrics server\"]:::inner
        Keys[\"keystore.json + validator_hwm.json\"]:::inner
    end
    subgraph HOST[\"Host / operator zone\"]
        FS[\"Filesystem, process, env, CLI\"]
    end

    Wallet --> Caddy --> HTTP
    Wallet -.->|\"direct bind when firewall permits\"| HTTP
    Peer <--> P2P
    Seed <--> P2P
    P2P --> Engine
    P2P --> Sync
    Sync --> Engine
    Engine --> State
    Engine --> VM
    VM --> State
    State --> DB
    Engine --> DB
    HTTP --> Pool
    HTTP --> State
    HTTP --> DB
    Upgrade --> DB
    GH -.->|\"release metadata / binary / checksum / .sig\"| Upgrade
    Prom -.->|\"unauthenticated /metrics when enabled\"| Metrics
    FS --- Keys
    FS --- DB
    FS --- HTTP
    FS --- Upgrade

    classDef inner fill:#eef,stroke:#336;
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
| T-06 | Denial of service | P2P eclipse or spam isolates the node. | **Partial**: connection manager target 50/hard ceiling 200, PEX stops at 20, four per public `/24`, 24h bans at score 0, 200 msgs/5s per peer, sync/PEX cooldowns, mDNS. `internal/p2p/node.go`, `internal/p2p/reputation.go`. | **Medium-High**: diversity is only IPv4 `/24`, not ASN/organization; `external_addr` and `max_peers` are not passed into `p2p.NewNode`; shipped mainnet bootstrap entries are `host:port`, not libp2p multiaddrs. |
| T-07 | Elevation of privilege / Tampering | Malicious release binary installed through upgrade path. | **Partial**: checksum required and rehashed on disk, 256 MiB/10 min caps, optional detached ML-DSA-65 signature, timelock/quorum scheduler, `auto_apply=false` in shipped config. `internal/upgrade/*.go`, `configs/mainnet.toml`. | **High if enabled without trusted keys**: checksum comes from the same release metadata as the binary. No trusted release key configured by default; no production ingress calls `Manager.AddProposal`; no Cosign provenance. |
| T-08 | Denial of service / Tampering | WASM contract loops, allocates memory, or abuses host ABI. | **Partial**: 512 KiB bytecode cap, wazero 16 MiB memory cap, deterministic gas injection at entries/blocks/loops/branches, host-function gas costs, 5s watchdog, state snapshot rollback. `internal/vm/vm.go`, `internal/vm/metering.go`, `internal/vm/host.go`. | **Medium**: module cache has no eviction bound by count, wall-clock timeout is secondary to deterministic gas, and no formal gas-cost audit is proven here. |
| T-09 | Tampering / Information disclosure | Shielded operations accepted without valid proofs. | **Implemented fail-closed**: `applyShield`, `applyUnshield`, `applyShieldedTransfer` return `ErrShieldedPoolDisabled` when no verifier is registered. Production wiring does not call `SetShieldedVerifier`; only tests do. `internal/state/transition.go`, `test/real_scenario_test.go`. | **Low while disabled**; **High if a verifier is registered without audit**. Extension point exists but no production verifier implementation is proven. |
| T-10 | Denial of service / Tampering | Corrupted or rolled-back LevelDB state produces false queries or unsafe restart. | **Partial**: schema version 2 gate, checksummed snapshot backup, atomic staged restore, offline `verify`/`reindex`, synced commit writes. `internal/storage/db.go`, `internal/storage/blockchain.go`, `internal/node/maintenance.go`. | **Medium**: backups exclude `keystore.json`, config files, and `validator_hwm.json`; restore alone is not a validator-safe recovery. Backups are not encrypted by the node. |
| T-11 | Information disclosure | Logs or status leak sensitive operational detail. | **Partial**: JSON slog output, status omits secrets, security CI rejects tracked `.env`/`.pem`/`.key` and hardcoded `ONXC_PASSWORD` in deploy/configs. `internal/node/logging.go`, `internal/rpc/server.go`, `.github/workflows/ci.yml`. | **Low-Medium**: log retention and redaction at the log shipper are not defined in the repo. |
| T-12 | Repudiation / Elevation | Upgrade veto or governance decision cannot be proven or is bypassed. | **Partial**: signed `Proposal`, vote keyed by version and height, veto map with reason, >2/3 quorum, timelock. `internal/upgrade/scheduler.go`. | **Medium**: `Veto` has no production ingress in current wiring; proposal state is in-memory, not persisted or gossiped by a production handler. |

## 4. Attack trees

Notation: `OR` means any child suffices; `AND` means all children are required.
Each leaf states the current mitigation state and residual risk.

### 4.1 Validator key theft

```text
GOAL: Sign blocks/votes/upgrade proposals as a validator
OR
├── Obtain private key material
│   OR
│   ├── Read keystore.json from host/container volume
│   │   MITIGATION: Argon2id(m=64MiB,t=3,p=4) + AES-256-GCM; 0600 file; backup excludes keystore. [Partial]
│   │   RESIDUAL: host/root access defeats file mode; backups of full host volume may still include it. [High]
│   ├── Recover password
│   │   OR
│   │   ├── Observe ONXC_PASSWORD in process environment / orchestrator secret
│   │   │   MITIGATION: CLI supports env var and warns against --password. [Partial]
│   │   │   RESIDUAL: env is visible to privileged host processes and some crash dumps. [High]
│   │   └── Brute-force weak password
│   │       MITIGATION: Argon2id memory-hard KDF. [Implemented]
│   │       RESIDUAL: weak user-chosen passwords remain guessable offline. [Medium]
│   └── Extract in-memory key
│       MITIGATION: no code evidence of a remote signer production integration. [Partial]
│       RESIDUAL: process memory access is outside node threat boundary. [High]
├── Reuse stolen identity
│   OR
│   ├── Sign new-height votes/blocks
│   │   MITIGATION: HWM rejects stale height and same-height conflicting hash/proposal. [Implemented]
│   │   RESIDUAL: HWM cannot stop fresh equivocation at a new height. [High]
│   ├── Restore stale validator_hwm.json with stolen key
│   │   MITIGATION: HWM file is fsynced and atomically renamed, and excluded from DB backup. [Partial]
│   │   RESIDUAL: operator-controlled filesystem copies can roll it back. [High]
│   └── Impersonate libp2p peer
│       MITIGATION: peer key derived deterministically from validator private key seed. [Implemented identity binding]
│       RESIDUAL: the same theft yields both consensus and network identity. [High]
└── Convert signing into chain impact
    AND
    ├── Reach proposer rotation or collect >2/3 validator signatures
    └── Broadcast via GossipSub
        MITIGATION: proposal replay and evidence/slashing; static validator set. [Partial]
        RESIDUAL: economics depend on balances/config; no deployed custody or external accountability. [High]
```

Source anchors: `internal/keystore/keystore.go`, `cmd/node/main.go`
(`resolvePassword`, `wallet new`), `internal/consensus/signer.go`,
`internal/p2p/node.go` (`NewNode`), `internal/consensus/engine.go`
(`applyEvidenceSlashing`), `internal/node/maintenance.go`.

### 4.2 RPC abuse

```text
GOAL: Exhaust or misuse the RPC/Rosetta surface
OR
├── Flood requests
│   OR
│   ├── Single source IP
│   │   MITIGATION: 100 RPS/250 burst token bucket on RemoteAddr host. [Implemented]
│   │   RESIDUAL: probes bypass limiting; bucket is in-process only. [Medium]
│   ├── Many source IPs
│   │   MITIGATION: 10k bucket sweep; 4 MiB body cap; 100-entry batch cap; 30s timeouts. [Partial]
│   │   RESIDUAL: no global concurrency cap or per-method weighting. [Medium]
│   └── Amplification via browser CORS
│       MITIGATION: SetCORSAllowedOrigins exists. [Implemented]
│       RESIDUAL: configs/mainnet.toml ships cors_origins = ["*"]. [Medium]
├── Expensive legitimate calls
│   OR
│   ├── onxc_call / eth_call with large WASM
│   │   MITIGATION: gas cap and VM limits. [Partial]
│   │   RESIDUAL: repeated calls consume CPU within rate limits. [Medium]
│   └── Rosetta construction endpoints
│       MITIGATION: same middleware wrapper. [Implemented]
│       RESIDUAL: no distinct cost class from simple reads. [Medium]
├── Unauthenticated access
│   OR
│   ├── Omit Authorization header
│   │   MITIGATION: optional static Bearer token with constant-time compare. [Partial]
│   │   RESIDUAL: shipped mainnet config has no auth_token. [High without gateway]
│   ├── Spoof X-Forwarded-For
│   │   MITIGATION: clientIP uses RemoteAddr. [Implemented]
│   │   RESIDUAL: direct exposure ignores gateway identity. [Low-Medium]
│   └── Scrape metrics server
│       MITIGATION: separate server can be kept on a private network. [Partial]
│       RESIDUAL: no auth/rate wrapper; config binds 0.0.0.0:9090. [Medium]
└── Submit invalid transactions
    MITIGATION: ValidateTxState before Add, replay during block execution, mempool bounds. [Implemented]
    RESIDUAL: spam still consumes validation work before admission. [Medium]
```

Source anchors: `internal/rpc/server.go`, `internal/rpc/api.go`,
`internal/rosetta/handler.go`, `internal/mempool/mempool.go`,
`configs/mainnet.toml`, `docker-compose.prod.yml`, `Caddyfile`.

### 4.3 P2P eclipse

```text
GOAL: Control a node's view of peers, blocks, or transactions
OR
├── Saturate connection slots
│   OR
│   ├── Many peers from one subnet
│   │   MITIGATION: banGater allows at most 4 peers per public IPv4 /24. [Implemented]
│   │   RESIDUAL: IPv6 and ASN-level diversity are not enforced. [Medium]
│   ├── Many peers across many subnets
│   │   MITIGATION: connmgr low/high watermark 50/200; PEX stops at 20. [Partial]
│   │   RESIDUAL: hard ceiling 200 is large; configured max_peers=25 is not passed to p2p.NewNode. [Medium-High]
│   └── Inject mDNS peers on LAN
│       MITIGATION: banned peers skipped; connect timeout 5s. [Partial]
│       RESIDUAL: mDNS is unauthenticated local discovery. [Medium]
├── Suppress honest peers
│   OR
│   ├── Get honest peers banned
│   │   MITIGATION: penalties require invalid signature/block/tx format or spam detection. [Partial]
│   │   RESIDUAL: a 24h ban follows from score <=0; false positives are possible. [Medium]
│   ├── Starve gossip mesh
│   │   MITIGATION: 8 parallel tx verification workers and topic subscriptions. [Partial]
│   │   RESIDUAL: GossipSub parameters are library defaults; no peer-scoring parameter tuning is proven here. [Medium]
│   └── Break bootstrap
│       MITIGATION: config supports explicit peers. [Partial]
│       RESIDUAL: shipped mainnet uses host:port strings, not full libp2p multiaddrs. [High for fresh-node discovery]
├── Feed false data
│   AND
│   ├── Send block/sync payload
│   └── Pass deterministic replay + state root comparison
│       MITIGATION: ProcessProposal/ApplyBlocks replay and verify. [Implemented]
│       RESIDUAL: requires validator-level compromise or stale-state acceptance; cannot be done by a single ordinary peer. [Low]
└── Identify validator peer
    MITIGATION: peer ID derived from validator key seed; reputation table bounded to 10k. [Implemented binding, partial tracking]
    RESIDUAL: theft of validator key gives network identity; tracked-peer pruning can drop state under pressure. [High after key theft]
```

Source anchors: `internal/p2p/node.go` (`banGater`, `NewNode`, `Start`,
`pexLoop`, `ProcessIncomingBlock`), `internal/p2p/reputation.go`,
`internal/config/config.go` (`P2PConfig`), `configs/mainnet.toml`,
`internal/sync/syncer.go`.

### 4.4 Upgrade supply-chain compromise

```text
GOAL: Execute attacker-controlled code as the node binary
OR
├── Compromise release metadata/asset
│   OR
│   ├── Publish malicious binary with matching checksum
│   │   MITIGATION: SHA3-256 must be present and is rechecked on disk. [Partial]
│   │   RESIDUAL: checksum is delivered by the same release metadata; no pinned digest config. [High]
│   ├── Publish oversized or hanging download
│   │   MITIGATION: 256 MiB cap and 10 min client timeout. [Implemented]
│   │   RESIDUAL: repeated polling can retry failures. [Low-Medium]
│   └── Serve malicious detached signature
│       MITIGATION: checked only if trusted_release_pubkeys is non-empty. [Partial]
│       RESIDUAL: no key is configured in configs/mainnet.toml. [High if auto_apply enabled]
├── Bypass governance timelock/quorum
│   OR
│   ├── Forge proposal signature
│   │   MITIGATION: ML-DSA-65 verification and address derived from public key. [Implemented]
│   │   RESIDUAL: compromised validator key can sign legitimately. [High after key theft]
│   ├── Vote from non-validator
│   │   MITIGATION: SetValidatorChecker restricts proposers to config validators. [Implemented]
│   │   RESIDUAL: validator set is static config, not stake-derived. [Medium]
│   ├── Pool votes for different heights
│   │   MITIGATION: proposal key includes version and height; conflicting voter height rejected. [Implemented]
│   │   RESIDUAL: in-memory state only. [Medium]
│   └── Schedule inside timelock
│       MITIGATION: ErrTimelockViolation when target < current + minActivationDelay. [Implemented]
│       RESIDUAL: minActivationDelay can be configured to 0. [Medium]
├── Trigger apply without review
│   OR
│   ├── auto_apply = true
│   │   MITIGATION: shipped config sets false. [Implemented default]
│   │   RESIDUAL: operator can enable it; downloader will call Apply after verification. [High if changed]
│   └── Scheduled OnUpgradeReady with matching published version
│       MITIGATION: version must equal scheduled target; same verification path. [Partial]
│       RESIDUAL: no production proposal ingress; extension point not exercised by P2P/RPC. [Medium]
└── Persist bad binary
    MITIGATION: rename old exe to .old, atomic-ish install, re-exec; stale .old removed at startup when polling enabled. [Partial]
    RESIDUAL: rollback depends on retaining a known-good binary; no formal release attestation. [Medium-High]
```

Source anchors: `internal/upgrade/manager.go`, `internal/upgrade/downloader.go`,
`internal/upgrade/applier.go`, `internal/upgrade/scheduler.go`,
`internal/node/node.go`, `configs/mainnet.toml`.

### 4.5 WASM resource abuse

```text
GOAL: Make deterministic execution hang, exhaust memory, or escape state isolation
OR
├── Upload pathological bytecode
│   OR
│   ├── Large module
│   │   MITIGATION: MaxWASMBytes = 512 KiB; wazero validates before instrumentation. [Implemented]
│   │   RESIDUAL: many distinct code hashes can grow the compiled-module cache; no eviction found. [Medium]
│   ├── Infinite loop
│   │   MITIGATION: InstrumentGas injects env.__onxc_gas at entries/blocks/loops/branches; hostGas consumes step gas. [Implemented]
│   │   RESIDUAL: correctness depends on instrumentation coverage and gas accounting tests. [Medium]
│   └── Malformed WASM
│       MITIGATION: wazero CompileModule and instrument parser reject invalid modules. [Implemented]
│       RESIDUAL: fuzzing is a 5s CI smoke test, not continuous long-run fuzzing. [Low-Medium]
├── Exhaust runtime memory
│   OR
│   ├── Linear memory growth
│   │   MITIGATION: wazero WithMemoryLimitPages(256) = 16 MiB. [Implemented]
│   │   RESIDUAL: many concurrent calls still allocate separate instances. [Medium]
│   └── Host ABI buffer abuse
│       MITIGATION: gas charged for get/set/log/transfer/balance/caller/height/value; bounds checked in host functions. [Partial]
│       RESIDUAL: host ABI is a privileged extension surface; audit depth is not proven here. [Medium]
├── Exceed wall-clock budget
│   MITIGATION: DefaultCallTimeout = 5s secondary watchdog; CloseOnContextDone. [Partial]
│   RESIDUAL: wall-clock timeout is non-deterministic and must not decide consensus; deterministic gas is primary. [Low if gas works]
└── Escape state isolation
    OR
    ├── Direct raw LevelDB access from WASM
    │   MITIGATION: no filesystem host function is exported; host ABI is env.onxc_*. [Implemented]
    │   RESIDUAL: host functions mutate ExecutionContext/StateDB by design. [Low]
    └── Failed call leaves partial state
        MITIGATION: ApplyTransaction uses snapshot/rollback on failure. [Implemented]
        RESIDUAL: all host functions must respect the same context boundary. [Medium]
```

Source anchors: `internal/vm/vm.go`, `internal/vm/metering.go`,
`internal/vm/host.go`, `internal/state/transition.go`
(`ApplyTransaction` snapshot rollback), `internal/vm/vm_hardening_test.go`,
`internal/vm/host_security_test.go`.

### 4.6 Shielded verifier absence

```text
GOAL: Mint shielded value or bypass nullifier checks
OR
├── Call shield/unshield/shielded-transfer with fake proof data
│   MITIGATION: verifier hook nil in production wiring; all three paths return ErrShieldedPoolDisabled. [Implemented fail-closed]
│   RESIDUAL: denial of shielded functionality, not inflation. [Low while disabled]
├── Register permissive verifier
│   OR
│   ├── Test hook copied into production
│   │   MITIGATION: production node.New does not call SetShieldedVerifier; only tests install no-op verifiers. [Test-only boundary]
│   │   RESIDUAL: a future wiring change could enable an unaudited hook. [High if changed]
│   └── Audited verifier omitted due to configuration error
│       MITIGATION: fail-closed when nil. [Implemented]
│       RESIDUAL: no config flag or startup assertion distinguishes "disabled" from "misconfigured". [Medium]
├── Reuse nullifier
│   MITIGATION: AddNullifier rejects duplicates and unshield rolls back pool debit on failure. [Implemented]
│   RESIDUAL: depends on verifier supplying correct nullifier bytes. [High if verifier is weak]
└── Break Turnstile conservation
    OR
    ├── Debit without credit
    │   MITIGATION: applyShield/applyUnshield paired pool updates with rollback. [Implemented]
    │   RESIDUAL: arithmetic paths are uint64 with overflow checks in adjacent operations. [Low-Medium]
    └── Query inconsistency
        MITIGATION: onxc_getTurnstileStatus and tests assert transparent+shielded conservation. [Implemented]
        RESIDUAL: no production verifier means shielded activity is effectively unavailable. [Medium availability]
```

Source anchors: `internal/state/statedb.go` (`SetShieldedVerifier`,
`ShieldedVerifier`), `internal/state/transition.go` (`applyShield`,
`applyUnshield`, `applyShieldedTransfer`, `ErrShieldedPoolDisabled`),
`internal/rpc/quantum_telemetry.go`, `internal/shielded/note.go`,
`test/real_scenario_test.go`.

## 5. Residual-risk register and required invariants

| Risk | Current residual | What must remain true |
|:--|:--|:--|
| Validator key compromise | High if host/password compromised | Keystore remains encrypted and excluded from DB backup; HWM persists before vote/block exposure; remote signer remains explicitly unwired until implemented. |
| Open RPC exposure | Medium-High without gateway | Bind loopback or enforce gateway/firewall; set `auth_token` before any non-loopback exposure; keep probes intentionally unauthenticated. |
| Release metadata compromise | High if `auto_apply` is enabled without trusted keys | Keep `auto_apply=false` and configure `trusted_release_pubkeys` before enabling; checksum alone must not be described as authenticity. |
| P2P view control | Medium-High | Treat bootstrap list as untrusted input until full multiaddrs are configured; do not claim `max_peers` is enforced; monitor peer count and height progress. |
| WASM cache growth | Medium | Retain bytecode/memory/gas caps; add eviction or bounded cache before claiming resource isolation is complete. |
| Shielded verifier gap | Low while disabled, High if enabled | Keep production fail-closed; require an audited verifier and explicit wiring before enabling shielded value movement. |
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
