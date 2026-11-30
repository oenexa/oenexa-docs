# OENEXA Node Governance, Future Roadmap, and Knowledge Transfer

**Document code:** `OENEXA-NODE-08`  
**Covers:** Part 17 (Governance), Part 18 (Future Roadmap), Part 19 (Knowledge Transfer)  
**Audience:** governance leads, engineering leadership, new maintainers, rebuild teams, auditors, security reviewers, DevOps/SRE  
**Status:** implementation-backed snapshot of `oenexa-node` Go source, configuration, CI, and tests

---

## Authority and status rules

The current Go source, config files, CI workflow, and tests in `C:\workspace\oenexarepo\oenexa-node` are the authority. Documentation in `C:\workspace\oenexarepo\oenexa-docs` is explanatory context and is stale wherever it conflicts with code. This is especially true of older root documents in the node repository such as `API.md`, `EVENTS.md`, `DEPLOYMENT.md`, `ROADMAP.md`, and `AUDIT.md`.

Do **not** describe the node as using PostgreSQL, MongoDB, Cassandra, REST/gRPC `/v1`, JWT/RFC 9068 auth, Kafka/CloudEvents, Vault, ArgoCD, or Cosign. The current node exposes JSON-RPC 2.0, Rosetta 1.4.14, probe/status endpoints, and optional Prometheus metrics, backed by LevelDB. See `../README.md` and the shared documentation contract for the full prohibition list.

### Status labels used in this volume

| Label | Meaning |
|:--|:--|
| **Implemented** | Current production code path exists and is wired into the node |
| **Partial** | Some code exists, but the requested capability is incomplete |
| **Test-only** | Exists in tests or helpers but is not wired into production |
| **Not implemented / no code evidence** | The repository contains no supporting implementation |
| **Open gap** | Known weakness that must be fixed or formally accepted by product/security owners |

### Roadmap-specific labels

Roadmap claims use these labels and nothing else:

| Label | Meaning |
|:--|:--|
| **Implemented** | Code and wiring prove the capability today |
| **Planned/Inferred** | A document or comment suggests direction, but no production implementation exists |
| **Deferred** | A roadmap item is explicitly listed but unchecked and has no current implementation |
| **Not implemented/no roadmap evidence** | Neither code nor a grounded node roadmap supports the claim |

No dated future releases are asserted in this volume. Dates that appear are historical facts from `CHANGELOG.md`, `AUDIT.md`, or ADRs.

### Terms defined on first use

- **Governance**: the rules and code paths that decide whether and when all nodes change software behavior.
- **Proposal**: a validator-signed message naming a target software version and a target block height.
- **Activation height**: the committed block height at which a scheduled upgrade becomes ready.
- **Quorum**: the minimum voting threshold; this scheduler uses strictly greater than two thirds.
- **Veto**: cancellation of a version before activation.
- **Timelock**: the minimum block delay between quorum and activation.
- **Scheduler**: `internal/upgrade.Scheduler`, the in-process state machine for proposals, votes, vetoes, quorum, and activation.
- **Manager**: `internal/upgrade.Manager`, the release poller, verifier, and apply orchestrator.
- **Release path**: discovery, checksum/signature verification, binary swap, and re-exec.
- **Ingress**: a production-exposed P2P topic, RPC method, or CLI command through which an external actor can submit a proposal or veto.

---

# Part 17 — Governance

## 17.1 Executive verdict

**Current governance status: Partial / not safe to describe as production on-chain governance.**

The node contains a real in-process upgrade scheduler with strong individual controls: validator-signed proposals, strict version+height vote keys, `>2/3` quorum, veto cancellation, a configurable timelock, a one-shot activation callback, and manager-side version matching. Those controls are **Implemented** inside `internal/upgrade`.

However, the live node has **no production P2P, RPC, or CLI ingress** for submitting proposals or vetoes. `Manager.AddProposal` is a wrapper that comments that P2P calls it, but repository-wide searches find callers only in tests. `Scheduler.Veto` is called only by a test. There is also no authenticated council role, no persistent governance state, no audit event store, and no RBAC. Therefore the system currently has governance *mechanics*, not a deployable governance *process*.

```text
Implemented in code                         Not wired in production
───────────────────────                      ───────────────────────
signed Proposal type                         P2P proposal topic
validator checker                            RPC proposal method
version@height keys                          CLI proposal command
>2/3 quorum                                  authenticated veto ingress
veto cancellation                            durable proposal/veto store
minActivationDelay                           RBAC / council roles
OnBlock activation callback                  audit event store
manager version match                        dynamic validator-epoch handling
```

## 17.2 Governance surface at a glance

| Governance capability | Status | What the code actually does | Source anchor |
|:--|:--|:--|:--|
| Validator identity for proposals | **Implemented** | `node.New` builds `validators`, then `scheduler.SetValidatorChecker` checks membership in `valAllowed`. `NewScheduler(len(validators), ...)` captures total voters. | `internal/node/node.go:271-321`, `internal/upgrade/scheduler.go:102-129` |
| Signed proposal object | **Implemented** | `Proposal.Sign` signs canonical bytes over version string, big-endian height, and proposer address using ML-DSA-65. `Verify` checks public-key size, address derivation, signature, and payload. | `internal/upgrade/scheduler.go:25-73` |
| Proposal/vote admission | **Partial** | `Scheduler.AddProposal` validates signature, validator status, veto state, and conflicting height, then records a vote. No production caller feeds it external messages. | `internal/upgrade/scheduler.go:155-213`, `internal/upgrade/manager.go:238-245` |
| Version+height separation | **Implemented** | Key is `fmt.Sprintf("%s@%d", version, height)`. Votes for different heights are never pooled. `voterHeight[version][voter]` blocks one validator from voting two heights of the same version. | `internal/upgrade/scheduler.go:35-40`, `internal/upgrade/scheduler.go:175-190` |
| Quorum | **Implemented** | `hasQuorum` returns `3*count > 2*totalVoters`. | `internal/upgrade/scheduler.go:215-220` |
| Single pending upgrade | **Implemented** | Only one `scheduled` proposal is active. If several heights of the same version reach quorum, the earliest height replaces the later one. | `internal/upgrade/scheduler.go:197-211` |
| Emergency veto | **Partial** | `Veto(versionKey, reason)` clears scheduled state, proposals, votes, quorum entries, and voter-height entries for a version; stores reason in memory and logs it. No auth and no production caller. | `internal/upgrade/scheduler.go:131-153` |
| Timelock | **Implemented** | `SetMinActivationDelay`; at scheduling time, target height must be `>= currentHeight + minActivationDelay`, otherwise `ErrTimelockViolation`. Default is 86,400 blocks (~48h at 2s/block); `0` disables it. | `internal/upgrade/scheduler.go:117-121`, `internal/upgrade/scheduler.go:203-206`, `internal/config/config.go:187-192` |
| Activation | **Implemented** | `OnBlock` updates current height, and on `height >= target` invokes `onReady` in a goroutine and clears `scheduled`. | `internal/upgrade/scheduler.go:222-244` |
| Manager version match | **Implemented** | `OnUpgradeReady` fetches the latest release and applies it only if `rel.Version.Equal(p.TargetVersion)`. | `internal/upgrade/manager.go:203-229` |
| Release checksum | **Implemented** | `.sha3sum` asset is required; checksum fetch failure fails closed; download rejects missing/invalid checksums and re-hashes the temp file. | `internal/upgrade/release.go:85-116`, `internal/upgrade/downloader.go:25-62`, `internal/upgrade/downloader.go:119-127`, `internal/upgrade/manager.go:164-177` |
| Release signature | **Partial** | Optional detached ML-DSA-65 `.sig` verification when `trusted_release_pubkeys` is populated. No trusted key is configured by default. | `internal/upgrade/manager.go:179-192`, `internal/upgrade/downloader.go:133-166`, `internal/config/config.go:187-192` |
| Binary replacement | **Implemented** | `Apply` renames current executable to `.old`, moves verified temp binary into place, re-execs, and attempts rollback on rename/re-exec failure. | `internal/upgrade/applier.go:16-63` |
| Audit event store | **Not implemented / no code evidence** | `vetoReasons` is an in-memory map and vetoes are emitted with `log.Printf`. No append-only governance event store exists. | `internal/upgrade/scheduler.go:94`, `internal/upgrade/scheduler.go:136-138` |
| RBAC / council roles | **Not implemented / no code evidence** | RPC has an optional static Bearer token, not roles. Error text mentions a “security council,” but no role check exists. | `internal/rpc/server.go:112-117`, `internal/upgrade/scheduler.go:16` |

