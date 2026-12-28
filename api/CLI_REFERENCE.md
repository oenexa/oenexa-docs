# CLI Reference

This document describes the executable commands shipped by `oenexa-node`:

- `oenexa-node` — node lifecycle, `config validate`, wallet, database, transaction, query, `zk`, `release`, and version commands.
- `oenexa-cli` — lightweight wallet and RPC utility.
- `healthcheck` — container-oriented RPC liveness probe.
- `loadtest` — transactional load generator.

`cmd/multisig` is a TinyGo WASM export module, not an operator CLI.

## Common environment variables

| Variable | Used by | Meaning |
|:--|:--|:--|
| `ONXC_PASSWORD` | `oenexa-node`, `oenexa-cli`, `loadtest` | Keystore password; prefer this over `--password` |
| `ONXC_RPC_TOKEN` | `oenexa-node`, `oenexa-cli` | Bearer token sent to the RPC server |
| `OENEXA_RPC_URL` | `healthcheck` | RPC URL override |
| `RPC_URL` | `healthcheck` | Second RPC URL override, used if `OENEXA_RPC_URL` is unset |

Amounts differ by command:

- `oenexa-node tx send`, `wallet shield`, and `wallet unshield` take **nano-ONXC** integers.
- `oenexa-cli transfer` takes a decimal **ONXC** string and converts it exactly to nano-ONXC (up to 9 decimals).

## `oenexa-node`

### Root flags

| Flag | Default | Meaning |
|:--|:--|:--|
| `--config` | — | Path to TOML config file |
| `--datadir` | `~/.onxc` | Override data directory |
| `--keystore` | config value | Override keystore file path |
| `--password` | — | Keystore password; prefer `ONXC_PASSWORD` |
| `--rpc` | `http://127.0.0.1:8545` | RPC endpoint for `query`/`tx` commands |
| `--rpc-token` | — | RPC Bearer token; or `ONXC_RPC_TOKEN` |

### `oenexa-node start`

Starts the full node: P2P sync, validation/relay, optional block production,
JSON-RPC/Rosetta server, and optional Prometheus metrics.

| Flag | Default | Meaning |
|:--|:--|:--|
| `--miner` | `false` | Enable block production (validator mode) |
| `--rpc-listen` | config value / `127.0.0.1:8545` | JSON-RPC listen address |
| `--p2p-listen` | config value / `0.0.0.0:8765` | P2P TCP listen address |
| `--metrics` | `false` | Enable Prometheus metrics |
| `--metrics-addr` | `0.0.0.0:9090` | Metrics listen address |
| `--testnet` | `false` | Use testnet defaults |

Example:

```bash
export ONXC_PASSWORD='...'
oenexa-node --config configs/mainnet.toml start --rpc-listen 0.0.0.0:8545 --metrics
```

`SIGINT`/`SIGTERM` trigger graceful shutdown.

### `oenexa-node wallet`

| Command | Key flags | Purpose |
|:--|:--|:--|
| `new` | root `--datadir`, `--password` | Create a new ML-DSA-65 wallet and encrypted keystore; refuses to overwrite an existing keystore |
| `show` | root `--datadir` | Print address stored in the configured keystore |
| `shield` | `--amount` (nano-ONXC), `--zaddr`, `--nonce`, `--zk-dir`, `--zk-sha3`, `--rho`, `--rcm` | Deposit transparent ONXC into the shielded pool; attaches Groth16 `ONXZK1` proof when `--zk-dir` is supplied |
| `unshield` | `--amount`, `--to`, `--nullifier`, `--nonce`, `--zk-dir`, `--zk-sha3`, `--rho`, `--rcm`, `--leaf-index` | Withdraw shielded ONXC to a transparent address; auto-fetches Merkle witness via `onxc_getShieldedWitness` if omitted |
| `shielded-transfer` | `--amount`, `--recipient-owner`, `--nonce`, `--zk-dir`, `--zk-sha3`, `--rho`, `--rcm`, `--leaf-index` | Privately transfer a shielded note (`TxShieldedTransfer`) using a Groth16 ZK proof |
| `export-viewing-key` | root `--datadir`, `--password` | Print the deterministic viewing key for selective disclosure |
| `kem-pubkey` | root `--password` | Print the deterministic ML-KEM-768 receiving public key |

Examples:

```bash
export ONXC_PASSWORD='...'

oenexa-node wallet new
oenexa-node wallet show
oenexa-node wallet kem-pubkey
oenexa-node wallet shield --amount 1000000000
oenexa-node wallet unshield --amount 500000000 --to 0x...address...
```

There is no automatic recovery mechanism for a lost keystore/password. The
separate `oenexa-cli keygen --backup` flow can produce a recoverable phrase.

### `oenexa-node db`

