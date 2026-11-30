# Node Upgrade Operations

`oenexa-node` has two related upgrade mechanisms:

1. **Release polling and download** — discovers a newer published binary,
   verifies it, swaps it into place, and optionally re-execs.
2. **On-chain upgrade scheduler** — coordinates a version/height activation
   across validators with quorum, vetoes, and a timelock.

This document reflects the hardened behavior after the Go 1.26.2 dependency
refresh. See [`NODE_OPERATIONS_GUIDE.md`](./NODE_OPERATIONS_GUIDE.md) for general
startup guidance.

## 1. Configuration

`[upgrade]` fields:

| Field | Meaning |
|:--|:--|
| `release_url` | GitHub Releases API URL to poll. **Empty string disables polling.** |
| `check_interval` | Poll interval; built-in default is one hour |
| `auto_apply` | When `false`, the node reports that a manual upgrade is required |
| `trusted_release_pubkeys` | Trusted ML-DSA-65 public keys for detached release signatures |
| `min_activation_delay` | Minimum number of blocks between scheduled activation and apply; `0` disables the timelock |

Example:

```toml
[upgrade]
release_url = "https://api.github.com/repos/oenexa/oenexa-node/releases/latest"
check_interval = "1h"
auto_apply = false
trusted_release_pubkeys = []
min_activation_delay = 86400
```

`min_activation_delay = 86400` is approximately 48 hours at the target 2-second
block time. It applies to scheduled on-chain activations; it is not a delay on
manual binary replacement.

Local/devnet configs set `release_url = ""` to disable release polling.

## 2. Release discovery and verification

Release polling:

- runs immediately at startup, then every `check_interval`;
- only considers releases newer than the running binary version;
- skips download when `auto_apply=false`, while still logging that a manual
  upgrade is available;
- treats an empty `release_url` as "disabled" and does not poll.

Asset naming:

- binary: `node-<goos>-<arch>`
- checksum: `<binary-asset>.sha3sum`

Verification and application:

- checksums are normalized and compared as SHA3-256;
- a missing or unreadable checksum asset fails closed;
- downloads have a 10-minute timeout and a 256 MiB size cap;
- the downloaded binary is hashed again after writing to a temp file;
- a detached ML-DSA-65 signature is verified when
  `trusted_release_pubkeys` contains the signer key;
- the manager retries after transient download failures instead of permanently
  disabling itself;
- the applier atomically swaps `<executable>` and `<executable>.old`, then
  re-execs where supported.

> **Security follow-up:** no trusted release public key is configured by
> default. Until `trusted_release_pubkeys` is populated with an operator-controlled
> release key, verification relies on the published SHA3-256 asset.

## 3. On-chain scheduler

The scheduler coordinates validator activation at a specific version and block
height.

Rules enforced by the current implementation:

- proposals may only be submitted by validators;
- activation requires greater than two-thirds quorum;
- votes are keyed by **both version and activation height**;
- conflicting votes for the same validator/version context are rejected;
- vetoes are honored;
- activation is blocked until `minActivationDelay` blocks have elapsed;
- the upgrade manager applies only a published release whose version matches
  the scheduled proposal;
- an activation callback notifies the node when a scheduled upgrade is ready.

## 4. Recommended production procedure

1. **Before the release**
   - Confirm `release_url` points to the intended release source.
   - Populate `trusted_release_pubkeys` with the release signing key.
   - Choose `min_activation_delay` with enough time for operator review.
   - Verify all validators use the same config timing and clock source.

2. **When a new release is detected**
   - Read the release notes and CHANGELOG.
   - Confirm the release asset name matches `node-<goos>-<arch>`.
   - Confirm the `.sha3sum` asset is present.
   - If `auto_apply=false`, schedule a manual rollout.

3. **Validator rollout**
   - Stop one validator gracefully.
   - Preserve a copy of the current executable (`.old` is created by the
     applier when auto-apply is used).
   - Back up `blocks` and `state` when the release includes storage migrations.
   - Start the new binary with the same datadir, keystore, and config.
   - Wait for `/readyz` and peer mesh recovery before moving to the next
     validator.

4. **Scheduled activation**
   - Monitor proposal quorum and veto status.
   - Confirm the target height is far enough in the future to satisfy the
     timelock.
   - After activation, verify version via `onxc_chainInfo.version`,
     `web3_clientVersion`, and `/api/status`.

5. **Rollback**
   - Stop the affected node.
   - Restore `<executable>.old` if auto-apply was used.
   - Restore the previous database backup if a migration caused incompatibility.
   - Restart and verify sync before returning to validator mode if the rollback
     crosses a consensus boundary.

## 5. Operational warnings

- Do not change `release_url` to an untrusted mirror without also controlling
  the signing key.
- `auto_apply=true` is convenient for testnets but risky for production
  validators because it re-execs after download.
- `min_activation_delay = 0` removes the scheduler timelock; use only in
  controlled environments.
- A version match is required between the on-chain proposal and the published
  release. A valid binary for a different scheduled version will not be
  applied.
