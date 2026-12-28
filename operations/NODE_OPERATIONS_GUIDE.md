# Node Operations Guide

This guide covers practical operation of `oenexa-node`: building, configuring,
starting, backing up, restarting, and deploying a node. API details are in
[`../api/README.md`](../api/README.md); upgrade behavior is in
[`UPGRADES.md`](./UPGRADES.md); probes and metrics are in
[`OBSERVABILITY.md`](./OBSERVABILITY.md).

## 1. Build artifacts

The standard build is:

```bash
make all
```

It runs tests and produces:

- `bin/oenexa-node`
- `bin/oenexa-cli`
- `bin/healthcheck`

The Makefile sets `GOWORK=off` and `-mod=readonly` and injects the version into
`internal/upgrade.version`. Cross-build targets are `build-linux`,
`build-darwin`, `build-windows`, `build-all`; `make release` verifies and builds
all targets.

Locally, from the node repository root:

```bash
GOWORK=off GOTOOLCHAIN=local go build ./...
GOWORK=off GOTOOLCHAIN=local go test -count=1 ./...
```

`../go.work` omits `oenexa-node`, so `GOWORK=off` is required in the local
monorepo. The Docker builder is pinned to `golang:1.27.5-alpine3.24`, and the
runtime image is `scratch` running as UID/GID `65532` with `/data` as a volume.

## 2. CLI precedence and startup

### Root flags

`oenexa-node` accepts these persistent flags:

| Flag | Purpose |
|:--|:--|
| `--config` | TOML config file path |
| `--datadir` | Override `node.data_dir` |
| `--keystore` | Override `node.keystore_file` |
| `--password` | Keystore password; prefer `ONXC_PASSWORD` |
| `--rpc` | RPC URL for `query` and `tx` commands |
| `--rpc-token` | Bearer token; or `ONXC_RPC_TOKEN` |

### `start` flags

| Flag | Default | Purpose |
|:--|:--|:--|
| `--miner` | `false` | Enable validator block production |
| `--rpc-listen` | config value | Override RPC listen address |
| `--p2p-listen` | config value | Override P2P TCP listen address |
| `--metrics` | `false` | Enable the Prometheus server |
| `--metrics-addr` | `0.0.0.0:9090` | Override metrics listen address |
| `--testnet` | `false` | Use testnet defaults |

`--testnet` is honored only when `--config` is omitted. An explicit
`--config` always wins.

Example production start:

```bash
export ONXC_PASSWORD='<strong-password>'
oenexa-node --config /etc/oenexa/config.toml \
  --datadir /var/lib/oenexa start --metrics --metrics-addr 127.0.0.1:9090
```

`SIGINT` and `SIGTERM` trigger graceful shutdown: RPC closes first, P2P closes
next, tracked goroutines get up to five seconds to stop, then the VM and both
LevelDBs close.

## 3. Built-in config defaults

| Section | Default |
|:--|:--|
| `node` | `~/.onxc`, `keystore.json`, miner disabled, log level `info` |
| `p2p` | `0.0.0.0:8765`, max 25 peers |
| `rpc` | enabled on `127.0.0.1:8545`, localhost-only CORS origins |
| `storage` | `blocks` and `state` directories under the data dir |
| `metrics` | disabled, listen `0.0.0.0:9090` |
| `upgrade` | polling enabled hourly, `auto_apply=false` |

Network profiles shipped in `configs/`:

| File | Notes |
|:--|:--|
| `configs/mainnet.toml` | Hardened loopback defaults (`127.0.0.1:8545`, `127.0.0.1:9090`), `cors_origins = []`, `bootstrap_peers = []`, `[zk] enabled = false`, `require_audit_manifest = true`, hourly upgrade check |
| `configs/testnet.toml` | RPC `18545`, P2P `18765`, metrics `19090`, metrics enabled |
| `configs/local-dev.toml` | `release_url = ""` disables upgrade polling |
| `configs/docker-devnet.toml` | `release_url = ""` disables upgrade polling |

Operational pre-flight validation:

```bash
oenexa-node config validate --config configs/mainnet.toml
```

- `configs/mainnet.toml` ships with `bootstrap_peers = []` rather than bare
  `host:port` placeholders; `config validate` and `start` reject any bootstrap
  entry that is not a valid libp2p multiaddr containing `/p2p/<PeerID>`.
- `configs/mainnet.toml` defaults RPC and metrics to loopback (`127.0.0.1`) and
  `cors_origins = []`. Terminate TLS at Caddy (`oenexa-infra/caddy/Caddyfile`
  direct proxy for `rpc/node/chain.oenexa.com`) and configure `[rpc] auth_token`
  / `admin_token` before exposing RPC to external clients.