Offline database maintenance. Run these while the node is stopped.

| Command | Flags | Purpose |
|:--|:--|:--|
| `backup` | `--out <dir>` | Write checksummed block/state backups |
| `restore` | `--from <dir>` | Verify checksums and restore |
| `verify` | — | Verify block hashes, linkage, and tip state root |
| `reindex` | — | Migrate schema and rebuild height/tx/receipt indexes |
| `prune` | `--retain` (default `10000`) | Prune historical blocks older than `--retain` blocks behind tip (preserves genesis) |

### `oenexa-node tx send`

```bash
oenexa-node tx send --to 0x...address... --amount 1000000000 [--nonce N]
```

- `--amount` is in nano-ONXC and must be greater than zero.
- `--nonce` is auto-fetched through RPC when omitted.
- Base fee is resolved from RPC before signing.
- The transaction is signed locally and submitted through `onxc_sendRawTransaction`.

### `oenexa-node query`

| Command | Flags | RPC method |
|:--|:--|:--|
| `balance` | `--address` or positional address | `onxc_getBalance` |
| `chain` | — | `onxc_chainInfo` |
| `block` | `--height` (required) | `onxc_blockByHeight` |
| `fee` | — | `onxc_feeEstimate` |
| `turnstile` | — | `onxc_getTurnstileStatus` |

### `oenexa-node zk`

Zero-knowledge Groth16 BN254 key management, R1CS audit diagnostics, and multi-party trusted setup (`internal/zk`):

| Command | Flags | Purpose |
|:--|:--|:--|
| `verify-keys` | `--dir`, `[--sha3]` | Load `shield.vk`, `unshield.vk`, `transfer.vk` with subgroup checks and print/verify bundle SHA-3-256 |
| `setup-dev` | `--out`, `[--include-rollup]` | Generate non-production development `.pk`/`.vk` keys |
| `audit` | `[--json]`, `[--out]` | Compile all 4 R1CS circuits (`shield`, `unshield`, `transfer`, `rollup_tx`), run soundness probes, and print dossier |
| `mpc init-phase1` | `--domain-n`, `--out` | Initialize empty Phase 1 Powers-of-Tau transcript (`N >= maxConstraints`) |
| `mpc contribute-phase1` | `--in`, `--out` | Mix CSPRNG entropy into a Phase 1 transcript |
| `mpc finalize-phase1` | `--domain-n`, `--beacon-hex`, `--contrib`, `--out`, `[--summary]` | Verify Phase 1 pairing chain, apply public beacon, and write `SrsCommons` |
| `mpc init-phase2` | `--circuit`, `--commons`, `--out` | Specialize Phase 2 transcript for `shield`, `unshield`, `transfer`, or `rollup_tx` |
| `mpc contribute-phase2` | `--in`, `--out` | Contribute delta/sigma entropy to a Phase 2 transcript |
| `mpc finalize-phase2` | `--circuit`, `--commons`, `--beacon-hex`, `--contrib`, `--out-dir`, `[--summary]` | Verify Phase 2 chain and emit `<circuit>.pk` + `<circuit>.vk` |
| `build-manifest` | `--chain-id`, `--network`, `--phase1`, `--phase2`, `--key-dir`, `--out` | Assemble `ceremony_manifest.json` (`ONX-ZK-CEREMONY-V1`) |
| `attest-audit` | `--manifest`, `--auditor`, `--report-sha3`, `--pubkey-hex`, `--privkey-file` | Attach ML-DSA-65 external audit signature (`OENEXA-ZK-AUDIT-V1:`) |
| `verify-ceremony` | `--dir`, `[--manifest]`, `[--sha3]`, `[--audit-pubkeys]`, `[--require-audit]`, `[--verify-rollup]` | Validate R1CS digests, MPC summaries, `.vk` hashes, and external audit attestations |

### `oenexa-node release`

Reproducible artifact checksum and detached ML-DSA-65 release signature tooling (`internal/upgrade`):

| Command | Flags | Purpose |
|:--|:--|:--|
| `checksum` | `--file`, `[--out]`, `[--write]` | Compute SHA-3-256 digest and optionally write `<file>.sha3sum` |
| `sign` | `--file`, `[--out]`, `[--write-sha3]` | Sign release binary using encrypted ML-DSA-65 maintainer keystore (`<file>.sig`) |
| `verify` | `--file`, `[--sha3]`, `[--sig]`, `[--pubkey]` | Verify SHA-3-256 digest and ML-DSA-65 signature (or `upgrade.trusted_release_pubkeys`) |
| `pubkey` | root `--datadir`, `--keystore` | Print the ML-DSA-65 maintainer public key hex |

### `oenexa-node config validate`

Parses and validates a TOML configuration file before startup (`internal/config/validate.go`):

