import React, { useState } from 'react'
import { BookIcon, FlaskIcon } from './Icons'

export interface VisualArchitectureAtlasProps {
  onSelectDoc: (docPath: string) => void
  onNavigate?: (path: string) => void
}

interface StageStep {
  title: string
  detail: string
  io: string
}

interface PipelineNode {
  id: string
  step: string
  title: string
  shortSpec: string
  accent: 'cyan' | 'indigo' | 'emerald' | 'amber' | 'violet' | 'sky'
  packagePath: string
  plainEnglish: string
  steps: StageStep[]
  docPath: string
  docLabel: string
  labHref: string
  labLabel: string
  metrics: Array<{ label: string; value: string }>
}

const PIPELINE_NODES: PipelineNode[] = [
  {
    id: 'crypto',
    step: '01',
    title: 'Post-Quantum Crypto',
    shortSpec: 'SHA-3-256 • ML-DSA-65 • ML-KEM-768',
    accent: 'cyan',
    packagePath: 'internal/crypto + keystore',
    plainEnglish:
      'Every transaction, block header, and peer handshake is authenticated with NIST FIPS 203/204 lattice cryptography and FIPS 202 Keccak hashing so quantum computers cannot forge wallets.',
    steps: [
      {
        title: 'Generate Lattice Keys',
        detail: 'Expand a 32-byte seed into secret vectors (s1, s2) and public matrix identity (A, t).',
        io: '32B Seed → 4,032B PrivKey / 1,952B PubKey',
      },
      {
        title: 'Derive Canonical Address',
        detail: 'Hash the 1,952-byte ML-DSA-65 public key with SHA-3-256 into a 32-byte account ID.',
        io: 'PubKey → SHA-3-256 → onxc... (32 B)',
      },
      {
        title: 'Rejection-Sampled Signing',
        detail: 'Sign canonical SigningPayload() with random mask y; abort boundary samples so secrets never leak.',
        io: 'SigningPayload → 3,309B ML-DSA-65 Sig',
      },
      {
        title: 'Fast NTT Verify & Sealed Disk Lock',
        detail: 'Validators verify signatures in ~77 µs via NTT; wallets lock keys with Argon2id + AES-256-GCM.',
        io: '64 MiB Argon2id → keystore.json (0o600)',
      },
    ],
    docPath: '02-cryptography/02_post_quantum_signatures_mldsa65.md',
    docLabel: 'Read Ch. 4: ML-DSA-65',
    labHref: '/labs/blockchain',
    labLabel: 'Try Hash & Lattice Lab',
    metrics: [
      { label: 'Public Key', value: '1,952 B' },
      { label: 'Signature', value: '3,309 B' },
      { label: 'Address', value: '32 B (onxc...)' },
    ],
  },
  {
    id: 'mempool',
    step: '02',
    title: 'Mempool & EIP-1559',
    shortSpec: 'Max-Heap • BaseFee Burn • Nonce Check',
    accent: 'amber',
    packagePath: 'internal/mempool + core',
    plainEnglish:
      'Incoming transactions are verified for signature, nonce, and balance, prioritized in a fee max-heap, and priced around a 50% block utilization target.',
    steps: [
      {
        title: 'Admit & Authenticate',
        detail: 'Verify ChainID=1, valid ML-DSA-65 signature, exact Nonce, and sender balance >= Amount + MaxFee.',
        io: 'Signed Tx → Statically Validated',
      },
      {
        title: 'Queue & Spam Cap',
        detail: 'Order transactions by highest GasPrice (tie-break: earliest timestamp) under a 10k per-sender cap.',
        io: 'Priority Max-Heap (100k Global Cap)',
      },
      {
        title: 'Elasticity Price Check',
        detail: 'Compare previous block GasUsed vs 250M target gas and shift next BaseFee by up to ±12.5%.',
        io: '50% Full → Stable BaseFee (>= 1 nano)',
      },
      {
        title: 'Fee Split at Execution',
        detail: 'Burn GasUsed × BaseFee permanently from ONXC supply and pay GasUsed × PriorityTip to validator.',
        io: 'BaseFee Burned + Tip → Proposer',
      },
    ],
    docPath: '03-transactions-and-state/02_mempool_and_dynamic_fees.md',
    docLabel: 'Read Ch. 6: Mempool & Fees',
    labHref: '/labs/fees',
    labLabel: 'Try Fee & Heap Lab',
    metrics: [
      { label: 'Target Gas', value: '250M / 500M' },
      { label: 'Base Fee', value: '100% Burned' },
      { label: 'Simple Tx', value: '21 Gas' },
    ],
  },
  {
    id: 'consensus',
    step: '03',
    title: 'BFT Instant Finality',
    shortSpec: 'Propose → Prevote → Precommit → Commit',
    accent: 'emerald',
    packagePath: 'internal/consensus',
    plainEnglish:
      'Active validators rotate block proposal every 2 seconds and execute a 4-stage BFT loop; >2/3 quorum commits blocks permanently with zero reorgs.',
    steps: [
      {
        title: 'Step 1 · Propose (height % N)',
        detail: 'Elected round-robin proposer packs pending Mempool txs, executes state root, and gossips signed Block.',
        io: 'Mempool Txs → Signed Block Candidate',
      },
      {
        title: 'Step 2 · Prevote Validation',
        detail: 'All validators re-verify PrevHash, signatures, gas bounds, and StateRoot before broadcasting Prevote.',
        io: '>= floor(2N/3)+1 Prevotes Required',
      },
      {
        title: 'Step 3 · Precommit & Anti-Slash',
        detail: 'Persistent LocalSigner records (height, round) high-water mark to refuse double-signing two hashes.',
        io: 'Equivocation Proof → 10% Stake Slash',
      },
      {
        title: 'Step 4 · Finalize Commit',
        detail: 'Reaching >2/3 Precommits writes block permanently to LevelDB with 0% reorganization probability.',
        io: '~2.0s Instant Finality (1 Block)',
      },
    ],
    docPath: '04-consensus-and-validators/01_bft_consensus_and_finality.md',
    docLabel: 'Read Ch. 8: BFT Finality',
    labHref: '/labs/bft',
    labLabel: 'Try BFT Validator Lab',
    metrics: [
      { label: 'Block Time', value: '2 Seconds' },
      { label: 'Quorum Rule', value: '⌊2N/3⌋ + 1' },
      { label: 'Equivocation', value: '10% Slash' },
    ],
  },
  {
    id: 'execution',
    step: '04',
    title: 'Execution & Turnstile',
    shortSpec: 'OenexaVM WASM • Shielded Privacy Pool',
    accent: 'violet',
    packagePath: 'internal/vm + shielded',
    plainEnglish:
      'Smart contracts run inside a metered pure-Go wazero sandbox while dual-pool accounting enforces exact conservation between Transparent and Shielded ONXC.',
    steps: [
      {
        title: 'Snapshot World State',
        detail: 'Clone StateDB and Turnstile counters in memory before block execution so failed txs rollback atomically.',
        io: 'Committed State → Isolated Snapshot',
      },
      {
        title: 'WASM Gas Metering',
        detail: 'Invoke wazero bytecode with deterministic gas tracking across 8 env.onxc_* host ABI storage/transfer calls.',
        io: 'WASM + GasLimit → Deterministic Delta',
      },
      {
        title: 'Shielded & Nullifier Guard',
        detail: 'When enabled, TxShield/TxShieldedTransfer track note commitments and block double-spend nullifier replays.',
        io: 'Nullifier ∈ NullifierSet → Reject',
      },
      {
        title: 'Turnstile Supply Audit',
        detail: 'Verify Transparent + Shielded equals exact minted supply after fees and rewards before committing block.',
        io: 'Transparent + Shielded == TotalSupply',
      },
    ],
    docPath: '05-privacy-contracts-and-scaling/01_shielded_privacy_pool.md',
    docLabel: 'Read Ch. 10: Privacy & VM',
    labHref: '/labs/privacy',
    labLabel: 'Try Turnstile & VM Lab',
    metrics: [
      { label: 'Token Cap', value: '100M ONXC' },
      { label: 'Atomic Unit', value: '10⁹ nano-ONXC' },
      { label: 'VM Runtime', value: 'Deterministic WASM' },
    ],
  },
  {
    id: 'state',
    step: '05',
    title: '256-Bit SMT & Storage',
    shortSpec: 'Sparse Merkle Trie • Atomic LevelDB',
    accent: 'indigo',
    packagePath: 'internal/mpt + storage',
    plainEnglish:
      'Every account balance and contract root hashes deterministically into a 256-bit Sparse Merkle Trie and flushes via crash-safe LevelDB batches.',
    steps: [
      {
        title: 'Route by 256-Bit Key Path',
        detail: 'Each 32-byte address bit selects Left (0) or Right (1) across 256 tree levels, giving order-independent roots.',
        io: 'Address Bits → Deterministic Leaf Slot',
      },
      {
        title: 'Compress Sparse Empty Branches',
        detail: 'Collapse empty subtries with shared zeroHash sentinels so proofs remain compact (~1 KB / sibling hashes).',
        io: '256 Levels → Sparse Recomputed StateRoot',
      },
      {
        title: 'Batch Blocks & Receipts',
        detail: 'Flush block payload (b:), height lookup (h:), tx index (tx:), and receipts (rx:) to blocks LevelDB with sync.',
        io: 'BlocksDB Fsynced Atomic Batch',
      },
      {
        title: 'Flush State & Canonical Tip',
        detail: 'Persist dirty accounts (a:), trie nodes (t:), and commit tip pointer (tip) in crash-recoverable order.',
        io: 'StateDB Batch → Tip Updated',
      },
    ],
    docPath: '03-transactions-and-state/03_state_and_sparse_merkle_trie.md',
    docLabel: 'Read Ch. 7: State & SMT',
    labHref: '/labs/trie',
    labLabel: 'Try Merkle Trie Lab',
    metrics: [
      { label: 'Key Space', value: '256 Bits' },
      { label: 'Persistence', value: 'Atomic LevelDB' },
      { label: 'Proof Mode', value: 'Sibling Inclusion' },
    ],
  },
  {
    id: 'api',
    step: '06',
    title: 'RPC, Rosetta & Ops',
    shortSpec: 'JSON-RPC 2.0 • Rosetta 1.4.14 • Metrics',
    accent: 'sky',
    packagePath: 'internal/rpc + rosetta + metrics',
    plainEnglish:
      'Wallets, explorers, and exchanges query balances, inspect receipts, and execute air-gapped custody workflows over hardened HTTP APIs.',
    steps: [
      {
        title: 'Guard & Rate-Limit Requests',
        detail: 'Apply optional Bearer token verification, per-IP token buckets, request body limits, and CORS policies.',
        io: 'HTTP POST → Authenticated Dispatcher',
      },
      {
        title: 'Serve JSON-RPC & Dry Runs',
        detail: 'Handle native onxc_* and compatible eth_* calls, including read-only dry-run contract simulation (onxc_call).',
        io: 'onxc_call / chainInfo → JSON Result',
      },
      {
        title: 'Air-Gapped Rosetta Signing',
        detail: 'Build unsigned payloads online, sign offline on cold hardware, and broadcast signed bytes via /construction/submit.',
        io: 'Offline Sign → Online Broadcast',
      },
      {
        title: 'Health Probes & Prometheus',
        detail: 'Expose /healthz, /readyz, /livez, /api/status, and isolated :9090/metrics for Grafana alerting.',
        io: 'Probes + Metrics → SRE Dashboards',
      },
    ],
    docPath: 'api/README.md',
    docLabel: 'Open API Reference',
    labHref: '/labs/devlab',
    labLabel: 'Open Dev & AMM Lab',
    metrics: [
      { label: 'Protocols', value: 'onxc_* & eth_*' },
      { label: 'Exchange API', value: 'Rosetta 1.4.14' },
      { label: 'Telemetry', value: 'Prometheus /metrics' },
    ],
  },
]