## 17.3 Governance flow

```mermaid
flowchart TD
    subgraph ReleasePath["Off-chain release path — Implemented"]
        Publisher["Release publisher<br/>binary + .sha3sum + optional .sig"] --> ReleaseAPI["GitHub Releases API"]
        ReleaseAPI --> Poll["upgrade.Manager.check / Run"]
        Poll --> Verify{"SHA3-256 checksum<br/>and optional ML-DSA-65 signature"}
        Verify -- pass --> Apply["upgrade.Apply<br/>.old swap + re-exec"]
        Verify -- fail --> Retry["log failure, remove temp file,<br/>allow later poll to retry"]
    end

    subgraph SchedulerPath["On-chain scheduler code path — Implemented in-process"]
        Validator["Active validator<br/>from chain.validators"] --> Sign["Proposal.Sign<br/>version + height + proposer"]
        Sign --> Add["Scheduler.AddProposal<br/>via Manager.AddProposal wrapper"]
        Add --> Checks{"signature OK?<br/>validator active?<br/>version vetoed?<br/>conflicting height?"}
        Checks -- reject --> Reject["error: unauthorized / vetoed / conflict"]
        Checks -- accept --> Votes["votes keyed version@height"]
        Votes --> Quorum{"3 * count > 2 * totalVoters"}
        Quorum -- no --> Waiting["no scheduled proposal"]
        Quorum -- yes --> Timelock{"target >= current + minActivationDelay"}
        Timelock -- fail --> LockErr["ErrTimelockViolation"]
        Timelock -- pass --> Scheduled["one scheduled proposal"]
        Scheduled --> OnBlock["Scheduler.OnBlock at target height"]
        OnBlock --> Ready["Manager.OnUpgradeReady"]
        Ready --> Match{"published version equals<br/>scheduled version?"}
        Match -- yes --> Apply
        Match -- no --> Skip["log and skip"]
    end

    Veto["Veto(versionKey, reason)<br/>code exists; no production ingress"] -. clears .-> Scheduled
    Ingress["P2P / RPC / CLI proposal submission"] -. absent .-> Add
    Council["Authenticated security-council veto"] -. absent .-> Veto
    Store["Durable proposal / vote / veto event store"] -. absent .-> SchedulerPath
```

The dashed arrows are **gaps**, not capabilities. The diagram deliberately distinguishes code internals from operator-visible ingress.

## 17.4 Proposal lifecycle in code order

### 17.4.1 Proposal construction and signature

`Proposal` contains `TargetVersion`, `TargetHeight`, `Proposer`, `PublicKey`, and `Signature` (`internal/upgrade/scheduler.go:25-33`).

The signed payload is canonical and minimal:

```text
UTF-8(version.String()) || uint64_big_endian(TargetHeight) || Proposer[32]
```

`Version.String()` emits `vMAJOR.MINOR.PATCH` (`internal/upgrade/version.go:51-54`). `Sign` uses ML-DSA-65 over that payload (`internal/upgrade/scheduler.go:53-61`). `Verify`:

1. rejects public keys whose length is not `crypto.PublicKeySize`;
2. derives an address from the public key and requires it to equal `Proposer`;
3. verifies the signature over the canonical payload.

This means a validator identity is bound to the version and height. Replay at another height or with another proposer changes the signed bytes.

### 17.4.2 Admission checks

`AddProposal` performs checks in this order (`internal/upgrade/scheduler.go:155-213`):

1. `p.Verify()`; invalid signature returns immediately.
2. Validator predicate: if `allowedProposer` is set and rejects `p.Proposer`, return `ErrUnauthorizedProposer`.
3. Veto check: if the version is in `vetoed`, return `ErrProposalVetoed` with the stored reason.
4. Conflicting-height check: if the same validator already recorded a different height for this version, return `ErrConflictingHeight`.
5. Store the proposal under `version@height`, create its vote set, and record `voterHeight[version][voter] = height`.
6. Compute quorum. Without quorum, return `false, nil`.
7. With quorum, select the pending proposal:
   - if nothing is scheduled, schedule it;
   - if the same version already has a later-height scheduled proposal, replace it with the earlier height;
   - otherwise keep the existing scheduled proposal.
8. Before scheduling, enforce `minActivationDelay`.

A subtle consequence: **the vote is stored before the timelock check**. A premature proposal that reaches quorum can be rejected with `ErrTimelockViolation` while still locking its voter to that height for the version; a later compliant height from the same validator then triggers `ErrConflictingHeight`. This is recorded in the debt register as TD-11.

### 17.4.3 Quorum

`hasQuorum` is exact:

```go
count := len(s.votes[versionKey])
return 3*count > 2*s.totalVoters
```

Because votes are keyed by `version@height`, two validators voting for `v1.2.3@1000` and `v1.2.3@1001` do not combine into a quorum for either height. `totalVoters` is captured once from `len(validators)` during node construction (`internal/node/node.go:308`). There is no dynamic epoch refresh.

### 17.4.4 Timelock

`SetMinActivationDelay(delay)` stores a block count. `node.New` passes `cfg.Upgrade.MinActivationDelay` (`internal/node/node.go:311`). Default config is 86,400 blocks, documented as approximately 48 hours at a 2-second block time (`internal/config/config.go:104-106`, `internal/config/config.go:187-192`).

The check is:

```text
TargetHeight >= currentHeight + minActivationDelay
```

It is evaluated when quorum is reached and scheduling is attempted. It is **not** a wall-clock delay and it is not a delay on manual binary replacement. `min_activation_delay = 0` disables the timelock.

### 17.4.5 Activation and callback

`Manager.OnBlock` forwards every committed height to `Scheduler.OnBlock` (`internal/upgrade/manager.go:231-236`; `internal/consensus/engine.go:931-932`). When `height >= scheduled.TargetHeight`, the scheduler:

1. logs the activation;
2. calls `onReady` in a goroutine if configured;
3. clears `scheduled` to prevent repeat firing.

The node wires `onReady` to `n.upgradeMgr.OnUpgradeReady` (`internal/node/node.go:308-310`). Because `scheduled` is cleared immediately, activation is one-shot: if the release check fails, `AutoApply` is false, or the published version does not match, there is no scheduler retry for that proposal. The regular release poller may still act later if `AutoApply` is enabled, but that is a separate path.

## 17.5 Veto semantics

`Veto(versionKey string, reason string)` expects a version string such as `v3.0.0`, not a `version@height` key (`internal/upgrade/scheduler.go:131-153`). It:

- sets `vetoed[versionKey] = true`;
- stores the reason in `vetoReasons[versionKey]`;
- logs `EMERGENCY VETO APPLIED`;
- clears `scheduled` if it targets that version;
- deletes every proposal, vote set, and quorum-height entry whose key begins with `versionKey + "@"`;
- deletes `voterHeight[versionKey]`.

Future `AddProposal` calls for that version fail with `ErrProposalVetoed` and include the stored reason.

Current limitations:

- There is no authentication or authorization on `Veto`; any in-process caller may invoke it.
- The only repository caller is `internal/upgrade/timelock_test.go:97`.
- The veto is permanent for the life of the process; no unveto or re-proposal path exists.
- Veto state is in memory and is lost on restart.
- The error text “security council” is aspirational naming, not an implemented role.

