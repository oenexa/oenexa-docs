# OENEXA Node Operational and Security Checklists

These checklists are execution aids for the current `oenexa-node`
implementation. A checked box means the operator verified the condition against
the running host, config, or logs; it is not a claim that the node code enforces
the control automatically. Terms:

- **Implemented** — enforced by current code.
- **Partial** — code exists but needs config, external enforcement, or has a
  known gap.
- **Test-only** — proven only in tests or dev assets.
- **Not implemented / no code evidence** — do not mark complete as a code
  control.

Document date: 2026-12-27 (`feat/mainnet-production-readiness`).

## 1. Pre-production checklist

### Identity and configuration

- [ ] Network ID and chain name match the target network; validator addresses
      and ML-DSA-65 public keys in `[chain]` are the authoritative set.
      `internal/config/config.go` (`ChainConfig`), `configs/mainnet.toml`.
- [ ] Data directory, `blocks_dir`, and `state_dir` are on persistent storage
      with free space monitored. LevelDB is embedded; there is no external
      database service. `internal/config/config.go` (`StorageConfig`).
- [ ] Pre-flight configuration validation passes with zero errors:
      `oenexa-node config validate --config configs/mainnet.toml`.
      `internal/config/validate.go`.
- [ ] RPC bind is loopback (`127.0.0.1:8545` in hardened `configs/mainnet.toml`,
      `cors_origins = []`) and exposed only behind Caddy TLS reverse proxy
      (`oenexa-infra/caddy/Caddyfile` direct proxy for `rpc/node/chain.oenexa.com`).
      `internal/rpc/server.go`.
- [ ] If RPC must be authenticated, `auth_token` (and optional separate
      `admin_token` for administrative diagnostics) is set to a long random value
      and distributed through the operator secret channel. This is static
      Bearer auth, not JWT. `internal/rpc/server_security.go`.
- [ ] Metrics are either disabled or bound to loopback (`127.0.0.1:9090` in
      hardened `configs/mainnet.toml` and `docker-compose.prod.yml`) with
      `/metrics*` blocked on Caddy public ingress and all 7 alert rules active in
      `monitoring/prometheus/rules.yaml`. `internal/metrics/metrics.go`.
- [ ] Bootstrap peers are full libp2p multiaddrs such as
      `/dns4/seed1.oenexa.com/tcp/8765/p2p/<PeerID>`. Shipped `configs/mainnet.toml`
      uses `bootstrap_peers = []` until genesis seed peers are provisioned; bare
      `host:port` placeholders are rejected by `oenexa-node config validate`.
      `configs/mainnet.toml`, `internal/config/validate.go`.
- [ ] `external_addr`, `max_peers`, `enable_nat`, and optional `enable_dht` (`/oenexa/dht/1.0.0`) settings are reviewed for the target node role.
      `internal/node/init_network.go`, `internal/config/config.go` (`P2PConfig`).
- [ ] Release URL (`https://api.github.com/repos/oenexa/oenexa-node/releases/latest`),
      `auto_apply = false`, `min_activation_delay`, and `[zk] enabled = false` +
      `require_audit_manifest = true` are verified. `configs/mainnet.toml`.

### Build and supply chain

- [ ] Binary built from reviewed source with `go build -mod=readonly ./...` and
      `go mod verify`. `.github/workflows/ci.yml`.
- [ ] Version string from `oenexa-node version` matches the intended release.
      `cmd/node/main.go`, `internal/upgrade.Current`.
- [ ] Container image, if used, is the intended pinned builder output. The
      `Dockerfile` uses Go 1.27.5 Alpine builder and a `scratch` runtime with
      UID/GID 65532. `Dockerfile`.
- [ ] No testnet/dev keys or test passwords are reused. Kubernetes testnet and
      Compose testnet assets contain deterministic test keys/passwords.
      `deploy/k8s/testnet.yaml`, `docker-compose.testnet.yml`.
- [ ] `trusted_release_pubkeys` is populated before enabling `auto_apply`. No
      trusted key is configured by default; checksum-only trust is not release
      authenticity. `internal/upgrade/manager.go`, `internal/upgrade/downloader.go`.

### Evidence and recovery readiness

- [ ] Streaming backup and restore pre-verification tested:
      `oenexa-node db backup --out <dir>` produces `blocks.backup` and
      `state.backup` (excluding keystore, config files, and `validator_hwm.json`);
      `EnsureHWMFloor` enforces a monotonic anti-slashing floor after restore.
      `internal/node/maintenance.go`, `internal/consensus/signer.go`.
