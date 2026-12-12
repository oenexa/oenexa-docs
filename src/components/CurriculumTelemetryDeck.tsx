import React, { useMemo, useState } from 'react'
import type { DocsIndex, SectionSummary } from '../utils/docPaths'

export interface CurriculumTelemetryDeckProps {
  index: DocsIndex
  onSelectDoc: (path: string) => void
}

type ProtocolViewTab = 'supply' | 'gas' | 'crypto' | 'quorum'

const BFT_PRESETS = [4, 7, 10, 13, 19, 21]

interface EraDatum {
  id: string
  label: string
  blocks: string
  rewardPerBlock: string
  eraEmissionM: number
  cumulativeM: number
  note: string
}

const ERAS: EraDatum[] = [
  {
    id: 'genesis',
    label: 'Genesis (Blk 0)',
    blocks: 'Block 0',
    rewardPerBlock: '10M Premine',
    eraEmissionM: 10,
    cumulativeM: 10,
    note: '5M Treasury (50%) + 3M Liquidity (30%) + 2M Staking Bootstrap (20%)',
  },
  {
    id: 'era0',
    label: 'Era 0',
    blocks: '1 – 1,000,000',
    rewardPerBlock: '45 ONXC',
    eraEmissionM: 45,
    cumulativeM: 55,
    note: 'First ~23.15 days at 2s block interval; reaches 55% of hard cap.',
  },
  {
    id: 'era1',
    label: 'Era 1',
    blocks: '1M+1 – 2,000,000',
    rewardPerBlock: '22.5 ONXC',
    eraEmissionM: 22.5,
    cumulativeM: 77.5,
    note: 'First bit-shift halving (45 >> 1); reaches 77.5% of hard cap.',
  },
  {
    id: 'era2',
    label: 'Era 2',
    blocks: '2M+1 – 3,000,000',
    rewardPerBlock: '11.25 ONXC',
    eraEmissionM: 11.25,
    cumulativeM: 88.75,
    note: 'Second halving (45 >> 2); 88.75% circulating supply.',
  },
  {
    id: 'era3',
    label: 'Era 3',
    blocks: '3M+1 – 4,000,000',
    rewardPerBlock: '5.625 ONXC',
    eraEmissionM: 5.625,
    cumulativeM: 94.375,
    note: 'Third halving (45 >> 3); asymptotic tail begins.',
  },
  {
    id: 'era4',
    label: 'Era 4',
    blocks: '4M+1 – 5,000,000',
    rewardPerBlock: '2.8125 ONXC',
    eraEmissionM: 2.8125,
    cumulativeM: 97.1875,
    note: 'Over 97% of 100M ONXC hard cap issued.',
  },
  {
    id: 'era5',
    label: 'Era 5',
    blocks: '5M+1 – 6,000,000',
    rewardPerBlock: '1.40625 ONXC',
    eraEmissionM: 1.40625,
    cumulativeM: 98.59375,
    note: 'Halving continues every 1M blocks until Era 32 zeroes rewards forever.',
  },
]

const TX_GAS_SPECS = [
  { name: 'TxTransfer (0x01)', gas: 21, role: 'Standard ONXC coin transfer', color: '#38bdf8' },
  { name: 'TxShield (0x06)', gas: 50, role: 'Public pool -> Shielded note deposit', color: '#818cf8' },
  { name: 'TxUnshield (0x07)', gas: 100, role: 'Shielded note -> Public withdrawal', color: '#a78bfa' },
  { name: 'TxShieldedTransfer (0x08)', gas: 150, role: 'Private note -> Private note swap', color: '#10b981' },
  { name: 'TxCall (0x03)', gas: 500, role: 'OenexaVM smart contract execution', color: '#f59e0b' },
  { name: 'TxDeploy (0x02)', gas: 5000, role: 'WASM smart contract deployment', color: '#ec4899' },
]