- `[zk] enabled = false` and `require_audit_manifest = true` remain fail-closed
  until external R1CS circuit audit and public MPC ceremony complete.

## 4. Keystore handling

The keystore is encrypted with Argon2id (64 MiB, `t=3`, `p=4`) and AES-256-GCM.
It is written atomically with mode `0600` in a `0700` directory.

Behavior:

- Missing keystore + empty password → ephemeral, unsaved wallet. Suitable for
  ephemeral test nodes only; funds are unrecoverable.
- Missing keystore + password → node creates and saves a keystore.
- Existing keystore → password is required.

Create a keystore explicitly:

```bash
export ONXC_PASSWORD='<strong-password>'
oenexa-node wallet new
oenexa-node wallet show
```

For a recoverable backup phrase, prefer:

```bash
oenexa-cli keygen --keystore validator.json --backup
```

Back up the keystore file **and** password/recovery phrase separately. The
database backup command does not include them.

## 5. Database backup, restore, verify, reindex

Run offline maintenance while the node is stopped.

```bash
oenexa-node db backup --out /backup/oenexa-2026-11-30
oenexa-node db verify
oenexa-node db restore --from /backup/oenexa-2026-11-30
oenexa-node db reindex
```

What is included:

- `blocks.backup`
- `state.backup`

What is **not** included:

- `keystore.json`
- config files
- `validator_hwm.json` (validator signing high-water mark)

Backups use a streaming LevelDB snapshot, SHA3-256 checksum trailer, `fsync`,
and atomic rename. Restore pre-verifies checksums before a staged swap, pruned
nodes restart cleanly (`internal/node/dr_and_pruned_restart_test.go`), and
`EnsureHWMFloor` enforces a monotonic signing floor in `validator_hwm.json` to
prevent validator double-signing after restoration.

## 6. Local development and testnets

Convenience wrappers:

- `run-local.sh` / `run-local.ps1`
- `scripts/run-local.sh` / `scripts/run-local.ps1`
- `oenexa-run.sh` / `oenexa-run.ps1`

These generate a local devnet under `data/local-devnet`, use the password
`devpassword`, and generate `docker-devnet.toml`. They are for development only.

`scripts/test-local.ps1` checks `/healthz`, `/api/status`, `/metrics`, CLI
`info`, and block progression.

Compose assets:

| File | Purpose |
|:--|:--|
| `docker-compose.yml` | Simple node; P2P public, RPC loopback, metrics public |
| `docker-compose.prod.yml` | RPC and metrics on loopback, Caddy frontend, external `oenexa-net` |
| `docker-compose.testnet.yml` | Multi-node testnet; hardcoded `testnet-password` |

Kubernetes testnet setup lives in `scripts/setup-k8s-testnet.sh` and
`deploy/k8s/testnet.yaml`. It generates deterministic validator keys with a
test-only password; do not reuse those keys in production.

systemd unit: `configs/oenexa-node.service` runs
`/usr/local/bin/oenexa-node start --config /etc/oenexa/config.toml --datadir /var/lib/oenexa`
and reads optional environment overrides from `/etc/oenexa/environment`.

Scaleway assets: `scaleway-cloud-init.yaml`, `scaleway-deploy.sh`, and
`docs/SCALEWAY_DEPLOYMENT_GUIDE.md` in the node repo. They expose SSH, P2P,
HTTP, and HTTPS, keep RPC and metrics on loopback, and provide `oenexa-ctl`
commands for status, logs, restart/start/stop, keystore backup, RPC calls, and
height checks.

## 7. Restart checklist

1. Confirm graceful shutdown completed (process exited, no LevelDB lock errors).
2. Back up `blocks` and `state` if the restart follows an upgrade or recovery.
3. Keep the same `--datadir`, keystore, and config unless intentionally migrating.
4. Set `ONXC_PASSWORD` in the service environment; avoid putting the password
   on the command line.
5. Start the node and watch for peer connection, sync progress, and block
   production (if validator mode).
6. Verify `/livez`, then wait for `/readyz` to return `ready`.
7. Confirm RPC with `onxc_blockHeight` and `/api/status` with `online:true`.
8. Check `onxc_*` metrics if metrics are enabled.

> [!NOTE]
> `/api/status` reports `online:true` whenever the endpoint responds; it does **not** prove the node is synced. Always combine `/readyz`, `chain_height` progression, and `peer_count` for readiness.

## Next Steps

- **Prometheus metrics & alerts:** [`OBSERVABILITY.md`](./OBSERVABILITY.md)
- **Upgrade verification & rollback:** [`UPGRADES.md`](./UPGRADES.md) · [`../runbooks/RB-001-service-degradation.md`](../runbooks/RB-001-service-degradation.md)
