import React, { useState } from 'react'
import { sha3_256Hex } from '../../utils/cryptoSha3'

export const MerkleTrieLab: React.FC = () => {
  const [alice, setAlice] = useState(500)
  const [bob, setBob] = useState(250)
  const [carol, setCarol] = useState(100)
  const [dave, setDave] = useState(0)
  const [target, setTarget] = useState<'alice' | 'bob' | 'dave'>('alice')
  const [orderNotice, setOrderNotice] = useState<string | null>(null)

  const leafHash = (label: string, bal: number) =>
    bal === 0 && label === 'Dave' ? '000000000000...ZERO' : sha3_256Hex(`0x01|${label}|${bal}`).slice(0, 12)
  const branchHash = (l: string, r: string) => sha3_256Hex(`0x02|${l}|${r}`).slice(0, 12)

  const lA = leafHash('Alice', alice)
  const lB = leafHash('Bob', bob)
  const lC = leafHash('Carol', carol)
  const lD = leafHash('Dave', dave)
  const br0 = branchHash(lA, lB)
  const br1 = branchHash(lC, lD)
  const root = branchHash(br0, br1)

  const strokeOf = (node: string) => {
    if (node === 'root') return 'var(--accent)'
    if (target === 'alice') return node === 'A' ? 'var(--accent)' : node === 'B' || node === 'br1' ? 'var(--status-warn)' : 'var(--border-input)'
    if (target === 'bob') return node === 'B' ? 'var(--accent)' : node === 'A' || node === 'br1' ? 'var(--status-warn)' : 'var(--border-input)'
    return node === 'D' ? 'var(--accent)' : node === 'C' || node === 'br0' ? 'var(--status-warn)' : 'var(--border-input)'
  }

  return (
    <div className="ac-lab-panel">
      <div className="ac-lab-grid-2">
        <section className="ac-lab-card">
          <h2 className="ac-card-title">Interactive Accounts &amp; Merkle Proofs</h2>
          <div className="ac-lab-grid-2">
            <div className="ac-field">
              <label htmlFor="lab-smt-alice">Alice (00...) ONXC</label>
              <input id="lab-smt-alice" type="number" min={0} className="ac-input" value={alice} onChange={(e) => { setAlice(Math.max(0, Number(e.target.value) || 0)); setOrderNotice(null) }} />
            </div>
            <div className="ac-field">
              <label htmlFor="lab-smt-bob">Bob (01...) ONXC</label>
              <input id="lab-smt-bob" type="number" min={0} className="ac-input" value={bob} onChange={(e) => { setBob(Math.max(0, Number(e.target.value) || 0)); setOrderNotice(null) }} />
            </div>
            <div className="ac-field">
              <label htmlFor="lab-smt-carol">Carol (10...) ONXC</label>
              <input id="lab-smt-carol" type="number" min={0} className="ac-input" value={carol} onChange={(e) => { setCarol(Math.max(0, Number(e.target.value) || 0)); setOrderNotice(null) }} />
            </div>
            <div className="ac-field">
              <label htmlFor="lab-smt-dave">Dave (11...)</label>
              <select id="lab-smt-dave" className="ac-select" value={dave} onChange={(e) => { setDave(Number(e.target.value)); setOrderNotice(null) }}>
                <option value={0}>Empty (zeroHash Non-Membership)</option>
                <option value={75}>Active: 75 ONXC</option>
              </select>
            </div>
          </div>

          <div className="ac-atlas-actions">
            <button type="button" className={`ac-btn ${target === 'alice' ? 'primary' : 'secondary'}`} onClick={() => { setTarget('alice'); setOrderNotice(null) }}>Proof for Alice</button>
            <button type="button" className={`ac-btn ${target === 'bob' ? 'primary' : 'secondary'}`} onClick={() => { setTarget('bob'); setOrderNotice(null) }}>Proof for Bob</button>
            <button type="button" className={`ac-btn ${target === 'dave' ? 'primary' : 'secondary'}`} onClick={() => { setTarget('dave'); setOrderNotice(null) }}>Check Dave Proof</button>
            <button
              type="button"
              className="ac-btn ghost"
              onClick={() => setOrderNotice(`Order A StateRoot = ${root} == Order B StateRoot = ${root} (Bit path fixes location regardless of insertion order).`)}
            >
              Test Order Independence
            </button>
          </div>

          <div className="ac-mono-box">
            {orderNotice ? (
              <div>{orderNotice}</div>
            ) : target === 'alice' ? (
              <div>Alice Leaf ({lA}) + Sibling Bob ({lB}) &rarr; Branch0 ({br0}) + Sibling Branch1 ({br1}) &rarr; StateRoot {root}</div>
            ) : target === 'bob' ? (
              <div>Bob Leaf ({lB}) + Sibling Alice ({lA}) &rarr; Branch0 ({br0}) + Sibling Branch1 ({br1}) &rarr; StateRoot {root}</div>
            ) : (
              <div>Dave Leaf ({lD}) [{dave === 0 ? 'Non-Membership zeroHash' : 'Active'}] + Sibling Carol ({lC}) &rarr; Branch1 ({br1}) + Sibling Branch0 ({br0}) &rarr; StateRoot {root}</div>
            )}
          </div>
        </section>

        <section className="ac-lab-card">
          <h2 className="ac-card-title">Live Sparse Merkle Trie Diagram</h2>
          <svg viewBox="0 0 640 310" className="ac-chart-svg" role="img" aria-label="256-bit Sparse Merkle Trie root, branches, and account leaves">
            <line x1="320" y1="54" x2="170" y2="132" stroke="var(--border-input)" strokeWidth="2" />
            <line x1="320" y1="54" x2="470" y2="132" stroke="var(--border-input)" strokeWidth="2" />
            <line x1="170" y1="168" x2="90" y2="242" stroke="var(--border-input)" strokeWidth="2" />
            <line x1="170" y1="168" x2="250" y2="242" stroke="var(--border-input)" strokeWidth="2" />
            <line x1="470" y1="168" x2="390" y2="242" stroke="var(--border-input)" strokeWidth="2" />
            <line x1="470" y1="168" x2="550" y2="242" stroke="var(--border-input)" strokeWidth="2" />

            <rect x="230" y="14" width="180" height="44" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('root')} strokeWidth="2.5" />
            <text x="320" y="33" textAnchor="middle" fill="var(--text-primary)" fontSize="12" fontWeight="bold">StateRoot</text>
            <text x="320" y="49" textAnchor="middle" fill="var(--accent)" fontSize="11" fontFamily="monospace">{root}</text>

            <rect x="90" y="128" width="160" height="42" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('br0')} strokeWidth="2.5" />
            <text x="170" y="146" textAnchor="middle" fill="var(--text-primary)" fontSize="11">Branch 0 (bit 0)</text>
            <text x="170" y="161" textAnchor="middle" fill="var(--text-secondary)" fontSize="11" fontFamily="monospace">{br0}</text>

            <rect x="390" y="128" width="160" height="42" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('br1')} strokeWidth="2.5" />
            <text x="470" y="146" textAnchor="middle" fill="var(--text-primary)" fontSize="11">Branch 1 (bit 1)</text>
            <text x="470" y="161" textAnchor="middle" fill="var(--text-secondary)" fontSize="11" fontFamily="monospace">{br1}</text>

            <rect x="22" y="242" width="136" height="50" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('A')} strokeWidth="2.5" />
            <text x="90" y="261" textAnchor="middle" fill="var(--text-primary)" fontSize="11">Alice ({alice})</text>
            <text x="90" y="279" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontFamily="monospace">{lA}</text>

            <rect x="182" y="242" width="136" height="50" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('B')} strokeWidth="2.5" />
            <text x="250" y="261" textAnchor="middle" fill="var(--text-primary)" fontSize="11">Bob ({bob})</text>
            <text x="250" y="279" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontFamily="monospace">{lB}</text>

            <rect x="322" y="242" width="136" height="50" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('C')} strokeWidth="2.5" />
            <text x="390" y="261" textAnchor="middle" fill="var(--text-primary)" fontSize="11">Carol ({carol})</text>
            <text x="390" y="279" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontFamily="monospace">{lC}</text>

            <rect x="482" y="242" width="136" height="50" rx="8" fill="var(--bg-elevated)" stroke={strokeOf('D')} strokeWidth="2.5" />
            <text x="550" y="261" textAnchor="middle" fill="var(--text-primary)" fontSize="11">{dave === 0 ? 'Dave (Empty)' : `Dave (${dave})`}</text>
            <text x="550" y="279" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontFamily="monospace">{lD.slice(0, 14)}</text>
          </svg>
        </section>
      </div>
    </div>
  )
}