const CRYPTO_FOOTPRINTS = [
  { label: 'SHA-3-256 Digest / Address', bytes: 32, tag: 'FIPS 202', detail: 'onxc... / 0x... 32-byte canonical address', color: '#38bdf8' },
  { label: 'SHA-3 Sponge Rate Block', bytes: 136, tag: 'Keccak-f[1600]', detail: 'Lanes 0..16 absorb 136B; 64B capacity hidden', color: '#0ea5e9' },
  { label: 'ML-DSA-65 Public Key', bytes: 1952, tag: 'FIPS 204', detail: 'Compressed (rho, t1) polynomial lattice vector', color: '#10b981' },
  { label: 'ML-DSA-65 Signature', bytes: 3309, tag: '~77 µs Verify', detail: 'Quantum-safe signature (c_tilde, z, hint)', color: '#818cf8' },
  { label: 'ML-DSA-65 Private Key', bytes: 4032, tag: 'Argon2id + GCM', detail: 'Encrypted on disk with 64 MiB Argon2id + AES-256-GCM', color: '#f59e0b' },
]

const DOMAIN_GROUPS: Array<{
  id: string
  label: string
  color: string
  sectionIds: string[]
}> = [
  {
    id: 'curriculum',
    label: 'Visual Curriculum (Ch. 0–7)',
    color: '#38bdf8',
    sectionIds: [
      'overview',
      'roadmap-foundations',
      'cryptography',
      'tx-state',
      'consensus',
      'privacy-contracts',
      'labs-mastery',
    ],
  },
  {
    id: 'node-core',
    label: 'Node Core Engineering',
    color: '#10b981',
    sectionIds: ['node-suite'],
  },
  {
    id: 'api-arch',
    label: 'API, CLI & Architecture',
    color: '#818cf8',
    sectionIds: ['api-contracts', 'architecture-node'],
  },
  {
    id: 'ops',
    label: 'Operations, Runbooks & Tests',
    color: '#f59e0b',
    sectionIds: ['ops-testing'],
  },
]

function buildSectionStats(sections: SectionSummary[], docs: DocsIndex['docs']) {
  return sections.map((s) => {
    const matching = docs.filter((d) => d.sectionId === s.id)
    const words = matching.reduce((acc, d) => acc + d.wordCount, 0)
    const minutes = matching.reduce((acc, d) => acc + d.readingMinutes, 0)
    return {
      ...s,
      words,
      minutes,
      firstPath: matching[0]?.path ?? '',
    }
  })
}