## 17.6 Release path governance

### 17.6.1 Discovery

`FetchLatestRelease` queries `DefaultReleaseURL` or a configured `release_url`, selects an asset named `node-<goos>-<arch>` (plus `.exe` on Windows), and requires a companion `.sha3sum` asset (`internal/upgrade/release.go:17-23`, `internal/upgrade/release.go:45-117`). A failed checksum-asset fetch is an error; the node does not silently downgrade to checksum-less verification.

The current default URL points at `oenexa/oenexa-explore`; preserve that intentional rename reference. Operators must verify that the configured release source is the one they trust.

### 17.6.2 Verification

`Download` (`internal/upgrade/downloader.go:49-131`) enforces:

- non-empty, normalized SHA-3-256 checksum;
- 32-byte hex digest format;
- temp file in the same directory as the running executable for same-filesystem rename;
- HTTP client timeout of 10 minutes;
- `io.LimitReader` cap of 256 MiB;
- streaming hash while writing;
- constant-time digest comparison;
- `0o750` permissions on the temp binary.

`Manager.applyRelease` re-hashes the temp file before applying (`internal/upgrade/manager.go:164-177`). Detached release signatures are verified only if `TrustedReleasePubKeys` is non-empty (`internal/upgrade/manager.go:179-192`). Signatures use domain separation `OENEXA-RELEASE-V1:` plus the SHA-3-256 digest hex (`internal/upgrade/downloader.go:20-23`, `internal/upgrade/downloader.go:133-166`).

### 17.6.3 Application and rollback

`Apply` (`internal/upgrade/applier.go:16-63`) resolves symlinks, renames the running executable to `<exe>.old`, moves the verified binary into place, and re-execs. It rolls back if the new-binary move or re-exec fails. On Windows it exits after starting the new process.

`Manager.Run` calls `cleanOldBinary()` at startup (`internal/upgrade/manager.go:81-82`; `internal/upgrade/applier.go:65-75`), so the rollback artifact is removed on the next start. That behavior must be understood during rollbacks.

### 17.6.4 Governance coupling and bypass risk

There are two ways a version can be applied:

1. **Governance-triggered**: scheduler reaches activation height → `OnUpgradeReady` → release must equal scheduled version → apply.
2. **Release-poller-triggered**: `Manager.check` sees a newer release → if `AutoApply=true`, apply immediately.

Path 2 does not consult quorum, vetoes, the timelock, or the scheduled proposal. With `auto_apply = true`, governance can be bypassed by a published release. Production validators should keep `auto_apply = false` until this separation is fixed.

## 17.7 Trust boundaries and threat model

| Boundary | Current control | Current gap | Operational consequence |
|:--|:--|:--|:--|
| Validator → proposal | ML-DSA-65 signature; address derived from public key; active-validator predicate | No production ingress; no replay window or sequence number beyond version+height | Proposal machinery cannot currently be exercised by peers in production |
| Validator → vote | `voterHeight` prevents two heights per version; `version@height` key pools only identical intent | `totalVoters` is a startup snapshot; no persistence | Restarts and validator-set changes are not governance-safe |
| Security council → veto | Veto clears all state for a version and stores a reason | No authentication, no role, no ingress, no persistence, permanent within process | Veto is a testable primitive, not a production control |
| Release source → binary | Required `.sha3sum`, bounded download, re-hash, optional ML-DSA-65 signature | No trusted key by default; URL can be an untrusted mirror; signature fetch derived from release metadata | Default trust is the checksum asset from the same release source |
| Manager → executable | Verified temp binary, `.old` swap, rollback on rename/re-exec failure | `.old` deleted at next manager start; `AutoApply` release path bypasses governance | Rollback window is short; auto-apply is unsafe for governed networks |
| Node → auditors | `log.Printf` for quorum, veto, download, and activation | No structured audit event store; no RBAC | Evidence exists in logs, not in an immutable queryable ledger |
| Config → chain identity | `network_id` selects display name for RPC/Rosetta | Startup does not tie `network_id` to genesis `ChainID`; `ValidateForChain` has no production caller | Testnet/mainnet identity can be misrepresented |

## 17.8 Governance conclusion

The scheduler is a well-structured **governance kernel** but not a complete governance system. To become production governance it needs authenticated ingress, durable state, role-based veto authority, event auditing, validator-epoch awareness, and removal of the release-poller auto-apply bypass. Until then, describe validator proposal/veto governance as **Implemented in-process but not production-wired**.

---

# Part 18 — Future Roadmap

## 18.1 Evidence policy

Roadmap claims are classified only from evidence in this repository and directly relevant docs:

- `oenexa-node/ROADMAP.md` — generic quarterly checklist.
- `oenexa-node/CHANGELOG.md` — historical release record.
- `oenexa-node/SECURITY.md` — supported-version statement.
- `oenexa-node/.github/workflows/ci.yml` — executable CI/CD evidence.
- `oenexa-node/adr/` — accepted ADRs.
- `oenexa-docs/planning/OENGO_DEVELOPMENT_PLAN.md` — ecosystem/dApp plan, **not** a node protocol roadmap.

A checked box in a stale roadmap is **not** implementation evidence. For example, `ROADMAP.md:5` says ArgoCD GitOps is complete, but the node CI workflow deploys by `git reset --hard` plus `docker compose` on a VPS (`ci.yml:105-122`), and no ArgoCD application manifest exists in the node repository.

## 18.2 Roadmap status table

