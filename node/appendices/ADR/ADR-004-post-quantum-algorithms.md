# ADR-004: Post-Quantum Algorithm Suite

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. The node uses ML-DSA-65 signatures, ML-KEM-768 note
encryption, SHA3-256 hashing, AES-256-GCM keystore encryption, and Argon2id key
derivation. Gaps remain in production shielded proof verification, operator key
custody, and any claim of formal cryptographic approval beyond code evidence.

## Context

The node's threat model assumes long-lived transaction and consensus signatures
should resist quantum adversaries. The code must sign transactions, blocks,
votes, and upgrade proposals; derive addresses and peer identity; encrypt
validator keys at rest; and support shielded note encryption. These operations
must be deterministic where consensus depends on them.

Current code uses:

- `github.com/cloudflare/circl/sign/mldsa/mldsa65` in
  `internal/crypto/signing.go` for `Sign` and `Verify`;
- SHA3-256 via `golang.org/x/crypto/sha3` in `internal/crypto/hash.go`;
- ML-KEM-768 in `internal/shielded/note.go` for note encapsulation/decapsulation;
- AES-256-GCM plus Argon2id (64 MiB, time 3, threads 4) in
  `internal/keystore/keystore.go`;
- Ed25519 only for the libp2p transport identity seed in
  `internal/p2p/node.go`, derived from the validator key seed;
- ML-DSA-65 for detached release signatures in
  `internal/upgrade/downloader.go` when trusted keys are configured.

The keystore file explicitly states that no RSA, ECDSA, or secp256k1 is used in
that path. An indirect `secp256k1` dependency appears in `go.mod` transitively;
it is not the node signing scheme.

## Decision

Adopt a post-quantum-oriented algorithm suite:

- ML-DSA-65 for transaction, consensus, proposal, and release signatures;
- ML-KEM-768 for shielded note encryption;
- SHA3-256 for hashes, addresses, Merkle commitments, and checksums;
- AES-256-GCM for keystore private-key encryption;
- Argon2id as the password-based key derivation function;
- deterministic key derivation and address rules implemented in Go.

This decision is implemented across `internal/crypto`, `internal/keystore`,
`internal/shielded`, `internal/consensus`, and `internal/upgrade`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| ECDSA / secp256k1 transaction signatures | No signing path uses it; keystore explicitly rejects classical signature schemes. | `Not implemented / no code evidence` in node signing |
| RSA signatures | No RSA key generation/signing/verification path in node code. | `Not implemented / no code evidence` |
| Classical AES/KDF only | Symmetric AES is retained, but asymmetric signatures use ML-DSA-65 and note encryption uses ML-KEM-768. | Rejected by current code |
| Hardware/KMS-held keys | `OpenPersistentKMSSigner` + HTTP remote KMS client wired when `[kms] enabled = true` (`init_consensus.go:15-35`); requires operator KMS endpoint. | `Implemented (Optional Activation)` |
| ZK shielded verifier | `internal/zk` BN254 Groth16 circuits (`ShieldCircuit`, `UnshieldCircuit`, `ShieldedTransferCircuit`), `mpcsetup` (`zk audit`, `zk mpc`), and ML-DSA-65 `ceremony_manifest.json` gate (`init_zk.go`); defaults remain `[zk] enabled = false` until external circuit audit & public MPC ceremony complete. | `Implemented (Fail-Closed Default)` |

## Consequences

Positive:

- Consensus, transaction, and release signatures share one post-quantum scheme.
- Addresses and hashes use SHA3-256 consistently.
- Validator private keys are encrypted at rest with a memory-hard KDF.
- Shielded note encryption uses ML-KEM-768 rather than classical KEMs.

Negative / accepted constraints:

- ML-DSA-65 signatures and public keys are larger than classical equivalents,
  affecting transaction sizes, block payloads, and storage.
- Key custody remains host/password dependent; there is no production HSM or
  secret-manager integration.
