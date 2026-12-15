# ADR-002: libp2p GossipSub Networking

Record type: retrospective ADR. This record describes the implemented design;
it does not assert a formal decision ceremony.

## Status

`Accepted with gaps`. The node uses libp2p and GossipSub in production code.
Open gaps include malformed shipped bootstrap entries, config fields that are
not passed into the P2P constructor, IPv4 `/24`-only diversity enforcement, and
no production ingress for upgrade proposals.

## Context

Blockchain nodes must propagate transactions, blocks, votes, and sync traffic
without a central message broker. The node also needs peer discovery, direct
historical block transfer, and basic defenses against spam and eclipse attacks.
The shipped deployment exposes TCP/8765 for peer traffic; RPC and metrics are
separate HTTP surfaces.

Current code constructs a libp2p host in `internal/p2p/node.go` (`NewNode`):
identity is an Ed25519 key derived deterministically from the validator private
key seed, the connection manager targets 50 peers with a hard ceiling of 200,
and a `banGater` rejects banned peers and limits public IPv4 `/24` peers to four.
`Start` joins five GossipSub topics and registers two stream protocols:

- topics: `/oenexa/tx/1.0.0`, `/oenexa/block/1.0.0`, `/oenexa/vote/1.0.0`,
  `/oenexa/syncreq/1.0.0`, `/oenexa/syncres/1.0.0`;
- streams: `/oenexa/sync/1.0.0`, `/oenexa/pex/1.0.0`.

Reputation starts at 100, bans at score 0 for 24 hours, and message/sync/PEX
rates are bounded in `internal/p2p/reputation.go`.

## Decision

Use libp2p with GossipSub as the node's P2P transport and pub/sub layer:

- deterministic libp2p identity derived from the validator key seed;
- libp2p default transports, security, and muxers;
- GossipSub for transaction, block, vote, and sync request/response topics;
- framed JSON direct streams for block sync and peer exchange;
- mDNS for local discovery and explicit bootstrap peers for WAN discovery;
- connection gating and peer reputation as first-line anti-Sybil/spam controls;
- eight parallel transaction verification workers fed by gossip messages.

This decision is implemented in `internal/p2p/node.go` and
`internal/p2p/reputation.go` and wired by `internal/node/node.go`.

## Alternatives

| Alternative | Why not adopted in current code | Implementation status |
|:--|:--|:--|
| Custom TCP protocol with hand-rolled framing | Would duplicate identity, NAT traversal, multiplexing, and peer discovery already supplied by libp2p. | `Not implemented / no code evidence` |
| HTTP long-polling or WebSocket mesh | Not present in code or deployment assets; would change the network trust model. | `Not implemented / no code evidence` |
| Central relay or message broker | Conflicts with sovereign full-node topology; no broker client exists. | `Not implemented / no code evidence` |
| libp2p floodsub instead of GossipSub | Current code explicitly calls `pubsub.NewGossipSub`; no floodsub path is wired. | Rejected by current code |
| Separate network identity for validator and peer | Current code derives peer identity from validator key seed. | Rejected by current code |

## Consequences

Positive:

- Mature identity, transport negotiation, and stream multiplexing are reused.
- Topic separation makes message handling and validation responsibilities clear.
- Direct sync stream avoids relying solely on gossip for historical blocks.
- Reputation, bans, and `/24` gating provide concrete, testable defenses.

Negative / accepted constraints:

- Bootstrap peers must be complete multiaddrs. Shipped `configs/mainnet.toml`
  uses `host:port` strings, so relying on them is an integration gap.
- `external_addr` and `max_peers` are config fields but are not passed into
  `p2p.NewNode`; runtime limits are the constructor's 50/200 and PEX stop at 20.
- `/24` diversity is not ASN or organization diversity.
- mDNS is unauthenticated local discovery; failure to start is only a warning.
- `Manager.AddProposal` exists but no production P2P/RPC message calls it, so
  upgrade governance traffic is not actually carried by this mesh yet.
- GossipSub scoring parameters are library defaults; no custom scoring config is
  present in code.

## Security implications

- **Implemented**: deterministic peer identity binding, libp2p default secure
  channel, banned-peer gating, public `/24` cap, per-peer message window
  (200 per 5s), sync/PEX cooldowns, 24-hour bans, and deterministic replay of
  blocks/votes before acceptance.
- **Partial**: reputation tracking is bounded to 10,000 peers with pruning;
  false-positive bans are possible; GossipSub scoring is not tuned in code.
- **Residual**: validator key theft also yields peer identity; peers spread
  across many ASNs can still concentrate connectivity; malformed bootstrap
  config can cause a fresh node to have no peer path.
- Invariants that must remain true: no block or vote is accepted without
  deterministic validation; banned peers cannot bypass gater hooks; P2P must not
  become an ingress for unsigned or unauthorized state changes.

## Operational implications

- Expose only the intended P2P port and monitor peer count and connect failures.
- Configure bootstrap peers as full `/ip4|/dns4/.../tcp/8765/p2p/<PeerID>`
  multiaddrs; verify the peer ID out of band.
- Do not expect `max_peers` in TOML to bound the host; monitor actual
  connections and the 200 hard ceiling.
- Review ban logs before assuming a network outage; a node that banned its
  seeds can appear isolated.
- Keep validator key custody strong because peer identity derives from it.

## Verification

```bash
go test -mod=readonly -count=1 ./internal/p2p
go test -mod=readonly -count=1 -run TestChaos_TwoNodeGossipPartitionAndRecovery ./internal/p2p
go test -mod=readonly -count=1 ./internal/p2p -run Integration
curl -fsS http://127.0.0.1:8545/api/status   # inspect peer_count
```

Expected outputs: package tests pass; partition/recovery regression passes;
integration tests show real libp2p hosts converging on gossip topics; status
reports a non-zero peer count after bootstrap. CI runs the full race suite and
`FuzzP2PPacketDecode` for five seconds.

## Source anchors

- `go.mod` (`libp2p v0.52.0`, `go-libp2p-pubsub v0.18.0`)
- `internal/p2p/node.go` (`TxTopic`..`PexStreamProtocol`, `banGater`,
  `NewNode`, `Start`, `handleSyncStream`, `handlePexStream`, `pexLoop`,
  `ProcessIncomingBlock`)
- `internal/p2p/reputation.go` (`BaseReputation`, `BanThreshold`, penalties,
  `AllowMessage`, `AllowSync`, `AllowPex`, `Penalize`)
- `internal/node/node.go` (P2P construction, bootstrap wiring, `syncResponder`)
- `internal/sync/syncer.go` (peer-height driven sync)
- `configs/mainnet.toml` (bootstrap peers, `external_addr`, `max_peers`, `enable_nat`, `enable_dht`)
- `.github/workflows/ci.yml` (race tests and P2P fuzz target)

## Supersedes/Related

- Supersedes: none.
- Related: [ADR-003](./ADR-003-bft-pos-quorum.md) for vote/block validation;
  [ADR-007](./ADR-007-upgrade-timelock-and-checksum.md) for the un-wired
  proposal ingress; [`THREAT_MODEL.md` §4.3](../THREAT_MODEL.md#43-p2p-eclipse)
  for the eclipse attack tree.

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
