# OENEXA Node Recovery Procedures and Incident Runbooks

Audience: node operators, validator operators, and incident responders. These
procedures are written for the current `oenexa-node` implementation, not for a
hypothetical cluster controller. Commands assume a POSIX shell on the host
running the node; Windows operators can map the same steps to equivalent
PowerShell/service commands.

Document date: 2026-11-30.

## 1. RB-000: shared incident conventions

### Severity and decision rules

| Severity | Condition | Initial action |
|:--|:--|:--|
| SEV-1 | Validator may double-sign, key compromise suspected, or chain fork suspected | Stop validator signing immediately; preserve state before changing anything. |
| SEV-2 | Node cannot sync, RPC is abused, or bad upgrade applied | Remove node from production traffic; keep DB/keys intact; diagnose offline. |
| SEV-3 | Degraded metrics, single probe failure, transient peer churn | Observe and collect evidence; avoid restarts unless state is unsafe. |

### Always preserve before changing state

1. Record time, host, version, config hash, and last known good block height.
2. Capture logs and process status.
3. Capture file inventory, not just DB contents. The database backup command
   includes **only** `blocks.backup` and `state.backup`.
4. Do not overwrite `validator_hwm.json`; it is the persistent anti-slashing
   high-water mark used by `LocalSigner`.

```bash
date -u +"%Y-%m-%dT%H:%M:%SZ"
oenexa-node version
sha256sum /etc/oenexa/config.toml
journalctl -u oenexa-node --since '-2h' > incident-logs.txt
systemctl status oenexa-node --no-pager > incident-service.txt
find /var/lib/oenexa -maxdepth 2 -type f -printf '%p %s %TY-%Tm-%TdT%TH:%TM:%TSZ\n' > incident-files.txt
```

### Health and readiness checks

```bash
curl -fsS http://127.0.0.1:8545/healthz        # expects: ok
curl -fsS http://127.0.0.1:8545/livez          # expects: alive
curl -fsS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8545/readyz
curl -fsS http://127.0.0.1:8545/api/status
curl -fsS -X POST -H 'Content-Type: application/json' \
  --data '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}' \
  http://127.0.0.1:8545/
healthcheck http://127.0.0.1:8545/            # exit 0 = HTTP 200 from onxc_blockHeight
```

If `auth_token` is configured, add
`-H "Authorization: Bearer $ONXC_RPC_TOKEN"` to non-probe calls. Probes bypass
auth and rate limiting. `/api/status` with `online:true` proves only that the
endpoint answered; it does **not** prove sync or consensus health. `/readyz`
requires engine height greater than zero and both LevelDB databases open.

### Graceful stop and start

```bash
sudo systemctl stop oenexa-node
sudo systemctl start oenexa-node
```

`SIGINT`/`SIGTERM` trigger shutdown of RPC, P2P, tracked goroutines, VM, and both
LevelDB stores. Do not `kill -9` unless the process is unresponsive and state has
been preserved.

### Database backup contents: explicit boundary

`oenexa-node db backup --out <dir>` creates:

- `<dir>/blocks.backup` — snapshot of the blocks LevelDB;
- `<dir>/state.backup` — snapshot of the state LevelDB.

It does **not** include:

- `keystore.json` or any other wallet/validator private key;
- TOML config files;
- `validator_hwm.json`;
- environment files, reverse-proxy config, or metrics config.

Backup internals: `ONXDBBK1` magic, length-prefixed key/value records, SHA3-256
trailer, `fsync`, atomic rename. Restore verifies the checksum before a staged
swap. Backups are not encrypted by the node: protect the backup directory at
the filesystem level.

Source anchors: `internal/rpc/server.go`, `cmd/healthcheck/main.go`,
`internal/node/node.go` (`Start`, `shutdown`), `internal/node/maintenance.go`,
`internal/storage/db.go` (`Backup`, `RestoreBackup`),
`configs/oenexa-node.service`.

## 2. RB-001: service degradation

Symptoms: elevated latency, intermittent probe failures, rising error rate, or
height advancing slower than expected while the process remains alive.

1. **Classify before restart.** Check whether the process is alive, RPC is
   responsive, height is advancing, peer count is stable, and caches are not
   saturated.

   ```bash
   systemctl is-active oenexa-node
   curl -fsS http://127.0.0.1:8545/livez
   curl -fsS -X POST -H 'Content-Type: application/json' \
     --data '{"jsonrpc":"2.0","id":1,"method":"onxc_chainInfo","params":null}' \
     http://127.0.0.1:8545/
   ```

2. **Separate local from network health.** If height is flat but `/livez` is
   OK, continue with RB-002 (stalled chain). If peers are near zero, continue
   with RB-003 (no peers). If requests are being rejected with HTTP 429, use
   RB-008 (RPC abuse).

