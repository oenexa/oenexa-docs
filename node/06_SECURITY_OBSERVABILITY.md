# 06 — Security & Observability (`oenexa-node`, Parts 12–13)

**Authority snapshot:** clean repository state at commit `b3397dc` (`fix: harden upgrades, networking, receipts, and refresh dependencies`).  
**Source of truth:** current Go source, TOML/YAML/JSON configuration, CI workflow, Docker/Compose/Kubernetes assets, and tests in `C:\workspace\oenexarepo\oenexa-node`.  
**Context only, not authority:** `../operations/OBSERVABILITY.md`, `../operations/UPGRADES.md`, `RUNBOOK.md`, `AUDIT.md`, `SECURITY.md`, and `events/v1/event-catalog.json`.

> **Freshness warning.** `C:\workspace\oenexarepo\oenexa-docs\security\threat-model.md` is stale and aspirational. It claims mTLS, JWT validation from `id.oenexa.com`, database encryption at rest, cryptographically signed immutable audit logs, a zero-log policy, ingress HPA autoscaling, and strict RBAC. None of those are implemented by the current node source. They are not repeated as current behavior anywhere in this volume. Likewise, `EVENTS.md` describes Kafka/NATS CloudEvents, but no Go code in this repository emits them; `events/v1/event-catalog.json` is a schema catalog, not a runtime event bus.

## How to read this volume

- **Definitions first.** *STRIDE* = Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege. An *asset* is anything an attacker wants to read, change, forge, delete, or make unavailable. A *trust boundary* is a point where data or control crosses from one security authority to another (for example, public internet → reverse proxy → node process). *Authentication* answers “who are you?”; *authorization* answers “what may you do?”. *Forensics* is reconstructing what happened after the fact; *evidence preservation* is keeping that reconstruction admissible and intact.
- **Status vocabulary.** **Implemented** means a current production code path exists and is wired in. **Partial** means some code exists but the capability is incomplete or optional. **Test-only** means it exists in tests/helpers but is not wired into production. **Not implemented / no code evidence** means the repository contains no supporting implementation; it is not a roadmap promise.
- **Operational consequence over feature name.** A control that exists but is disabled by default, bypassable, or unobservable is documented with that limitation.

---

# PART 12 — SECURITY

## 12.1 Threats

The node is a public, unauthenticated-by-default blockchain service. Its default `config.Default()` binds JSON-RPC to `127.0.0.1:8545`, P2P to `0.0.0.0:8765`, and leaves metrics disabled on `0.0.0.0:9090`; the shipped `configs/mainnet.toml` instead binds RPC to `0.0.0.0:8545` with `cors_origins = ["*"]` and no `auth_token`. The production Compose file binds RPC and metrics to loopback and puts Caddy in front on 80/443; the Kubernetes Service exposes all three ports cluster-wide. Security therefore depends heavily on deployment placement, not only on application code.

### STRIDE threat table

| STRIDE class | Concrete threat in this implementation | Affected assets | Current control(s) | Status | Residual risk / evidence |
|:--|:--|:--|:--|:--|:--|
| **Spoofing** | Unauthenticated caller uses JSON-RPC/Rosetta to submit transactions, query balances/status, or drive construction endpoints. | RPC/Rosetta API, mempool, chain state | Optional static Bearer token via `[rpc] auth_token`; `ConstantTimeCompare`; probes and `OPTIONS` exempt | **Partial** | Token is empty by default; sample mainnet config has no token; no mTLS/JWT/OIDC. `internal/rpc/server.go` (`authorized`, `withSecurityAndRateLimit`), `internal/config/config.go` (`RPCConfig.AuthToken`). |
| **Spoofing** | Attacker impersonates a P2P peer or floods gossip with forged transaction/block/vote messages. | P2P graph, mempool, consensus | libp2p host identity, per-peer reputation, signature validation in `tx.BasicValidate()`, `ProcessVote`, `ProcessProposal`, dedupe caches | **Implemented** | P2P identity is Ed25519 derived from the ML-DSA wallet private key via SHA-3-256, not an ML-DSA-65 libp2p identity. `internal/p2p/node.go` (`NewNode`, `handleTxSub`, `handleBlockSub`, `handleVoteSub`). |
| **Spoofing** | Malicious release server or MITM supplies an unsigned/tampered binary. | Node executable, validator keys on host | Required SHA-3-256 `.sha3sum`, fail-closed checksum fetch, optional detached ML-DSA-65 signature, rehash before apply | **Partial** | Detached signature is enforced only when `trusted_release_pubkeys` is non-empty; default is empty. `internal/upgrade/release.go`, `internal/upgrade/downloader.go`, `internal/upgrade/manager.go`. |
| **Tampering** | Request body/batch amplification mutates state or exhausts memory. | RPC process, mempool | 4 MiB body cap, 100-item batch cap, 64 KiB header cap, timeouts | **Implemented** | `internal/rpc/server.go` (`maxRequestBody`, `maxBatchSize`, `handleRPC`, `handleBatch`). |
| **Tampering** | Tampered keystore, HWM, backup, or on-disk upgrade binary is loaded. | Validator private key, anti-slashing state, DB, executable | KDF/cipher/address checks, HWM address binding, SHA-3 backup checksum, SHA-3 binary rehash, atomic swap/rollback | **Implemented** | `internal/keystore/keystore.go` (`Decrypt`), `internal/consensus/signer.go` (`OpenPersistentLocalSigner`), `internal/storage/db.go` (`RestoreBackup`), `internal/upgrade/applier.go` (`Apply`). |
| **Tampering** | Validator equivocation (double vote or conflicting proposal). | Consensus safety, stake/reputation | Persistent HWM fsynced before signing; in-process equivocation evidence; deterministic 10% balance slash | **Implemented / Partial** | Prevents local double-signing and reacts to observed remote equivocation; no external alert metric, only `[consensus] SECURITY ALERT` log. `internal/consensus/signer.go`, `internal/consensus/engine.go` (`ProcessVote`, `verifyEvidenceLocked`, `applyEvidenceSlashing`). |
| **Repudiation** | Operator or client denies having submitted a transaction/upgrade proposal. | Transactions, governance proposals | ML-DSA-65 signatures over transactions, votes, blocks, proposals; signed digest release signatures | **Partial** | Cryptographic non-repudiation exists for signed objects, but there is no dedicated append-only audit event store, no request IDs, and no signed log pipeline. `internal/core/transaction.go`, `internal/consensus/vote`, `internal/upgrade/scheduler.go`. |
| **Information disclosure** | Public `/metrics`, `/api/status`, or logs reveal topology/version/operational state. | Version, peer count, mempool size, state root, validator address, peer IDs | Metrics disabled by default; Compose binds metrics to loopback; Caddy blocks `/metrics*`; status has `Cache-Control: no-store` | **Partial** | Metrics server itself has no auth/rate-limit wrapper; default listen address is `0.0.0.0:9090`; Kubernetes exposes port 9090. `internal/metrics/metrics.go`, `configs/mainnet.toml`, `docker-compose.prod.yml`, `Caddyfile`, `deploy/k8s/oenexa-node.yaml`. |
| **Information disclosure** | Keystore or viewing key exposure. | Validator private key, shielded viewing key | Argon2id/AES-GCM, `0600`/`0700`, no private key sent to Rosetta construction pipeline, zeroization in CLI flows | **Partial** | Public key/address in keystore are plaintext by design; password may be passed with `--password` (visible in process list); `export-viewing-key` prints a sensitive derived key to stdout. `internal/keystore/keystore.go`, `cmd/node/main.go`. |
| **Denial of service** | HTTP flood, oversized bodies, huge batches, P2P spam, sync amplification. | RPC, P2P, storage | Per-`RemoteAddr` 100 rps / burst 250 token bucket; 4 MiB/100 caps; P2P 200 msgs/5 s, sync/PEX 200 ms cooldowns, frame caps, 24 h bans, `/24` diversity | **Implemented / Partial** | `X-Forwarded-For` is ignored; behind Caddy all clients share the proxy IP bucket. `p2p.max_peers` config is not enforced at runtime. `internal/rpc/server.go`, `internal/p2p/node.go`, `internal/p2p/reputation.go`. |
| **Denial of service** | Malicious or broken release poll stalls/block upgrade path. | Upgrade manager | 30 s release/checksum/signature timeouts, 10 min binary timeout, 30 s signature timeout, retry after transient failure | **Implemented** | `internal/upgrade/release.go`, `internal/upgrade/downloader.go`, `internal/upgrade/manager.go` (`m.applied` only set after successful apply). |
| **Elevation of privilege** | Any authenticated RPC caller obtains validator/admin powers. | Validator signing, mining, upgrade control | Consensus signing is local to the node process; `miner_enabled` is config-only; upgrade application requires release verification | **Implemented** | At the HTTP API layer, **there is no role-based authorization**: all authenticated callers have identical capability. `internal/node/node.go`, `internal/rpc/server.go`. |
| **Elevation of privilege** | Non-validator submits signed upgrade proposal. | Upgrade scheduler | `Proposal.Verify`, validator allow-list check, >2/3 quorum, timelock, veto, same-version-match on activation | **Partial** | Scheduler exists, but no production P2P route calls `Manager.AddProposal`; governance ingestion is effectively test/API-only. `internal/upgrade/scheduler.go`, `internal/upgrade/manager.go`. |

### Threats explicitly not present as deployed controls

The following are **Not implemented / no code evidence** and must not be assumed in a security review: mTLS between services, JWT/RFC 9068 validation, OAuth/OIDC identity provider integration, role-based access control, secret-manager/Vault integration, Kafka/CloudEvents audit streaming, Cosign/sigstore image signing, database encryption at rest, signed immutable audit logs, HPA/autoscaling-based DoS defense, and a fraud-detection engine.

---

## 12.2 Assets