| Roadmap item / requested capability | Label | Evidence and interpretation |
|:--|:--|:--|
| Initial service scaffolding and domain interface definition | **Implemented** | `cmd/node`, `cmd/oenexa-cli`, `cmd/healthcheck`, and `internal/*` packages exist and build. `CHANGELOG.md:22-26` records the v1.0.0 template alignment. |
| Prometheus metrics and probes | **Implemented** | `internal/rpc/server.go:69-95` mounts probes and Rosetta; `internal/metrics` and `/metrics` are wired. See `../api/README.md:15-20,70-85`. |
| Grafana dashboards | **Planned/Inferred** | `ROADMAP.md:6` claims enterprise observability and Compose files define an optional Grafana container (`docker-compose.yml:77-93`, `docker-compose.prod.yml:73-98`), but no dashboard JSON/provisioning exists in the node repository. Prometheus exposition is implemented; dashboards are inferred. |
| GitOps via ArgoCD | **Planned/Inferred** | `ROADMAP.md:5`, `ARCHITECTURE.md:30`, and `DEPLOYMENT.md:3-15` claim it; actual CI deploys directly to a VPS. No ArgoCD application manifest is present. Do not claim deployed GitOps. |
| CI quality gates | **Implemented** | `.github/workflows/ci.yml:30-74` runs module verification, build, vet, static analysis, gosec, govulncheck, race tests, and fuzz smoke tests. |
| Signed container images with Cosign | **Not implemented/no roadmap evidence** | `DEPLOYMENT.md:13` claims Cosign; CI uses `docker/build-push-action` and GHCR login only. No Cosign step or key config exists. |
| Automated chaos engineering resilience validation | **Deferred** | `ROADMAP.md:9` lists it unchecked. No chaos harness, fault-injection suite, or CI job exists in the node repository. |
| Post-quantum cryptography readiness audit | **Deferred** | `ROADMAP.md:10` lists it unchecked. ML-DSA-65/ML-KEM-768 primitives exist, but no audit report or readiness gate is present in the node repository. |
| Multi-region active-active read replica support | **Deferred** | `ROADMAP.md:11` lists it unchecked. Storage is local LevelDB via `internal/storage`; no replica topology code exists. |
| Node protocol version 2 / version 3 | **Not implemented/no roadmap evidence** | `CHANGELOG.md` records `[1.0.0] - 2026-11-15` and `Unreleased`; `SECURITY.md:4-7` supports `1.0.x`. No grounded v2/v3 protocol definition exists. |
| OENGo Phase 1–5 program | **Not implemented/no roadmap evidence for the node** | `oenexa-docs/planning/OENGO_DEVELOPMENT_PLAN.md:13-19` describes a commerce/dApp roadmap. It consumes node RPC methods but does not define node protocol phases. |
| Production proposal/veto ingress | **Not implemented/no roadmap evidence** | `manager.go:238-245` comment says P2P calls `AddProposal`, but all callers are tests. No topic, RPC method, or CLI command exists. |
| Authenticated security-council veto | **Not implemented/no roadmap evidence** | `scheduler.go:16` names a council in an error; no role model or authorization check exists. |
| Durable governance event store | **Not implemented/no roadmap evidence** | Only `vetoReasons` map and `log.Printf` exist (`scheduler.go:94,136-138`). |
| RBAC for node administration | **Not implemented/no roadmap evidence** | RPC auth is one optional static Bearer token (`rpc/server.go:112-117`); no roles, scopes, or policy engine exist. |
| Default trusted release public key | **Not implemented/no roadmap evidence** | `config.Default()` leaves `TrustedReleasePubKeys` unset; signature checking is conditional (`manager.go:179-192`). |
| Shielded verifier wiring | **Not implemented/no roadmap evidence** | `StateDB.SetShieldedVerifier` exists (`state/statedb.go:95`), but no production caller exists; shielded operations fail closed (`state/transition.go:358-360`). |
| Delegation production wiring | **Not implemented/no roadmap evidence** | `consensus.NewDelegationManager` exists but is not called from `node.go`; RPC returns zero when the manager is nil (`rpc/api.go:747-770`). |
| Rosetta `/construction/parse` | **Not implemented/no roadmap evidence** | Types and comments exist (`rosetta/types.go:267-273`, `handler.go:53`), but route registration omits the endpoint (`handler.go:139-155`). |
| P2P config pass-through and valid bootstrap multiaddrs | **Not implemented/no roadmap evidence** | `node.go:373` passes only listen port; connmgr is hard-coded (`p2p/node.go:203-205`); shipped seeds are `host:port` (`configs/mainnet.toml:19-23`) while `Connect` expects a libp2p multiaddr (`p2p/node.go:563-573`). |
| Storage `reindex` / `backup` / `restore` commands | **Not implemented/no roadmap evidence** | `BlockStore.Migrate` exists (`storage/blockchain.go:216-230`), but no CLI reindex/backup/restore subcommands are present. |

## 18.3 Version and phase grounding

The only concrete node release history found is:

- `CHANGELOG.md:7-20`: `[Unreleased]` fixes and dependency changes.
- `CHANGELOG.md:22-26`: `[1.0.0] - 2026-11-15`.
- `SECURITY.md:4-7`: supported version `1.0.x`.

`internal/upgrade/version.go:11-14` embeds `1.0.0` at compile time and documents the `-ldflags` override. `Version` is semantic `Major.Minor.Patch`; there is no protocol-feature matrix, fork-activation registry, or v2/v3 behavior definition. Do not interpret the OENGo Phase 1–5 document as a node version plan.

## 18.4 Technical-debt register

Severity definitions:

- **Critical** — prevents safe production operation or invalidates a claimed security/governance control.
- **High** — material security, correctness, or operability risk; fix before production rollout.
- **Medium** — misleading, fragile, or incomplete behavior with a bounded workaround.
- **Low** — cleanup or documentation risk.

| ID | Severity | Area | Evidence | Impact | Suggested owner action |
|:--|:--|:--|:--|:--|:--|
| TD-01 | **Critical** | Governance ingress | `manager.go:238-245` comment; `scheduler.go:132-153,155-213`; no production caller found for `AddProposal` or `Veto` | No validator can submit a proposal and no council can veto through the running node; governance is effectively inert | Governance owner: define authenticated P2P/RPC proposal and veto messages, validate signatures against current validator set and council keys, add rate limits and replay protection |
| TD-02 | **Critical** | Governance bypass | `manager.go:123-143` applies newer releases when `AutoApply=true` without consulting scheduler | A published release can change binaries without quorum, veto, or timelock | Consensus/security owners: separate release download from activation; require scheduler authorization for validator auto-apply; default validator `auto_apply=false` |
| TD-03 | **High** | Release trust | `config.go:187-192` leaves trusted keys empty; `manager.go:179-192` verifies signatures only when keys exist | Release authenticity depends on a checksum asset served by the same release source | Security/release owner: ship pinned ML-DSA-65 release keys, document rotation, and fail startup if validators enable auto-apply without keys |
| TD-04 | **High** | Veto authorization | `scheduler.go:131-153`; error name only says “security council” | Any in-process caller can cancel a version; no accountable decision record | Governance owner: add role-scoped veto authority, signature verification, quorum/council threshold, and durable reason |
| TD-05 | **High** | Auditability | `scheduler.go:94,136-138`; RPC auth is static token only (`rpc/server.go:112-117`) | Auditors cannot reconstruct who proposed/vetoed/applied what; no RBAC | Security owner: append-only event store with proposal, vote, veto, activation, release verification, and apply events; add roles/scopes |
| TD-06 | **High** | Timelock state mutation | `scheduler.go:181-190` stores vote before timelock check at `203-206` | A rejected premature proposal can lock the validator to that height and block a compliant later vote | Consensus owner: validate target height before mutating `votes` / `voterHeight`, or roll back mutations on `ErrTimelockViolation` |
| TD-07 | **High** | Activation retry | `scheduler.go:233-242` clears `scheduled` before callback outcome is known; `manager.go:206-229` may log-and-return | A failed release check or version mismatch permanently loses the scheduled activation | Consensus owner: persist activation state and retry until success, veto, or explicit expiry |
| TD-08 | **High** | Shielded verifier | `statedb.go:49-52,91-102`; `transition.go:358-360`; no production setter call | Shielded operations are fail-closed; enabling them without an audited verifier would be unsafe | Cryptography owner: keep disabled until an audited verifier is registered and tested; add explicit startup capability flag |
| TD-09 | **High** | P2P config pass-through | `node.go:373`; `p2p/node.go:203-205`; `config.go` exposes `external_addr` and `max_peers` | Configured peer limits and advertised address are ignored; operators cannot tune discovery | Networking owner: pass config into `p2p.NewNode` and assert effective values in logs/tests |
| TD-10 | **High** | Bootstrap peers | `configs/mainnet.toml:19-23`; `p2p/node.go:563-573` uses `peer.AddrInfoFromString` | Shipped `host:port` seeds cannot parse as libp2p multiaddrs; bootstrap fails | DevOps owner: ship `/ip4/<host>/tcp/<port>/p2p/<PeerID>` and validate at config load |
| TD-11 | **High** | Chain identity | `node.go:164,480-495`; `core/genesis.go:33-54`; `transaction.go:173-180`; no production `ValidateForChain` caller | `network_id` can display “testnet” while genesis/replay identity remains mainnet; cross-network replay guard is unused | Consensus owner: derive or validate genesis `ChainID` from config at startup and call replay validation in production tx paths |
| TD-12 | **Medium** | Scheduler durability | `scheduler.go:86-100` maps only; `node.go:308` snapshots `len(validators)` | Restart loses governance state; validator-set changes do not update total voters | Governance owner: persist state in LevelDB and derive quorum from canonical validator-set height |
| TD-13 | **Medium** | Rollback artifact | `manager.go:81-82`; `applier.go:65-75` deletes `<exe>.old` at startup | The only rollback binary disappears on restart | Release owner: retention policy with explicit operator confirmation before cleanup |
| TD-14 | **Medium** | Delegation stubs | `consensus/delegation.go:157-169`; no `NewDelegationManager` call in `node.go`; `rpc/api.go:747-770` returns zeros when nil | API appears to support delegation while state is not durable or consensus-integrated | Staking owner: implement deterministic state-backed delegation or remove/disable the RPC methods |
| TD-15 | **Medium** | Rosetta parse gap | `rosetta/handler.go:53,139-155`; `rosetta/types.go:267-273` | Rosetta construction flow advertises parse but route is absent; integrators may fail | API owner: implement `/construction/parse` with symmetric preprocess checks or mark unsupported explicitly |
| TD-16 | **Medium** | Stale root docs | `API.md:3-7`, `EVENTS.md:3-9`, `ARCHITECTURE.md:30-31`, `DEPLOYMENT.md:3-15`, `ROADMAP.md:3-11`, `AUDIT.md:198,247-248` | New engineers and auditors may trust REST/JWT/Kafka/ArgoCD/Cosign claims that code does not support | Docs owner: mark historical or rewrite against current code; keep this suite authoritative |
| TD-17 | **Medium** | Roadmap/CI mismatch | `ROADMAP.md:5`, `ci.yml:105-122` | Claimed GitOps is actually direct VPS deployment | DevOps owner: either add ArgoCD manifests and change CI, or correct the roadmap |
| TD-18 | **Medium** | Multi-region roadmap | `ROADMAP.md:11`; local LevelDB in `internal/storage` | No active-active read replica path exists; integrators may design around a nonexistent capability | Architecture owner: decide whether to defer, design read-only replicas, or remove the item |
| TD-19 | **Low** | Governance observability | No governance-specific Prometheus metrics in `internal/metrics` | Operators must infer proposal state from logs | Observability owner: export quorum count, veto state, scheduled height, timelock remaining, and last apply outcome |