3. **Check resource exhaustion.** Review CPU, memory, file descriptors, and
   disk. The systemd unit sets `LimitNOFILE=65536`; container deployments may
   not. Exhausted disk is a LevelDB integrity risk, so stop the node cleanly
   before the database hits read-only failure.

4. **Check upgrade logs.** Look for `[upgrade] new release available`,
   `auto-apply disabled`, checksum mismatch, or signature failure. Do not let
   an hourly poll repeatedly attempt an apply on a degraded node.

5. **Reduce exposure.** If RPC is publicly bound, temporarily restrict it at the
   gateway/firewall to loopback or trusted CIDRs; this does not require a node
   restart.

6. **Restart only after evidence capture.** If a restart is necessary, follow
   RB-000, then verify `/livez`, `/readyz`, status, height progression, and peer
   count. Do not re-enable validator mining until the node is caught up.

Escalate to SEV-1 if a validator is producing conflicting signed messages or if
two peers report different canonical tips at the same height.

## 3. RB-002: stalled chain

Symptoms: `onxc_blockHeight` does not advance, `/readyz` may still return `ready`,
logs show repeated round timeouts, or sync logs show rejected blocks.

1. Confirm the stall is real by sampling height twice, at least one block
   interval apart (target is 2 seconds per block):

   ```bash
   for i in 1 2 3; do
     curl -fsS -X POST -H 'Content-Type: application/json' \
       --data '{"jsonrpc":"2.0","id":1,"method":"onxc_blockHeight","params":null}' \
       http://127.0.0.1:8545/
     sleep 5
   done
   ```

2. Inspect logs for `consensus round`, `proposal`, `vote quorum`, `sync ...
   mismatch`, `base fee mismatch`, `gas used mismatch`, and LevelDB write
   errors. Block replay rejects mismatched gas, burned fees, base fee, reward,
   evidence, Merkle root, and state root; a stall can be honest validation, not
   a network failure.

3. Check peers with `/api/status` (`peer_count`) and P2P logs. If peer count is
   zero, use RB-003.

4. If the node is a validator, confirm `miner_enabled`/`--miner` is only on
   authorized validators and that the configured validator set and public keys
   match the network. The current validator set is static config; there is no
   on-chain validator rotation in this code path.

5. If blocks are being received but rejected, do **not** delete or edit LevelDB.
   Capture the offending height/hash, compare with another honest node, and
   escalate. Replaying from a corrupt state can produce a persistent false
   rejection.

6. If the stall followed an upgrade, use RB-004. If disk or DB errors appeared,
   use RB-005.

7. Restart gracefully only after evidence capture. Keep the node as a follower
   until height advances and at least one round commits successfully.

## 4. RB-003: no peers

Symptoms: `peer_count` at or near zero, bootstrap failure messages, no gossip
traffic, or fresh node never reaches `/readyz`.

1. Confirm TCP reachability and listen address:

   ```bash
   ss -lntp | grep ':8765'
   curl -fsS http://127.0.0.1:8545/api/status
   ```

2. Inspect bootstrap entries. The shipped `configs/mainnet.toml` uses
   `host:port` strings such as `oenexa-seed1.oenexa.io:8765`. libp2p expects full
   multiaddrs such as:

   ```toml
   bootstrap_peers = [
     "/dns4/oenexa-seed1.oenexa.io/tcp/8765/p2p/12D3KooW...",
   ]
   ```

   Replace them with verified multiaddrs before relying on automatic peering.
   This is an open integration gap, not a transient network fault.

3. Remember that `external_addr` and `max_peers` exist in config but are not
   passed into `p2p.NewNode`. The runtime connection manager targets 50 peers
   with a hard ceiling of 200, and PEX stops at 20. Do not expect `max_peers=25`
   to be the effective limit.

4. Check bans and reputation logs. Penalties include invalid signature (50),
   invalid block (100), invalid tx format (20), and spam (10); score at or below
   0 triggers a 24-hour ban. A node that banned all seeds will look isolated.

5. Check the public `/24` gater: at most four public IPv4 peers from the same
   `/24` are accepted. Verify whether the host sits behind NAT with many peers
   sharing an upstream prefix.

6. If mDNS is the only discovery source, confirm it is actually available on
   the local network; failure to start is logged as a warning and is not fatal.

7. After correcting config, restart gracefully and confirm peer count rises and
   sync logs report block requests. If height remains flat with healthy peers,
   use RB-002.

## 5. RB-004: bad upgrade

Symptoms: node fails to start after re-exec, wrong version reported, checksum or
signature failure logs, consensus mismatch after release, or an applied
scheduled upgrade that should have been vetoed.