- [ ] Independent backup exists for keystore/recovery phrase, TOML config, and
      `validator_hwm.json`. `internal/keystore/keystore.go`,
      `internal/consensus/signer.go`.
- [ ] Rollback binary is preserved outside `<exe>.old`; `Manager.Run` removes a
      stale `.old` at startup when polling is enabled.
      `internal/upgrade/applier.go` (`cleanOldBinary`).
- [ ] Logs, probes, status, and metrics are reachable by the on-call operator.
      `internal/rpc/server.go`, `internal/metrics/metrics.go`,
      `cmd/healthcheck/main.go`.

## 2. Startup checklist

- [ ] Config file is parsed with the intended precedence: defaults → TOML →
      CLI overrides. Explicit `--config` wins over `--testnet`.
      `internal/config/config.go` (`Load`, `Default`), `cmd/node/main.go`.
- [ ] Password is supplied via `ONXC_PASSWORD` or the service environment file,
      not the command line. `cmd/node/main.go` (`resolvePassword`).
- [ ] Keystore presence matches intent: existing keystore requires the password;
      missing keystore plus password creates one; missing keystore plus empty
      password creates an ephemeral wallet suitable only for tests.
      `internal/node/node.go`, `internal/keystore/keystore.go`.
- [ ] Start command is clear and pinned, for example:

      ```bash
      export ONXC_PASSWORD='<strong-password>'
      oenexa-node --config /etc/oenexa/config.toml \
        --datadir /var/lib/oenexa start --metrics-addr 127.0.0.1:9090
      ```

- [ ] Storage opens without lock errors and schema version is 2 or migratable.
      `internal/storage/blockchain.go`, `internal/storage/db.go`.
- [ ] Upgrade manager starts; logs show `auto_apply=false` for production or a
      deliberate reviewed exception. `internal/upgrade/manager.go` (`Run`).
- [ ] P2P starts and logs a libp2p peer ID plus listening addresses; bootstrap
      attempts are checked individually. `internal/p2p/node.go` (`Start`).
- [ ] Syncer starts; height advances from genesis or from the persisted tip.
      `internal/sync/syncer.go`.
- [ ] RPC starts and probes respond:

      ```bash
      curl -fsS http://127.0.0.1:8545/healthz   # ok
      curl -fsS http://127.0.0.1:8545/livez     # alive
      curl -fsS http://127.0.0.1:8545/readyz    # ready after height > 0
      healthcheck http://127.0.0.1:8545/
      ```

- [ ] `/api/status` is checked together with `/readyz`, peer count, and height;
      `online:true` alone is not readiness. `internal/rpc/server.go`.
- [ ] Graceful shutdown is verified on a maintenance window with SIGTERM; no
      LevelDB lock or partial write remains. `internal/node/node.go` (`shutdown`).

## 3. Validator onboarding checklist

- [ ] Validator address is derived from the ML-DSA-65 public key and matches the
      configured address. `internal/crypto`, `internal/consensus/signer.go`.
- [ ] Keystore was created with `oenexa-node wallet new` or `oenexa-cli keygen
      --backup`; recovery phrase/password is stored independently.
      `cmd/node/main.go`, `cmd/oenexa-cli/main.go`.
- [ ] Keystore is mode `0600` in a `0700` directory and excluded from DB backup.
      `internal/keystore/keystore.go`, `internal/node/maintenance.go`.
- [ ] Address and public key are added to `[chain].validators` and
      `[chain].validator_public_keys` on every node in the network. Current
      validator-set changes are config-coordinated, not on-chain rotation.
      `internal/config/config.go`, `internal/node/node.go`.
- [ ] `validator_hwm.json` is present for an existing validator, or deliberately
      absent for a fresh identity. Never restore a stale HWM alongside a live
      key. `internal/consensus/signer.go` (`persistHWMLocked`).
- [ ] `miner_enabled=true` or `--miner` is set only on this authorized
      validator. `cmd/node/main.go`, `internal/node/node.go` (`Start`).
- [ ] The node syncs to current tip before mining is enabled. `internal/sync/syncer.go`.
- [ ] Proposal/vote signing works without `ErrEquivocationPrevented`,
      `ErrStaleVote`, or `ErrDuplicateBlockProposal` in normal logs.
      `internal/consensus/signer.go`.