- Shielded value movement defaults to disabled (`[zk] enabled = false`) until an independent third-party circuit audit and verifiable public MPC ceremony produce a signed `ceremony_manifest.json`; without valid `[zk]` verification keys, shielded transactions fail closed (`ErrShieldedPoolDisabled`).
- Code references FIPS numbers in CLI/help text; this appendix does not claim a
  formal certification process.

## Security implications

- **Implemented**: ML-DSA-65 signature verification, SHA3-256 hashing,
  Argon2id+AES-GCM keystore, constant-time checksum comparisons in the upgrade
  path, fail-closed shielded transitions when no verifier exists.
- **Partial**: libp2p uses Ed25519 for transport identity derived from the
  validator seed; this is a transport-layer identity choice and is not the
  consensus signature scheme. Release signatures are only required when trusted
  keys are configured.
- **Residual**: stolen keystore plus password yields validator and peer
  identity; weak passwords remain offline-guessable; a future no-op verifier
  wiring could bypass shielded proof checks.
- Invariants that must remain true: consensus signatures must verify against
  config public keys; addresses must be derived from ML-DSA-65 public keys;
  shielded pools must not accept value-changing transactions without a trusted
  verifier; keystore private keys must never appear in DB backups.

## Operational implications

- Use strong, unique passwords; prefer `ONXC_PASSWORD` over `--password`.
- Back up keystore/recovery phrase separately from LevelDB backups.
- Verify `oenexa-node wallet show` after restoring a keystore.
- Configure `[kms] enabled = true` with TLS-authenticated KMS endpoints where hardware/remote signing is required, or keep local `keystore.json` protected by `0o600` permissions and `ONXC_PASSWORD`.
- Do not enable shielded operations until an audited verifier is explicitly
  wired and reviewed.
- Monitor release signature verification if `trusted_release_pubkeys` is
  configured; checksum-only mode is a weaker trust posture.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/crypto ./internal/keystore ./internal/shielded
go test -mod=readonly -count=1 ./internal/state -run Shielded
go test -mod=readonly -run='^$' -fuzz=FuzzVerify -fuzztime=5s ./internal/crypto
go test -mod=readonly -count=1 ./test
```

Expected outputs: crypto/keystore/shielded tests pass; shielded-state tests show
`ErrShieldedPoolDisabled` behavior when no verifier is set and successful paths
only with test verifiers; fuzz run ends with `PASS`; lifecycle scenario passes
with test-only verifier installation. CI runs the full race suite and static
security scanners.

## Source anchors

- `go.mod` (`go 1.27.5`, `cloudflare/circl v1.6.5`, `golang.org/x/crypto v0.61.0`, `consensys/gnark v0.16.5`)
- `internal/crypto/signing.go` (`Sign`, `Verify`, `mldsa65.Scheme`)
- `internal/crypto/hash.go` (`Hash256`, `HashMany`, `HexToHash`)
- `internal/keystore/keystore.go` (Argon2id params, AES-256-GCM, file format)
- `internal/shielded/note.go` (`mlkem768.Scheme`, `Encrypt`, `Decrypt`)
- `internal/state/transition.go` (`ErrShieldedPoolDisabled`, shielded applies)
- `internal/state/statedb.go` (`SetShieldedVerifier`)
- `internal/consensus/signer.go` (ML-DSA-65 vote/block signing)
- `internal/upgrade/downloader.go` (`SignReleaseFile`, `VerifyReleaseSignature`)
- `internal/p2p/node.go` (`NewNode` transport identity derivation)

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-003](./ADR-003-bft-pos-quorum.md) for consensus signatures;
  [ADR-007](./ADR-007-upgrade-timelock-and-checksum.md) for release signatures;
  [`THREAT_MODEL.md` §4.6](../THREAT_MODEL.md#46-shielded-verifier-and-snark-circuit-risks) for
  the shielded verifier attack tree.

## Coverage checklist

| Required ADR section | Section |
|:--|:--|
| Status | Status |
| Context | Context |
| Decision | Decision |
| Alternatives | Alternatives |
| Consequences | Consequences |
| Security implications | Security implications |
| Operational implications | Operational implications |
| Verification | Verification |
| Source anchors | Source anchors |
| Supersedes/Related | Supersedes/Related |