1. Identify which path ran:
   - release polling: `[upgrade] new release available`, `verified ...`, and
     `Apply` messages;
   - scheduled governance: `[upgrade] scheduled upgrade ... reached activation
     height`;
   - manual operator replacement.

2. If `auto_apply=false` (shipped default), release polling should only log that
   a manual upgrade is required. If a binary changed anyway, treat it as
   operator/host compromise and preserve evidence.

3. For an auto-applied bad binary:
   - stop the node before any restart;
   - preserve a copy of the current executable and any `<executable>.old` file;
   - note that `Manager.Run` calls `cleanOldBinary()` at startup when polling is
     enabled, so a restart can delete the only rollback artifact.

4. Verify integrity evidence from logs: SHA3-256 mismatch, missing `.sha3sum`,
   signature fetch/verify failure, or scheduled version mismatch. A checksum
   match alone does not prove release authenticity; trusted keys are only used
   when `trusted_release_pubkeys` is populated.

5. Roll back the binary with the preserved known-good copy. Then confirm:

   ```bash
   oenexa-node version
   sha256sum "$(command -v oenexa-node)"
   ```

6. If a storage migration accompanied the release, restore DB backups from
   before the upgrade (RB-005/DB restore) before restarting. If no migration ran,
   keep the existing DB to avoid avoidable rollback of committed height.

7. To stop further polling, set `[upgrade] release_url = ""` (explicit empty
   disables polling) or set `auto_apply = false`. Keep the intentional
   `oenexa-explore` release URL references unchanged unless the operator is
   deliberately changing release source.

8. The scheduler has `Veto(versionKey, reason)` and a 86,400-block default
   activation delay, but current production wiring does not expose proposal or
   veto ingress through P2P/RPC. Do not assume a remote veto can stop a bad
   rollout. Coordinate a config/binary rollback across validators.

9. Restart as a follower. Only re-enable mining after version, height, peers,
   and state-root agreement with honest nodes are confirmed.

## 6. RB-005: corrupted LevelDB

Symptoms: open errors, LevelDB corruption messages, `db verify` failure,
unexpected state root, missing height indexes, or restart failure.

1. Stop the node gracefully. All maintenance commands are offline.

   ```bash
   sudo systemctl stop oenexa-node
   oenexa-node db verify
   ```

   Expected success output: `✓ Chain & state database integrity verified`.
   Failure includes `block chain integrity check failed` or a tip state-root
   disagreement.

2. Preserve the current `blocks` and `state` directories before attempting
   repair. Copy them as raw directories in addition to making a checksummed
   backup. Keep `keystore.json` and `validator_hwm.json` separately; they are
   not in the DB backup.

3. If indexes or schema are the only issue, rebuild:

   ```bash
   oenexa-node db reindex
   ```

   Expected output: `✓ Reindexed storage up to height <N>`. Reindex runs schema
   migration, rebuilds height/transaction indexes, verifies chain integrity, and
   checks genesis presence.

4. If `db verify` still fails, restore the last known-good backup:

   ```bash
   oenexa-node db restore --from /backup/oenexa-2026-11-30
   oenexa-node db verify
   ```

   Expected success output: `✓ Database restored cleanly from ...` followed by
   the verify message. Restore verifies the SHA3-256 trailer first and swaps in
   a staged LevelDB directory.

5. If no clean backup exists, choose between rebuilding from peers via sync and
   accepting data loss. Do not fabricate a tip pointer or edit key prefixes
   manually. The schema version is `2`; a newer on-disk version is refused.

6. For a validator, do not resume signing until the restored height, state root,
   keystore, and HWM are consistent with the network. A DB restore alone does not
   restore validator signing safety.

7. Restart gracefully and follow the RB-000 checks. Watch for sync replay
   rejection messages and confirm height progression.

## 7. RB-006: lost keystore

Symptoms: missing `keystore.json`, wrong password, or a freshly created node
with an ephemeral in-memory wallet.

1. Determine whether a recovery phrase exists. `oenexa-cli keygen --backup`
   produces a checksummed recovery phrase; `oenexa-node wallet new` explicitly
   states there is no recovery mechanism. If no phrase or external key backup
   exists, the private key is unrecoverable from LevelDB or from `db backup`.

2. If the node is **not** a validator: stop the node, create a new wallet, fund
   the new address, and treat the old address as abandoned.

   ```bash
   export ONXC_PASSWORD='<strong-password>'
   oenexa-node wallet new
   oenexa-node wallet show
   ```

   Preserve the new keystore and password/recovery phrase outside the DB backup.