## 18.5 Explicit known-gaps register

These are the gaps that must not be omitted from handoff:

1. **Shielded verifier not wired** — `SetShieldedVerifier` exists, but production never calls it; shielded operations fail closed. Status: **Not implemented / no code evidence** for wiring; **Open gap** for enabling privacy.
2. **P2P config pass-through absent** — `external_addr` and `max_peers` exist in config but `p2p.NewNode` receives only a listen port; connection manager bounds are hard-coded.
3. **Bootstrap multiaddr format invalid** — shipped mainnet/testnet seeds are `host:port`, while libp2p `Connect` requires a full multiaddr with `/p2p/<PeerID>`.
4. **Delegation stubs** — `DelegationManager` and RPC delegation methods exist, but the manager is not wired into the node and state-backed consensus integration is absent.
5. **Rosetta parse absent** — `/construction/parse` is described and typed but not registered.
6. **No audit event store** — veto/proposal/apply evidence is transient log output plus an in-memory veto reason map.
7. **No RBAC** — only an optional static Bearer token; no roles, scopes, or policy decisions.
8. **No trusted release pubkey default** — signature verification is opt-in; default trust is the checksum asset only.
9. **Chain identity invariant not enforced at startup** — `network_id` affects naming, not genesis/replay identity; `ValidateForChain` is not called in production.
10. **Stale root docs and `AUDIT.md`** — `AUDIT.md` correctly identified historical issues but is stale on scheduler hardening, checksum fail-closed behavior, release signatures, HTTP timeouts, size caps, and some chain-ID work. Treat it as historical context, not current truth.
11. **No production governance ingress** — proposal and veto primitives exist only inside the scheduler and tests.
12. **Release auto-apply bypass** — newer releases can be applied without governance approval.
13. **Governance state is in-memory** — restart and validator-set changes are not handled.

## 18.6 Roadmap handoff rules

- Never promote `Planned/Inferred`, `Deferred`, or `Not implemented/no roadmap evidence` to **Implemented** without a code anchor and a test anchor.
- Never invent a release date or version number. Use `CHANGELOG.md` dates only as historical facts.
- When an open gap is accepted rather than fixed, record the decision, owner, rationale, and expiry in an ADR and update TD IDs in this register.
- Roadmap changes must update this volume, `DOCUMENTATION_COVERAGE.md`, and the owning architecture/operations volume together.

---

# Part 19 — Knowledge Transfer

## 19.1 Who reads what first

| Audience | First-read order |
|:--|:--|
| New engineer | `node/README.md` → `node/DOCUMENTATION_COVERAGE.md` → Part 1 → Part 3 → Part 9 → Part 19 |
| Governance / leadership | This volume Part 17 → `operations/UPGRADES.md` → Part 18 debt register → ADRs |
| Rebuild team | Part 1 → Part 9 → Parts 4–8 → Parts 10–11 → Part 14 → ADRs → this volume Part 19 |
| Auditor | Parts 4, 5, 10, 11, 12 → threat model → testing evidence → this volume Parts 17–18 |
| DevOps / SRE | Part 16 → `operations/NODE_OPERATIONS_GUIDE.md` → `operations/UPGRADES.md` → Part 19 common mistakes |
| Future evolution owner | Parts 17, 18, 19 → debt register → ADRs |

## 19.2 Onboarding graph

```mermaid
flowchart TD
    Start["New maintainer or auditor"] --> Contract["Read oenexa-docs/node/README.md<br/>authority + status labels"]
    Contract --> Map["Read DOCUMENTATION_COVERAGE.md<br/>find your requested part"]
    Map --> Role{"Role / task"}
    Role -- Junior --> Basics["Part 1 → Part 3 → Part 9"]
    Role -- Consensus/Crypto --> Deep["Part 4 → Part 5"]
    Role -- API/Storage --> APIs["Part 10 → Part 11"]
    Role -- Security/SRE --> Ops["Part 12 → Part 13 → Part 16"]
    Role -- Governance/Future owner --> Gov["Part 17 → Part 18 → Part 19"]
    Basics --> Build["Run GOWORK=off build + tests"]
    Deep --> Build
    APIs --> Build
    Ops --> Build
    Gov --> Build
    Build --> Trace["Trace one tx or one upgrade test end-to-end"]
    Trace --> Gaps["Read debt register and known gaps"]
    Gaps --> Update["Update owning volume + source anchors + coverage checklist"]
```

## 19.3 First-read source file order

Read in this order when rebuilding a mental model from source:

1. `oenexa-node/go.mod`, `Makefile`, `.github/workflows/ci.yml` — module, build flags, quality gates.
2. `cmd/node/main.go` — CLI entry points.
3. `internal/config/config.go` — every operator knob and default.
4. `internal/node/node.go` — lifecycle wiring; this is the composition root.
5. `internal/core/types.go`, `internal/core/transaction.go`, `internal/core/genesis.go` — coin units, protocol constants, chain identity, tx signing.
6. `internal/consensus/engine.go`, `internal/consensus/validator.go` — BFT flow, quorum, commit hook, upgrade height forwarding.
7. `internal/state/statedb.go`, `internal/state/transition.go` — world state and tx semantics.
8. `internal/storage/blockchain.go`, `internal/storage/statestore.go` — LevelDB persistence and migration.
9. `internal/p2p/node.go`, `internal/sync/syncer.go` — libp2p topics, reputation, sync.
10. `internal/rpc/server.go`, `internal/rpc/api.go` — HTTP surface, probes, JSON-RPC dispatch.
11. `internal/rosetta/handler.go` — Rosetta 1.4.14 routes and construction flow.
12. `internal/upgrade/version.go`, `scheduler.go`, `manager.go`, `release.go`, `downloader.go`, `applier.go` — governance and release lifecycle.
13. `internal/upgrade/*_test.go`, `internal/node/shutdown_slog_test.go` — current executable evidence for scheduler behavior.
14. `../operations/UPGRADES.md`, `../operations/NODE_OPERATIONS_GUIDE.md`, `../api/README.md` — operational and integration context.
15. `AUDIT.md` — historical risk context only; verify every claim against current code before using it.

## 19.4 Build and test commands

