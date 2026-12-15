# Lab 1: Running Your First OENEXA Node & Using the CLI

> **Lab Goal**
> Build `oenexa-node` and `oenexa-cli` from source, create a post-quantum encrypted wallet (`keystore.json`), launch a local devnet, and watch a live ONXC transfer confirm in 2 seconds!
>
> **Companion Visual:** Open [**Visual Lab (`visual-lab/index.html`)**](../visual-lab/index.html) alongside your terminal to compare live CLI output against visual diagrams!

---

## 1. Visual Map of Your Running Local Node

When you launch a local OENEXA node, three network services listen locally on your machine:

```mermaid
flowchart LR
    CLI["oenexa-cli / curl / Wallet App"] -->|"HTTP JSON-RPC 2.0\nPort 8545"| Node["oenexa-node"]
    Peers["Other Nodes"] <-->|"libp2p Mesh Gossip & Sync\nPort 8765"| Node
    Grafana["Prometheus Scraper"] -->|"GET /metrics\nPort 9090"| Node
    Node --> DB["LevelDB Folder (data/local-devnet)\nBlockStore + StateDB + keystore.json"]
```

---

## 2. Node Ports & Workspace Layout Reference

| Surface / Artifact | Default Location / Port | Purpose in Your Local Workflow |
|:---|:---|:---|
| **JSON-RPC & Rosetta HTTP** | `127.0.0.1:8545` | Receives `onxc_*` / `eth_*` queries, `tx send`, `/healthz`, `/api/status`, and Rosetta calls |
| **libp2p Mesh Transport** | `0.0.0.0:8765` | Peer discovery, GossipSub block/tx/vote propagation, and `64`-block catch-up sync |
| **Prometheus Metrics** | `0.0.0.0:9090` (optional `--metrics`) | Exposes node telemetry for Grafana dashboards when `--metrics` is enabled |
| **Block & State Storage** | `data/local-devnet/{blocks,state}` | Embedded LevelDB stores persisting canonical blocks (`ONXBLK02`), receipts, and SMT state |
| **Encrypted Keystore** | `<datadir>/keystore.json` (`0o600`) | Password-hardened (`Argon2id` + `AES-256-GCM`) wallet holding your `4,032 B` `ML-DSA-65` key |

---

## 3. Step 1 — Compile `oenexa-node` and `oenexa-cli`

Before starting a node, compile both Go binaries inside the sibling `oenexa-node` repository (`Go 1.27.5` and `Git` required):

1. **Build deterministic static executables:** Disable local build paths (`-trimpath`) so binaries are clean across Windows, Linux, and macOS.
2. **Verify compiled versions and cryptographic suites:** Check that `version` prints `Chain ID: 1`, `Ticker: ONXC`, and `ML-DSA-65 / ML-KEM-768 / SHA-3-256`.

### Windows PowerShell
```powershell
mkdir -Force bin | Out-Null
go build -trimpath -o bin/oenexa-node.exe ./cmd/node
go build -trimpath -o bin/oenexa-cli.exe ./cmd/oenexa-cli
./bin/oenexa-node.exe version
```

### Linux / macOS (Bash)
```bash
make build build-cli
./bin/oenexa-node version
```

---

## 4. Step 2 — Create Your Encrypted Post-Quantum Wallet

Always pass your passphrase via **`ONXC_PASSWORD`** rather than `--password ...` on the command line so secrets never persist inside shell command history:

### PowerShell
```powershell
$env:ONXC_PASSWORD = "MyStudentLabPassword123!"
./bin/oenexa-node.exe wallet new --datadir ./my-student-node
./bin/oenexa-node.exe wallet show --datadir ./my-student-node
```

### Bash
```bash
export ONXC_PASSWORD="MyStudentLabPassword123!"
./bin/oenexa-node wallet new --datadir ./my-student-node
./bin/oenexa-node wallet show --datadir ./my-student-node
```

### What Happens Internally in Step 2
1. **Entropy Generation:** Samples a cryptographically random 32-byte seed and expands a `4,032`-byte `ML-DSA-65` private key paired with a `1,952`-byte public key.
2. **Address Derivation:** Hashes `SHA-3-256(publicKey)` to create your deterministic `32`-byte (`64`-hex) ONXC address.
3. **Argon2id + AES-256-GCM Seal:** Stretches `ONXC_PASSWORD` across `64 MiB` of RAM (`3` passes, `4` threads) and encrypts the private key atomically into `./my-student-node/keystore.json` with strict `0o600` permissions.

---

## 5. Step 3 — Boot a Clean Local Development Node (Terminal #1)