3. If the node **is** a validator:
   - stop it immediately and keep `miner_enabled=false`/omit `--miner`;
   - do not start with a missing keystore and an empty password, because the
     node creates an ephemeral wallet that cannot sign as the configured
     validator;
   - notify the network operator group; validator-set membership is static
     config and must be changed consistently across nodes if the validator is
     being replaced;
   - coordinate removal of the old address from `[chain].validators` and
     `[chain].validator_public_keys`, then add the new validator key and
     public key in a coordinated config rollout.

4. Restore the keystore/password from an independent secret backup if one
   exists, with mode `0600` in a `0700` directory. Verify address/public key:

   ```bash
   oenexa-node wallet show
   ```

5. Restart as a non-mining node first. Confirm peer mesh, sync, and RPC before
   enabling block production.

## 8. RB-007: compromised validator key

This is SEV-1. Goal: stop signing first, preserve evidence second, rotate third.

1. Stop the validator immediately:

   ```bash
   sudo systemctl stop oenexa-node
   ```

   If remote stop is unavailable, cut network access to P2P and RPC, then stop
   the process. Do not delete logs, keystore, or `validator_hwm.json`.

2. Preserve evidence: logs, process list, environment (redacted when sharing),
   file hashes, `validator_hwm.json`, and both DB directories. Record all
   recent heights where the validator was proposer.

3. Determine whether equivocation evidence exists. The engine records signed
   conflicting votes/proposals as deterministic evidence and applies a 10%
   balance slash plus voting-power slash when included in a block. Local
   `LocalSigner` prevents same-height conflicting votes/proposals and stale
   heights, but it cannot stop a malicious signer at a new height; restoring a
   stale HWM can reintroduce equivocation.

4. Do not restart with the compromised key. If a legitimate replacement key
   exists, coordinate a network-wide config change to replace the address and
   ML-DSA-65 public key in `[chain].validators` and
   `[chain].validator_public_keys`. This code has no on-chain validator-set
   rotation command.

5. Rotate the keystore password and all related secrets. If the same password
   or host was used for other nodes, treat those nodes as exposed.

6. Audit release/upg rade access: the validator key also signs upgrade proposals,
   and libp2p identity is derived from its private key seed. A compromised key
   can therefore impersonate both consensus and peer identity.

7. Bring the replacement node up as a follower with same datadir only if the DB
   is trusted; otherwise restore a known-good DB backup. Keep mining disabled
   until config, height, and state root match the network.

8. Publish an incident summary with affected heights, evidence hashes, and
   rotation completion. Retain logs per organizational policy; the node repo
   does not define an external audit log export.

## 9. RB-008: RPC abuse

Symptoms: HTTP 429 responses, slow handlers, connection saturation, unusual
`onxc_call`/Rosetta traffic, or public RPC reachable despite policy.

1. Confirm the source and path:

   ```bash
   ss -lntp | grep ':8545'
   curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8545/api/status
   journalctl -u oenexa-node --since '-30m' | grep -E 'rate limit|unauthorized|rpc'
   ```

2. Note the current limits: 100 requests/second and burst 250 per `RemoteAddr`
   host, 4 MiB body, 100-entry batches, 30-second read/write timeouts, 64 KiB
   max headers. Probes bypass limits. `X-Forwarded-For` is not used.

3. Immediately restrict exposure at the gateway/firewall. For the shipped
   Compose topology, Caddy is the public edge and the node RPC should be bound
   to loopback; `configs/mainnet.toml` instead binds `0.0.0.0:8545` with CORS
   `["*"]` and no `auth_token`, so verify the effective deployed config.

4. Set a token if not already configured and restart during a controlled window:

   ```toml
   [rpc]
   enabled = true
   listen_addr = "127.0.0.1:8545"
   auth_token = "<long-random-token>"
   cors_origins = ["https://rpc.example.com"]
   ```

   This is static Bearer authentication with constant-time comparison, not JWT.

5. If abuse is hitting expensive methods, ask the gateway to rate-limit
   `POST /` and Rosetta construction routes by path/API key. The node has no
   per-method cost accounting.

6. Do not expose the metrics server as a mitigation. It is a separate HTTP
   server with no auth/rate wrapper; keep `0.0.0.0:9090` behind a private
   network or bind it to loopback with `--metrics-addr 127.0.0.1:9090`.

7. Keep consensus and P2P running if they are healthy; RPC abuse is an edge
   incident unless resource exhaustion threatens the whole process.

## Coverage checklist

| Required procedure | Section |
|:--|:--|
| Shared conventions and severity | §1 |
| RB-001-style service degradation | §2 |
| Stalled chain | §3 |
| No peers | §4 |
| Bad upgrade | §5 |
| Corrupted LevelDB | §6 |
| Lost keystore | §7 |
| Compromised validator key | §8 |
| RPC abuse | §9 |
| Explicit DB backup exclusions | §1, §6, §7 |