| Asset ID | Asset | Why it matters | Protection / handling | Status |
|:--|:--|:--|:--|:--|
| A-01 | ML-DSA-65 validator **private key** in encrypted keystore | Signs transactions, votes, and blocks; loss = lost funds/validator identity; theft = equivocation and theft | Argon2id 64 MiB/t=3/p=4 + AES-256-GCM; random 16 B salt and 12 B IV; parent dir `0700`, temp file `0600`, fsync + rename; address/key consistency checks | **Implemented** |
| A-02 | Keystore **password** (`--password` or `ONXC_PASSWORD`) | Only secret gating A-01 | Env preferred by CLI help; Compose requires `.env` value; K8s `secretKeyRef`; CI rejects hardcoded `ONXC_PASSWORD: "..."` in deploy/configs | **Partial** (no rotation, may be exposed via CLI flag) |
| A-03 | Persistent validator **HWM state** (`validator_hwm.json`) | Prevents double-signing across restarts | `0600` temp file, fsync, rename, validator-address binding; records vote/block heights, hashes, and per-round vote types | **Implemented** |
| A-04 | Static RPC **Bearer token** (`[rpc] auth_token`) | Only HTTP authentication factor | Trimming, constant-time compare, `WWW-Authenticate: Bearer`, 401 on failure | **Partial** (optional, static, no revocation/rotation) |
| A-05 | **CLI RPC token** (`--rpc-token` / `ONXC_RPC_TOKEN`) | Client-side credential presented to server | Header `Authorization: Bearer <token>` in `rpcCall` | **Implemented** |
| A-06 | LevelDB **block database** and indexes | Canonical chain history, receipts, height/tx indexes | `0700` dirs; checksummed snapshot backup; integrity verification and reindex CLI | **Implemented** |
| A-07 | LevelDB **state database** | Account balances, nonces, contract state, turnstile/supply state | Same storage controls; tip/state-root recovery on startup; `db verify` | **Implemented** |
| A-08 | Chain **tip pointer** | Determines current height and state root | Atomic-ish recovery: if height `tip+1` block links to tip and matches preview root, tip is advanced and logged | **Implemented** |
| A-09 | **Consensus votes/proposals/evidence** | Safety of BFT agreement and slashing | ML-DSA-65 signatures, round isolation, proposer checks, deterministic evidence verification | **Implemented / Partial** |
| A-10 | **P2P identity** and peer graph | Network reachability and eclipse/Sybil resistance | Ed25519 key derived from ML-DSA private key; libp2p default security/muxers; gater, reputation, `/24` diversity, mDNS/PEX | **Implemented** |
| A-11 | **Executable** (`/out/oenexa-node`, `.old` backup) | Code actually run by validator | SHA-3-256 verification, optional detached signature, `0750`, same-directory temp file, rename rollback, `0750` expectations in upgrade code | **Implemented / Partial** |
| A-12 | **Logs** on stderr/container stdout | Primary forensic record | Structured `slog` JSON plus prefixed stdlib lines; level filtering | **Partial** (no centralized immutable store/retention) |
| A-13 | **Metrics samples** | Availability/performance/security-adjacent signals | Prometheus endpoint when enabled; no auth by default | **Partial** |
| A-14 | **Release metadata** (API JSON, `.sha3sum`, `.sig`) | Supply-chain trust root | Fail-closed checksum fetch; optional trusted release public keys | **Partial** |
| A-15 | **Upgrade governance state** (proposals, quorum, veto, timelock) | Controls when software activation is allowed | Signed proposals, validator allow-list, >2/3 quorum, veto, min delay | **Partial** |
| A-16 | **Shielded notes / viewing key / nullifiers** | Privacy and selective disclosure | ML-KEM-768 note encryption; viewing key derived from wallet private key with domain separation; nullifier checks | **Partial** (viewing key is sensitive output) |

---

## 12.3 Attack vectors

1. **Public JSON-RPC / Rosetta HTTP (TCP 8545 or Caddy `/rpc`).** Endpoint roots and all Rosetta routes sit behind `withSecurityAndRateLimit`. Without `[rpc] auth_token`, every non-probe route is anonymous. With a token, probes (`/healthz`, `/livez`, `/readyz`) remain public and `OPTIONS` is auth-exempt but still rate-limited. `/api/status` is **not** exempt and returns version, network, height, peer count, pending tx, state root, timestamp, and `online: true`; `online` only means the endpoint answered, not that the node is synced. The root path is POST-only and returns 405 for GET. See `internal/rpc/server.go` (`handleRPC`, `handleStatus`, `isProbePath`).

2. **Metrics HTTP (TCP 9090).** `metrics.Serve` mounts `/metrics`, `/healthz`, `/livez` with plain `promhttp.Handler()` and no authentication/rate-limit wrapper. It is disabled by default, but the CLI flag `--metrics` enables it and `--metrics-addr` defaults to `0.0.0.0:9090`. `configs/testnet.toml` enables metrics; the mainnet sample disables them but still specifies `0.0.0.0:9090`. Compose exposes metrics on `127.0.0.1:9091:9090`; Kubernetes exposes port 9090 through a Service. Bind to loopback/private network unless an authenticating proxy is in front.

3. **P2P GossipSub and streams (TCP 8765).** Attack surface includes tx/block/vote/syncreq/syncres topics and `/oenexa/sync/1.0.0`, `/oenexa/pex/1.0.0` streams. Defenses: connection gater rejects banned peers and limits public IPv4 `/24` to 4 peers; per-peer 200 messages per 5 s, sync/PEX 200 ms cooldown; frame caps of 16 KiB sync request, 16 MiB sync response, 256 KiB PEX; stream I/O deadline 10 s; packet caps 2 MiB tx, 16 MiB block, 64 KiB vote, 16 KiB/16 MiB sync; dedupe caches (50k tx / 5 min, 5k block / 30 min) with bounded pruning. Penalties: invalid signature 50, invalid block 100, invalid tx format 20, spam 10; ban at score ≤0 for 24 h. See `internal/p2p/node.go` and `internal/p2p/reputation.go`.

4. **P2P sync amplification / eclipse.** Direct sync streams were added to avoid global GossipSub sync amplification, but `handleSyncReqSub` remains as a fallback. `maxPeersPerPublic24 = 4` and `connmgr.NewConnManager(50, 200, ...)` constrain connections, while PEX stops outbound discovery at 20 peers. However, `p2p.max_peers = 25` from config is never read by `p2p.NewNode`; do not claim it is enforced.

5. **Supply-chain / auto-upgrade.** `FetchLatestRelease` selects `node-<goos>-<goarch>[.exe]` and requires a companion `.sha3sum` asset; a failed checksum fetch errors instead of silently producing a checksum-less release. `Download` rejects missing/invalid SHA3-256, streams at most 256 MiB with a 10-minute client timeout, rehashes with constant-time compare, and `chmod`s `0750`. The manager rehashes on disk and optionally verifies a detached ML-DSA-65 signature over `OENEXA-RELEASE-V1:<digestHex>` from `<DownloadURL>.sig`. No trusted key exists by default. `Apply` renames current exe to `.old`, renames the verified binary into place, re-execs, and rolls back on failure.

6. **Validator signing / slashing.** `OpenPersistentLocalSigner` loads `validator_hwm.json`, rejects a foreign address, and persists HWM before returning a signature. `signVoteWithFn` rejects stale heights and all vote-type toggles at the same height/round. `signBlockWithFn` rejects stale heights and conflicting hashes at the same height. Remote equivocation is detected in `ProcessVote` and converted into deterministic evidence; `verifyEvidenceLocked` re-verifies both ML-DSA-65 signatures before inclusion, and `applyEvidenceSlashing` removes 10% of the offender balance once per voter. Risk: if the HWM file is deleted or rolled back, protection resets; preserve it with the same care as the keystore.

7. **Malicious/compromised configuration and deployment.** Config is operator-supplied TOML; `config.Load` explicitly notes the operator-specified path. `auth_token` may be stored in plain TOML. Compose requires `ONXC_PASSWORD` and `GRAFANA_PASSWORD` from `.env`; K8s uses `secretKeyRef`; CI rejects tracked `.env`/`.pem`/`.key` and hardcoded credentials in `deploy`/`configs`. There is no Vault/Cosign/mTLS layer.

8. **Consensus/proposal injection.** `ProcessProposal` checks basic validity, tx/evidence caps, exact height, round proposer, mandatory proposer ML-DSA signature, parent hash, timestamp monotonicity and future drift, evidence signatures, tx signatures, Merkle root, dry-run state transition, gas/burned fee/base fee fields, state root, and receipt root before commit. `ProcessVote` verifies signatures, validator membership, and round isolation. The upgrade scheduler verifies signed proposals and applies only a release version matching the scheduled target, but no production P2P handler calls `AddProposal`.

9. **Local/container escape and host compromise.** Dockerfile uses `golang:1.27.5-alpine3.24` builder with `go mod download && go mod verify`, `-mod=readonly`, `-trimpath`, stripped build ID, then a `scratch` runtime with CA certs and `USER 65532:65532`. K8s manifest adds `runAsNonRoot`, `runAsUser/Group/fsGroup 65532`, `RuntimeDefault` seccomp, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true`, and `drop: ["ALL"]`. These are meaningful hardening, but they do not replace process isolation or secret management.

10. **Observability suppression.** Because unauthorized, rate-limited, oversized, and parse-error requests are rejected before `RPCRequests`/`RPCErrors` increments, the RPC counters do not see the most security-relevant HTTP events. No request IDs or trace context are propagated, making cross-layer correlation manual.

---

## 12.4 Trust boundaries

```mermaid
flowchart LR
    subgraph Z0["Public Internet / Untrusted"]
        U["RPC client / wallet / exchange"]
        P["libp2p peer"]
        R["Release API / asset host"]
    end

    subgraph Z1["Edge Trust Zone"]
        C["Caddy TLS gateway<br/>HSTS, /metrics deny, /rpc proxy"]
    end

    subgraph Z2["Node Process Trust Zone"]
        MW["RPC middleware<br/>headers, auth, per-IP bucket"]
        API["JSON-RPC + Rosetta + status + probes"]
        P2P["P2P validation<br/>gater, reputation, dedupe"]
        CONS["Consensus + persistent HWM signer"]
        UP["Upgrade manager<br/>SHA3, optional ML-DSA sig"]
        MET["Metrics server<br/>no auth wrapper"]
    end

    subgraph Z3["Host / Storage Trust Zone"]
        KS["Keystore 0600/0700"]
        HWM["validator_hwm.json"]
        DB["LevelDB blocks + state"]
        BIN["Executable + .old"]
        ENV["Secrets: ONXC_PASSWORD / token"]
    end

    U -->|"HTTPS /rpc"| C
    C -->|"plain HTTP to 8545"| MW
    U -.->|"direct bind if exposed"| MW
    MW --> API
    MW --> MET
    P -->|"GossipSub + streams :8765"| P2P
    P2P --> CONS
    R -->|"HTTPS release JSON + SHA3 + optional .sig"| UP
    UP --> BIN
    API --> DB
    CONS --> DB
    CONS --> HWM
    CONS --> KS
    ENV --> KS
    MET -->|"scrape :9090"| OBS["Prometheus / operator"]
