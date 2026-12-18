import React, { useMemo, useState } from 'react'
import { sha3_256Hex } from '../../utils/cryptoSha3'

const INITIAL_BLOCKS = () => [
  { height: 0, data: 'Genesis: 10,000,000 ONXC (Treasury 5M | Liq 3M | Stake 2M)', prev: '0'.repeat(64), storedHash: '' },
  { height: 1, data: 'Alice -> Bob: 250 ONXC (Nonce 0, Fee 210 nano-ONXC)', prev: '', storedHash: '' },
  { height: 2, data: 'Carol stakes 1,000 ONXC to Validator-1', prev: '', storedHash: '' },
  { height: 3, data: 'Dave deploys WASM Multisig Contract (5,000 gas)', prev: '', storedHash: '' },
]

function sealBlocks(list: ReturnType<typeof INITIAL_BLOCKS>) {
  const next = list.map((b) => ({ ...b }))
  for (let i = 0; i < next.length; i++) {
    if (i > 0) next[i].prev = next[i - 1].storedHash
    next[i].storedHash = sha3_256Hex(`${next[i].height}|${next[i].prev}|${next[i].data}`)
  }
  return next
}

export const BlockchainHashLab: React.FC = () => {
  const [blocks, setBlocks] = useState(() => sealBlocks(INITIAL_BLOCKS()))
  const [avA, setAvA] = useState('Alice -> Bob: 250 ONXC')
  const [avB, setAvB] = useState('Alice -> Bob: 251 ONXC')
  const [pkSeed, setPkSeed] = useState('AlicePubKey1952')
  const [spongeInput, setSpongeInput] = useState('ONXC')
  const [s10, setS10] = useState(1)
  const [s11, setS11] = useState(-1)
  const [latC, setLatC] = useState(1)
  const [y0, setY0] = useState(3)
  const [y1, setY1] = useState(4)

  const shortHex = (h: string, n = 8) => (h.length > n * 2 ? `${h.slice(0, n)}...${h.slice(-n)}` : h)

  const avalanche = useMemo(() => {
    const ha = sha3_256Hex(avA)
    const hb = sha3_256Hex(avB)
    const bits: boolean[] = []
    let diffBits = 0
    for (let i = 0; i < 64; i++) {
      const xorNibble = parseInt(ha[i], 16) ^ parseInt(hb[i], 16)
      for (let bit = 3; bit >= 0; bit--) {
        const flipped = ((xorNibble >> bit) & 1) === 1
        if (flipped) diffBits++
        bits.push(flipped)
      }
    }
    return { ha, hb, bits, diffBits, pct: ((diffBits / 256) * 100).toFixed(1) }
  }, [avA, avB])

  const addrDigest = useMemo(() => sha3_256Hex(pkSeed), [pkSeed])

  const sponge = useMemo(() => {
    const raw = new TextEncoder().encode(spongeInput)
    const rem = raw.length % 136
    const padLen = 136 - rem
    const total = raw.length + padLen
    const padded = new Uint8Array(total)
    padded.set(raw)
    padded[raw.length] ^= 0x06
    padded[padded.length - 1] ^= 0x80
    const activeRateLanes = Math.min(17, Math.max(1, Math.ceil((raw.length + 1) / 8)))
    const toHex = (arr: Uint8Array) => Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join(' ')
    return {
      rawLen: raw.length,
      blocksCnt: total / 136,
      total,
      activeRateLanes,
      preview: `[0..19]: ${toHex(padded.slice(0, Math.min(20, padded.length)))} ... [${total - 8}..${total - 1}]: ${toHex(padded.slice(padded.length - 8))}`,
      digest: sha3_256Hex(spongeInput),
    }
  }, [spongeInput])

  const lattice = useMemo(() => {
    const q = 23
    const mod = (n: number) => ((n % q) + q) % q
    const A = [[4, 7], [9, 2]]
    const s2 = [0, 1]
    const t = [mod(A[0][0] * s10 + A[0][1] * s11 + s2[0]), mod(A[1][0] * s10 + A[1][1] * s11 + s2[1])]
    const w = [mod(A[0][0] * y0 + A[0][1] * y1), mod(A[1][0] * y0 + A[1][1] * y1)]
    const z = [y0 + latC * s10, y1 + latC * s11]
    const abort = Math.abs(z[0]) > 8 || Math.abs(z[1]) > 8
    const Az = [mod(A[0][0] * z[0] + A[0][1] * z[1]), mod(A[1][0] * z[0] + A[1][1] * z[1])]
    const wPrime = [mod(Az[0] - latC * t[0]), mod(Az[1] - latC * t[1])]
    const wMinusCs2 = [mod(w[0] - latC * s2[0]), mod(w[1] - latC * s2[1])]
    return { t, w, z, abort, wPrime, wMinusCs2, matched: wPrime[0] === wMinusCs2[0] && wPrime[1] === wMinusCs2[1] }
  }, [s10, s11, latC, y0, y1])

  let upstreamBroken = false

  return (
    <div className="ac-lab-panel">
      <div className="ac-callout">
        <div className="ac-callout-head">Core Blockchain Rule</div>
        <div className="ac-callout-body">
          Every block links backward via <code>PrevHash = SHA-3-256(Previous Block Header)</code>. Edit even one character in Block 1 and watch the Avalanche Effect break downstream hashes.
        </div>
      </div>

      <section className="ac-lab-card" aria-label="Interactive 4-Block Tamper Simulator">
        <h2 className="ac-card-title">Interactive 4-Block Tamper Simulator</h2>
        <div className="ac-chain-row">
          {blocks.map((blk, idx) => {
            const actualHash = sha3_256Hex(`${blk.height}|${blk.prev}|${blk.data}`)
            const prevMismatch =
              idx > 0 &&
              blk.prev !== sha3_256Hex(`${blocks[idx - 1].height}|${blocks[idx - 1].prev}|${blocks[idx - 1].data}`)
            const isBroken = upstreamBroken || actualHash !== blk.storedHash || prevMismatch
            if (isBroken) upstreamBroken = true
            return (
              <div key={blk.height} className={`ac-block-card ${isBroken ? 'broken' : ''}`}>
                <div className="ac-stage-top">
                  <strong>Block #{blk.height}</strong>
                  <span className={`ac-badge-status ${isBroken ? 'bad' : 'ok'}`}>
                    {isBroken ? 'BROKEN' : 'VALID'}
                  </span>
                </div>
                <div className="ac-field">
                  <label htmlFor={`blk-data-${blk.height}`}>Transactions / Data</label>
                  <textarea
                    id={`blk-data-${blk.height}`}
                    className="ac-textarea"
                    value={blk.data}
                    onChange={(e) => {
                      const val = e.target.value
                      setBlocks((prev) => prev.map((b, i) => (i === idx ? { ...b, data: val } : b)))
                    }}
                  />
                </div>
                <div className="ac-field">
                  <span className="ac-kpi-lbl">PrevHash</span>
                  <div className="ac-mono-box">{shortHex(blk.prev)}</div>
                </div>
                <div className="ac-field">
                  <span className="ac-kpi-lbl">Live Computed Hash</span>
                  <div className="ac-mono-box">{shortHex(actualHash)}</div>
                </div>
              </div>
            )
          })}
        </div>
        <div className="ac-atlas-actions">
          <button type="button" className="ac-btn primary" onClick={() => setBlocks((b) => sealBlocks(b))}>
            Re-seal All Blocks (Honest Consensus)
          </button>
          <button type="button" className="ac-btn secondary" onClick={() => setBlocks(sealBlocks(INITIAL_BLOCKS()))}>
            Reset Clean Example
          </button>
        </div>
      </section>

      <div className="ac-lab-grid-2">
        <section className="ac-lab-card" aria-label="SHA-3-256 Avalanche Visualizer">
          <h2 className="ac-card-title">SHA-3-256 Avalanche Visualizer (256 Bits)</h2>
          <div className="ac-field">
            <label htmlFor="lab-av-a">Input A</label>
            <input id="lab-av-a" type="text" className="ac-input" value={avA} onChange={(e) => setAvA(e.target.value)} />
          </div>
          <div className="ac-mono-box">{avalanche.ha}</div>
          <div className="ac-field">
            <label htmlFor="lab-av-b">Input B</label>
            <input id="lab-av-b" type="text" className="ac-input" value={avB} onChange={(e) => setAvB(e.target.value)} />
          </div>
          <div className="ac-mono-box">{avalanche.hb}</div>
          <p className="ac-card-desc">
            Bit Difference: <strong>{avalanche.pct}%</strong> ({avalanche.diffBits} / 256 bits flipped)
          </p>
          <div className="ac-bit-strip" role="img" aria-label={`${avalanche.diffBits} of 256 output bits flipped`}>
            {avalanche.bits.map((diff, i) => (
              <div key={i} className={`ac-bit-cell ${diff ? 'diff' : ''}`} />
            ))}
          </div>
        </section>

        <section className="ac-lab-card" aria-label="Wallet Address Deriver">
          <h2 className="ac-card-title">Wallet Address Deriver (HexToAddress)</h2>
          <p className="ac-card-desc">
            Hashes the 1,952-byte ML-DSA-65 public key using SHA-3-256 to derive a 32-byte ONX address.
          </p>
          <div className="ac-field">
            <label htmlFor="lab-pk-seed">Simulated Public Key Input</label>
            <input id="lab-pk-seed" type="text" className="ac-input" value={pkSeed} onChange={(e) => setPkSeed(e.target.value)} />
          </div>
          <div className="ac-field">
            <span className="ac-kpi-lbl">Canonical ONXC Format (onxc...)</span>
            <div className="ac-mono-box">onxc{addrDigest}</div>
          </div>
          <div className="ac-field">
            <span className="ac-kpi-lbl">Web3 Hex Format (0x...)</span>
            <div className="ac-mono-box">0x{addrDigest}</div>
          </div>
        </section>
      </div>

      <div className="ac-lab-grid-2">
        <section className="ac-lab-card" aria-label="Keccak Sponge Simulator">
          <h2 className="ac-card-title">Keccak-f[1600] Sponge Padding &amp; Lanes</h2>
          <div className="ac-field">
            <label htmlFor="lab-sp-input">Input Text</label>
            <input id="lab-sp-input" type="text" className="ac-input" value={spongeInput} onChange={(e) => setSpongeInput(e.target.value)} />
          </div>
          <div className="ac-stat-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="ac-stat-box"><span className="ac-stat-val">{sponge.rawLen} B</span><span className="ac-stat-label">Raw Bytes</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{sponge.blocksCnt}</span><span className="ac-stat-label">136B Rate Blocks</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">64 B</span><span className="ac-stat-label">Hidden Capacity</span></div>
          </div>
          <div className="ac-keccak-grid" role="img" aria-label="5 by 5 Keccak state matrix with 17 rate lanes and 8 capacity lanes">
            {Array.from({ length: 25 }, (_, lane) => {
              const isRate = lane < 17
              const isAbsorbed = isRate && lane < sponge.activeRateLanes
              const cls = isRate ? (isAbsorbed ? 'ac-keccak-lane absorbed' : 'ac-keccak-lane') : 'ac-keccak-lane cap'
              return (
                <div key={lane} className={cls}>
                  L{lane} {isRate ? 'R' : 'CAP'}
                </div>
              )
            })}
          </div>
          <div className="ac-mono-box">{sponge.preview}</div>
          <div className="ac-mono-box">{sponge.digest}</div>
        </section>

        <section className="ac-lab-card" aria-label="ML-DSA-65 Lattice Toy Signer">
          <h2 className="ac-card-title">ML-DSA-65 Lattice Sign &amp; Rejection (mod 23)</h2>
          <p className="ac-card-desc">
            Matrix <code>A = [[4,7],[9,2]]</code> mod 23 checking <code>|z| &lt;= 8</code> and verifying <code>Az - ct == w - cs2</code>.
          </p>
          <div className="ac-lab-grid-3">
            <div className="ac-field">
              <label htmlFor="lab-s10">Secret s1[0]</label>
              <input id="lab-s10" type="number" className="ac-input" value={s10} min={-2} max={2} onChange={(e) => setS10(Number(e.target.value) || 0)} />
            </div>
            <div className="ac-field">
              <label htmlFor="lab-s11">Secret s1[1]</label>
              <input id="lab-s11" type="number" className="ac-input" value={s11} min={-2} max={2} onChange={(e) => setS11(Number(e.target.value) || 0)} />
            </div>
            <div className="ac-field">
              <label htmlFor="lab-lat-c">Challenge c</label>
              <input id="lab-lat-c" type="number" className="ac-input" value={latC} min={1} max={2} onChange={(e) => setLatC(Number(e.target.value) || 1)} />
            </div>
          </div>
          <div className="ac-lab-grid-2">
            <div className="ac-field">
              <label htmlFor="lab-y0">Mask y[0] (try 10 for Abort)</label>
              <input id="lab-y0" type="number" className="ac-input" value={y0} min={-10} max={10} onChange={(e) => setY0(Number(e.target.value) || 0)} />
            </div>
            <div className="ac-field">
              <label htmlFor="lab-y1">Mask y[1]</label>
              <input id="lab-y1" type="number" className="ac-input" value={y1} min={-10} max={10} onChange={(e) => setY1(Number(e.target.value) || 0)} />
            </div>
          </div>
          <div className="ac-mono-box">
            <div>1. KeyGen: t = [{lattice.t[0]}, {lattice.t[1]}]</div>
            <div>
              2. Sign: w = [{lattice.w[0]}, {lattice.w[1]}], z = [{lattice.z[0]}, {lattice.z[1]}] —{' '}
              <strong>{lattice.abort ? 'ABORT & RETRY! (|z| > 8 leaks secret)' : 'REJECTION CHECK PASSED'}</strong>
            </div>
            <div>
              3. Verify: Az - ct = [{lattice.wPrime[0]}, {lattice.wPrime[1]}] == w - cs2 = [{lattice.wMinusCs2[0]}, {lattice.wMinusCs2[1]}] (Match: {String(lattice.matched)})
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}

export const TokenomicsLab: React.FC = () => {
  const [height, setHeight] = useState(1)
  const [onxcInput, setOnxcInput] = useState('2.5')
  const [nanoInput, setNanoInput] = useState('2500000000')
  const [stakeRatio, setStakeRatio] = useState(67)

  const HALVING_INTERVAL = 1_000_000
  const INITIAL_REWARD = 45
  const GENESIS_PREMINE = 10_000_000
  const MAX_SUPPLY = 100_000_000
  const BLOCKS_PER_YEAR = 15_778_800

  const blockReward = (h: number) => {
    if (h === 0) return 0
    const era = Math.floor((h - 1) / HALVING_INTERVAL)
    return era >= 32 ? 0 : INITIAL_REWARD / Math.pow(2, era)
  }

  const totalEmission = (h: number) => {
    if (h === 0) return 0
    let total = 0
    for (let era = 0; era < 32; era++) {
      const start = era * HALVING_INTERVAL + 1
      let end = start + HALVING_INTERVAL - 1
      if (start > h) break
      if (end > h) end = h
      total += (INITIAL_REWARD / Math.pow(2, era)) * (end - start + 1)
    }
    return total
  }

  const era = height === 0 ? 0 : Math.floor((height - 1) / HALVING_INTERVAL)
  const rew = blockReward(height)
  const emitted = totalEmission(height)
  const circ = Math.min(MAX_SUPPLY, GENESIS_PREMINE + emitted)
  const annualEmission = rew * BLOCKS_PER_YEAR
  const staked = circ * (stakeRatio / 100)
  const apy = staked > 0 ? (annualEmission / staked) * 100 : 0

  const W = 720
  const H = 190
  const padL = 46
  const padR = 26
  const padT = 22
  const padB = 30
  const innerW = W - padL - padR
  const innerH = H - padT - padB

  const pts = useMemo(() => {
    const arr: string[] = []
    for (let xh = 0; xh <= 8_000_000; xh += 250_000) {
      const s = Math.min(MAX_SUPPLY, GENESIS_PREMINE + totalEmission(xh))
      const x = padL + (xh / 8_000_000) * innerW
      const y = H - padB - (s / MAX_SUPPLY) * innerH
      arr.push(`${x.toFixed(1)},${y.toFixed(1)}`)
    }
    return arr.join(' ')
  }, [])

  const clampedH = Math.min(height, 8_000_000)
  const cx = padL + (clampedH / 8_000_000) * innerW
  const cy = H - padB - (circ / MAX_SUPPLY) * innerH

  return (
    <div className="ac-lab-panel">
      <div className="ac-lab-card">
        <h2 className="ac-card-title">Interactive Halving &amp; Hard-Cap Explorer</h2>
        <div className="ac-field">
          <label htmlFor="lab-tok-height">Block Height: {height.toLocaleString()}</label>
          <input
            id="lab-tok-height"
            type="range"
            min={0}
            max={8000000}
            step={50000}
            value={Math.min(height, 8000000)}
            onChange={(e) => setHeight(Number(e.target.value))}
          />
        </div>

        <div className="ac-era-strip">
          {[
            [0, 'Height 0 (Genesis)'],
            [1, 'Height 1 (Era 0)'],
            [1_000_000, '1,000,000'],
            [1_000_001, '1,000,001 (Era 1)'],
            [2_500_000, '2,500,000 (Era 2)'],
            [32_000_001, '32M+ (Post-Emission)'],
          ].map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              className={`ac-era-chip ${height === Number(val) ? 'active' : ''}`}
              onClick={() => setHeight(Number(val))}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="ac-stat-strip">
          <div className="ac-stat-box"><span className="ac-stat-val">{era >= 32 ? `${era} (0)` : era}</span><span className="ac-stat-label">Halving Era</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{rew.toFixed(4).replace(/\.?0+$/, '')} ONXC</span><span className="ac-stat-label">Block Reward</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(emitted).toLocaleString()} ONXC</span><span className="ac-stat-label">Emitted Rewards</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(circ).toLocaleString()} ONXC</span><span className="ac-stat-label">Circulating Supply</span></div>
        </div>

        <svg viewBox={`0 0 ${W} ${H}`} className="ac-chart-svg" role="img" aria-label="ONXC circulating supply curve approaching 100M hard cap">
          {[25, 50, 75, 100].map((pct) => {
            const gy = H - padB - (pct / 100) * innerH
            return (
              <g key={pct}>
                <line x1={padL} y1={gy} x2={W - padR} y2={gy} className={pct === 100 ? 'ac-svg-cap-line' : 'ac-svg-grid-line'} />
                <text x="6" y={gy + 4} className="ac-svg-axis">{pct}M</text>
              </g>
            )
          })}
          <polyline fill="none" stroke="var(--accent)" strokeWidth="3" points={pts} />
          <circle cx={cx} cy={cy} r="6.5" fill="var(--accent)" stroke="var(--bg-surface)" strokeWidth="2" />
          <text x={W - padR} y={H - 8} textAnchor="end" className="ac-svg-axis">8M Blocks</text>
        </svg>
      </div>

      <div className="ac-lab-grid-2">
        <div className="ac-lab-card">
          <h2 className="ac-card-title">ONXC &harr; nano-ONXC Unit Converter</h2>
          <div className="ac-field">
            <label htmlFor="lab-conv-onxc">Human ONXC</label>
            <input
              id="lab-conv-onxc"
              type="text"
              className="ac-input"
              value={onxcInput}
              onChange={(e) => {
                setOnxcInput(e.target.value)
                const v = parseFloat(e.target.value)
                if (!Number.isNaN(v) && v >= 0) setNanoInput(String(Math.round(v * 1_000_000_000)))
              }}
            />
          </div>
          <div className="ac-field">
            <label htmlFor="lab-conv-nano">Exact Chain nano-ONXC (uint64)</label>
            <input
              id="lab-conv-nano"
              type="text"
              className="ac-input"
              value={nanoInput}
              onChange={(e) => {
                setNanoInput(e.target.value)
                const v = parseFloat(e.target.value)
                if (!Number.isNaN(v) && v >= 0) setOnxcInput((v / 1_000_000_000).toFixed(9).replace(/\.?0+$/, ''))
              }}
            />
          </div>
          <p className="ac-card-desc">
            Float check: <code>0.1 + 0.2 = {String(0.1 + 0.2)}</code> — integer <code>nano-ONXC</code> avoids cross-CPU rounding drift.
          </p>
        </div>

        <div className="ac-lab-card">
          <h2 className="ac-card-title">Live Staking Yield Estimate</h2>
          <div className="ac-field">
            <label htmlFor="lab-stake-ratio">Network Staked Ratio: {stakeRatio}%</label>
            <input
              id="lab-stake-ratio"
              type="range"
              min={10}
              max={95}
              value={stakeRatio}
              onChange={(e) => setStakeRatio(Number(e.target.value))}
            />
          </div>
          <div className="ac-stat-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(annualEmission).toLocaleString()}</span><span className="ac-stat-label">Annual ONXC</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(staked).toLocaleString()}</span><span className="ac-stat-label">Staked ONXC</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{apy.toFixed(2)}%</span><span className="ac-stat-label">Est. APY</span></div>
          </div>
        </div>
      </div>
    </div>
  )
}