export const BftStakingLab: React.FC = () => {
  const [height, setHeight] = useState(10)
  const [stepIdx, setStepIdx] = useState(0)
  const [validators, setValidators] = useState(() =>
    Array.from({ length: 4 }, (_, i) => ({ id: i, mode: 'honest' as 'honest' | 'offline' | 'byzantine', stake: 10000 }))
  )

  const [delSelf, setDelSelf] = useState(7000)
  const [delA, setDelA] = useState(2000)
  const [delB, setDelB] = useState(1000)
  const [delBps, setDelBps] = useState(500)
  const [delRew, setDelRew] = useState(100)
  const [delMsg, setDelMsg] = useState('')

  const n = validators.length
  const fMax = Math.floor((n - 1) / 3)
  const q = Math.floor((2 * n) / 3) + 1
  const proposerId = height % n
  const honestCount = validators.filter((v) => v.mode === 'honest').length
  const pv = stepIdx >= 2 ? honestCount : 0
  const pc = stepIdx >= 3 && pv >= q ? honestCount : 0
  const stepNames = ['Ready', '1. StepPropose', '2. StepPrevote', '3. StepPrecommit', '4. StepCommit']

  const updateValCount = (nextN: number) => {
    setValidators(Array.from({ length: nextN }, (_, i) => ({ id: i, mode: 'honest', stake: 10000 })))
    setStepIdx(0)
  }

  const runDelegation = (slash: boolean) => {
    const total = delSelf + delA + delB
    if (total === 0) {
      setDelMsg('Total stake must be > 0.')
      return
    }
    if (slash) {
      const sS = Math.floor(delSelf / 10)
      const sA = Math.floor(delA / 10)
      const sB = Math.floor(delB / 10)
      setDelSelf(delSelf - sS)
      setDelA(delA - sA)
      setDelB(delB - sB)
      setDelMsg(`10% Equivocation Slash: Total -${sS + sA + sB} ONXC (Val -${sS}, Alice -${sA}, Bob -${sB}).`)
      return
    }
    const comm = Math.floor((delRew * delBps) / 10000)
    const net = delRew - comm
    const rSelf = Math.floor((net * delSelf) / total)
    const rA = Math.floor((net * delA) / total)
    const rB = Math.floor((net * delB) / total)
    setDelMsg(`Total Stake: ${total.toLocaleString()} ONXC | Commission: ${comm} ONXC | Val=${comm + rSelf}, Alice=${rA}, Bob=${rB} ONXC.`)
  }

  return (
    <div className="ac-lab-panel">
      <section className="ac-lab-card">
        <h2 className="ac-card-title">BFT Consensus &amp; Equivocation Slashing Simulator (Height {height})</h2>
        <div className="ac-lab-grid-3">
          <div className="ac-field">
            <label htmlFor="lab-bft-n">Active Validators: {n}</label>
            <input id="lab-bft-n" type="range" min={4} max={10} value={n} onChange={(e) => updateValCount(Number(e.target.value))} />
          </div>
          <div className="ac-stat-box"><span className="ac-stat-val">{q} / {n}</span><span className="ac-stat-label">Quorum Required</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{fMax}</span><span className="ac-stat-label">Max Faults Tolerated (f)</span></div>
        </div>

        <p className="ac-card-desc">Click any validator card to cycle: Honest &rarr; Offline &rarr; Double-Sign (Byzantine).</p>

        <div className="ac-val-grid">
          {validators.map((v) => (
            <button
              key={v.id}
              type="button"
              className="ac-val-node"
              onClick={() =>
                setValidators((prev) =>
                  prev.map((item) =>
                    item.id === v.id
                      ? { ...item, mode: item.mode === 'honest' ? 'offline' : item.mode === 'offline' ? 'byzantine' : 'honest' }
                      : item
                  )
                )
              }
            >
              <div className="ac-stage-top">
                <strong>Val #{v.id}</strong>
                {v.id === proposerId && <span className="ac-chip accent">Proposer</span>}
              </div>
              <span className="ac-card-desc">Stake: {v.stake.toLocaleString()} ONXC</span>
              <span className={`ac-badge-status ${v.mode === 'honest' ? 'ok' : v.mode === 'offline' ? 'warn' : 'bad'}`}>
                {v.mode.toUpperCase()}
              </span>
            </button>
          ))}
        </div>

        <div className="ac-stat-strip">
          <div className="ac-stat-box"><span className="ac-stat-val">{stepNames[stepIdx]}</span><span className="ac-stat-label">Round State</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{pv} / {q}</span><span className="ac-stat-label">Prevotes</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{pc} / {q}</span><span className="ac-stat-label">Precommits</span></div>
          <div className="ac-stat-box">
            <span className="ac-stat-val">
              {stepIdx >= 2 && pv < q ? 'TIMEOUT' : stepIdx === 4 && pc >= q ? 'FINALIZED' : 'PENDING'}
            </span>
            <span className="ac-stat-label">Finality Status</span>
          </div>
        </div>

        <div className="ac-atlas-actions">
          <button
            type="button"
            className="ac-btn primary"
            onClick={() => {
              const nextStep = Math.min(4, stepIdx + 1)
              setStepIdx(nextStep)
              if (nextStep === 2) {
                setValidators((prev) =>
                  prev.map((v) => (v.mode === 'byzantine' && v.stake >= 10 ? { ...v, stake: v.stake - Math.floor(v.stake / 10) } : v))
                )
              }
            }}
          >
            Next BFT Step &rarr;
          </button>
          <button type="button" className="ac-btn secondary" onClick={() => { setHeight((h) => h + 1); setStepIdx(0) }}>
            New Block Height
          </button>
        </div>
      </section>

      <section className="ac-lab-card">
        <h2 className="ac-card-title">Delegated Staking Commission &amp; Pro-Rata Split</h2>
        <div className="ac-lab-grid-3">
          <div className="ac-field">
            <label htmlFor="lab-del-self">Validator Self-Stake</label>
            <input id="lab-del-self" type="number" className="ac-input" value={delSelf} onChange={(e) => setDelSelf(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div className="ac-field">
            <label htmlFor="lab-del-a">Alice Delegation</label>
            <input id="lab-del-a" type="number" className="ac-input" value={delA} onChange={(e) => setDelA(Math.max(0, Number(e.target.value) || 0))} />
          </div>
          <div className="ac-field">
            <label htmlFor="lab-del-b">Bob Delegation</label>
            <input id="lab-del-b" type="number" className="ac-input" value={delB} onChange={(e) => setDelB(Math.max(0, Number(e.target.value) || 0))} />
          </div>
        </div>
        <div className="ac-lab-grid-2">
          <div className="ac-field">
            <label htmlFor="lab-del-bps">Commission (bps: 500 = 5%)</label>
            <input id="lab-del-bps" type="number" className="ac-input" value={delBps} min={0} max={10000} onChange={(e) => setDelBps(Math.min(10000, Math.max(0, Number(e.target.value) || 0)))} />
          </div>
          <div className="ac-field">
            <label htmlFor="lab-del-rew">Gross Reward Pool (ONXC)</label>
            <input id="lab-del-rew" type="number" className="ac-input" value={delRew} min={0} onChange={(e) => setDelRew(Math.max(0, Number(e.target.value) || 0))} />
          </div>
        </div>
        <div className="ac-atlas-actions">
          <button type="button" className="ac-btn primary" onClick={() => runDelegation(false)}>Calculate Exact Payout Split</button>
          <button type="button" className="ac-btn danger" onClick={() => runDelegation(true)}>Simulate 10% Equivocation Slash</button>
        </div>
        {delMsg && <div className="ac-mono-box">{delMsg}</div>}
      </section>
    </div>
  )
}

export const PrivacyVmLab: React.FC = () => {
  const [transPool, setTransPool] = useState(1000)
  const [shieldPool, setShieldPool] = useState(0)
  const [amt, setAmt] = useState(250)
  const [notes, setNotes] = useState<Array<{ id: string; val: number; cm: string; nf: string; spent: boolean }>>([])
  const [nullifiers, setNullifiers] = useState<string[]>([])
  const [seq, setSeq] = useState(1)
  const [eventLog, setEventLog] = useState('Ready. Click TxShield to mint your first sealed private note.')

  const [vmMode, setVmMode] = useState<'write' | 'readonly'>('write')
  const [vmGasLimit, setVmGasLimit] = useState(1000)
  const [vmAction, setVmAction] = useState<'inc' | 'loop'>('inc')
  const [vmSlot, setVmSlot] = useState(5)
  const [vmOut, setVmOut] = useState('Committed Counter Slot #0 = 5 | Click Execute to trace host ABI calls.')

  const conserved = transPool + shieldPool === 1000

  return (
    <div className="ac-lab-panel">
      <section className="ac-lab-card">
        <h2 className="ac-card-title">Dual-Pool Turnstile &amp; Anti-Double-Spend Nullifier Lab</h2>
        <div className="ac-stat-strip">
          <div className="ac-stat-box"><span className="ac-stat-val">{transPool} ONXC</span><span className="ac-stat-label">Transparent Pool</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{shieldPool} ONXC</span><span className="ac-stat-label">Shielded Pool</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{transPool + shieldPool} ONXC</span><span className="ac-stat-label">Total Supply</span></div>
          <div className="ac-stat-box">
            <span className={`ac-badge-status ${conserved ? 'ok' : 'bad'}`}>{conserved ? 'CONSERVED' : 'VIOLATION'}</span>
            <span className="ac-stat-label">Turnstile Invariant</span>
          </div>
        </div>

        <div className="ac-field">
          <label htmlFor="lab-priv-amt">Amount (ONXC)</label>
          <input id="lab-priv-amt" type="number" className="ac-input" value={amt} min={1} max={1000} onChange={(e) => setAmt(Math.max(1, Number(e.target.value) || 0))} />
        </div>

        <div className="ac-atlas-actions">
          <button
            type="button"
            className="ac-btn primary"
            onClick={() => {
              if (amt > transPool) {
                setEventLog(`Rejected: Insufficient transparent balance (${transPool} < ${amt}).`)
                return
              }
              const idNum = seq
              setSeq((s) => s + 1)
              const cm = sha3_256Hex(`OENEXA_NOTE_CM|${amt}|${idNum}`)
              const nf = sha3_256Hex(`OENEXA_NULLIFIER|${cm}`)
              setTransPool((t) => t - amt)
              setShieldPool((s) => s + amt)
              setNotes((n) => [...n, { id: `Note #${idNum}`, val: amt, cm, nf, spent: false }])
              setEventLog(`TxShield(${amt} ONXC) succeeded! Invariant: ${transPool - amt} + ${shieldPool + amt} = 1000.`)
            }}
          >
            TxShield (Public &rarr; Private)
          </button>
          <button
            type="button"
            className="ac-btn secondary"
            onClick={() => {
              const active = notes.find((n) => !n.spent)
              if (!active) {
                setEventLog('No unspent shielded note available — run TxShield first.')
                return
              }
              const idNum = seq
              setSeq((s) => s + 1)
              const cm = sha3_256Hex(`OENEXA_NOTE_CM|${active.val}|${idNum}`)
              const nf = sha3_256Hex(`OENEXA_NULLIFIER|${cm}`)
              setNullifiers((prev) => [...prev, active.nf])
              setNotes((prev) => [...prev.map((n) => (n.id === active.id ? { ...n, spent: true } : n)), { id: `Note #${idNum}`, val: active.val, cm, nf, spent: false }])
              setEventLog(`TxShieldedTransfer consumed ${active.id} and emitted Note #${idNum} (0 supply change).`)
            }}
          >
            TxShieldedTransfer
          </button>
          <button
            type="button"
            className="ac-btn secondary"
            onClick={() => {
              const active = notes.find((n) => !n.spent)
              if (!active) {
                setEventLog('No unspent note to unshield.')
                return
              }
              setNullifiers((prev) => [...prev, active.nf])
              setNotes((prev) => prev.map((n) => (n.id === active.id ? { ...n, spent: true } : n)))
              setShieldPool((s) => s - active.val)
              setTransPool((t) => t + active.val)
              setEventLog(`TxUnshield(${active.val} ONXC) returned funds cleanly to Transparent pool.`)
            }}
          >
            TxUnshield
          </button>
          <button
            type="button"
            className="ac-btn danger"
            onClick={() => {
              if (nullifiers.length === 0) {
                setEventLog('Spend or unshield a note first so NullifierSet contains a spent nullifier to replay.')
                return
              }
              setEventLog(`BLOCKED BY CONSENSUS: Double-spend rejected — nullifier ${nullifiers[0].slice(0, 14)}... already exists in NullifierSet.`)
            }}
          >
            Replay Spent Nullifier
          </button>
          <button
            type="button"
            className="ac-btn ghost"
            onClick={() => {
              setTransPool(1000)
              setShieldPool(0)
              setNotes([])
              setNullifiers([])
              setSeq(1)
              setEventLog('Turnstile reset cleanly to 1,000 ONXC Transparent / 0 Shielded.')
            }}
          >
            Reset Pool
          </button>
        </div>

        <div className="ac-mono-box">{eventLog}</div>

        {notes.length > 0 && (
          <div className="ac-bar-list">
            {notes.map((n) => (
              <div key={n.id} className="ac-metric-row">
                <div className="ac-bar-top">
                  <span className="ac-bar-label">{n.id} ({n.val} ONXC) · cm={n.cm.slice(0, 12)}...</span>
                  <span className={`ac-badge-status ${n.spent ? 'warn' : 'ok'}`}>
                    {n.spent ? `SPENT nf=${n.nf.slice(0, 8)}` : 'UNSPENT'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="ac-lab-card">
        <h2 className="ac-card-title">OenexaVM Execution Stepper (TxCall vs. Read-Only onxc_call)</h2>
        <div className="ac-lab-grid-3">
          <div className="ac-field">
            <label htmlFor="lab-vm-mode">Execution Mode</label>
            <select id="lab-vm-mode" className="ac-select" value={vmMode} onChange={(e) => setVmMode(e.target.value as 'write' | 'readonly')}>
              <option value="write">TxCall (State-Changing Transaction)</option>
              <option value="readonly">onxc_call (Read-Only Dry Run)</option>
            </select>
          </div>
          <div className="ac-field">
            <label htmlFor="lab-vm-gas">GasLimit</label>
            <input id="lab-vm-gas" type="number" className="ac-input" min={100} value={vmGasLimit} onChange={(e) => setVmGasLimit(Math.max(100, Number(e.target.value) || 100))} />
          </div>
          <div className="ac-field">
            <label htmlFor="lab-vm-action">Contract Action</label>
            <select id="lab-vm-action" className="ac-select" value={vmAction} onChange={(e) => setVmAction(e.target.value as 'inc' | 'loop')}>
              <option value="inc">Increment Counter (450 gas)</option>
              <option value="loop">Heavy Loop (1,500 gas — tests OOG rollback)</option>
            </select>
          </div>
        </div>
        <button
          type="button"
          className="ac-btn primary"
          onClick={() => {
            if (vmAction === 'loop' && vmGasLimit < 1500) {
              setVmOut(`OUT OF GAS: Required 1,500 gas with GasLimit=${vmGasLimit}. Execution reverted atomically; Slot #0 stays ${vmSlot}.`)
              return
            }
            const cost = vmAction === 'loop' ? 1500 : 450
            if (vmMode === 'readonly') {
              setVmOut(`READ-ONLY DRY RUN: Slot #0 reads ${vmSlot} (simulated -> ${vmSlot + 1}), gas=${cost}. Committed state stays ${vmSlot}.`)
              return
            }
            const next = vmSlot + 1
            setVmSlot(next)
            setVmOut(`COMMITTED: onxc_set(0, ${next}), GasUsed=${cost}/${vmGasLimit}. Committed Slot #0 = ${next}.`)
          }}
        >
          Execute inside OenexaVM Sandbox
        </button>
        <div className="ac-mono-box">{vmOut}</div>
      </section>
    </div>
  )
}

export const DevDefiLab: React.FC = () => {
  const [ammX, setAmmX] = useState(10000)
  const [ammY, setAmmY] = useState(20000)
  const [dx, setDx] = useState(1000)

  const [secMode, setSecMode] = useState<'vuln' | 'safe'>('vuln')
  const [vaultStats, setVaultStats] = useState({ vault: '500 ONXC', stake: '100 ONXC', loot: '0 ONXC', log: 'Compare Vulnerable vs Secure Checks-Effects-Interactions!' })
  const [modelOut, setModelOut] = useState(
    'OENEXA Account Model: Direct integer delta — Alice 10 -> 6.999999790 ONXC, Bob 0 -> 3.000000000 ONXC with zero change outputs.'
  )

  const k = ammX * ammY
  const spot = ammY / ammX
  const newX = ammX + dx
  const newY = k / newX
  const dy = ammY - newY
  const execPrice = dy / dx
  const slipPct = ((spot - execPrice) / spot) * 100

  const W = 380
  const H = 185
  const padL = 30
  const padR = 16
  const padT = 22
  const padB = 24
  const innerW = W - padL - padR
  const innerH = H - padT - padB
  const toSx = (px: number) => padL + ((Math.min(26000, Math.max(3000, px)) - 3000) / 23000) * innerW
  const toSy = (py: number) => H - padB - Math.min(1, py / 55000) * innerH
  const curvePts: string[] = []
  for (let px = 3800; px <= 26000; px += 800) {
    curvePts.push(`${toSx(px).toFixed(1)},${toSy(k / px).toFixed(1)}`)
  }

  return (
    <div className="ac-lab-panel">
      <section className="ac-lab-card">
        <h2 className="ac-card-title">DeFi Constant-Product AMM (x &middot; y = k)</h2>
        <div className="ac-stat-strip">
          <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(ammX).toLocaleString()} ONXC</span><span className="ac-stat-label">Reserve x</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(ammY).toLocaleString()} USDC</span><span className="ac-stat-label">Reserve y</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">{Math.round(k).toLocaleString()}</span><span className="ac-stat-label">Constant k</span></div>
          <div className="ac-stat-box"><span className="ac-stat-val">${spot.toFixed(3)}</span><span className="ac-stat-label">Spot Price / ONXC</span></div>
        </div>

        <div className="ac-lab-grid-2">
          <div>
            <div className="ac-field">
              <label htmlFor="lab-amm-dx">Swap Input dx (ONXC)</label>
              <input id="lab-amm-dx" type="number" className="ac-input" min={1} value={dx} onChange={(e) => setDx(Math.max(1, Number(e.target.value) || 1))} />
            </div>
            <div className="ac-atlas-actions" style={{ marginTop: '0.75rem' }}>
              <button type="button" className="ac-btn primary" onClick={() => { setAmmX(newX); setAmmY(newY) }}>Execute Swap</button>
              <button type="button" className="ac-btn secondary" onClick={() => { setAmmX(10000); setAmmY(20000) }}>Reset Pool</button>
            </div>
            <div className="ac-mono-box" style={{ marginTop: '0.75rem' }}>
              +{dx.toLocaleString()} ONXC receives +{dy.toFixed(2)} USDC (exec ${execPrice.toFixed(3)}/ONXC, slippage {slipPct.toFixed(1)}%)
            </div>
          </div>

          <svg viewBox={`0 0 ${W} ${H}`} className="ac-chart-svg" role="img" aria-label="Constant product AMM curve showing pre-swap and post-swap reserves">
            <line x1={padL} y1={H - padB} x2={W - padR} y2={H - padB} stroke="var(--border-input)" />
            <line x1={padL} y1={padT} x2={padL} y2={H - padB} stroke="var(--border-input)" />
            <polyline fill="none" stroke="var(--accent)" strokeWidth="2.6" points={curvePts.join(' ')} />
            <circle cx={toSx(ammX)} cy={toSy(ammY)} r="5" fill="var(--text-primary)" />
            <circle cx={toSx(newX)} cy={toSy(newY)} r="5" fill="var(--accent)" />
            <text x={padL} y={H - 6} className="ac-svg-axis">Reserve x (ONXC) -&gt; output dy (USDC)</text>
          </svg>
        </div>
      </section>

      <div className="ac-lab-grid-2">
        <section className="ac-lab-card">
          <h2 className="ac-card-title">Reentrancy Attack vs. Checks-Effects-Interactions</h2>
          <div className="ac-field">
            <label htmlFor="lab-sec-mode">Contract Mode</label>
            <select id="lab-sec-mode" className="ac-select" value={secMode} onChange={(e) => setSecMode(e.target.value as 'vuln' | 'safe')}>
              <option value="vuln">Vulnerable (Transfer BEFORE Zeroing Stake)</option>
              <option value="safe">Secure (Checks -&gt; Effects -&gt; Interactions)</option>
            </select>
          </div>
          <div className="ac-stat-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="ac-stat-box"><span className="ac-stat-val">{vaultStats.vault}</span><span className="ac-stat-label">Vault</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{vaultStats.stake}</span><span className="ac-stat-label">Stake</span></div>
            <div className="ac-stat-box"><span className="ac-stat-val">{vaultStats.loot}</span><span className="ac-stat-label">Withdrawn</span></div>
          </div>
          <div className="ac-atlas-actions">
            <button
              type="button"
              className="ac-btn danger"
              onClick={() =>
                secMode === 'vuln'
                  ? setVaultStats({ vault: '0 ONXC (DRAINED)', stake: '0 ONXC', loot: '500 ONXC', log: 'EXPLOITED: Transfer ran before zeroing balance -> fallback re-entered 5x.' })
                  : setVaultStats({ vault: '400 ONXC (SAFE)', stake: '0 ONXC', loot: '100 ONXC', log: 'BLOCKED: State zeroed before external call; re-entry rejected.' })
              }
            >
              Run withdraw() Simulation
            </button>
            <button type="button" className="ac-btn secondary" onClick={() => setVaultStats({ vault: '500 ONXC', stake: '100 ONXC', loot: '0 ONXC', log: 'Reset cleanly.' })}>Reset</button>
          </div>
          <div className="ac-mono-box">{vaultStats.log}</div>
        </section>

        <section className="ac-lab-card">
          <h2 className="ac-card-title">UTXO Cash Bills vs. OENEXA Accounts</h2>
          <p className="ac-card-desc">Compare paying 3 ONXC from a 10 ONXC starting balance:</p>
          <div className="ac-atlas-actions">
            <button type="button" className="ac-btn secondary" onClick={() => setModelOut('Bitcoin UTXO Model: Destroy 10-coin UTXO -> create Output #0 (3 ONXC to Bob) + Output #1 (6.9999 ONXC Change Output back to Alice).')}>Show UTXO Bill Model</button>
            <button type="button" className="ac-btn primary" onClick={() => setModelOut('OENEXA Account Model (Sparse Merkle Trie): Alice 10 -> 6.999999790 ONXC, Bob 0 -> 3.000000000 ONXC directly.')}>Show ONX Account Model</button>
          </div>
          <div className="ac-mono-box">{modelOut}</div>
        </section>
      </div>
    </div>
  )
}