### 19.4.1 Why `GOWORK=off` is mandatory locally

`C:\workspace\oenexarepo\go.work` exists in the parent workspace and does not include `oenexa-node`. Running Go commands from inside `oenexa-node` without `GOWORK=off` fails immediately. The Makefile sets `GOWORK ?= off`; CI runs in an isolated runner. Always set it explicitly in local shells.

### 19.4.2 PowerShell / Windows

```powershell
$env:GOWORK='off'
$env:GOTOOLCHAIN='local'

go mod verify
go vet -mod=readonly ./...
go build -mod=readonly ./...
go build -mod=readonly -o bin/oenexa-node.exe ./cmd/node
go build -mod=readonly -o bin/oenexa-cli.exe ./cmd/oenexa-cli
go build -mod=readonly -o bin/healthcheck.exe ./cmd/healthcheck
go test -mod=readonly -count=1 -timeout=180s ./...

golangci-lint run ./...
gosec ./...
govulncheck ./...
```

### 19.4.3 POSIX shell

```bash
export GOWORK=off
export GOTOOLCHAIN=local

go mod verify
go vet -mod=readonly ./...
go build -mod=readonly ./...
GOWORK=off GOTOOLCHAIN=local go test -count=1 ./...
```

### 19.4.4 Makefile targets

```bash
GOWORK=off make all          # tests + node, CLI, healthcheck binaries
GOWORK=off make test         # tests
GOWORK=off make test-race    # race detector where cgo/gcc is available
GOWORK=off make test-cover   # coverage
GOWORK=off make lint
GOWORK=off make vet
GOWORK=off make release      # verify + cross-build all targets
GOWORK=off make help
```

The Makefile injects the version via `-ldflags -X github.com/oenexa/oenexa/internal/upgrade.version=<VERSION>` and uses `-mod=readonly`.

### 19.4.5 CI-equivalent extras

```bash
GOWORK=off go test -mod=readonly -race -count=1 -timeout 5m ./...
GOWORK=off go test -mod=readonly -run='^$' -fuzz=FuzzTransactionValidate -fuzztime=5s ./internal/core
GOWORK=off go test -mod=readonly -run='^$' -fuzz=FuzzBinaryBlockDecode -fuzztime=5s ./internal/storage
GOWORK=off go test -mod=readonly -run='^$' -fuzz=FuzzP2PPacketDecode -fuzztime=5s ./internal/p2p
GOWORK=off go test -mod=readonly -run='^$' -fuzz=FuzzJSONRPCDispatch -fuzztime=5s ./internal/rpc
GOWORK=off go test -mod=readonly -run='^$' -fuzz=FuzzWASMInstrumentGas -fuzztime=5s ./internal/vm
GOWORK=off go test -mod=readonly -run='^$' -fuzz=FuzzTransactionGobDecode -fuzztime=5s ./test
```

Observed host caveat: race testing requires cgo/gcc. On the audited Windows host, `go test -race` could not run because `gcc` was unavailable. CI runs race tests on a Linux self-hosted runner. A Windows `internal/upgrade` test also re-execs the test binary, which can print `[no tests to run]`; that output alone is not a failure.

## 19.5 Common mistakes

1. **Using `GET` on the JSON-RPC root.** The root path `/` accepts `POST` only; `GET /` returns `405`. Send a JSON-RPC 2.0 body with `jsonrpc`, `id`, `method`, and `params` (`rpc/server.go:312-334`).

2. **Probing the wrong health paths.** Correct probes on the main RPC server are `GET /healthz` (`ok`), `GET /livez` (`alive`), and `GET /readyz` (`ready` or `503 not ready`). `/api/status` is separate JSON status. The metrics server has `/metrics`, `/healthz`, and `/livez`. There is no `/health` or `/status` alias.

3. **Assuming `/readyz` proves full network sync.** It only checks that the engine exists, height is greater than zero, and block/state DB handles exist (`node.go:499-501`). Compare local height and peer view against the network before calling a node synced.

4. **Treating `/api/status online:true` as sync proof.** `online` is hard-coded to `true` in the status response (`rpc/server.go:472-481`). It means the HTTP handler answered, not that the node is caught up or healthy.

5. **Mixing amount units.** Integer token amounts are **nano-ONXC**; `1 ONXC = 1,000,000,000` nano-ONXC. Fields ending in `_onxc` or `_onxc_total` are floating-point ONXC. Gas prices are nano-ONXC per gas. Receipt fields such as `blockNumber` and `gasUsed` are hex-quantity strings. See `../api/JSON_RPC_REFERENCE.md:39-49`.

6. **Confusing height encodings.** Current native height methods return a bare JSON number, including the `eth_blockNumber` alias (`rpc/api.go:104-105`). `blockByHeight` accepts a JSON number, decimal string, or `0x` hex string (`rpc/api.go:224-254`). Do not assume Ethereum-style hex output for height.

7. **Using devnet passwords in production.** `docker-compose.testnet.yml:10,28,46,64` and `scripts/generate_testnet_keys.go:27` contain `testnet-password`; `docker-compose.yml:84`, `scaleway-deploy.sh:100`, and `scaleway-cloud-init.yaml:106` contain default `admin` Grafana passwords. Kubernetes files now instruct operators to provide `ONXC_PASSWORD` out-of-band (`deploy/k8s/testnet.yaml:52-54`, `deploy/k8s/oenexa-node.yaml:18-20`). Treat every committed or default password as disposable; use a secret manager.

8. **Assuming release URLs point to `oenexa-node`.** Both config and code currently use the intentional `oenexa/oenexa-explore` rename reference (`config.go:188`, `release.go:20`). Verify the release source and signing key before enabling auto-apply.

9. **Assuming release signatures are enforced by default.** They are not. `trusted_release_pubkeys` is empty by default and signature verification is conditional (`manager.go:179-192`).

10. **Expecting a proposal or veto endpoint.** None exists. `AddProposal` and `Veto` are in-process primitives exercised by tests.

11. **Assuming governance state survives restart.** Scheduler maps are in memory; vetoed versions remain vetoed only until process exit.

12. **Assuming bootstrap `host:port` works.** libp2p needs `/ip4/<host>/tcp/<port>/p2p/<PeerID>` (`p2p/node.go:563-573`).

13. **Trusting root `API.md`, `EVENTS.md`, `DEPLOYMENT.md`, or `AUDIT.md` as current truth.** They contain stale REST/JWT, Kafka/CloudEvents, ArgoCD/Cosign, and historical audit claims. Use this suite and current code.

14. **Assuming shielded transfers are active.** Without a registered verifier, shielded operations fail closed with `ErrShieldedPoolDisabled` (`state/transition.go:358-360`).

15. **Assuming delegation RPC means production staking.** The manager is not wired into node startup and nil paths return zero.

16. **Forgetting `GOWORK=off`.** It is the fastest way to get a confusing local build failure in this workspace.

## 19.6 Debugging flow

Use this flow before escalating:

1. **Freeze evidence.** Record commit, version (`onxc_chainInfo.version`, `web3_clientVersion`, `/api/status`), config with secrets redacted, OS/arch, and exact command.

2. **Set the build environment.** Re-run with `GOWORK=off` and `-mod=readonly` to eliminate workspace noise.

3. **Identify the surface.**
   - HTTP: correct method and path from §19.5.
   - P2P: peer count, bootstrap multiaddr parsing, connection-manager settings.
   - Consensus: height, quorum, validator set, signer high-water mark.
   - State/storage: tip height, state root, restart behavior.
   - Upgrade/governance: scheduler state, release metadata, verification, apply callback.

4. **Read targeted logs.** Upgrade logs are prefixed `[upgrade]`; P2P bootstrap failures log `[p2p] bootstrap ... failed`; node lifecycle logs `[node]`. Veto logs include `EMERGENCY VETO APPLIED`.