export const MempoolFeesLab: React.FC = () => {
  const BLOCK_GAS_LIMIT = 500_000_000
  const TARGET_GAS = 250_000_000
  const [baseFee, setBaseFee] = useState(10)
  const [gasUsed, setGasUsed] = useState(250_000_000)
  const [txGas, setTxGas] = useState(21)
  const [tier, setTier] = useState<'ultra' | 'standard' | 'fast'>('ultra')

  const [mpSeq, setMpSeq] = useState(5)
  const [sender, setSender] = useState('Alice')
  const [mpPrice, setMpPrice] = useState(15)
  const [mpGas, setMpGas] = useState(21)
  const [mpMsg, setMpMsg] = useState('Bob (ts=1) beats Carol (ts=3) on ties at GasPrice=12 (FIFO fairness).')
  const [mempool, setMempool] = useState([
    { sender: 'Bob', gasPrice: 12, gas: 21, ts: 1 },
    { sender: 'Alice', gasPrice: 20, gas: 21, ts: 2 },
    { sender: 'Carol', gasPrice: 12, gas: 500, ts: 3 },
    { sender: 'Dave', gasPrice: 10, gas: 50, ts: 4 },
  ])

  const computeNext = (cur: number, used: number) => {
    if (used === TARGET_GAS) return cur
    let maxDelta = Math.max(1, Math.floor(cur / 8))
    if (used > TARGET_GAS) {
      let d = Math.floor((cur * (used - TARGET_GAS)) / TARGET_GAS / 8)
      d = Math.min(maxDelta, Math.max(1, d))
      return cur + d
    }
    const d = Math.floor((cur * (TARGET_GAS - used)) / TARGET_GAS / 8)
    return d >= cur - 1 ? 1 : cur - d
  }

  const nextFee = computeNext(baseFee, gasUsed)
  const tipPerGas = tier === 'standard' ? Math.max(1, Math.floor(baseFee / 10)) : tier === 'fast' ? Math.max(1, Math.floor(baseFee / 2)) : 0
  const sortedMempool = [...mempool].sort((a, b) => (b.gasPrice !== a.gasPrice ? b.gasPrice - a.gasPrice : a.ts - b.ts))

  return (
    <div className="ac-lab-panel">
      <div className="ac-lab-grid-2">
        <section className="ac-lab-card">
          <h2 className="ac-card-title">EIP-1559 NextBaseFee Elasticity</h2>
          <div className="ac-field">
            <label htmlFor="lab-gas-used">Block Gas Used: {gasUsed.toLocaleString()} ({Math.round((gasUsed / BLOCK_GAS_LIMIT) * 100)}%)</label>
            <input id="lab-gas-used" type="range" min={0} max={BLOCK_GAS_LIMIT} step={25_000_000} value={gasUsed} onChange={(e) => setGasUsed(Number(e.target.value))} />
          </div>
          <div className="ac-stat-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="ac-stat-box"><span className="ac-stat-val">{baseFee}</span><span className="ac-stat-label">Current BaseFee</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{nextFee}</span><span className="ac-stat-label">Next BaseFee</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{nextFee - baseFee >= 0 ? `+${nextFee - baseFee}` : nextFee - baseFee}</span><span className="ac-stat-label">Delta (nano/gas)</span></div>
          </div>
          <div className="ac-atlas-actions">
            <button type="button" className="ac-btn primary" onClick={() => setBaseFee((cur) => computeNext(cur, gasUsed))}>Apply Block</button>
            <button type="button" className="ac-btn secondary" onClick={() => { setGasUsed(BLOCK_GAS_LIMIT); setBaseFee((c) => { let f = c; for (let i = 0; i < 5; i++) f = computeNext(f, BLOCK_GAS_LIMIT); return f }) }}>Simulate 5 Full Blocks</button>
            <button type="button" className="ac-btn ghost" onClick={() => { setBaseFee(10); setGasUsed(TARGET_GAS) }}>Reset = 10</button>
          </div>
        </section>

        <section className="ac-lab-card">
          <h2 className="ac-card-title">Fee Burn vs. Validator Tip Breakdown</h2>
          <div className="ac-field">
            <label htmlFor="lab-tx-type">Transaction Type</label>
            <select id="lab-tx-type" className="ac-select" value={txGas} onChange={(e) => setTxGas(Number(e.target.value))}>
              <option value={21}>TxTransfer (0x01) — 21 gas</option>
              <option value={50}>TxShield (0x06) — 50 gas</option>
              <option value={100}>TxUnshield (0x07) — 100 gas</option>
              <option value={150}>TxShieldedTransfer (0x08) — 150 gas</option>
              <option value={500}>TxCall (0x03) — 500 gas</option>
              <option value={5000}>TxDeploy (0x02) — 5,000 gas</option>
            </select>
          </div>
          <div className="ac-field">
            <label htmlFor="lab-fee-tier">Urgency Tier</label>
            <select id="lab-fee-tier" className="ac-select" value={tier} onChange={(e) => setTier(e.target.value as 'ultra' | 'standard' | 'fast')}>
              <option value="ultra">UltraLow (tip = 0)</option>
              <option value="standard">Standard (10% of BaseFee, min 1)</option>
              <option value="fast">Fast (50% of BaseFee, min 1)</option>
            </select>
          </div>
          <div className="ac-mono-box">
            Burned: {(txGas * baseFee).toLocaleString()} nano-ONXC | Validator Tip: {(txGas * tipPerGas).toLocaleString()} nano-ONXC | Total: {((txGas * (baseFee + tipPerGas)) / 1e9).toFixed(9)} ONXC
          </div>
        </section>
      </div>

      <section className="ac-lab-card">
        <h2 className="ac-card-title">Interactive Mempool Priority Max-Heap</h2>
        <div className="ac-lab-grid-3">
          <div className="ac-field">
            <label htmlFor="lab-mp-sender">Sender</label>
            <select id="lab-mp-sender" className="ac-select" value={sender} onChange={(e) => setSender(e.target.value)}>
              <option value="Alice">Alice</option>
              <option value="Bob">Bob</option>
              <option value="Carol">Carol</option>
              <option value="Dave">Dave</option>
            </select>
          </div>
          <div className="ac-field">
            <label htmlFor="lab-mp-price">GasPrice (nano-ONXC)</label>
            <input id="lab-mp-price" type="number" className="ac-input" min={1} value={mpPrice} onChange={(e) => setMpPrice(Math.max(1, Number(e.target.value) || 1))} />
          </div>
          <div className="ac-field">
            <label htmlFor="lab-mp-gas">GasLimit</label>
            <input id="lab-mp-gas" type="number" className="ac-input" min={21} value={mpGas} onChange={(e) => setMpGas(Math.max(21, Number(e.target.value) || 21))} />
          </div>
        </div>
        <div className="ac-atlas-actions">
          <button
            type="button"
            className="ac-btn primary"
            onClick={() => {
              const nextTs = mpSeq
              setMpSeq((s) => s + 1)
              setMempool((m) => [...m, { sender, gasPrice: mpPrice, gas: mpGas, ts: nextTs }])
              setMpMsg(`Admitted ${sender} tx at ${mpPrice} nano-ONXC/gas (ts=${nextTs}).`)
            }}
          >
            Submit to Mempool
          </button>
          <button
            type="button"
            className="ac-btn secondary"
            onClick={() => {
              if (sortedMempool.length === 0) return
              const packed = sortedMempool.slice(0, 2)
              const rest = sortedMempool.slice(2)
              setMempool(rest)
              setMpMsg(`Packed top transactions: ${packed.map((p) => `${p.sender}(${p.gasPrice})`).join(', ')}`)
            }}
          >
            Pack Next Block
          </button>
          <button
            type="button"
            className="ac-btn ghost"
            onClick={() => {
              setMpSeq(5)
              setMempool([
                { sender: 'Bob', gasPrice: 12, gas: 21, ts: 1 },
                { sender: 'Alice', gasPrice: 20, gas: 21, ts: 2 },
                { sender: 'Carol', gasPrice: 12, gas: 500, ts: 3 },
                { sender: 'Dave', gasPrice: 10, gas: 50, ts: 4 },
              ])
              setMpMsg('Reset mempool priority queue.')
            }}
          >
            Reset Queue
          </button>
        </div>
        <p className="ac-card-desc">{mpMsg}</p>
        <div className="ac-bar-list">
          {sortedMempool.map((tx, idx) => (
            <div key={tx.ts} className="ac-metric-row">
              <div className="ac-bar-top">
                <span className="ac-bar-label">#{idx + 1} {tx.sender} · gas={tx.gas}</span>
                <span className="ac-bar-stats"><strong>{tx.gasPrice} nano/gas</strong> (ts={tx.ts})</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