export const VisualArchitectureAtlas: React.FC<VisualArchitectureAtlasProps> = ({
  onSelectDoc,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<string>('crypto')
  const activeNode = PIPELINE_NODES.find((n) => n.id === selectedId) ?? PIPELINE_NODES[0]

  return (
    <section className="ac-atlas" aria-label="Interactive Node Architecture Atlas">
      <div className="ac-atlas-head">
        <div>
          <span className="ac-atlas-kicker">INTERACTIVE SYSTEM &amp; STEP-BY-STEP MAP</span>
          <h2 className="ac-atlas-title">How ONX Chain &amp; oenexa-node Work End-to-End</h2>
        </div>
        <span className="ac-atlas-hint">Click any stage to trace all 4 internal execution steps, guarantees &amp; labs</span>
      </div>

      <div className="ac-atlas-flow" role="tablist" aria-label="Architecture Layers">
        {PIPELINE_NODES.map((node, idx) => {
          const isActive = node.id === activeNode.id
          return (
            <React.Fragment key={node.id}>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`ac-atlas-node accent-${node.accent} ${isActive ? 'active' : ''}`}
                onClick={() => setSelectedId(node.id)}
              >
                <div className="ac-atlas-node-top">
                  <span className="ac-atlas-step">{node.step}</span>
                  <span className="ac-atlas-pkg">{node.packagePath}</span>
                </div>
                <div className="ac-atlas-node-title">{node.title}</div>
                <div className="ac-atlas-node-spec">{node.shortSpec}</div>
              </button>
              {idx < PIPELINE_NODES.length - 1 && (
                <div className="ac-atlas-arrow" aria-hidden="true">
                  →
                </div>
              )}
            </React.Fragment>
          )
        })}
      </div>

      <div className={`ac-atlas-detail accent-${activeNode.accent}`} role="tabpanel">
        <div className="ac-atlas-detail-main">
          <div className="ac-atlas-detail-meta">
            <span className="ac-atlas-detail-badge">STAGE {activeNode.step} • STEP-BY-STEP FLOW</span>
            <code className="ac-atlas-detail-pkg">{activeNode.packagePath}</code>
          </div>
          <h3 className="ac-atlas-detail-title">{activeNode.title}</h3>
          <p className="ac-atlas-detail-desc">{activeNode.plainEnglish}</p>

          <div className="ac-atlas-steps" aria-label={`Steps inside ${activeNode.title}`}>
            {activeNode.steps.map((st, idx) => (
              <div key={st.title} className="ac-atlas-step-card">
                <div className="ac-atlas-step-head">
                  <span className="ac-atlas-step-num">STEP {idx + 1}</span>
                  <strong className="ac-atlas-step-title">{st.title}</strong>
                </div>
                <p className="ac-atlas-step-detail">{st.detail}</p>
                <code className="ac-atlas-step-io">{st.io}</code>
              </div>
            ))}
          </div>

          <div className="ac-atlas-actions">
            <button
              type="button"
              className="ac-btn primary"
              onClick={() => onSelectDoc(activeNode.docPath)}
            >
              <BookIcon size={16} />
              <span>{activeNode.docLabel}</span>
            </button>
            <a
              href={activeNode.labHref}
              className="ac-btn secondary"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault()
                  onNavigate(activeNode.labHref)
                }
              }}
            >
              <FlaskIcon size={16} />
              <span>{activeNode.labLabel}</span>
            </a>
          </div>
        </div>

        <div className="ac-atlas-metrics">
          {activeNode.metrics.map((m) => (
            <div key={m.label} className="ac-atlas-metric">
              <span className="ac-atlas-metric-k">{m.label}</span>
              <span className="ac-atlas-metric-v">{m.value}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