```bash
oenexa-node config validate --config configs/mainnet.toml
```

- Rejects bare `host:port` bootstrap placeholders without verified `/p2p/<PeerID>` multiaddrs.
- Validates network ID, listen addresses, validator public key mappings, and fail-closed `[zk]` invariants.
- Automatically executed during `oenexa-node start` before opening databases or P2P listeners.

### `oenexa-node version`

Prints the binary version, chain ID, ticker, and cryptography/privacy summary.

## `oenexa-cli`

A small wallet utility for key management, balance checks, and transfers.

### Common flags

| Flag | Environment fallback | Meaning |
|:--|:--|:--|
| `--rpc <url>` | — | RPC endpoint; default `http://127.0.0.1:8545` |
| `--rpc-token <token>` | `ONXC_RPC_TOKEN` | Bearer auth token |
| `--password <pw>` | `ONXC_PASSWORD` | Keystore password |
| `--keystore <path>` | — | Keystore file |

### Commands

| Command | Purpose |
|:--|:--|
| `keygen [--keystore P --password PW] [--backup --passphrase P]` | Generate an ML-DSA-65 wallet. With `--keystore`, writes an encrypted keystore and **refuses to overwrite** an existing keystore file; `--backup` produces a checksummed recovery phrase. |
| `recover --phrase K [--passphrase P] [--keystore P --password PW]` | Recover a wallet from a backup phrase; requires a password when writing `--keystore` and **refuses to overwrite** an existing file. |
| `balance <address> [--rpc URL] [--rpc-token TOK]` | Query `onxc_getBalance` and format balances using exact integer `nano-ONXC` arithmetic (`whole` + 9-digit fractional remainder, zero `float64`). |
| `info [--rpc URL] [--rpc-token TOK]` | Query `onxc_chainInfo`. |
| `security [--rpc URL] [--rpc-token TOK]` | Query `onxc_getQuantumSecurityReport` for PQC & shielded-pool posture. |
| `witness <idx\|cmHex> [--rpc URL] [--rpc-token TOK]` | Query `onxc_getShieldedWitness` for note Merkle path (`0`..`31`). |
| `transfer --keystore P --to ADDR --amount ONXC [--rpc URL] [--rpc-token TOK]` | Fetch nonce and gas price, sign locally, and broadcast. |
| `transfer <privKeyHex> <to> <amount> [--rpc URL]` | Legacy raw-key form. Prints a warning because the key is visible in process listings. |

Example:

```bash
export ONXC_PASSWORD='...'
oenexa-cli keygen --keystore validator.json --backup
oenexa-cli balance 0x...address...
oenexa-cli transfer --keystore validator.json --to 0x...address... --amount 1.25
oenexa-cli info
```

> The old command `oenexa-cli wallet new` is not valid. Use `oenexa-cli keygen`
> or `oenexa-node wallet new`.

## `healthcheck`

A tiny HTTP client used by container health checks. It POSTs
`onxc_blockHeight` to the RPC endpoint with a 3-second timeout.

```bash
healthcheck [url]
```

URL resolution order:

1. first positional argument;
2. `OENEXA_RPC_URL`;
3. `RPC_URL`;
4. `http://127.0.0.1:8545`.

Exit code `0` means the node returned HTTP 200. Any other status or a network
error produces exit code `1`.

## `loadtest`

Sends signed transfer transactions from a funded keystore using multiple
workers and strictly increasing nonces.

```bash
export ONXC_PASSWORD='...'
loadtest -rpc http://127.0.0.1:8545 \
  -keystore funded.json \
  -duration 30s \
  -workers 10
```

| Flag | Default | Meaning |
|:--|:--|:--|
| `-rpc` | `http://127.0.0.1:8545` | RPC endpoint |
| `-keystore` | `keystore.json` | Funded keystore file |
| `-duration` | `10s` | Test duration |
| `-workers` | `10` | Concurrent workers |

`ONXC_PASSWORD` is required. The tool reports sent/failed transactions and
average latency.

> **Key Takeaways**
> - Always pass keystore passphrases via `ONXC_PASSWORD` rather than `--password`, and pass RPC tokens via `ONXC_RPC_TOKEN` rather than `--rpc-token`.
> - Use `oenexa-node zk audit|mpc` to validate R1CS constraints and ceremony transcripts, `oenexa-node release sign|verify` to authenticate binaries, and `db prune` / `db backup` during offline storage maintenance.

## Next Steps

- **JSON-RPC & Streaming Endpoints:** [`JSON_RPC_REFERENCE.md`](./JSON_RPC_REFERENCE.md)
- **Production Operations & Backups:** [`../operations/NODE_OPERATIONS_GUIDE.md`](../operations/NODE_OPERATIONS_GUIDE.md)