5. **For upgrade/governance issues, check in order:**
   1. Is `[upgrade]` present in config? Empty `release_url` disables polling.
   2. Is `auto_apply` expected? It affects both release polling and scheduled activation.
   3. Is `release_url` the intended source and does it return `200`?
   4. Does the release contain `node-<goos>-<arch>` and `.sha3sum`?
   5. Is `trusted_release_pubkeys` populated if signature enforcement is required?
   6. Does `Current()` parse the embedded version? Invalid versions fall back to `1.0.0`.
   7. Did the proposal signature verify and match the active validator predicate?
   8. Is the vote keyed `version@height` and free of conflicting-height errors?
   9. Is quorum `3*count > 2*totalVoters` for the captured validator count?
   10. Is `TargetHeight >= currentHeight + minActivationDelay`?
   11. Did `OnBlock` reach the target and invoke `OnUpgradeReady`?
   12. Did the published release version exactly equal the scheduled version?
   13. Was `.old` removed at startup by `cleanOldBinary()`?

6. **Run the smallest test that proves the behavior.** Useful anchors:
   - `go test ./internal/upgrade -run TestScheduler_TimelockEnforcement`
   - `go test ./internal/upgrade -run TestScheduler_EmergencySecurityVeto`
   - `go test ./internal/upgrade -run TestManager_OnUpgradeReady_AppliesMatchingVersionOnly`
   - `go test ./internal/upgrade -run TestDownload_RequiresChecksum`
   - `go test ./internal/rpc -run TestJSONRPC`
   - `go test ./internal/p2p`
   - `go test ./internal/storage`

7. **Escalate with an evidence packet.** Include expected vs actual behavior, exact command output, redacted config, source anchor, and whether a test reproduces the issue. Never report “governance failed” without stating whether ingress, quorum, timelock, release match, or auto-apply was the failing layer.

## 19.7 Invariants that must remain true

1. Current Go source and tests remain the authority; docs are snapshots.
2. A capability is called **Implemented** only when production wiring exists.
3. `Proposal.Sign` signs version string, big-endian height, and proposer address; `Verify` binds public key to proposer.
4. Proposal/vote keys include both version and height; votes for different heights are never pooled.
5. A validator may not record two heights for the same version.
6. Quorum remains strictly greater than two thirds of the configured validator count.
7. At most one proposal is scheduled; earliest height wins for the same version.
8. The timelock is enforced before scheduling and defaults to 86,400 blocks; disabling it must be explicit.
9. Activation fires once per scheduled proposal and forwards only to the configured manager callback.
10. Governance-triggered apply requires exact version equality with the scheduled proposal.
11. Release checksums are mandatory; missing or malformed checksums fail closed.
12. Release signatures are enforced whenever trusted keys are configured; default key absence must be reported honestly.
13. Token amounts remain nano-ONXC unless a field explicitly says `_onxc`; native heights are JSON numbers.
14. `/api/status online:true` never be used as a sync assertion.
15. Shielded operations remain fail-closed without an audited verifier.
16. No RBAC, audit store, ArgoCD, Cosign, REST `/v1`, JWT, Kafka, CloudEvents, Vault, or external SQL database claim is made without specific node code evidence.
17. `GOWORK=off` remains required for local Go commands in this workspace.
18. Open gaps are never silently converted into implemented claims.

## 19.8 Documentation update triggers

| Code / operational change | Documentation that must change |
|:--|:--|
| Scheduler proposal, quorum, veto, timelock, or activation logic | This volume Part 17; `operations/UPGRADES.md`; source anchors; coverage checklist |
| Manager release verification, signature policy, or applier behavior | This volume Part 17 and TD-03/TD-13; `operations/UPGRADES.md` |
| New P2P/RPC/CLI governance ingress | This volume Parts 17–18; API reference; debt register; ADR |
| Roadmap status or accepted/deferred decision | This volume Part 18; `DOCUMENTATION_COVERAGE.md`; ADR appendices |
| New debt or gap discovered | Add or update TD ID with severity, evidence, impact, owner action |
| Build/test command or CI workflow change | This volume Part 19; `tests/README.md`; `operations/NODE_OPERATIONS_GUIDE.md` |
| Probe, status, unit, or height encoding change | API reference; this volume §19.5 and §19.7 |
| P2P config or bootstrap format change | Architecture volume; TD-09/TD-10; operations guide |
| Chain ID, genesis, or replay validation change | Architecture volume; TD-11; consensus volume |
| Shielded verifier, delegation, or Rosetta parse implementation | Owning volume; remove or update TD-08/TD-14/TD-15; add tests |
| Root docs rewritten | Mark old claims historical or remove; update authority notes |
| New ADR accepted | ADR appendices and Part 18 roadmap table |

Maintenance rule from `node/README.md:93-97`: update the owning volume, its source-anchor table, and its coverage checklist together. Never silently convert an **Open gap** into an **Implemented** claim.

---

# Source-anchor table