Use the devnet launch script inside `oenexa-node/scripts/` so you boot cleanly with a funded local validator from Genesis Block `0`:

1. **Reset / Initialize Devnet State:** Running with `-Reset` (PowerShell) or `--reset` (Bash) clears old local devnet data, writes Genesis Block `0` (`10M` premine), and opens LevelDB stores cleanly.
2. **Start BFT Block Production:** Keep **Terminal #1** open — the active local validator proposes, prevotes, precommits, and commits finalized blocks every `2` seconds (`BlockInterval = 2s`).

### PowerShell
```powershell
.\scripts\run-local.ps1 -Reset
```

### Bash
```bash
./scripts/run-local.sh --reset
```

---

## 6. Step 4 — Query Live State, Sign & Confirm `10 ONXC` (Terminal #2)

Open a **second terminal** inside `oenexa-node` while Terminal #1 keeps mining blocks every 2 seconds. Notice the unit difference between commands: **`oenexa-node tx send` expects exact `nano-ONXC` integers** (`10 ONXC = 10,000,000,000 nano-ONXC`), whereas `oenexa-cli transfer` accepts human decimal `ONXC` strings!

1. **Inspect Live Chain & Supply Metrics:** Verify height increments every 2 seconds, `Turnstile` invariant stays `true`, and read current EIP-1559 fee tiers.
2. **Generate Receiver Wallet & Inspect Balance:** Create `bob.json`, copy Bob's printed address, and verify the devnet validator's funded balance.
3. **Broadcast Signed Transaction & Confirm in 1 Block:** Submit `10,000,000,000 nano-ONXC` at exact `Nonce = 0`, wait `2` seconds for finality, and verify Bob's balance equals `10.000000000 ONXC`.

```bash
# 1. Inspect live network info (Height, Ticker = ONXC, BaseFee, Peers)
./bin/oenexa-node query chain --rpc http://127.0.0.1:8545

# 2. Verify Turnstile conservation (Transparent + Shielded == TotalSupply)
./bin/oenexa-node query turnstile --rpc http://127.0.0.1:8545

# 3. Inspect dynamic EIP-1559 fee tiers (UltraLow, Standard, Fast)
./bin/oenexa-node query fee --rpc http://127.0.0.1:8545

# 4. Create a receiver wallet ("Bob") & copy the printed address
ONXC_PASSWORD=devpassword ./bin/oenexa-cli keygen --keystore bob.json

# 5. Print validator address & check its current ONXC balance
./bin/oenexa-node wallet show --datadir data/local-devnet
./bin/oenexa-node query balance --address <VALIDATOR_ADDRESS_HEX>

# 6. Send 10 ONXC (= 10,000,000,000 nano-ONXC!) at Nonce 0
ONXC_PASSWORD=devpassword ./bin/oenexa-node tx send \
  --datadir data/local-devnet \
  --to <BOBS_ADDRESS_HEX> \
  --amount 10000000000 \
  --nonce 0
```

Wait **2 seconds** for the next BFT commit, then confirm delivery:
```bash
./bin/oenexa-node query balance --address <BOBS_ADDRESS_HEX>
```
Bob now holds **`10.000000000 ONXC`** (`10,000,000,000 nano-ONXC`) with zero possibility of chain reorganization.

*(Quick note on password mismatch errors during local re-runs: if `data/local-devnet` already holds an old keystore created with a different passphrase, pass `-Reset` / `--reset` cleanly or set matching `ONXC_PASSWORD` before starting.)*

---

## 7. Step 5 — Run the End-to-End Test Suite

Execute the automated multi-component test suite (`test/real_scenario_test.go` + full Go unit/race suite) to watch simulated nodes sign blocks, validate Turnstile supply checks, and verify RPC responses end-to-end:

```bash
go test -v ./test -run TestRealScenario
go test -mod=readonly -count=1 ./...
# Or run multi-region partition chaos, soak, and benchmark suites:
make chaos
make bench-suite
```

> **Key Takeaways**
> - Never pass plaintext passphrases with `--password`; always export `ONXC_PASSWORD` so secrets stay out of process lists and shell history.
> - Default local endpoints expose JSON-RPC & Rosetta on `127.0.0.1:8545`, libp2p mesh on `0.0.0.0:8765`, and optional Prometheus metrics on `:9090`.

## Next Steps

- **Query blocks & build Rosetta custody flows:** Continue to [**Lab 2: JSON-RPC (`onxc_*`) & Rosetta API Guide**](./02_rpc_and_rosetta_api_guide.md).
- **Check all CLI commands & flags:** Read [`../api/CLI_REFERENCE.md`](../api/CLI_REFERENCE.md).