export const CurriculumTelemetryDeck: React.FC<CurriculumTelemetryDeckProps> = ({
  index,
  onSelectDoc,
}) => {
  const [activeTab, setActiveTab] = useState<ProtocolViewTab>('supply')
  const [selectedEraId, setSelectedEraId] = useState<string>('era0')
  const [gasTargetMode, setGasTargetMode] = useState<'target' | 'limit'>('target')
  const [activeDomainId, setActiveDomainId] = useState<string>('all')
  const [bftValidators, setBftValidators] = useState<number>(7)

  const { totalWords, totalMinutes, sectionStats, domainStats, donutSegments } = useMemo(() => {
    const wordsSum = index.docs.reduce((acc, d) => acc + d.wordCount, 0)
    const minsSum = index.docs.reduce((acc, d) => acc + d.readingMinutes, 0)
    const secStats = buildSectionStats(index.sections, index.docs)

    const dStats = DOMAIN_GROUPS.map((grp) => {
      const secSet = new Set(grp.sectionIds)
      const matchingDocs = index.docs.filter((d) => secSet.has(d.sectionId))
      const words = matchingDocs.reduce((acc, d) => acc + d.wordCount, 0)
      const mins = matchingDocs.reduce((acc, d) => acc + d.readingMinutes, 0)
      return {
        ...grp,
        docCount: matchingDocs.length,
        words,
        mins,
        pct: index.totalDocs > 0 ? Math.round((matchingDocs.length / index.totalDocs) * 100) : 0,
      }
    })

    const circumference = 2 * Math.PI * 52
    let offset = 0
    const segs = dStats.map((d) => {
      const len = index.totalDocs > 0 ? (d.docCount / index.totalDocs) * circumference : 0
      const seg = { ...d, dasharray: `${len.toFixed(2)} ${circumference.toFixed(2)}`, dashoffset: -offset }
      offset += len
      return seg
    })

    return {
      totalWords: wordsSum,
      totalMinutes: minsSum,
      sectionStats: secStats,
      domainStats: dStats,
      donutSegments: segs,
    }
  }, [index])

  const filteredSections = useMemo(() => {
    if (activeDomainId === 'all') return sectionStats
    const grp = DOMAIN_GROUPS.find((g) => g.id === activeDomainId)
    if (!grp) return sectionStats
    const allowed = new Set(grp.sectionIds)
    return sectionStats.filter((s) => allowed.has(s.id))
  }, [activeDomainId, sectionStats])

  const maxSectionWords = useMemo(
    () => Math.max(1, ...filteredSections.map((s) => s.words)),
    [filteredSections]
  )

  const selectedEra = ERAS.find((e) => e.id === selectedEraId) ?? ERAS[1]
  const activeGasBudget = gasTargetMode === 'target' ? 250_000_000 : 500_000_000
  const maxCryptoBytes = Math.max(...CRYPTO_FOOTPRINTS.map((c) => c.bytes))

  // Build SVG points for cumulative emission polyline
  const supplySvg = useMemo(() => {
    const W = 540
    const H = 190
    const padX = 42
    const padY = 24
    const innerW = W - padX * 2
    const innerH = H - padY * 2
    const pts = ERAS.map((era, idx) => {
      const x = padX + (idx / (ERAS.length - 1)) * innerW
      const y = H - padY - (era.cumulativeM / 100) * innerH
      return { x, y, era }
    })
    const linePts = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
    const areaPts = `${padX},${H - padY} ${linePts} ${padX + innerW},${H - padY}`
    return { W, H, padX, padY, pts, linePts, areaPts }
  }, [])

  return (
    <section className="ac-data-deck" aria-label="Protocol and Curriculum Data Visualizations">
      <div className="ac-deck-grid">
        {/* LEFT CARD: Live Academy Corpus Analytics */}
        <div className="ac-deck-card">
          <div className="ac-deck-head">
            <div>
              <span className="ac-deck-kicker">CORPUS ANALYTICS</span>
              <h2 className="ac-deck-title">Knowledge Depth Across {index.totalDocs} Docs</h2>
            </div>
            <div className="ac-kpi-pills">
              <span className="ac-kpi-pill">{(index.totals?.words ?? totalWords).toLocaleString()} words</span>
              <span className="ac-kpi-pill">{index.totals?.diagrams ?? 0} diagrams</span>
              <span className="ac-kpi-pill">{index.totals?.tables ?? 0} tables</span>
              <span className="ac-kpi-pill">{((index.totals?.minutes ?? totalMinutes) / 60).toFixed(1)} hrs</span>
            </div>
          </div>

          <div className="ac-corpus-overview">
            <svg viewBox="0 0 140 140" className="ac-donut-svg" aria-label="Documentation domain split">
              <circle cx="70" cy="70" r="52" className="ac-donut-track" strokeWidth="14" fill="none" />
              {donutSegments.map((seg) => (
                <circle
                  key={seg.id}
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={activeDomainId === seg.id ? 17 : 14}
                  strokeOpacity={activeDomainId === 'all' || activeDomainId === seg.id ? 1 : 0.35}
                  strokeDasharray={seg.dasharray}
                  strokeDashoffset={seg.dashoffset}
                  transform="rotate(-90 70 70)"
                  style={{ cursor: 'pointer', transition: 'all 0.2s ease' }}
                  onClick={() => setActiveDomainId((prev) => (prev === seg.id ? 'all' : seg.id))}
                />
              ))}
              <text x="70" y="66" textAnchor="middle" className="ac-donut-val">
                {index.totalDocs}
              </text>
              <text x="70" y="84" textAnchor="middle" className="ac-donut-sub">
                DOCS
              </text>
            </svg>

            <div className="ac-domain-legend">
              <button
                type="button"
                className={`ac-domain-btn ${activeDomainId === 'all' ? 'active' : ''}`}
                onClick={() => setActiveDomainId('all')}
              >
                <span className="ac-domain-dot" style={{ background: 'var(--accent-cyan)' }} />
                <span className="ac-domain-name">All Knowledge Tracks</span>
                <span className="ac-domain-meta">{index.totalDocs} docs • 100%</span>
              </button>
              {domainStats.map((dom) => (
                <button
                  key={dom.id}
                  type="button"
                  className={`ac-domain-btn ${activeDomainId === dom.id ? 'active' : ''}`}
                  onClick={() => setActiveDomainId(dom.id)}
                >
                  <span className="ac-domain-dot" style={{ background: dom.color }} />
                  <span className="ac-domain-name">{dom.label}</span>
                  <span className="ac-domain-meta">
                    {dom.docCount} docs ({dom.pct}%)
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="ac-bar-list" aria-label="Track density breakdown">
            {filteredSections.map((sec) => {
              const widthPct = Math.max(6, Math.round((sec.words / maxSectionWords) * 100))
              return (
                <button
                  key={sec.id}
                  type="button"
                  className="ac-bar-row"
                  onClick={() => sec.firstPath && onSelectDoc(sec.firstPath)}
                  title={`Open ${sec.label}`}
                >
                  <div className="ac-bar-top">
                    <span className="ac-bar-label">{sec.label}</span>
                    <span className="ac-bar-stats">
                      {sec.count} docs • {sec.diagrams} diag • {sec.tables} tbl • {sec.words.toLocaleString()}w
                    </span>
                  </div>
                  <div className="ac-bar-track">
                    <div className="ac-bar-fill" style={{ width: `${widthPct}%` }} />
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* RIGHT CARD: Interactive Protocol Data Visualizer */}
        <div className="ac-deck-card">
          <div className="ac-deck-head">
            <div>
              <span className="ac-deck-kicker">ONX PROTOCOL DATA VISUALIZER</span>
              <h2 className="ac-deck-title">Tokenomics, Block Gas &amp; Post-Quantum Sizing</h2>
            </div>
            <div className="ac-seg-tabs" role="tablist" aria-label="Protocol Data Views">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'supply'}
                className={`ac-seg-btn ${activeTab === 'supply' ? 'active' : ''}`}
                onClick={() => setActiveTab('supply')}
              >
                Supply Cap
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'gas'}
                className={`ac-seg-btn ${activeTab === 'gas' ? 'active' : ''}`}
                onClick={() => setActiveTab('gas')}
              >
                Gas Matrix
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'crypto'}
                className={`ac-seg-btn ${activeTab === 'crypto' ? 'active' : ''}`}
                onClick={() => setActiveTab('crypto')}
              >
                Crypto Size
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'quorum'}
                className={`ac-seg-btn ${activeTab === 'quorum' ? 'active' : ''}`}
                onClick={() => setActiveTab('quorum')}
              >
                Quorum &amp; BFT
              </button>
            </div>
          </div>

          {activeTab === 'supply' && (
            <div className="ac-viz-panel">
              <svg
                viewBox={`0 0 ${supplySvg.W} ${supplySvg.H}`}
                className="ac-chart-svg"
                aria-label="ONXC supply curve toward 100M cap"
              >
                <defs>
                  <linearGradient id="onxcSupplyGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                {[25, 50, 75, 100].map((pct) => {
                  const y = supplySvg.H - supplySvg.padY - (pct / 100) * (supplySvg.H - supplySvg.padY * 2)
                  return (
                    <g key={pct}>
                      <line
                        x1={supplySvg.padX}
                        y1={y}
                        x2={supplySvg.W - supplySvg.padX}
                        y2={y}
                        className={pct === 100 ? 'ac-svg-cap-line' : 'ac-svg-grid-line'}
                      />
                      <text x={6} y={y + 4} className="ac-svg-axis">
                        {pct}M
                      </text>
                    </g>
                  )
                })}
                <polygon fill="url(#onxcSupplyGrad)" points={supplySvg.areaPts} />
                <polyline fill="none" stroke="#38bdf8" strokeWidth="2.8" points={supplySvg.linePts} />
                {supplySvg.pts.map((p) => {
                  const isSel = p.era.id === selectedEra.id
                  return (
                    <g
                      key={p.era.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => setSelectedEraId(p.era.id)}
                    >
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={isSel ? 6.5 : 4.5}
                        fill={isSel ? '#f59e0b' : '#38bdf8'}
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                      <text x={p.x} y={supplySvg.H - 6} textAnchor="middle" className="ac-svg-axis">
                        {p.era.id === 'genesis' ? 'Gen' : p.era.label.replace(' ', '')}
                      </text>
                    </g>
                  )
                })}
              </svg>

              <div className="ac-era-strip">
                {ERAS.map((era) => (
                  <button
                    key={era.id}
                    type="button"
                    className={`ac-era-chip ${era.id === selectedEra.id ? 'active' : ''}`}
                    onClick={() => setSelectedEraId(era.id)}
                  >
                    <span>{era.label}</span>
                    <strong>{era.cumulativeM}M</strong>
                  </button>
                ))}
              </div>

              <div className="ac-viz-detail">
                <div className="ac-viz-detail-kpis">
                  <div>
                    <span className="ac-kpi-lbl">Window</span>
                    <strong className="ac-kpi-val">{selectedEra.blocks}</strong>
                  </div>
                  <div>
                    <span className="ac-kpi-lbl">Block Reward</span>
                    <strong className="ac-kpi-val">{selectedEra.rewardPerBlock}</strong>
                  </div>
                  <div>
                    <span className="ac-kpi-lbl">Era Emission</span>
                    <strong className="ac-kpi-val">{selectedEra.eraEmissionM}M ONXC</strong>
                  </div>
                  <div>
                    <span className="ac-kpi-lbl">Cap Reached</span>
                    <strong className="ac-kpi-val">{selectedEra.cumulativeM}%</strong>
                  </div>
                </div>
                <p className="ac-viz-note">{selectedEra.note}</p>
              </div>
            </div>
          )}

          {activeTab === 'gas' && (
            <div className="ac-viz-panel">
              <div className="ac-gas-controls">
                <span className="ac-viz-note">
                  Compare theoretical block throughput (2s finality) against ONX gas bounds:
                </span>
                <div className="ac-seg-tabs">
                  <button
                    type="button"
                    className={`ac-seg-btn ${gasTargetMode === 'target' ? 'active' : ''}`}
                    onClick={() => setGasTargetMode('target')}
                  >
                    50% Target (250M Gas)
                  </button>
                  <button
                    type="button"
                    className={`ac-seg-btn ${gasTargetMode === 'limit' ? 'active' : ''}`}
                    onClick={() => setGasTargetMode('limit')}
                  >
                    100% Max Limit (500M)
                  </button>
                </div>
              </div>

              <div className="ac-bar-list">
                {TX_GAS_SPECS.map((tx) => {
                  const maxPerBlock = Math.floor(activeGasBudget / tx.gas)
                  const maxTps = Math.floor(maxPerBlock / 2)
                  const scalePct = Math.max(8, Math.round((Math.log10(tx.gas) / Math.log10(5000)) * 100))
                  return (
                    <div key={tx.name} className="ac-metric-row">
                      <div className="ac-bar-top">
                        <span className="ac-bar-label">
                          <code>{tx.name}</code> — {tx.role}
                        </span>
                        <span className="ac-bar-stats">
                          <strong>{tx.gas.toLocaleString()} gas</strong> •{' '}
                          {maxTps.toLocaleString()} TPS
                        </span>
                      </div>
                      <div className="ac-bar-track">
                        <div
                          className="ac-bar-fill"
                          style={{ width: `${scalePct}%`, background: tx.color }}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {activeTab === 'crypto' && (
            <div className="ac-viz-panel">
              <p className="ac-viz-note">
                Byte-size comparison of ONX Chain NIST FIPS 202/203/204 primitives (`internal/crypto/wallet.go` &amp; `keystore`):
              </p>
              <div className="ac-bar-list">
                {CRYPTO_FOOTPRINTS.map((item) => {
                  const widthPct = Math.max(5, Math.round((item.bytes / maxCryptoBytes) * 100))
                  return (
                    <div key={item.label} className="ac-metric-row">
                      <div className="ac-bar-top">
                        <span className="ac-bar-label">
                          {item.label} <span className="ac-tag-mini">{item.tag}</span>
                        </span>
                        <span className="ac-bar-stats">
                          <strong>{item.bytes.toLocaleString()} bytes</strong>
                        </span>
                      </div>
                      <div className="ac-bar-track">
                        <div
                          className="ac-bar-fill"
                          style={{ width: `${widthPct}%`, background: item.color }}
                        />
                      </div>
                      <div className="ac-metric-sub">{item.detail}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {activeTab === 'quorum' && (() => {
            const q = Math.floor((2 * bftValidators) / 3) + 1
            const f = Math.floor((bftValidators - 1) / 3)
            const overlapMin = 2 * q - bftValidators
            const quorumPct = Math.round((q / bftValidators) * 100)
            return (
              <div className="ac-viz-panel">
                <div className="ac-gas-controls">
                  <span className="ac-viz-note">
                    Select validator pool size (<strong>N = {bftValidators}</strong>) to inspect BFT safety overlap:
                  </span>
                  <div className="ac-era-strip" style={{ display: 'flex', flexWrap: 'wrap' }}>
                    {BFT_PRESETS.map((nVal) => (
                      <button
                        key={nVal}
                        type="button"
                        className={`ac-seg-btn ${bftValidators === nVal ? 'active' : ''}`}
                        onClick={() => setBftValidators(nVal)}
                      >
                        N={nVal}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ac-bft-seats" aria-label="Validator quorum seat map">
                  {Array.from({ length: bftValidators }, (_, idx) => {
                    const isFault = idx >= q
                    return (
                      <div
                        key={idx}
                        className={`ac-bft-seat ${isFault ? 'fault' : 'honest'}`}
                        title={isFault ? `Max tolerated faulty node (#${idx + 1})` : `Honest quorum voter (#${idx + 1})`}
                      >
                        V{idx}
                      </div>
                    )
                  })}
                </div>

                <div className="ac-bar-list">
                  <div className="ac-metric-row">
                    <div className="ac-bar-top">
                      <span className="ac-bar-label">Required Quorum (Q = floor(2N/3) + 1)</span>
                      <span className="ac-bar-stats">
                        <strong>{q} / {bftValidators} votes ({quorumPct}%)</strong>
                      </span>
                    </div>
                    <div className="ac-bar-track">
                      <div className="ac-bar-fill" style={{ width: `${quorumPct}%`, background: '#10b981' }} />
                    </div>
                  </div>
                  <div className="ac-metric-row">
                    <div className="ac-bar-top">
                      <span className="ac-bar-label">Byzantine / Crashed Fault Tolerance (f)</span>
                      <span className="ac-bar-stats">
                        <strong>up to {f} nodes ({Math.round((f / bftValidators) * 100)}%)</strong>
                      </span>
                    </div>
                    <div className="ac-bar-track">
                      <div
                        className="ac-bar-fill"
                        style={{ width: `${Math.max(5, Math.round((f / bftValidators) * 100))}%`, background: '#f59e0b' }}
                      />
                    </div>
                  </div>
                </div>

                <div className="ac-viz-detail">
                  <div className="ac-viz-detail-kpis">
                    <div>
                      <span className="ac-kpi-lbl">Block Interval</span>
                      <strong className="ac-kpi-val">2.0s Instant</strong>
                    </div>
                    <div>
                      <span className="ac-kpi-lbl">Min Quorum Overlap</span>
                      <strong className="ac-kpi-val">{overlapMin} nodes (&gt; f={f})</strong>
                    </div>
                    <div>
                      <span className="ac-kpi-lbl">Double-Sign Penalty</span>
                      <strong className="ac-kpi-val">10% Slash</strong>
                    </div>
                  </div>
                  <p className="ac-viz-note">
                    Any two conflicting blocks need {q}+{q}−{bftValidators} = {overlapMin} shared voters; since at most {f} are Byzantine, at least {overlapMin - f} honest validator blocks double finality.
                  </p>
                </div>
              </div>
            )
          })()}
        </div>
      </div>
    </section>
  )
}