| Area | Anchor | What it proves |
|:--|:--|:--|
| Documentation authority | `../README.md:20-36`, `../DOCUMENTATION_COVERAGE.md:25-27,43-52` | Part ownership, status labels, evidence conventions |
| Upgrade package overview | `oenexa-node/internal/upgrade/version.go:1-14` | Package purpose, embedded version, ldflags override |
| Proposal type and signature | `oenexa-node/internal/upgrade/scheduler.go:25-73` | Signed fields, canonical payload, ML-DSA-65 verification |
| Proposal key | `oenexa-node/internal/upgrade/scheduler.go:35-40` | `version@height` key and rationale |
| Scheduler state | `oenexa-node/internal/upgrade/scheduler.go:86-115` | Maps, scheduled proposal, totalVoters, callback |
| Validator checker / timelock setter | `oenexa-node/internal/upgrade/scheduler.go:117-129` | Configurable delay and active-validator predicate |
| Veto | `oenexa-node/internal/upgrade/scheduler.go:131-153` | Cancellation semantics and in-memory reason |
| AddProposal | `oenexa-node/internal/upgrade/scheduler.go:155-213` | Admission, conflict, quorum, scheduling, timelock check |
| Quorum | `oenexa-node/internal/upgrade/scheduler.go:215-220` | `3*count > 2*totalVoters` |
| Activation callback | `oenexa-node/internal/upgrade/scheduler.go:222-251` | One-shot firing at target height |
| Manager config | `oenexa-node/internal/upgrade/manager.go:19-72` | Release URL, interval, auto-apply, trusted keys, disabled |
| Manager loop and release check | `oenexa-node/internal/upgrade/manager.go:74-144` | Startup check, polling, newer/older/equal handling |
| Release apply and re-verify | `oenexa-node/internal/upgrade/manager.go:146-201` | Hash re-check, optional signature, apply, retry semantics |
| Scheduled activation handler | `oenexa-node/internal/upgrade/manager.go:203-229` | Version-match requirement before apply |
| Height forwarding / AddProposal wrapper | `oenexa-node/internal/upgrade/manager.go:231-246` | Scheduler forwarding and P2P comment with no prod caller |
| Release discovery | `oenexa-node/internal/upgrade/release.go:17-148` | Default URL, asset naming, required `.sha3sum`, HTTP timeout |
| Downloader hardening | `oenexa-node/internal/upgrade/downloader.go:20-131` | Checksum normalization, 10m timeout, 256 MiB cap, re-hash |
| Release signatures | `oenexa-node/internal/upgrade/downloader.go:133-190` | Domain-separated ML-DSA-65 signature creation/verification/fetch |
| File hashing | `oenexa-node/internal/upgrade/downloader.go:192-204` | SHA-3-256 on-disk digest |
| Binary swap | `oenexa-node/internal/upgrade/applier.go:16-75` | `.old` rename, re-exec, rollback, startup cleanup |
| Upgrade config fields/defaults | `oenexa-node/internal/config/config.go:93-108,135-152,187-192` | TOML fields, empty URL disables polling, default timelock |
| Node composition root | `oenexa-node/internal/node/node.go:271-321,333-351,512-525` | Validator set, scheduler/manager wiring, manager startup |
| Consensus commit forwarding | `oenexa-node/internal/consensus/engine.go:903-932` | Commit hook and `upgradeMgr.OnBlock(height)` |
| Governance tests | `oenexa-node/internal/upgrade/scheduler_test.go`, `timelock_test.go`, `manager_test.go`, `upgrade_hardening_test.go`, `upgrade_coverage_test.go` | Executable evidence for signatures, quorum, conflicts, veto, timelock, checksum, signatures, unauthorized proposer |
| No ingress evidence | Repository-wide search of `*.go` for `AddProposal(`, `Veto(`, and upgrade topics | Only tests call proposal/veto APIs; no P2P topic, RPC method, or CLI command |
| P2P construction and connmgr | `oenexa-node/internal/p2p/node.go:199-230` | Listen address and hard-coded 50/200 connection manager |
| P2P multiaddr connect | `oenexa-node/internal/p2p/node.go:563-573` | `peer.AddrInfoFromString`; bootstrap format requirement |
| Shipped bootstrap config | `oenexa-node/configs/mainnet.toml:15-23`, `configs/testnet.toml:16-23` | `host:port` seeds, not libp2p multiaddrs |
| RPC probes/status | `oenexa-node/internal/rpc/server.go:68-95,112-123,312-334,472-481` | Probe routes, auth, POST-only root, hard-coded `online:true` |
| Readiness predicate | `oenexa-node/internal/node/node.go:499-501` | Height > 0 and DB presence only |
| Amounts and heights | `../api/JSON_RPC_REFERENCE.md:39-49,136-151`; `oenexa-node/internal/rpc/api.go:104-105,224-254` | Nano-ONXC units, native JSON number height, accepted height inputs |
| Rosetta routes | `oenexa-node/internal/rosetta/handler.go:139-155` | No `/construction/parse` registration |
| Shielded verifier hook and fail-closed | `oenexa-node/internal/state/statedb.go:49-52,91-102`; `state/transition.go:358-360` | Setter exists; no production caller; disabled error |
| Delegation manager and RPC nil path | `oenexa-node/internal/consensus/delegation.go:157-169`; `rpc/api.go:747-770` | Manager exists but is not production-wired; RPC returns zeros |
| Chain identity constants/validation | `oenexa-node/internal/core/genesis.go:23-54`; `core/transaction.go:173-180`; `node.go:164,480-495` | Genesis ChainID, replay helper, network-name-only config usage |
| CI quality gates and deploy | `oenexa-node/.github/workflows/ci.yml:30-74,105-122` | Module/build/vet/security/race/fuzz checks; direct VPS deploy |
| Makefile | `oenexa-node/Makefile:5-19,21-26` | `GOWORK=off`, version ldflags, build/test targets |
| Historical roadmap | `oenexa-node/ROADMAP.md:1-11` | Checked/unchecked quarterly claims |
| Release history | `oenexa-node/CHANGELOG.md:7-26`, `SECURITY.md:4-7` | `Unreleased`, `[1.0.0] - 2026-11-15`, supported `1.0.x` |
| Stale root docs | `oenexa-node/API.md:3-7`, `EVENTS.md:3-9`, `ARCHITECTURE.md:30-31`, `DEPLOYMENT.md:3-15` | REST/JWT, Kafka/CloudEvents, ArgoCD/Cosign claims not backed by code |
| Historical audit | `oenexa-node/AUDIT.md:16,89,157,198,247-248` | Historical verdict and findings; stale on current scheduler/release hardening |
| Upgrade operations context | `../operations/UPGRADES.md:14-139` | Operator-facing config, rollout, and rollback guidance |

---

## Coverage checklist

| Assignment bullet | Answered in | Status |
|:--|:--|:--|
| Part 17: explain governance model and decision rights | §17.1, §17.2, §17.8 | Complete |
| Distinguish current code reality from governance aspiration | §17.1, §17.3, §17.7, §17.8 | Complete |
| Validator-only proposals | §17.2, §17.4.2 | Implemented in code; no ingress |
| `>2/3` quorum | §17.2, §17.4.3 | Implemented |
| Vetoes | §17.2, §17.5 | Partial / Test-only |
| Version+height vote keys | §17.2, §17.4.1–§17.4.3 | Implemented |
| Conflicting-vote protection | §17.2, §17.4.2 | Implemented |
| `minActivationDelay` / timelock | §17.2, §17.4.4 | Implemented |
| Activation callback | §17.2, §17.4.5 | Implemented |
| Manager version matching | §17.2, §17.6.4 | Implemented |
| No production P2P/RPC proposal submission ingress | §17.1, §17.2, §17.3, TD-01 | Complete |
| No production veto ingress / no council auth | §17.5, §17.7, TD-04 | Complete |
| Release discovery, verification, and apply governance | §17.6 | Complete |
| Governance trust boundaries and security gaps | §17.7 | Complete |
| Mermaid governance flow | §17.3 | Complete |
| Part 18: roadmap evidence policy | §18.1, §18.6 | Complete |
| Roadmap items labeled `Implemented` | §18.2 | Complete |
| Roadmap items labeled `Planned/Inferred` | §18.2 | Complete |
| Roadmap items labeled `Deferred` | §18.2 | Complete |
| Roadmap items labeled `Not implemented/no roadmap evidence` | §18.2 | Complete |
| No invented dated releases | §18.1, §18.3 | Complete |
| Version 1 / version 2 / version 3 evidence check | §18.2, §18.3 | Complete: no grounded v2/v3 |
| OENGo phases excluded from node roadmap | §18.2, §18.3 | Complete |
| Technical-debt register with severity | §18.4 | Complete |
| Technical-debt evidence | §18.4 | Complete |
| Technical-debt impact | §18.4 | Complete |
| Technical-debt suggested owner action | §18.4 | Complete |
| Known gap: shielded verifier not wired | §18.5 item 1; TD-08 | Complete |
| Known gap: P2P config pass-through | §18.5 item 2; TD-09 | Complete |
| Known gap: bootstrap multiaddr format | §18.5 item 3; TD-10 | Complete |
| Known gap: delegation stubs | §18.5 item 4; TD-14 | Complete |
| Known gap: Rosetta parse absent | §18.5 item 5; TD-15 | Complete |
| Known gap: no audit event store | §18.5 item 6; TD-05 | Complete |
| Known gap: no RBAC | §18.5 item 7; TD-05 | Complete |
| Known gap: no trusted release pubkey default | §18.5 item 8; TD-03 | Complete |
| Known gap: chain identity invariant not enforced at startup | §18.5 item 9; TD-11 | Complete |
| Known gap: stale root docs / `AUDIT.md` | §18.5 item 10; TD-16 | Complete |
| Part 19: first-read file order | §19.2, §19.3 | Complete |
| Build/test commands with `GOWORK=off` | §19.4 | Complete |
| Common mistake: `GET` on JSON-RPC root | §19.5 item 1 | Complete |
| Common mistake: wrong health paths | §19.5 item 2 | Complete |
| Common mistake: wrong amount units | §19.5 item 5 | Complete |
| Common mistake: hex vs decimal height | §19.5 item 6 | Complete |
| Common mistake: `/api/status online:true` as sync proof | §19.5 item 4 | Complete |
| Common mistake: devnet passwords in production | §19.5 item 7 | Complete |
| Debugging flow | §19.6 | Complete |
| Invariants / what must remain true | §19.7 | Complete |
| Docs update triggers | §19.8 | Complete |
| Mermaid knowledge-transfer onboarding graph | §19.2 | Complete |
| Source-anchor table | Source-anchor table | Complete |
| Final coverage checklist mapping every bullet to a section | Coverage checklist | Complete |