- [ ] P2P identity is expected to be derived from the validator key seed; do not
      expect a separately rotated peer identity. `internal/p2p/node.go` (`NewNode`).
- [ ] Evidence/slashing behavior is understood: conflicting signed
      votes/proposals become deterministic evidence with 10% balance slash and
      voting-power slash. `internal/consensus/engine.go` (`applyEvidenceSlashing`).
- [ ] Emergency contact and stop procedure are documented; see
      [`RECOVERY_AND_RUNBOOKS.md` §8](./RECOVERY_AND_RUNBOOKS.md#8-rb-007-compromised-validator-key).

## 4. Upgrade checklist

- [ ] Release notes and changelog are reviewed; target version and asset name
      `node-<goos>-<arch>` are correct. `internal/upgrade.FetchLatestRelease`.
- [ ] `.sha3sum` asset exists and SHA3-256 is normalized/valid; missing checksum
      fails closed. `internal/upgrade/downloader.go`.
- [ ] Detached `<DownloadURL>.sig` exists and verifies against a configured
      `trusted_release_pubkeys` entry. If no key is configured, record that
      checksum-only trust is in use. `internal/upgrade/manager.go`,
      `internal/upgrade/downloader.go` (`VerifyReleaseSignature`).
- [ ] `auto_apply` is left `false` for production unless an approved exception
      exists. `configs/mainnet.toml`.
- [ ] For scheduled upgrades, proposal signature, proposer validator status,
      version/height key, veto status, >2/3 quorum, and timelock are checked.
      Remember that production P2P/RPC ingress to `AddProposal` is not wired.
      `internal/upgrade/scheduler.go`, `internal/upgrade/manager.go`.
- [ ] DB backup is taken before a release that may include schema/storage
      changes. `internal/node/maintenance.go`.
- [ ] Known-good binary is preserved outside `<exe>.old`.
      `internal/upgrade/applier.go`.
- [ ] Rollout is one validator/node at a time; each node reaches `/readyz`,
      peer mesh recovery, and height progression before continuing.
- [ ] Version is confirmed with `oenexa-node version`, `onxc_chainInfo.version`,
      `web3_clientVersion`, and `/api/status`. `internal/rpc/api.go`.
- [ ] No unexpected `.old` cleanup, checksum retry loop, or version mismatch is
      present in logs. `internal/upgrade/manager.go`.

## 5. Rollback checklist

- [ ] Stop the node gracefully before replacing binary or DB. RB-000 evidence
      is captured. `configs/oenexa-node.service`.
- [ ] Rollback binary is verified by hash and is the intended previous version.
- [ ] If storage migration occurred, restore `blocks.backup` and `state.backup`
      from the pre-upgrade snapshot and run `oenexa-node db verify`.
      `internal/storage/db.go`, `internal/node/maintenance.go`.
- [ ] If no storage migration occurred, prefer keeping current DB to avoid
      rolling back committed height unnecessarily.
- [ ] Keystore, config, and `validator_hwm.json` are restored from their
      independent backups if they were changed during the upgrade window.
- [ ] Upgrade polling is disabled or pinned to the intended release before
      restart, so the node does not immediately re-apply the bad version.
- [ ] Node starts as a follower; mining remains disabled until sync and state
      root agree with honest peers.
- [ ] Incident record notes version before/after, DB backup path, binary hash,
      and whether consensus crossed a boundary.

## 6. Incident checklist

- [ ] Severity assigned using
      [`RECOVERY_AND_RUNBOOKS.md` §1](./RECOVERY_AND_RUNBOOKS.md#1-rb-000-shared-incident-conventions).
- [ ] Owner assigned and timeline started with UTC timestamps.
- [ ] Logs, service status, file inventory, config hash, and version captured
      before state changes.
- [ ] Validator signing stopped first for suspected key compromise or fork;
      see RB-007. `internal/consensus/signer.go`.
- [ ] Probes, status, height progression, peer count, and metrics checked
      separately; `online:true` is not treated as health. `internal/rpc/server.go`.
- [ ] External exposure reduced at gateway/firewall before in-process config
      changes. `Caddyfile`, `docker-compose.prod.yml`.
- [ ] Relevant runbook selected: RB-001 degradation, RB-002 stall, RB-003 no
      peers, RB-004 upgrade, RB-005 DB corruption, RB-006 lost keystore,
      RB-007 key compromise, RB-008 RPC abuse.
- [ ] DB backup is created or existing backup verified before restore/reindex.
- [ ] Validator resumes only after height, state root, peers, and HWM are
      consistent with the network.
- [ ] Post-incident action items include config, monitoring, or code changes
      with evidence links; no silent state edits.

## 7. Security review checklist

- [ ] Threat model assets and STRIDE table reviewed against deployment:
      [`THREAT_MODEL.md` §1](./THREAT_MODEL.md#1-assets-and-adversarial-goals)
      and §3.
- [ ] Validator key custody reviewed: encrypted keystore, strong password,
      HWM preservation, no production remote signer integration assumed.
      `internal/keystore/keystore.go`, `internal/consensus/signer.go`.
- [ ] RPC is not directly public without auth/gateway; CORS is restricted;
      optional Bearer token is not described as JWT. `internal/rpc/server.go`,
      `configs/mainnet.toml`.
- [ ] Metrics endpoint is private; it has no auth/rate wrapper.
      `internal/metrics/metrics.go`.
- [ ] P2P review records that `/24` diversity is partial, `max_peers` is not
      passed, bootstrap entries must be multiaddrs, and mDNS is unauthenticated.
      `internal/p2p/node.go`, `internal/p2p/reputation.go`.
- [ ] Upgrade review confirms `auto_apply=false`, trusted key configured if
      auto-apply is used, and no Cosign/provenance claim. `internal/upgrade/*`.
- [ ] WASM review confirms bytecode/memory/gas caps and understands the module
      cache has no eviction policy. `internal/vm/vm.go`, `internal/vm/metering.go`.
- [ ] Shielded operations are confirmed fail-closed in production; no no-op
      test verifier is copied into wiring. `internal/state/transition.go`,
      `test/real_scenario_test.go`.
- [ ] CI evidence reviewed: module verification, build, vet, gosec,
      govulncheck, race tests, six fuzz smoke tests, tracked-secret checks.
      `.github/workflows/ci.yml`, [`TESTING_EVIDENCE.md`](./TESTING_EVIDENCE.md).
- [ ] Known absent evidence stated explicitly: no formal chaos program, no
      published TPS SLA, no distributed traces. `TESTING_EVIDENCE.md`.
- [ ] Deployment assets contain no Vault, ArgoCD, Kafka, PostgreSQL, REST/gRPC
      `/v1`, or COSIGN integration; do not add such claims.

## 8. Decommissioning checklist

- [ ] Validator is removed from `[chain].validators` and
      `[chain].validator_public_keys` consistently across the network before
      final shutdown, if it was an active validator. `internal/config/config.go`.
- [ ] Stop the node gracefully and confirm LevelDB locks are released.
      `internal/node/node.go` (`shutdown`).
- [ ] Take a final checksummed DB backup and record its hash and height.
      `internal/node/maintenance.go`, `internal/storage/db.go`.
- [ ] Separately archive or destroy keystore, recovery phrase, config,
      `validator_hwm.json`, environment files, and any RPC token. DB backup does
      not include them. `internal/keystore/keystore.go`.
- [ ] Remove RPC/metrics exposure at gateway, firewall, Compose/systemd, and
      DNS. `docker-compose.prod.yml`, `configs/oenexa-node.service`, `Caddyfile`.
- [ ] Remove persistent volumes only after retention policy and backup
      verification are complete. `onxc-chain-data` is a named Compose volume;
      Kubernetes testnet uses PVCs. `docker-compose.prod.yml`,
      `deploy/k8s/testnet.yaml`.
- [ ] Revoke registry credentials, tokens, and SSH keys associated with the
      node. CI pushes images using `GITHUB_TOKEN`; deploy job resets
      `/opt/oenexa/src/oenexa-node` on the VPS. `.github/workflows/ci.yml`.
- [ ] Update inventory, monitoring targets, alert routes, and incident contacts.
- [ ] Confirm no live process is still signing or serving RPC:

      ```bash
      systemctl is-active oenexa-node || true
      curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8545/livez || true
      curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:9090/metrics || true
      ```

## Coverage checklist

| Required checklist | Section |
|:--|:--|
| Pre-production | §1 |
| Startup | §2 |
| Validator onboarding | §3 |
| Upgrade | §4 |
| Rollback | §5 |
| Incident | §6 |
| Security review | §7 |
| Decommissioning | §8 |