```

| Boundary | Crossing | What is trusted | What is not trusted | Enforcement |
|:--|:--|:--|:--|:--|
| B1 | Public client → Caddy | TLS termination host, Caddy config | Client identity and request intent | Caddy HSTS headers, `/metrics*` 403, `/actuator/*` 403, `/rpc*` reverse proxy (`Caddyfile`) |
| B2 | Caddy/direct TCP → RPC middleware | Immediate TCP peer (`r.RemoteAddr`) | `X-Forwarded-For`, browser origin, claimed identity | Constant-time Bearer compare, token bucket, CORS allowlist, security headers |
| B3 | Middleware → JSON-RPC/Rosetta handlers | Parsed JSON-RPC envelope after caps | Method arguments, batch contents, Rosetta operations | 4 MiB body, 100-item batch, JSON-RPC 2.0 check, Rosetta network/address/operation validation |
| B4 | Public P2P → libp2p host | libp2p transport security defaults and peer IDs | Peer behavior and advertised data | Connection gater, `/24` diversity, reputation/bans, message/frame caps |
| B5 | P2P payloads → consensus | Verified validator set and signatures | Unspecified peers, vote/proposal content | `tx.BasicValidate`, `ProcessProposal`, `ProcessVote`, HWM anti-slashing |
| B6 | Release host → upgrade manager | Operator-provided `release_url`; configured trusted pubkeys if any | Downloaded binary, checksum asset, signature asset | Fail-closed checksum fetch, SHA3 rehash, optional detached ML-DSA-65, atomic apply/rollback |
| B7 | Node process → host storage | Filesystem permissions and operator backup discipline | Accidental deletion, tampering, stale HWM | `0700`/`0600`, fsync+rename, checksum backups, address-bound HWM |
| B8 | Metrics server → scraper | Network placement | Any unauthenticated scraper if exposed | No application auth; rely on loopback/private network or proxy |
| B9 | CI/deploy → production | Repository and registry credentials | Hardcoded secrets, unpinned artifacts | `go mod verify`, secret regex checks, gosec/govulncheck, race tests, fuzz smoke tests, pinned Docker builder |

**Boundary invariants that must remain true:** no private key leaves the host through an API; no upgrade executes without a verified checksum; no HWM write is acknowledged before fsync; probes never depend on authenticated state; metrics are never assumed authenticated; and the rate-limit key is the immediate TCP peer, never a spoofable header.

---

## 12.5 Assumptions

Security conclusions in this document hold only under these assumptions:

1. **Deployment matches the hardened assets.** The public RPC uses Caddy TLS and `/rpc` path routing; RPC/metrics are not directly exposed to the internet unless explicitly intended; the K8s security context is applied.
2. **Secrets are out-of-band.** `ONXC_PASSWORD`, any `[rpc] auth_token`, and Grafana admin password are supplied via secret store/env, not committed; `--password` is avoided on shared hosts because process arguments are visible.
3. **The keystore and HWM are backed up together** and restored together. A keystore without its current HWM can permit double-signing; an HWM with the wrong address is rejected.
4. **Validator public keys are correct at boot.** `node.New` validates every `chain.validator_public_keys` entry: hex decoding, exact `PublicKeySize`, and `DeriveAddress(pk) == configured address`. A missing key for a non-local validator is fatal.
5. **Trusted release keys are deliberately configured** before enabling detached signature verification. With an empty list, SHA3-only verification is the entire binary trust check.
6. **Prometheus and logs are retained externally** if they are to support forensics; the node does not persist either beyond process lifetime/container runtime.
7. **All authenticated RPC callers are equally trusted.** There is no RBAC; a leaked Bearer token is equivalent to full API access for that node.
8. **Clock discipline is adequate.** Consensus rejects blocks with non-increasing timestamps and excessive future drift; Prometheus alert windows and logs depend on usable time.
9. **No stale aspirational doc is treated as control evidence.** The old `threat-model.md`, `EVENTS.md`, and runbook snippets mentioning Redis/ArgoCD are not implementation proof.
10. **Code remains the authority after upgrades.** Any change to auth, metrics, upgrade verification, or signing requires this volume and its source-anchor table to be updated in the same change.

---

## 12.6 Defense inventory

| # | Defense | Status | Evidence | Notes |
|--:|:--|:--|:--|:--|
| D-01 | Optional static Bearer auth on RPC/Rosetta/status | **Implemented** | `rpc/server.go` `SetAuthToken`, `authorized`, `withSecurityAndRateLimit`; `node.go` calls it only when config token is non-empty | Disabled by default; no per-method ACL |
| D-02 | Constant-time token comparison | **Implemented** | `crypto/subtle.ConstantTimeCompare` in `authorized` | `Bearer ` prefix required; leading/trailing whitespace trimmed at config set |
| D-03 | Probe auth/rate-limit exemption | **Implemented** | `isProbePath`: `/healthz`, `/livez`, `/readyz` | `/readyz` invokes readiness predicate and returns 503 when not ready |
| D-04 | `OPTIONS` auth exemption | **Implemented** | `authorized` returns true for `http.MethodOptions` | Rate limiting still applies because `OPTIONS` is not a probe path |
| D-05 | CORS allowlist logic | **Partial** | `allowOriginHeader`; `node.go` falls back to localhost origins | Empty list returns `*` only when auth disabled; configured `*` still returns `*` |
| D-06 | Browser security headers | **Implemented** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` in middleware | Also present on 401/429 because headers are set first |
| D-07 | Per-IP RPC token bucket | **Implemented** | `rateRPS=100`, `rateBurst=250`, `allowIP`, `clientIP` | Key is `net.SplitHostPort(r.RemoteAddr)`; `X-Forwarded-For` ignored; map pruned only above 10k buckets |
| D-08 | RPC body/batch/header/timeouts | **Implemented** | 4 MiB body, 100 batch, `ReadHeaderTimeout 5s`, read/write 30s, idle 60s, `MaxHeaderBytes 64<<10` | Oversized body returns HTTP 413; oversized batch returns JSON-RPC invalid request |
| D-09 | Rosetta body cap and validation | **Implemented** | `rosetta/handler.go` `readBody` 4 MiB; network/address/index validation; construction value-balance/idempotency logic in comments and code paths | Rosetta routes also pass through RPC middleware |
| D-10 | Metrics auth/rate limit | **Not implemented / no code evidence** | `metrics.Serve` mounts plain `promhttp.Handler()` | Rely on network placement; default listen `0.0.0.0:9090`, disabled by default |
| D-11 | Role-based authorization | **Not implemented / no code evidence** | No role/permission/ACL types in `internal/rpc` or `internal/config` | All authenticated callers have identical API capability |
| D-12 | mTLS / JWT / OIDC | **Not implemented / no code evidence** | Only static Bearer in `rpc/server.go`; Caddy provides ordinary TLS termination at the edge | Stale threat-model claims rejected |
| D-13 | Keystore Argon2id + AES-256-GCM | **Implemented** | `keystore.go` `Encrypt`/`Decrypt`, `deriveKey`, `aesgcmSeal/Open` | 64 MiB/t=3/p=4 on write; bounded KDF params on read |
| D-14 | Keystore file hygiene/atomicity | **Implemented** | `MkdirAll 0700`, temp `0600`, `fsync`, `rename`, key/address consistency checks | Parent directory mode applies to created dirs, not pre-existing dirs |
| D-15 | Ephemeral wallet fallback | **Implemented** | `loadOrCreateWallet`: no file + no password creates unsaved wallet | Validators must persist a keystore and password; ephemeral keys change on restart |
| D-16 | Keystore/password/token rotation | **Not implemented / no code evidence** | No rotation command or versioned key-slot workflow | Changing password requires re-encrypting manually; changing token requires config change/restart |
| D-17 | Persistent validator HWM anti-slashing | **Implemented** | `OpenPersistentLocalSigner`, `persistHWMLocked`, `signVoteWithFn`, `signBlockWithFn` | HWM written with `0600` temp + fsync + rename before signature return |
| D-18 | Remote KMS/HSM signer abstraction | **Test-only** | `consensus/signer.go` `KMSSigner`; `signer_test.go` integration test | No production wiring; do not claim HSM-backed validators |
| D-19 | Validator identity/key validation at boot | **Implemented** | `node.New` validator map checks exact public key size and derived address | Missing remote validator pubkey is fatal |
| D-20 | Transaction signature/address binding | **Implemented** | `core.Transaction.Verify`: `DeriveAddress(PublicKey) == From` and ML-DSA verification | `BasicValidate` invoked in P2P and proposal paths |
| D-21 | Proposal/vote/evidence signature verification | **Implemented** | `Engine.ProcessProposal`, `ProcessVote`, `verifyEvidenceLocked`; `Vote.Verify` | Round-isolated quorum; deterministic evidence ordering |
| D-22 | Equivocation detection and slashing | **Implemented / Partial** | `ProcessVote` creates evidence, `applyEvidenceSlashing` takes 10% once per voter | Log-only alerting; no metric; P2P may penalize on vote error |
| D-23 | P2P connection gater and `/24` diversity | **Implemented** | `banGater` `Intercept*`, `maxPeersPerPublic24=4` | Loopback/private addresses bypass the `/24` count |
| D-24 | P2P reputation/bans | **Implemented** | `ReputationManager`, fixed windows, 24 h ban, `ClosePeer` | Bounded at 10k tracked peers; ban reasons logged |
| D-25 | P2P packet/frame caps and timeouts | **Implemented** | `readFramedJSON`/`writeFramedJSON`, `streamIOTimeout`, topic size caps | Prevents unbounded allocation from unverified headers |
| D-26 | `p2p.max_peers` config enforcement | **Not implemented / no code evidence** | Field exists in `config.P2PConfig` and sample TOML; no read in `p2p.NewNode` | Actual bounds come from connmgr (50/200) and PEX stop at 20 |
| D-27 | Release checksum required and fail-closed | **Implemented** | `release.go` fetches `.sha3sum`, errors on failure; `Download` requires valid 32-byte hex | SHA3-256 only; no SHA256/SHA512 fallback |
| D-28 | Release size/duration limits | **Implemented** | 256 MiB cap, 10 min binary timeout, 30 s API/checksum/signature timeouts | Checksum and signature assets are read with small bounded limits (256 B checksum; limited signature read) |
| D-29 | Detached ML-DSA-65 release signature | **Partial** | `VerifyReleaseSignature`, `trusted_release_pubkeys`, `OENEXA-RELEASE-V1:` domain | Optional; default empty; verifies one of configured keys |
| D-30 | Atomic apply with `.old` rollback | **Implemented** | `Apply`: rename current → `.old`, new → exe, re-exec, rollback on failure; `cleanOldBinary` at startup | `.old` is removed on next manager start |
| D-31 | Governance upgrade timelock/quorum/veto | **Partial** | `Scheduler`: signed proposals, validator checker, >2/3 quorum, min delay, veto, version match in `OnUpgradeReady` | No production P2P ingestion path to `AddProposal` |
| D-32 | Shielded note encryption / nullifiers | **Implemented / Partial** | `cmd/node/main.go` shield/unshield flows; `internal/shielded`; transaction validation | Viewing key export is sensitive; no compliance program attached |
| D-33 | Checksummed DB backup/restore/verify/reindex | **Implemented** | `internal/storage/db.go` `Backup`, `RestoreBackup`; `internal/node/maintenance.go`; `db` CLI | SHA3-256 trailer, magic header, staging swap, corrupt-record checks |
| D-34 | CI static analysis and secret checks | **Implemented** | `.github/workflows/ci.yml`: `go mod verify`, `go vet`, gosec, govulncheck, golangci-lint, regex secret scan, race tests, fuzz smoke | golangci-lint install is `|| true`; treat as best-effort |
| D-35 | Image/build hardening | **Implemented** | `Dockerfile`: pinned builder, readonly module mode, verify, scratch runtime, CA certs, non-root user | No SBOM/signed image/Cosign in repo |
| D-36 | Container/K8s hardening | **Implemented** | Compose loopback bind for RPC/metrics, required env secrets; K8s non-root, seccomp, no escalation, dropped caps, read-only root FS | K8s Service still exposes all ports cluster-side |
| D-37 | Dedicated audit event store | **Not implemented / no code evidence** | No emitter/persistence wiring for `events/v1/event-catalog.json` | Catalog only; no Kafka/NATS in Go source |
| D-38 | Distributed tracing / request IDs | **Not implemented / no code evidence** | No OpenTelemetry/Jaeger/Zipkin or trace headers | Cannot correlate one request across RPC → consensus → P2P |
| D-39 | Fraud detection engine | **Not implemented / no code evidence** | Closest behavior is consensus equivocation, tx validation, and Rosetta value-conservation checks | No AML/KYC/device/behavior scoring |
| D-40 | Built-in compliance certification | **Not implemented / no code evidence** | `SECURITY.md` only defines vulnerability reporting | No SOC 2/ISO/PCI/GDPR attestation in repo |

---

## 12.7 Secrets

**Secret inventory and handling**

| Secret | Source precedence | Where used | Storage/transport | Rotation |
|:--|:--|:--|:--|:--|
| Keystore password | `--password` then `ONXC_PASSWORD` (`resolvePassword`) | `keystore.Decrypt`/`Encrypt`, `start`, `wallet new`, `tx`, `wallet shield/unshield` | Prefer env; Compose `${ONXC_PASSWORD:?...}`; K8s `secretKeyRef` | **Not implemented** |
| RPC server token | `[rpc] auth_token` only for the server; `SetAuthToken` trims whitespace | All non-probe RPC/Rosetta/status routes | TOML config file; no env fallback in server code | **Not implemented** (restart required) |
| RPC client token | `--rpc-token` then `ONXC_RPC_TOKEN` | CLI `Authorization: Bearer <token>` header | Flag or env | **Not implemented** |
| Grafana admin password | `GRAFANA_PASSWORD` | Optional monitoring profile | Compose env from `.env` | Outside node scope |
| ML-DSA-65 private key | Generated by `crypto.NewWallet` or decrypted from keystore | Transaction/vote/block signing | AES-256-GCM in JSON keystore; zeroized in CLI flows | **No rotation workflow** |
| Viewing key | `SHA256("OENEXA_VIEWING_KEY" || privateKey)` | `wallet export-viewing-key` | Printed to stdout on explicit operator action | Derived; cannot be rotated independently |
| Release signing key | Offline maintainer key, not in node repo | `SignReleaseFile` helper | Trusted public keys configured in TOML | Operator-controlled list update |
| CI registry credential | GitHub Actions `secrets.GITHUB_TOKEN` | GHCR login/push | GitHub secret store | Platform-managed |

**Hardening present:** CI rejects tracked `.env`/`.pem`/`.key` files and hardcoded `ONXC_PASSWORD: "..."` patterns under `deploy`/`configs`; keystore parent dirs are `0700` and temp files `0600`; HWM temp files are `0600`; secrets are not logged by the server paths reviewed. **Gaps:** `--password` is accepted despite the help text warning; `auth_token` is plaintext in TOML; there is no secret manager, envelope encryption, expiration, or rotation API; the node cannot tell whether a token leaked. Treat every token/password as long-lived until rotated manually.

---

## 12.8 Keys

- **Wallet/account keys.** `crypto.NewWallet` generates ML-DSA-65 keys with `crypto/rand`. `PublicKeySize=1952`, `PrivateKeySize=4032`, `SignatureSize=3309`, `AddressSize=32`. `DeriveAddress` is `SHA3-256(publicKey)`. `Wallet.Zeroize` clears the private-key byte slice; CLI signing flows `defer w.Zeroize()`. See `internal/crypto/wallet.go`, `internal/crypto/signing.go`.
- **Keystore keys.** Argon2id derives a 32-byte AES key from the password with `memory=65536 KiB`, `time=3`, `threads=4`, random 16-byte salt; AES-256-GCM encrypts the raw private key with a random 12-byte IV. Decryption rejects unsupported version/KDF/cipher, bounds KDF parameters to 16 KiB–1 GiB / t 1–64 / threads 1–64, validates salt 8–128 bytes and IV exactly 12, checks stored address against public key before KDF work, and verifies decrypted key ↔ public key ↔ address after KDF. There is no key rotation, multi-key slot, or re-encrypt command.
- **Ephemeral keys.** With no keystore file and no password, `loadOrCreateWallet` logs `[keystore] no keystore file; generated ephemeral wallet (not saved)` and uses a wallet that disappears on restart. With an existing file and no password, startup fails. This is suitable for CI/testnet, not a production validator.
- **Validator signing/HWM.** `OpenPersistentLocalSigner` stores `validator_hwm.json` under the data dir. It rejects mismatched validator addresses, fsyncs before signature return, and enforces anti-equivocation across heights, rounds, and vote types. `KMSSigner` exists for remote signing but is not wired into `node.New`.
- **P2P identity.** `p2p.NewNode` derives an Ed25519 seed as `SHA3-256(local.PrivateKey)[:32]` and uses that key for libp2p identity. `Identity.NodeID` is separately `DeriveAddress(publicKey)` (SHA3-256 of ML-DSA public key). The libp2p `PeerID` is therefore **not** the on-chain address and is not post-quantum; do not describe P2P transport identity as ML-DSA-65. libp2p is configured with `DefaultTransports`, `DefaultSecurity`, `DefaultMuxers`, and a `ConnectionGater`.
- **Shielded keys.** `wallet shield/unshield` derives ML-KEM-768 receiving keys from the wallet private key (`shielded.DeriveKEMKeypair`) and uses note commitments/nullifiers. `export-viewing-key` derives a disclosure key from the private key; treat output as secret material.
- **Release/trust keys.** `trusted_release_pubkeys` entries must be `crypto.PublicKeySize` ML-DSA-65 hex. Signature verification hashes the binary, builds `"OENEXA-RELEASE-V1:" + digestHex`, and accepts a match from any configured key. Default list is empty.
- **Upgrade proposal keys.** `Proposal.Verify` derives the address from `PublicKey`, requires it to equal `Proposer`, and verifies the ML-DSA-65 signature. Scheduler restricts proposers to the current validator set and requires >2/3 quorum.

**Key lifecycle gap:** no documented rotation for wallet keys, P2P identity, release signing keys, or HTTP tokens. HWM state must be migrated atomically with wallet keys; otherwise a “new” validator key with stale HWM or no HWM creates slashing ambiguity.

---

## 12.9 Authentication

- **Server-side.** `Server.SetAuthToken(token)` stores a trimmed token. `authorized` returns `true` immediately if no token is configured; otherwise it requires `Authorization: Bearer <token>`, uses `strings.HasPrefix`, and compares with `crypto/subtle.ConstantTimeCompare`. Failures set `WWW-Authenticate: Bearer` and return HTTP 401.
- **Scope.** The middleware wraps the whole mux, so JSON-RPC `/`, all Rosetta routes, and `/api/status` are authenticated when configured. Probes are exempt via `isProbePath`. `OPTIONS` is auth-exempt by design for CORS preflight but is still passed to the rate limiter.
- **Not authenticated.** `/metrics`, `/healthz`, `/livez` on the **metrics server** are a separate HTTP server with no wrapper; the main RPC probes are intentionally public. The `healthcheck` binary POSTs `onxc_blockHeight` without an `Authorization` header and only checks HTTP 200, so it fails closed as 401 when server auth is enabled unless an intermediary injects credentials.
- **Client-side.** CLI `rpcCall` validates `http(s)` endpoint scheme/host, sends JSON-RPC 2.0 over POST, and adds `Authorization: Bearer` from `--rpc-token` or `ONXC_RPC_TOKEN`.
- **CORS interaction.** When auth is enabled and no origins are configured, `allowOriginHeader` returns empty (no wildcard). If the operator explicitly configures `"*"`, wildcard remains even with auth enabled; avoid combining wildcard CORS with credential-bearing browsers.
- **What authentication is not.** There is no identity provider, no user/tenant model, no token expiry, no refresh/revocation list, no mTLS client certificate verification, and no per-method authorization. A single Bearer token is a shared service credential.

---

## 12.10 Authorization

**Not implemented / no code evidence for role-based authorization.** Once a request passes the static Bearer check, `api.Dispatch` exposes the same methods to every caller. There are no roles, scopes, groups, per-method policies, or resource-level ownership checks in `internal/rpc`, `internal/config`, or `internal/rosetta`.

Current authorization-like distinctions are protocol-level, not API-level:

- Probes and `OPTIONS` are public; all other RPC/Rosetta/status routes share the same auth state.
- `miner_enabled` controls whether the local engine runs block production; it is a process config flag, not an API permission.
- Validator set membership controls who may vote and who may propose a round; this is consensus authority, not HTTP caller authority.
- Upgrade application requires configured release verification and, for scheduled upgrades, signed validator quorum/timelock; it is not exposed as an authenticated HTTP admin method.
- Rosetta construction keeps private keys offline by design; `/construction/combine` accepts a signature and public key rather than a private key. This protects key custody but grants no additional authorization to the caller.

**Operational consequence:** issue the Bearer token only to fully trusted integration partners. If different principals need different capabilities, place an authenticating/authorizing gateway in front or add method-level policy; do not assume the node enforces least privilege.

---

## 12.11 Rate limiting

### HTTP

`withSecurityAndRateLimit` calls `allowIP(clientIP(r.RemoteAddr))` for every non-probe path, including `OPTIONS`, Rosetta, `/api/status`, and JSON-RPC.

| Property | Current behavior |
|:--|:--|
| Algorithm | In-memory token bucket per IP string |
| Defaults | `rateRPS = 100`, `rateBurst = 250`; each new bucket starts with 250 tokens and refills at 100/s up to 250 |
| Key | `clientIP(remoteAddr)` uses `net.SplitHostPort`; fallback is raw `RemoteAddr` |
| Proxy headers | `X-Forwarded-For` is never read |
| Exemptions | `/healthz`, `/livez`, `/readyz` only |
| Response | HTTP 429 `rate limit exceeded` |
| Memory bound | Prunes buckets idle >5 min only when map exceeds 10,000 entries |
| Configurability | `SetRateLimit(rps, burst)` exists but is only called in tests; no TOML field |
| Disable switch | `rps <= 0 || burst <= 0` disables limiting |

Because Caddy reverse-proxies to `oenexa-node:8545`, Go sees Caddy as the TCP peer. Without proxy-protocol handling or trusted-header logic, all Caddy-routed clients share one bucket. This protects the node from total flood but does not provide per-client fairness. Conversely, a direct-exposed node sees real client IPs.

Request-size defenses complement rate limiting: `io.LimitReader(r.Body, maxRequestBody+1)` with `maxRequestBody = 4 << 20` returns 413; batches above `maxBatchSize = 100` return JSON-RPC invalid request; `MaxHeaderBytes = 64 << 10`; header/read/write/idle timeouts are set.

### P2P

`ReputationManager` applies a 5-second fixed window with `maxMsgsPerWin = 200`, a 200 ms direct-sync cooldown, a 200 ms PEX cooldown, penalties, and 24-hour bans. `banGater` caps public IPv4 `/24` connections at 4. Gossip handlers cap payload sizes and drop/penalize oversized messages. Frame readers reject zero-length or over-limit headers before allocating. Dedupe caches are bounded and pruned. These are independent of the HTTP limiter.

### Metrics

`metrics.Serve` has **no rate limiter** and no auth wrapper. It is protected only by being disabled by default and by network placement.

---

## 12.12 Fraud detection

**Not implemented / no code evidence for a fraud-detection engine.** There is no AML/KYC screening, device fingerprinting, behavioral scoring, velocity analytics across accounts, sanctions list checks, risk engine, or case-management integration.

Closest current behaviors:

- **Consensus fraud/safety:** equivocation evidence generation, deterministic verification, and 10% balance slashing (`Engine.ProcessVote`, `verifyEvidenceLocked`, `applyEvidenceSlashing`).
- **Transaction fraud-adjacent validation:** `Transaction.Verify` binds address to public key and verifies ML-DSA-65; `BasicValidate`, `ValidateForChain`, mempool balance/nonce checks, RBF bump requirements, gas-limit overflow checks, and fee validation reject malformed or unfunded transactions.
- **Economic integrity:** Rosetta's construction logic documents and enforces bilateral value balance (`sum == 0`) and deterministic payload/idempotency; core turnstile logic enforces transparent + shielded supply conservation.
- **Abuse fraud:** P2P reputation penalizes invalid signatures/blocks/formats and spam.
- **Upgrade governance:** signed proposals, quorum, veto, and timelock reduce malicious upgrade risk.

These are deterministic protocol checks, not fraud analytics. A suspicious-but-valid transaction is accepted if it pays fees and follows consensus rules.

---

## 12.13 Abuse prevention

| Abuse | Current prevention | Status |
|:--|:--|:--|
| HTTP request flood | 100 rps / burst 250 per immediate IP; 429 response | **Implemented**, with proxy caveat in §12.11 |
| Oversized HTTP payload | 4 MiB body cap + 413; 64 KiB header cap; 100-item batch cap | **Implemented** |
| Cross-origin abuse | CORS allowlist with localhost default; auth-enabled empty list suppresses wildcard | **Partial** (sample mainnet config uses `*`) |
| Browser UI redress/MIME sniffing | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` | **Implemented** |
| Public exposure of metrics | Disabled by default; Compose loopback bind; Caddy returns 403 for `/metrics*` | **Partial** (process itself has no auth; K8s Service exposes port) |
| P2P spam/Sybil/eclipse | Connection gater, `/24` limit, reputation penalties/bans, bounded tracking, mDNS/PEX checks | **Implemented / Partial** |
| Sync amplification | Direct bounded sync streams, 200 ms cooldown, 128-block max response, 16 MiB response cap | **Implemented** |
| Gossip payload amplification | Per-topic caps: tx 2 MiB, block 16 MiB, vote 64 KiB, syncreq 16 KiB, syncres 16 MiB | **Implemented** |
| Duplicate replay | Bounded seen-tx/seen-block caches; block hash marked only after validation | **Implemented** |
| Deferred blocks censoring peers | `ErrBlockDeferred` avoids marking seen and avoids penalty/reward | **Implemented** |
| Malformed/oversized framed streams | Frame length checks and incremental reads; 10 s deadlines | **Implemented** |
| Malicious block proposals | Full deterministic validation, dry-run state transition, signature + Merkle + gas + fee + root checks | **Implemented** |
| Validator double-signing | Persistent HWM and anti-equivocation guard | **Implemented** |
| Malicious release binary | Required SHA3, size/timeout caps, optional detached signature, rehash, rollback | **Partial** (signature optional) |
| Secret leakage in repo | CI regex checks for keys/env/hardcoded password | **Implemented** |
| Host/container privilege abuse | Scratch non-root image; K8s seccomp/no-escalation/dropped caps/read-only root FS | **Implemented** |

---

## 12.14 Incident handling

**Current detection inputs:** probe failures, `/api/status`, `onxc_blockHeight`, `docker logs`, `onxc_*` metrics, `[consensus] SECURITY ALERT` equivocation log, `[p2p]` ban/penalty logs, `[upgrade]` verification/apply logs. `RUNBOOK.md` defines escalation levels: L1 SRE/on-call operator, L2 core protocol engineers, L3 enterprise architecture/security board.

```mermaid
flowchart TD
    A["Signal: alert, probe failure, user report,<br/>equivocation log, or anomaly"] --> B["L1: triage<br/>probes, status, docker/k8s state, logs"]
    B --> C{"Safety or security event?"}
    C -->|"Yes: equivocation, bad release,<br/>key exposure, unauthorized access"| D["Contain:<br/>isolate node, revoke token,<br/>pause miner, block release"]
    C -->|"No: availability/performance"| E["Mitigate:<br/>restart, rollback, peer/network checks"]
    D --> F["Preserve evidence:<br/>logs, metrics snapshot, DB backup,<br/>HWM, binary, config"]
    E --> F
    F --> G["Escalate to L2 protocol/security<br/>when consensus or cryptography involved"]
    G --> H{"Board-level or<br/>cross-system impact?"}
    H -->|"Yes"| I["Escalate L3<br/>architecture & security board"]
    H -->|"No"| J["Recover and verify:<br/>height progression, probes, peer count"]
    I --> J
    J --> K["RCA and follow-up actions"]
```

**What is implemented vs manual:** triage commands and escalation levels are documented; node-side signals exist. There is no built-in pager integration, ticket creation, automated isolation, automatic token revocation, or incident commander workflow. `runbooks/RB-001-service-degradation.md` is stale in places: it references namespace `oenexa-production` (current K8s manifest uses `oenexa-network`), Redis cache response time (no Redis in this repo), and `argocd app rollback` (CI deploys by direct `docker compose`). Use it as a checklist of ideas, not authoritative topology.

**Recommended incident classes**

| Class | First evidence | Immediate action |
|:--|:--|:--|
| Node down/unready | `up == 0`, `/healthz`, `/readyz` | Check container/pod, then RPC bind and DB open errors |
| Chain stalled | `onxc_chain_height` flat, `onxc_latest_block_timestamp_seconds` stale | Check peer count, P2P logs, syncer, miner flag |
| Consensus alarm | `[consensus] SECURITY ALERT: Equivocation detected` | Preserve HWM/logs/DB, escalate L2, verify slashing evidence |
| P2P abuse | `[p2p] Penalized/Banning peer` burst, packet-size logs | Verify gater/reputation state; consider network ACLs |
| RPC abuse | 429/413/401 in proxy logs; no node counter for them | Rate-limit at Caddy/ingress; rotate token if leaked |
| Upgrade failure | `[upgrade] download/checksum/signature/apply failed` | Do not disable verification; retry after transient issue; preserve `.old` |
| Secret exposure | CI alert, log review, token/password suspected leaked | Rotate manually; restart node; review access logs |

---

## 12.15 Forensic analysis

**Available evidence**

- **Structured logs:** `slog.NewJSONHandler(os.Stderr)` at configured level; lifecycle logs from stdlib `log` with `[node]`, `[rpc]`, `[metrics]`, `[p2p]`, `[upgrade]`, `[keystore]` prefixes and time/microsecond flags set in `main`. Events include validator address, genesis hash, tip recovery, block height/hash/tx count/gas/base fee/burn/reward/supply, peer/ban reasons, upgrade decisions, keystore load/create, and shutdown status.
- **Status endpoint:** `/api/status` gives a point-in-time version/network/height/peers/pending/state root/timestamp snapshot when authenticated access is available.
- **Metrics:** exact `onxc_*` series listed in §13.2, valuable only if Prometheus retained samples before the incident.
- **Chain/state DB:** `db verify` checks stored hashes, linkage, and tip state root; `db reindex` rebuilds height/tx/receipt indexes; `db backup` creates checksummed snapshots.
- **HWM file:** reveals last signed vote/block heights, hashes, vote-type map, and validator address binding.
- **Keystore metadata:** address, KDF parameters, cipher parameters, and public key are readable without decrypting (`PeekAddress` reads only address; file itself contains public fields).
- **Executable and `.old`:** allow comparing running and previous binary during upgrade incidents.
- **P2P dedupe/reputation state:** in-memory only; useful only if captured before restart.

**Reconstruction procedure**

1. Establish timeline from container logs plus Prometheus timestamps; note that stdlib log timestamps are process-local and `slog` JSON uses its own timestamp field.
2. Correlate `/api/status` or `onxc_chain_height` with `[node] ✓ block h=...` lines and `onxc_consensus_round`.
3. For equivocation, use `[consensus] SECURITY ALERT` and `ProcessVote` evidence fields (`height`, `round`, `voteType`, `voter`, both hashes and signatures), then verify against HWM.
4. For network incident, use `[p2p] Discovered/Banned/Penalized` logs, `onxc_peer_count`, and gater/reputation rules; note that ban state is in-memory and lost on restart.
5. For upgrade incident, trace `[upgrade] manager started → release check → download → verified → applied` and compare binary digests.
6. For storage integrity, run `oenexa-node db verify`; if corruption is suspected, restore from a checksummed backup rather than mutating live DBs.

**Forensic gaps:** no request IDs, no distributed trace IDs, no immutable/append-only audit log, no log retention policy, no signed evidence bundle, no centralized security event stream, no metric for 401/403/429/413, no P2P ban/reputation metric, no alerting on equivocation, and in-memory peer/dedupe state lost on restart. The `events/v1/event-catalog.json` catalog is not emitted by Go code and cannot be used as evidence of runtime events.

---

## 12.16 Evidence preservation

**Implemented preservation mechanisms**

| Evidence | Mechanism | Integrity property |
|:--|:--|:--|
| LevelDB blocks/state | `DB.Backup` uses a LevelDB snapshot, writes records + SHA3-256 trailer to `0600` temp, fsyncs, renames | Point-in-time, checksummed, atomic |
| Restore | `RestoreBackup` checks magic header, SHA3 digest, per-record bounds, trailing bytes; stages into `.restore_tmp`, rotates old DB to `.restore_bak`, promotes with rollback on failure | Detects corruption/tampering; avoids partial restore |
| Chain integrity | `db verify` / `VerifyChainIntegrity`; `db reindex` / `RebuildIndexes` | Detects linkage/index corruption and rebuilds derived indexes |
| Validator HWM | `0600` temp + fsync + rename; address binding | Survives restart; prevents silent cross-validator reuse |
| Keystore | `0700` parent dir, `0600` temp, fsync + rename; version/KDF/cipher/address checks | Atomic write; corruption/wrong password detected |
| Upgrade binary | Temporary file in executable dir, SHA3 verification, optional signature, `0750`, `.old` backup and rollback | Verified code plus recovery artifact |
| Logs/metrics | External collection/retention required | **Gap** inside node |

**Preservation procedure for an incident:** capture container logs to immutable storage first; snapshot metrics from Prometheus; copy `keystore.json`, `validator_hwm.json`, config (redact token/password), current binary and `.old`; run `db backup` to a separate destination; record SHA3 digests and UTC times in the incident ticket. Do not restart before preserving in-memory P2P/reputation state if that state matters.

**Not implemented:** WORM storage, chain-of-custody metadata, automatic evidence hashing/signing, log retention enforcement, and tamper-evident audit export.

---

## 12.17 Compliance

**Built-in compliance certification: Not implemented / no code evidence.** The repository contains no SOC 2, ISO 27001/27017, PCI DSS, GDPR, AML/KYC, or MiCA certification/attestation artifact, and no control framework mapping that can be treated as certified.

What exists:

- `SECURITY.md` defines supported version 1.0.x and instructs reporters to email `security@oenexa.com` or submit an internal confidential report, and not to disclose publicly.
- CI performs module verification, vet, gosec, govulncheck, lint (best-effort), secret-file/credential regex checks, race tests, and fuzz smoke tests.
- Dockerfile/Compose/K8s assets implement non-root runtime, pinned toolchain, loopback binds, secret injection, seccomp, and capability dropping.
- Transaction signatures, consensus signatures, checksummed backups, and ML-DSA release verification support auditability of technical events.
- `wallet export-viewing-key` provides selective disclosure capability for shielded notes.

What does **not** exist: role-based access control, privacy impact assessment, data-retention/erasure workflow, KYC/AML screening, sanctions screening, formal audit-event schema enforcement, signed immutable audit logs, Kafka/CloudEvents event delivery, Vault/HSM integration, Cosign image signing, or compliance dashboards. The stale `threat-model.md` must not be presented to auditors as the current control set.

**Auditor posture:** treat this volume and the source-anchor table as the implementation claim; treat the stale docs as historical evidence of intent only. Open gaps require an owner decision to fix, accept, or defer.

---

# PART 13 — OBSERVABILITY

## 13.1 Logs

**Configuration.** `node.ConfigureLogging(level)` installs `slog.NewJSONHandler(os.Stderr)` with `HandlerOptions{Level: ...}`. Accepted levels: `debug`, `info`, `warn`, `error` (plus empty → info and `warning` → warn). Unknown levels fail startup. `main()` sets stdlib log flags to `log.Ltime | log.Lmicroseconds`.

**Two log styles coexist:**

- **Structured JSON via `slog`:** configured as default logger; used by newer code/tests and available to any package calling `slog.*`.
- **Prefixed stdlib log lines:** `[node]`, `[rpc]`, `[metrics]`, `[p2p]`, `[upgrade]`, `[keystore]`, and `[warn]` messages. These are plain text with time prefix, not JSON, even though `slog` is configured.

| Log source | Representative messages | Security/ops value |
|:--|:--|:--|
| `[node]` | validator address, genesis init/hash, tip load/recovery, block committed (`h`, `hash`, `txs`, `gasUsed`, `baseFee`, `burned`, `reward`, `supply`), startup/shutdown | Timeline, validator identity, chain progression |
| `[rpc]` | listening address | Bind verification |
| `[metrics]` | listening address, server errors | Scrape endpoint health |
| `[p2p]` | listen addresses, discovered peer, failed bootstrap/connect, penalty/ban, queue full | Abuse/diagnosis; ban state is in-memory |
| `[upgrade]` | manager started, release check results, download/verification/apply failures, emergency veto, scheduled activation | Supply-chain and governance timeline |
| `[keystore]` | ephemeral wallet created, new wallet saved, loaded wallet path | Key lifecycle evidence (never logs password or private key in reviewed paths) |
| `[consensus]` | `SECURITY ALERT: Equivocation detected ...` | Highest-value security log; not exported as a metric |

**What logs do not provide:** correlation/request IDs, user/principal identity, HTTP method/path/status, client IP, token fingerprint, structured security event types, immutability, or guaranteed retention. `docker logs` and stdout collection are the current practical log pipeline.

**Logging hygiene invariant:** never add log statements for keystore passwords, private keys, Bearer tokens, viewing keys, raw release signatures, or full request bodies. Logging peer IDs, addresses, hashes, and heights is expected.

---

## 13.2 Metrics

**Endpoint.** Enabled only when `[metrics] enabled = true` or `--metrics`. `metrics.Serve(ctx, addr)` exposes `/metrics` via `promhttp.Handler()`, plus `/healthz` and `/livez`. It has `ReadHeaderTimeout 5s`, `ReadTimeout 5s`, `WriteTimeout 10s`, and **no auth/rate-limit wrapper**. Default address is `0.0.0.0:9090`; bind to loopback/private network.

### Exact exported `onxc_*` metrics

| Exact metric name | Type | Labels | Meaning / update site |
|:--|:--|:--|:--|
| `onxc_chain_height` | Gauge | none | Current confirmed height; set in `node.blockLoop` on commit |
| `onxc_peer_count` | Gauge | none | Connected libp2p peers; set on commit from `p2pNode.PeerCount()` |
| `onxc_mempool_size` | Gauge | none | Pending transactions; set on commit from `pool.Len()` |
| `onxc_blocks_produced_total` | Counter | none | Incremented on each committed block observed by `blockLoop` |
| `onxc_transactions_processed_total` | Counter | none | Adds `len(blk.Txs)` on commit |
| `onxc_fee_burned_nano_onxc_total` | Counter | none | Adds `blk.Header.BurnedFees` on commit |
| `onxc_base_fee_nano_onxc` | Gauge | none | Set from `blk.Header.BaseFee` on commit |
| `onxc_block_production_duration_seconds` | Histogram | `le` | Registered with `prometheus.DefBuckets` but **never observed in production code**; only a test calls `Observe`. Exposed as zero buckets/sum until instrumented |
| `onxc_rpc_requests_total{method}` | CounterVec | `method` | Incremented in `handleSingle`/`handleBatch` after JSON-RPC 2.0 version check |
| `onxc_rpc_errors_total{method}` | CounterVec | `method` | Incremented when a dispatched response has an error |
| `onxc_consensus_round` | Gauge | none | Set from `engine.Round()` on commit |
| `onxc_latest_block_timestamp_seconds` | Gauge | none | Latest block header timestamp in seconds (`Timestamp / 1e9`) |

Source: `internal/metrics/metrics.go` (all registrations), `internal/node/node.go` (`blockLoop` updates), `internal/rpc/server.go` (RPC counters).

### Critical absent signals

- `http_requests_total{service="oenexa-node"}` is **not emitted**. No `service` or `status` label exists on node HTTP metrics. The shipped `monitoring/prometheus/rules.yaml` rule `rate(http_requests_total{service="oenexa-node",status=~"5.."}[5m]) > 0.05` will never fire on this node.
- `up{service="oenexa-node"}` is also not emitted by the node. `up` is generated by Prometheus for scrape targets and carries target labels such as `job="oenexa-node"` from `configs/prometheus.yml`, not `service` unless added in scrape config. `ServiceDown` as written will not match the shipped scrape.
- No HTTP status-code, latency, 401, 403, 429, or 413 counters/histograms. Unauthorized/rate-limited/oversized requests are rejected before RPC counters increment.
- No request duration histogram other than the uninstrumented block-production histogram.
- No P2P bytes/messages, reputation scores, bans, peer-connect failures, dedupe drops, or gossip topic metrics.
- No mempool rejection/drop/RBF metrics; no WASM execution/gas/contract-failure metrics.
- No upgrade check/download/verification/apply success/failure metrics; no scheduled-upgrade metrics.
- No keystore/HWM failure metrics; no equivocation/evidence/slashing metric.
- No `onxc_build_info`, no config/auth state gauge, and no dashboard-provisioned recording rules.

`method` is taken from untrusted JSON-RPC input; a client can create high-cardinality label values. Monitor series count and consider allow-listing methods in a future instrumentation change.

---

## 13.3 Traces

**Not implemented / no code evidence.** There is no OpenTelemetry, Jaeger, Zipkin, span context, `traceparent` header, request ID, or correlation ID in the node source or deployment assets. The closest timing signal is the registered-but-unobserved `onxc_block_production_duration_seconds` histogram; method-labeled RPC counters are counts only.

**Consequence:** an operator cannot follow one `onxc_sendRawTransaction` call through HTTP middleware → JSON-RPC dispatch → mempool → GossipSub → consensus → block commit → state write. Correlation must be reconstructed from timestamps, hashes, block height, and log prefixes. If distributed tracing is added, propagate context across `rpc.Server.handleSingle`, `mempool.Add`, P2P broadcast hooks, `consensus.Engine`, and `blockLoop`, while ensuring trace IDs never carry secrets.

---

## 13.4 Alerts

**Current repository state.** `monitoring/prometheus/rules.yaml` defines exactly two alerts:

| Alert | Expression | Status |
|:--|:--|:--|
| `ServiceDown` | `up{service="oenexa-node"} == 0` for 1m | **Ineffective as written** — no `service` label in shipped scrape; use `up{job="oenexa-node"}` or add the label in scrape config |
| `High5xxRate` | `rate(http_requests_total{service="oenexa-node",status=~"5.."}[5m]) > 0.05` for 2m | **Ineffective as written** — metric does not exist |

There is no Alertmanager configuration and no other alert rule set in the repository.

**Working starting points (requires instrumentation/external probes for some):**

```yaml
# Node target presence — matches configs/prometheus.yml job_name
- alert: NodeScrapeDown
  expr: up{job="oenexa-node"} == 0
  for: 1m
  labels: {severity: critical}

# Application RPC errors — exists today
- alert: RPCFailureRate
  expr: sum(rate(onxc_rpc_errors_total[5m])) / clamp_min(sum(rate(onxc_rpc_requests_total[5m])), 1) > 0.05
  for: 5m
  labels: {severity: warning}

# Chain stall — tune to expected 2s block interval
- alert: ChainStalled
  expr: increase(onxc_chain_height[30s]) == 0
  for: 2m
  labels: {severity: critical}

# Peer loss — tune for single-node/dev networks
- alert: NoPeers
  expr: onxc_peer_count == 0
  for: 5m
  labels: {severity: warning}

# Consensus instability
- alert: ConsensusRoundElevated
  expr: onxc_consensus_round > 3
  for: 5m
  labels: {severity: warning}
```

For readiness and HTTP status codes, use blackbox-style probing of `/readyz`, `/healthz`, `/livez`, and authenticated `/api/status` from outside the node; the node itself does not export those outcomes as metrics. For security events such as equivocation or peer bans, alert on log patterns until a counter exists.

---

## 13.5 Dashboards

**No committed dashboards.** `docker-compose.prod.yml` and `docker-compose.yml` run Grafana 11.2.0 behind an admin password, and `grafana-data` provides persistence, but the repository contains no datasource provisioning, dashboard JSON, or export. `docs` mentions an explorer dashboard elsewhere, but that is not a node Grafana panel set.

**Build-your-own panel inventory**

| Panel | Signal | Notes |
|:--|:--|:--|
| Chain height / block rate | `onxc_chain_height`, `rate(onxc_blocks_produced_total[5m])` | Show last commit, not just process uptime |
| Peers | `onxc_peer_count` | Stale between commits; annotate as commit-time gauge |
| Mempool | `onxc_mempool_size` | Compare against configured/derived capacity |
| RPC traffic/errors | `onxc_rpc_requests_total`, `onxc_rpc_errors_total` | Break down by `method`; watch cardinality |
| Fees/burn | `onxc_base_fee_nano_onxc`, `onxc_fee_burned_nano_onxc_total` | Economic health |
| Consensus rounds | `onxc_consensus_round` | Sustained elevation indicates view changes |
| Block freshness | `time() - onxc_latest_block_timestamp_seconds` | Preferred over wall-clock-only height panels |
| Availability | `up{job="oenexa-node"}` plus blackbox probe results | Use job label from `configs/prometheus.yml` |

Do not build panels on `http_requests_total` or `oenexa_*` names; neither is emitted by this node.

---

## 13.6 Anomalies

**Detectable with current signals**

| Anomaly | Current indicator | Caveat |
|:--|:--|:--|
| Chain stall | `onxc_chain_height` and `onxc_blocks_produced_total` flat; `onxc_latest_block_timestamp_seconds` stale | Gauges update only in `blockLoop` |
| Validator churn / isolation | `onxc_peer_count == 0` or sudden drop | No per-peer or topic breakdown |
| Consensus instability | `onxc_consensus_round` repeatedly elevated | Gauge only, no per-round histogram |
| RPC application errors | Rising `rate(onxc_rpc_errors_total[5m])` | Excludes HTTP-layer 401/429/413/parse errors |
| Mempool pressure | `onxc_mempool_size` climbing | No drop/reject reason labels |
| Fee anomalies | `onxc_base_fee_nano_onxc` or burn-rate spikes | Economic, not necessarily security |
| Equivocation | `[consensus] SECURITY ALERT` log | No metric/alert rule |
| P2P abuse | `[p2p] Penalized/Banning peer` log bursts | In-memory state; no metric |
| Upgrade trouble | `[upgrade] ... failed` logs | No metric |

**Not detectable / open gap:** no anomaly-detection engine, no ML baselining, no per-client behavior profiles, no fraud scoring, no alerting on secret use, no automatic correlation between token use and RPC methods, no detection of slow HTTP clients below the 4 MiB/100 caps, no direct measurement of request latency, and no visibility into metrics endpoint access. The node does not export the security events most useful for anomaly detection.

---

## 13.7 Escalation

**Documented levels (`RUNBOOK.md`):** L1 SRE/on-call node operator; L2 core protocol engineers (`@oenexa/blockchain-core`); L3 enterprise architecture & security board.

**Practical path**

1. **L1 — detect and contain.** Use `/healthz`, `/livez`, `/readyz`, `/api/status`, `onxc_*` metrics, and `docker logs -f --tail=100 oenexa-node`. For container-level degradation, inspect `docker ps`/`docker inspect`, restart cleanly with Compose, and confirm height progression.
2. **L2 — protocol/security.** Escalate on consensus errors, equivocation logs, validator HWM anomalies, invalid block/vote penalties, upgrade verification failures, or suspected key compromise. Protocol engineers inspect engine state, validator set, signatures, and HWM; preserve evidence first.
3. **L3 — board/security.** Escalate for cross-system compromise, release-signing key compromise, multisite validator impact, regulatory/privacy implications, or a decision to accept an open security gap.

**Runbook caveat:** current deployment assets use namespace `oenexa-network` and direct `docker compose` deployment. Do not follow stale RB-001 references to `oenexa-production`, Redis, or ArgoCD without verifying the actual environment. Add explicit escalation triggers for equivocation and upgrade verification failures; the current runbook emphasizes generic 5xx/latency symptoms that the node cannot currently measure with `http_requests_total`.

---

## 13.8 Root-cause analysis

Use this sequence for a node incident. It deliberately stays within evidence the node can actually produce.

1. **Frame the symptom precisely.** Separate “process alive” (`/livez`, `up{job="oenexa-node"}`) from “ready” (`/readyz`) from “healthy chain” (height advancing, peer count sane, state root present in `/api/status`).
2. **Freeze and preserve.** Capture logs, Prometheus range, config (with secrets redacted), keystore/HWM metadata, binary + `.old`, and a `db backup` before restarts or restores.
3. **Build a timeline.** Align stdlib `[component]` lines, `slog` JSON timestamps, Prometheus samples, and UTC incident notes. Mark config changes, restarts, upgrades, and peer/network events.
4. **Classify the layer.**
   - RPC/HTTP: 401/429/413/proxy logs; note node counters start after auth/rate-limit/body checks.
   - P2P: `[p2p]` listen/discover/penalty/ban logs, `onxc_peer_count`, gater and reputation rules.
   - Consensus: `[consensus] SECURITY ALERT`, `onxc_consensus_round`, `onxc_chain_height`, `ProcessProposal`/`ProcessVote` rejection messages in logs.
   - Storage: `db verify`, tip recovery log, `[node]` state load line, `db reindex` outcome.
   - Upgrade: `[upgrade]` check → download → rehash → optional signature → apply logs, `.old` presence, running version.
   - Secrets/keys: `[keystore]` load/create lines, HWM contents, config token presence, CI secret alerts.
5. **Test the causal hypothesis against invariants.** Did an upgrade binary pass SHA3? Was HWM fsynced before signing? Was the proposal height/signature/round valid? Did the body exceed 4 MiB or batch 100? Was the rate bucket shared behind Caddy? Did metrics scraping use the right `job` label?
6. **Reproduce safely.** Use tests/fuzz harnesses where possible; never reproduce equivocation with a production validator key or HWM.
7. **Remediate.** Rotate leaked secrets manually, restore checksummed DB backups, suppress abusive peers at the network layer, fix alert expressions, or instrument missing signals. Do not disable checksum/signature verification as a workaround.
8. **Verify recovery.** Probes green, height advancing, peer count normalized, RPC error ratio back to baseline, no new equivocation/ban bursts, and Prometheus target up. Record residual gaps and owners.

**RCA quality bar:** cite exact source anchors for any claimed control, distinguish stale runbook/doc claims from actual code, and state explicitly when a conclusion is limited by missing traces, request IDs, or metric coverage.

---

# Source anchors

| Area | Source anchor | What it proves |
|:--|:--|:--|
| RPC constants/middleware | `internal/rpc/server.go:21-24`, `112-178`, `180-258` | 4 MiB/100 caps, optional Bearer auth, constant-time compare, probe/`OPTIONS` exemptions, headers, 100 rps/250 burst, `RemoteAddr` key |
| RPC handlers | `internal/rpc/server.go:312-415`, `421-484` | POST-only root, 413, batch cap, method-labeled RPC counters, status payload |
| Rosetta | `internal/rosetta/handler.go:58-87`, `139-178` | Construction invariants, 4 MiB `readBody`, registered routes |
| Metrics | `internal/metrics/metrics.go:20-105`, `111-155` | Exact `onxc_*` names/types, no auth/rate-limit wrapper on metrics server |
| Node wiring | `internal/node/node.go:72-99`, `101-115`, `251-321`, `323-350`, `472-507`, `512-631`, `708-735` | Logging, wallet paths, validator key checks, upgrade manager, RPC/CORS/auth wiring, block-loop metric updates, ephemeral wallet |
| Config defaults | `internal/config/config.go:61-109`, `135-194` | `auth_token`, CORS, metrics/upgrade fields, loopback RPC default, `0.0.0.0:9090` metrics default, empty release URL disables polling |
| CLI secrets/tokens | `cmd/node/main.go:76-82`, `128-170`, `181-217`, `743-770`, `783-838`, `868-931` | Flags/env precedence, password requirement, viewing-key export, client Bearer header |
| Keystore | `internal/keystore/keystore.go:1-18`, `70-171`, `186-282` | Argon2id/AES-GCM, modes/fsync/rename, bounds and consistency checks |
| Release fetch | `internal/upgrade/release.go:45-117`, `129-148` | Required `.sha3sum`, fail-closed fetch, asset selection, 30 s timeout |
| Downloader/signature | `internal/upgrade/downloader.go:20-166`, `168-204` | 256 MiB cap, 10 min timeout, SHA3 constant-time compare, `0750`, ML-DSA domain, signature size/read cap |
| Upgrade manager | `internal/upgrade/manager.go:74-201`, `203-245` | Retry after transient failure, on-disk rehash, optional signature gate, version match, `.old` cleanup |
| Applier | `internal/upgrade/applier.go:16-75` | Atomic rename, re-exec, rollback, `.old` backup |
| Upgrade scheduler | `internal/upgrade/scheduler.go:25-73`, `124-220` | Signed proposals, validator checker, veto, >2/3 quorum, timelock |
| P2P hardening | `internal/p2p/node.go:32-47`, `60-127`, `193-243`, `258-349`, `351-420` | Caps, gater, libp2p defaults, streams, mDNS, dedupe setup |
| P2P handlers | `internal/p2p/node.go:622-731`, `733-923` | Bounded dedupe, block-hash validation before seen, tx/vote/sync caps and penalties |
| Reputation | `internal/p2p/reputation.go:11-31`, `106-209` | Scores/penalties, 200 msgs/5 s, sync/PEX cooldown, 24 h ban, 10k bound |
| Consensus validation | `internal/consensus/engine.go:282-381`, `437-500`, `535-592`, `925-935` | Proposal checks, vote verification, equivocation evidence/slashing, upgrade height forwarding |
| Signer HWM | `internal/consensus/signer.go:76-155`, `167-275`, `276-320` | Persistent anti-slashing, `0600`/fsync/rename, KMS abstraction |
| Crypto primitives | `internal/crypto/signing.go:9-31`, `internal/crypto/wallet.go:49-62`, `64-103`, `183-211` | ML-DSA-65 sign/verify, sizes, address derivation, zeroization |
| Transaction signatures | `internal/core/transaction.go:141-173` | Address/public-key binding and signature verification |
| Storage backup/restore | `internal/storage/db.go:90-276` | Snapshot backup, SHA3 trailer, `0600`/fsync/rename, checksummed atomic restore |
| Observability docs (context) | `../operations/OBSERVABILITY.md:1-132` | Corroborates probes, exact metrics, absent `http_requests_total`, alert starting points |
| Prometheus config/rules | `configs/prometheus.yml:1-8`, `monitoring/prometheus/rules.yaml:1-18` | `job_name: oenexa-node`; ineffective `service`-labeled rules |
| Deployment | `configs/mainnet.toml:25-38`, `docker-compose.prod.yml:7-86`, `Caddyfile:1-40`, `162-189`, `deploy/k8s/oenexa-node.yaml:18-98`, `Dockerfile:1-75` | Wildcard CORS sample, loopback binds, Caddy TLS/metrics deny, K8s hardening, non-root scratch image |
| CI | `.github/workflows/ci.yml:30-74`, `76-122` | Module verify, gosec/govulncheck, secret checks, race/fuzz tests, GHCR deploy |
| Incident docs (context) | `RUNBOOK.md:11-65`, `runbooks/RB-001-service-degradation.md:1-13` | Escalation levels and stale runbook content |
| Stale/aspirational docs | `C:\workspace\oenexarepo\oenexa-docs\security\threat-model.md:1-9`, `EVENTS.md:1-9`, `events/v1/event-catalog.json:1-51` | Claimed mTLS/JWT/RBAC/Kafka controls and event schemas; not runtime evidence |
| Security policy | `SECURITY.md:1-10` | Vulnerability reporting channel |

---

## Coverage checklist

## PART 12 — SECURITY

| # | Question bullet | Section |
|--:|:--|:--|
| 1 | Threats | §12.1 (STRIDE threat table and explicit non-controls) |
| 2 | Assets | §12.2 (asset inventory A-01–A-16) |
| 3 | Attack vectors | §12.3 (HTTP, metrics, P2P, supply chain, signing, config, consensus, observability) |
| 4 | Trust boundaries | §12.4 (Mermaid diagram + B1–B9 table + invariants) |
| 5 | Assumptions | §12.5 |
| 6 | Defenses | §12.6 (D-01–D-40 with statuses) |
| 7 | Secrets | §12.7 |
| 8 | Keys | §12.8 |
| 9 | Authentication | §12.9 |
| 10 | Authorization | §12.10 |
| 11 | Rate limiting | §12.11 |
| 12 | Fraud detection | §12.12 |
| 13 | Abuse prevention | §12.13 |
| 14 | Incident handling | §12.14 (Mermaid incident-response flow) |
| 15 | Forensic analysis | §12.15 |
| 16 | Evidence preservation | §12.16 |
| 17 | Compliance | §12.17 |

## PART 13 — OBSERVABILITY

| # | Question bullet | Section |
|--:|:--|:--|
| 1 | Logs | §13.1 |
| 2 | Metrics | §13.2 (exact `onxc_*` names and absent signals) |
| 3 | Traces | §13.3 |
| 4 | Alerts | §13.4 |
| 5 | Dashboards | §13.5 |
| 6 | Anomalies | §13.6 |
| 7 | Escalation | §13.7 |
| 8 | Root-cause analysis | §13.8 |

**Closing rule:** every `Implemented` claim above is tied to a current source anchor; every missing capability remains explicitly marked. Do not convert an `Open gap`, `Partial`, or `Test-only` entry into an `Implemented` claim without a corresponding code change and a simultaneous update to this volume.
