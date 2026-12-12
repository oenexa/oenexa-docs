import React, { useState } from 'react'

export interface MathDeepDiveLabProps {
  onSelectDoc: (docPath: string) => void
}

type MathMechanismId = 'mldsa' | 'ntt' | 'chi' | 'bft'

const MECHANISM_TABS: Array<{ id: MathMechanismId; label: string; tag: string }> = [
  { id: 'mldsa', label: '1. ML-DSA-65 Lattice & Rejection', tag: 'M-LWE / M-SIS' },
  { id: 'ntt', label: '2. Ring R_q & NTT Speedup', tag: 'O(n log n)' },
  { id: 'chi', label: '3. Keccak χ Non-Linear Gate', tag: 'One-Way Trapdoor' },
  { id: 'bft', label: '4. BFT S₁ ∩ S₂ Quorum Proof', tag: 'Pigeonhole Safety' },
]

function modPos(value: number, q: number): number {
  return ((value % q) + q) % q
}

export const MathDeepDiveLab: React.FC<MathDeepDiveLabProps> = ({ onSelectDoc }) => {
  const [activeTab, setActiveTab] = useState<MathMechanismId>('mldsa')

  // Tab 1 state: Toy ML-DSA-65 over q=23, A=7, s1=2, s2=1, safe bound B=9
  const [maskY, setMaskY] = useState<number>(4)
  const [challengeC, setChallengeC] = useState<number>(2)

  // Tab 2 state: NTT degree n
  const [nttDegree, setNttDegree] = useState<number>(256)

  // Tab 3 state: Keccak chi bit gate inputs a, b, c
  const [bitA, setBitA] = useState<number>(1)
  const [bitB, setBitB] = useState<number>(0)
  const [bitC, setBitC] = useState<number>(1)

  // Tab 4 state: BFT N validators
  const [bftN, setBftN] = useState<number>(7)

  // --- Tab 1 computed algebra ---
  const q = 23
  const A = 7
  const s1 = 2
  const s2 = 1
  const safeBound = 9
  const pubT = modPos(A * s1 + s2, q)
  const maskW = modPos(A * maskY, q)
  const sigZ = maskY + challengeC * s1
  const rejected = sigZ > safeBound
  const verifierAzMinusCt = modPos(A * sigZ - challengeC * pubT, q)
  const expectedWMinusCs2 = modPos(maskW - challengeC * s2, q)

  // --- Tab 2 computed NTT complexity ---
  const log2N = Math.log2(nttDegree)
  const schoolbookOps = nttDegree * nttDegree
  const nttOps = Math.round(nttDegree * log2N)
  const matrixOpsSchoolbook = schoolbookOps * 30
  const matrixOpsNtt = nttOps * 11 + nttDegree * 30
  const speedupRatio = (schoolbookOps / nttOps).toFixed(1)

  // --- Tab 3 computed Keccak chi gate ---
  const nonLinearTerm = (bitB === 0 ? 1 : 0) & bitC
  const chiOut = bitA ^ nonLinearTerm
  const isZeroAndCollapsed = nonLinearTerm === 0

  // --- Tab 4 computed BFT quorum intersection ---
  const bftF = Math.floor((bftN - 1) / 3)
  const bftQ = Math.floor((2 * bftN) / 3) + 1
  const minOverlap = 2 * bftQ - bftN
  const honestOverlapGuaranteed = minOverlap - bftF

  return (
    <section className="ac-data-deck" aria-label="Interactive Mathematical Foundations Workbench">
      <div className="ac-deck-card">
        <div className="ac-deck-head">
          <div>
            <span className="ac-deck-kicker">MATHEMATICAL MECHANISMS EXPLAINED STEP BY STEP</span>
            <h2 className="ac-deck-title">How Post-Quantum, Hash &amp; Consensus Math Works Inside</h2>
          </div>
          <button
            type="button"
            className="ac-track-link"
            onClick={() => onSelectDoc('02-cryptography/00_mathematical_foundations_deep_dive.md')}
          >
            Open Math Deep-Dive Guide →
          </button>
        </div>

        <div className="ac-seg-tabs ac-mathlab-tabs" role="tablist" aria-label="Mathematical mechanism explorers">
          {MECHANISM_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`ac-seg-btn ${activeTab === tab.id ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label} <span className="ac-tag-mini">{tab.tag}</span>
            </button>
          ))}
        </div>

        {activeTab === 'mldsa' && (
          <div className="ac-mathlab-grid">
            <div className="ac-mathlab-panel">
              <div className="ac-gas-controls">
                <span className="ac-viz-note">
                  Rejection Sampling &amp; Verifier Cancellation (Toy Z<sub>{q}</sub>):
                </span>
                <div className="ac-mathlab-btn-row">
                  <div className="ac-seg-tabs">
                    {[2, 4, 6, 8, 10].map((yVal) => (
                      <button
                        key={yVal}
                        type="button"
                        className={`ac-seg-btn ${maskY === yVal ? 'active' : ''}`}
                        onClick={() => setMaskY(yVal)}
                      >
                        y={yVal}
                      </button>
                    ))}
                  </div>
                  <div className="ac-seg-tabs">
                    {[1, 2].map((cVal) => (
                      <button
                        key={cVal}
                        type="button"
                        className={`ac-seg-btn ${challengeC === cVal ? 'active' : ''}`}
                        onClick={() => setChallengeC(cVal)}
                      >
                        c={cVal}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="ac-mathlab-steps">
                <div className="ac-mathlab-step">
                  <span className="ac-tag-mini">1. KeyGen</span>
                  <code>
                    t = (A·s₁ + s₂) mod {q} = (7·2 + 1) mod 23 = <strong>{pubT}</strong>
                  </code>
                </div>
                <div className="ac-mathlab-step">
                  <span className="ac-tag-mini">2. Mask Commit</span>
                  <code>
                    w = (A·y) mod {q} = (7·{maskY}) mod 23 = <strong>{maskW}</strong>
                  </code>
                </div>
                <div className={`ac-mathlab-step ${rejected ? 'is-abort' : 'is-pass'}`}>
                  <span className="ac-tag-mini">3. Reject Check</span>
                  <code>
                    z = y + c·s₁ = {maskY} + {challengeC}·2 = <strong>{sigZ}</strong>{' '}
                    {rejected ? `> ${safeBound} (ABORT! Leaks +s₁)` : `≤ ${safeBound} (SAFE ✓)`}
                  </code>
                </div>
                <div className="ac-mathlab-step is-pass">
                  <span className="ac-tag-mini">4. Verifier Proof</span>
                  <code>
                    A·z − c·t = (7·{sigZ} − {challengeC}·{pubT}) mod 23 = <strong>{verifierAzMinusCt}</strong>{' '}
                    == w − c·s₂ ({expectedWMinusCs2})
                  </code>
                </div>
              </div>
            </div>

            <div className="ac-viz-detail">
              <div className={`ac-mathlab-status ${rejected ? 'abort' : 'pass'}`}>
                {rejected
                  ? `Rejection Abort Triggered (|z| = ${sigZ} > Safe Bound ${safeBound})`
                  : `Zero-Leakage Signature Emitted (|z| = ${sigZ} ≤ ${safeBound})`}
              </div>
              <p className="ac-mathlab-copy">
                <strong>Why Rejection Sampling Matters:</strong> Without aborting oversized <code>z</code>, an attacker
                averaging signatures learns which sign direction of secret <code>s₁</code> pushed <code>z</code> outward.
                Discarding retries (~4 average iterations in <code>ML-DSA-65</code>) guarantees emitted{' '}
                <code>z</code> is statistically uniform and leaks zero bits of <code>(s₁, s₂)</code>!
              </p>
              <p className="ac-mathlab-copy">
                <strong>Why Verification Needs Zero Secrets:</strong> Expanding{' '}
                <code>A·z − c·t = A(y + c·s₁) − c(A·s₁ + s₂)</code> cancels <code>+c·A·s₁ − c·A·s₁ = 0</code>{' '}
                identically, leaving <code>w − c·s₂ = {expectedWMinusCs2}</code>!
              </p>
            </div>
          </div>
        )}

        {activeTab === 'ntt' && (
          <div className="ac-mathlab-grid">
            <div className="ac-mathlab-panel">
              <div className="ac-gas-controls">
                <span className="ac-viz-note">Select polynomial degree n (slots per ring element):</span>
                <div className="ac-seg-tabs">
                  {[16, 64, 256, 512].map((deg) => (
                    <button
                      key={deg}
                      type="button"
                      className={`ac-seg-btn ${nttDegree === deg ? 'active' : ''}`}
                      onClick={() => setNttDegree(deg)}
                    >
                      n={deg}
                      {deg === 256 ? ' (ML-DSA)' : ''}
                    </button>
                  ))}
                </div>
              </div>

              <svg viewBox="0 0 420 170" className="ac-chart-svg" role="img" aria-label="Schoolbook vs NTT operation counts">
                <text x="14" y="24" className="ac-svg-axis">
                  Single Product (n={nttDegree}): Schoolbook {schoolbookOps.toLocaleString('en-US')} vs NTT {nttOps.toLocaleString('en-US')} ops
                </text>
                <rect x="14" y="38" width="388" height="24" rx="6" className="ac-ntt-bar-slow" />
                <text x="24" y="54" className="ac-svg-row-val">
                  Schoolbook O(n²): {schoolbookOps.toLocaleString('en-US')} integer multiplies
                </text>

                <rect
                  x="14"
                  y="74"
                  width={Math.max(70, Math.round((nttOps / schoolbookOps) * 388))}
                  height="24"
                  rx="6"
                  className="ac-ntt-bar-fast"
                />
                <text x="24" y="90" className="ac-svg-row-val">
                  NTT O(n log₂ n): {nttOps.toLocaleString('en-US')} steps ({speedupRatio}× fewer!)
                </text>

                <rect x="14" y="112" width="388" height="44" rx="8" fill="none" stroke="var(--border-subtle)" />
                <text x="24" y="130" className="ac-svg-axis">
                  Negacyclic Ring mod (X⁴ + 1, 23): (3 + 5X²)·(4 + 2X²) = 12 + 26X² + 10X⁴
                </text>
                <text x="24" y="147" className="ac-svg-axis">
                  Fold X⁴ = -1 → 2 + 26X², mod 23 → Result stays fixed-length: 2 + 3X²
                </text>
              </svg>
            </div>

            <div className="ac-viz-detail">
              <div className="ac-viz-detail-kpis">
                <div>
                  <span className="ac-kpi-lbl">6×5 Matrix (Naive)</span>
                  <strong className="ac-kpi-val">{matrixOpsSchoolbook.toLocaleString('en-US')}</strong>
                </div>
                <div>
                  <span className="ac-kpi-lbl">6×5 Matrix (NTT)</span>
                  <strong className="ac-kpi-val">{matrixOpsNtt.toLocaleString('en-US')}</strong>
                </div>
                <div>
                  <span className="ac-kpi-lbl">Single Speedup</span>
                  <strong className="ac-kpi-val">{speedupRatio}× faster</strong>
                </div>
              </div>
              <p className="ac-mathlab-copy">
                <strong>Why q = 8,380,417 Was Engineered:</strong> Subtract 1: <code>q − 1 = 8,380,416 = 2¹³ × 1,023</code>.
                Divisibility by <code>512</code> guarantees exact primitive roots of unity <code>ζ</code> where{' '}
                <code>ζ²⁵⁶ ≡ −1 (mod q)</code>.
              </p>
              <p className="ac-mathlab-copy">
                <strong>Exact Integer FFT:</strong> Forward butterflies evaluate <code>256</code> roots in{' '}
                <code>2,048</code> lossless integer steps so polynomial products reduce to <code>256</code> pointwise multiplies
                (~<code>77 µs</code> verification in <code>oenexa-node</code>).
              </p>
            </div>
          </div>
        )}

        {activeTab === 'chi' && (
          <div className="ac-mathlab-grid">
            <div className="ac-mathlab-panel">
              <div className="ac-gas-controls">
                <span className="ac-viz-note">Toggle Keccak χ bits in out = a ⊕ ((¬b) ∧ c):</span>
                <div className="ac-seg-tabs">
                  <button
                    type="button"
                    className={`ac-seg-btn ${bitA === 1 ? 'active' : ''}`}
                    onClick={() => setBitA(bitA ^ 1)}
                  >
                    a = {bitA}
                  </button>
                  <button
                    type="button"
                    className={`ac-seg-btn ${bitB === 1 ? 'active' : ''}`}
                    onClick={() => setBitB(bitB ^ 1)}
                  >
                    b = {bitB}
                  </button>
                  <button
                    type="button"
                    className={`ac-seg-btn ${bitC === 1 ? 'active' : ''}`}
                    onClick={() => setBitC(bitC ^ 1)}
                  >
                    c = {bitC}
                  </button>
                </div>
              </div>

              <div className="ac-mathlab-steps">
                <div className="ac-mathlab-step">
                  <span className="ac-tag-mini">1. Invert b</span>
                  <code>
                    ¬b = ¬{bitB} = <strong>{bitB === 0 ? 1 : 0}</strong>
                  </code>
                </div>
                <div className={`ac-mathlab-step ${isZeroAndCollapsed ? 'is-abort' : 'is-pass'}`}>
                  <span className="ac-tag-mini">2. Quadratic AND</span>
                  <code>
                    (¬b) ∧ c = ({bitB === 0 ? 1 : 0} ∧ {bitC}) = <strong>{nonLinearTerm}</strong>{' '}
                    {isZeroAndCollapsed ? '← 3 input pairs produce 0!' : '← Unique pair (b=0, c=1)'}
                  </code>
                </div>
                <div className="ac-mathlab-step">
                  <span className="ac-tag-mini">3. Output Bit</span>
                  <code>
                    new[x] = a ⊕ ((¬b) ∧ c) = {bitA} ⊕ {nonLinearTerm} = <strong>{chiOut}</strong>
                  </code>
                </div>
              </div>
            </div>

            <div className="ac-viz-detail">
              <div className={`ac-mathlab-status ${isZeroAndCollapsed ? 'abort' : 'pass'}`}>
                {isZeroAndCollapsed
                  ? '3-to-1 Preimage Collapse: (0,0), (1,0), (1,1) all produce AND = 0'
                  : 'Single AND=1 Output → Masked by Unknown Bit a Across 24 Rounds'}
              </div>
              <p className="ac-mathlab-copy">
                <strong>Why Linear Steps Aren&apos;t Enough:</strong> Keccak&apos;s θ, ρ, and π stages only permute and XOR
                bits—a linear solver over GF(2) could reverse them directly.
              </p>
              <p className="ac-mathlab-copy">
                <strong>The χ One-Way Trapdoor:</strong> Introducing <code>(¬b) ∧ c</code> creates non-linear coupling every
                round. After <strong>24 rounds</strong> and hiding <code>512</code> Capacity bits from digest output,
                inverting a <code>SHA-3-256</code> block or address digest takes <code>2²⁵⁶</code> guesses.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'bft' && (
          <div className="ac-mathlab-grid">
            <div className="ac-mathlab-panel">
              <div className="ac-gas-controls">
                <span className="ac-viz-note">Validator pool N = 3f + 1 (choose count):</span>
                <div className="ac-seg-tabs">
                  {[4, 7, 10, 13, 16].map((nVal) => (
                    <button
                      key={nVal}
                      type="button"
                      className={`ac-seg-btn ${bftN === nVal ? 'active' : ''}`}
                      onClick={() => setBftN(nVal)}
                    >
                      N={nVal}
                    </button>
                  ))}
                </div>
              </div>

              <svg viewBox="0 0 420 170" className="ac-chart-svg" role="img" aria-label="BFT quorum overlap Venn proof">
                <circle cx="155" cy="86" r="62" className="ac-venn-s1" />
                <circle cx="265" cy="86" r="62" className="ac-venn-s2" />
                <path d="M 210 38 A 62 62 0 0 1 210 134 A 62 62 0 0 1 210 38 Z" className="ac-venn-overlap" />
                <text x="102" y="82" className="ac-svg-row-val">S₁ (B₁)</text>
                <text x="98" y="99" className="ac-svg-axis">≥ {bftQ} votes</text>

                <text x="282" y="82" className="ac-svg-row-val">S₂ (B₂)</text>
                <text x="277" y="99" className="ac-svg-axis">≥ {bftQ} votes</text>

                <text x="187" y="80" className="ac-svg-row-val">S₁ ∩ S₂</text>
                <text x="176" y="98" className="ac-svg-axis">≥ {minOverlap} (&gt; f={bftF})</text>
              </svg>
            </div>

            <div className="ac-viz-detail">
              <div className="ac-viz-detail-kpis">
                <div>
                  <span className="ac-kpi-lbl">Quorum Q = ⌊2N/3⌋+1</span>
                  <strong className="ac-kpi-val">{bftQ} / {bftN}</strong>
                </div>
                <div>
                  <span className="ac-kpi-lbl">Max Traitors f</span>
                  <strong className="ac-kpi-val">{bftF}</strong>
                </div>
                <div>
                  <span className="ac-kpi-lbl">Guaranteed Overlap</span>
                  <strong className="ac-kpi-val">≥ {minOverlap} nodes</strong>
                </div>
              </div>
              <p className="ac-mathlab-copy">
                <strong>Inclusion-Exclusion Proof:</strong> If two conflicting blocks <code>B₁</code> and <code>B₂</code> both
                reached quorum <code>Q = {bftQ}</code> out of <code>N = {bftN}</code>, intersection size satisfies{' '}
                <code>|S₁ ∩ S₂| = |S₁| + |S₂| − |S₁ ∪ S₂| ≥ {2 * bftQ} − {bftN} = {minOverlap}</code>.
              </p>
              <p className="ac-mathlab-copy">
                <strong>Why Finality Never Forks:</strong> Because overlap <code>{minOverlap}</code> exceeds max traitors{' '}
                <code>f = {bftF}</code> by at least <strong>{honestOverlapGuaranteed} honest node(s)</strong>, and honest
                validators enforce High-Water Marks, conflicting blocks can never finalize at the same height.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
