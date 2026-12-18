import React, { useMemo, useState } from 'react'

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
    note: '5M Treasury (50%) + 3M Liquidity Reserve (30%) + 2M Staking Bootstrap (20%)',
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
  { name: 'TxTransfer (0x01)', gas: 21, role: 'Standard ONXC coin transfer', color: '#14F195' },
  { name: 'TxShield (0x06)', gas: 50, role: 'Public pool -> Shielded note deposit', color: '#A3ADC2' },
  { name: 'TxUnshield (0x07)', gas: 100, role: 'Shielded note -> Public withdrawal', color: '#6EE7B7' },
  { name: 'TxShieldedTransfer (0x08)', gas: 150, role: 'Private note -> Private note swap', color: '#34D399' },
  { name: 'TxCall (0x03)', gas: 500, role: 'OenexaVM smart contract execution', color: '#CBD5E1' },
  { name: 'TxDeploy (0x02)', gas: 5000, role: 'WASM smart contract deployment', color: '#94A3B8' },
]

const CRYPTO_FOOTPRINTS = [
  { label: 'SHA-3-256 Digest / Address', bytes: 32, tag: 'FIPS 202', detail: 'onxc... / 0x... 32-byte canonical address', color: '#14F195' },
  { label: 'SHA-3 Sponge Rate Block', bytes: 136, tag: 'Keccak-f[1600]', detail: 'Lanes 0..16 absorb 136B; 64B capacity hidden', color: '#34D399' },
  { label: 'ML-DSA-65 Public Key', bytes: 1952, tag: 'FIPS 204', detail: 'Compressed (rho, t1) polynomial lattice vector', color: '#6EE7B7' },
  { label: 'ML-DSA-65 Signature', bytes: 3309, tag: '~77 µs Verify', detail: 'Quantum-safe signature (c_tilde, z, hint)', color: '#A3ADC2' },
  { label: 'ML-DSA-65 Private Key', bytes: 4032, tag: 'Argon2id + GCM', detail: 'Encrypted on disk with 64 MiB Argon2id + AES-256-GCM', color: '#CBD5E1' },
]

export const ProtocolMetricsCard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ProtocolViewTab>('supply')
  const [selectedEraId, setSelectedEraId] = useState<string>('era0')
  const [gasTargetMode, setGasTargetMode] = useState<'target' | 'limit'>('target')
  const [bftValidators, setBftValidators] = useState<number>(7)

  const selectedEra = ERAS.find((e) => e.id === selectedEraId) ?? ERAS[1]
  const activeGasBudget = gasTargetMode === 'target' ? 250_000_000 : 500_000_000
  const maxCryptoBytes = Math.max(...CRYPTO_FOOTPRINTS.map((c) => c.bytes))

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
    <div className="ac-deck-card">
      <div className="ac-deck-head">
        <div>
          <span className="ac-deck-kicker">ONX PROTOCOL DATA VISUALIZER</span>
          <h2 className="ac-deck-title">Tokenomics, Block Gas &amp; Post-Quantum Sizing</h2>
        </div>
        <div className="ac-seg-tabs" role="tablist" aria-label="Protocol Data Views">
          {(
            [
              ['supply', 'Supply Cap'],
              ['gas', 'Gas Matrix'],
              ['crypto', 'Crypto Size'],
              ['quorum', 'Quorum & BFT'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={`ac-seg-btn ${activeTab === id ? 'active' : ''}`}
              onClick={() => setActiveTab(id)}
            >
              {label}
            </button>
          ))}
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
                <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.34" />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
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
            <polyline fill="none" stroke="var(--accent)" strokeWidth="2.8" points={supplySvg.linePts} />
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
                    fill={isSel ? 'var(--text-primary)' : 'var(--accent)'}
                    stroke="var(--bg-surface)"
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
            <div className="ac-seg-tabs" style={{ marginTop: '0.6rem', marginBottom: 0 }}>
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

          <div className="ac-bar-list" style={{ marginTop: '0.85rem' }}>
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
          <p className="ac-viz-note" style={{ marginBottom: '0.75rem' }}>
            Byte-size comparison of ONX Chain NIST FIPS 202/203/204 primitives (<code>internal/crypto</code> &amp; <code>keystore</code>):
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
                  <div className="ac-bar-fill" style={{ width: `${quorumPct}%`, background: 'var(--accent)' }} />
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
                    style={{ width: `${Math.max(5, Math.round((f / bftValidators) * 100))}%`, background: 'var(--status-warn)' }}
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
  )
}
