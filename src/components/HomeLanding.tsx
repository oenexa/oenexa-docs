import React from 'react'
import type { DocsIndex } from '../utils/docPaths'

export interface HomeLandingProps {
  index: DocsIndex
  onSelectDoc: (path: string) => void
}

const FEATURED_TRACKS = [
  {
    badge: 'START HERE',
    title: 'Beginner Visual Curriculum (Ch. 1–12)',
    desc: 'Zero-jargon blockchain analogies, Keccak SHA-3-256 math, ML-DSA-65 lattices, EIP-1559 fees, SMTs, BFT finality, Turnstile privacy & OenexaVM.',
    docPath: 'README.md',
    cta: 'Open Academy Guide',
  },
  {
    badge: 'DEVELOPER PATH',
    title: '11-Stage Blockchain Engineering Track',
    desc: 'Structured mastery path from Go, WASM & Bitcoin UTXO/Ethereum fundamentals to DeFi AMMs, smart-contract security, and building a Layer-1 chain.',
    docPath: '00-developer-roadmap/01_programming_languages_and_oenexa_depth.md',
    cta: 'Start Stage 1',
  },
  {
    badge: 'NODE CORE',
    title: 'oenexa-node Exhaustive Technical Reference',
    desc: 'Code-backed engineering suite: block codec, consensus state machine, LevelDB storage, ADRs, threat model, checklists, and testing evidence.',
    docPath: 'node/README.md',
    cta: 'Browse Node Suite',
  },
  {
    badge: 'API & INTEGRATIONS',
    title: 'JSON-RPC 2.0, Rosetta 1.4.14 & OpenAPI 3.1',
    desc: 'Complete RPC method reference (onxc_* & eth_*), Coinbase Rosetta Data/Construction endpoints, CLI usage, and Bearer token security.',
    docPath: 'api/README.md',
    cta: 'Open API Docs',
  },
  {
    badge: 'INTERACTIVE SANDBOX',
    title: 'Visual Learning Studio (7 Live Labs)',
    desc: 'Run real client-side SHA-3-256 avalanche tests, scrub halving supply curves, trigger BFT slashing, verify Merkle sibling proofs, and test DeFi swaps.',
    href: '/visual-lab/index.html',
    cta: 'Launch Visual Studio',
  },
  {
    badge: 'GLOSSARY & OPS',
    title: 'A-to-Z Glossary, Operations & Runbooks',
    desc: 'Complete blockchain dictionary alongside oenexa-node operations guides, key-rotation runbooks, Prometheus alerts, and incident response procedures.',
    docPath: 'GLOSSARY.md',
    cta: 'Open Glossary',
  },
]

export const HomeLanding: React.FC<HomeLandingProps> = ({ index, onSelectDoc }) => {
  return (
    <div className="ac-home">
      <section className="ac-hero">
        <div className="ac-hero-kicker">OENEXA NODE, ONXC COIN &amp; BLOCKCHAIN ACADEMY</div>
        <h1 className="ac-hero-title">Master Post-Quantum Layer-1 Blockchain &amp; Node Engineering</h1>
        <p className="ac-hero-desc">
          Dedicated documentation portal strictly covering <code>oenexa-node</code> internals, <code>ONXC</code>{' '}
          cryptocurrency mechanics, post-quantum cryptography, interactive <code>SHA-3-256</code> Visual Learning Studio labs,
          JSON-RPC / Rosetta APIs, and node operations runbooks.
        </p>

        <div className="ac-hero-cta-row">
          <button
            type="button"
            className="ac-btn primary"
            onClick={() => onSelectDoc('01-foundations/01_what_is_blockchain_and_oenexa.md')}
          >
            📖 Start Chapter 1
          </button>
          <a href="/visual-lab/index.html" className="ac-btn secondary">
            🧪 Open Interactive Visual Lab
          </a>
          <button
            type="button"
            className="ac-btn ghost"
            onClick={() => onSelectDoc('node/README.md')}
          >
            ⚙️ Node Engineering Suite
          </button>
        </div>

        <div className="ac-stat-strip">
          <div className="ac-stat-box">
            <span className="ac-stat-val">{index.totalDocs}</span>
            <span className="ac-stat-label">Indexed Markdown Docs</span>
          </div>
          <div className="ac-stat-box">
            <span className="ac-stat-val">{index.sections.length}</span>
            <span className="ac-stat-label">Curated Knowledge Tracks</span>
          </div>
          <div className="ac-stat-box">
            <span className="ac-stat-val">7</span>
            <span className="ac-stat-label">Interactive Visual Labs</span>
          </div>
          <div className="ac-stat-box">
            <span className="ac-stat-val">FIPS 202/203/204</span>
            <span className="ac-stat-label">SHA-3 • ML-KEM • ML-DSA</span>
          </div>
        </div>
      </section>

      <section className="ac-track-grid" aria-label="Learning Tracks">
        {FEATURED_TRACKS.map((track) => (
          <div key={track.title} className="ac-track-card">
            <span className="ac-track-badge">{track.badge}</span>
            <h2 className="ac-track-title">{track.title}</h2>
            <p className="ac-track-desc">{track.desc}</p>
            {track.docPath ? (
              <button
                type="button"
                className="ac-track-link"
                onClick={() => onSelectDoc(track.docPath)}
              >
                {track.cta} →
              </button>
            ) : (
              <a href={track.href} className="ac-track-link">
                {track.cta} →
              </a>
            )}
          </div>
        ))}
      </section>

      <section className="ac-catalog">
        <h2 className="ac-catalog-heading">Node, Coin &amp; Blockchain Tracks ({index.totalDocs} Documents)</h2>
        <div className="ac-catalog-grid">
          {index.sections.map((section) => {
            const firstDoc = index.docs.find((d) => d.sectionId === section.id)
            return (
              <button
                key={section.id}
                type="button"
                className="ac-catalog-card"
                onClick={() => firstDoc && onSelectDoc(firstDoc.path)}
              >
                <div className="ac-catalog-card-top">
                  <span className="ac-catalog-card-title">{section.label}</span>
                  <span className="ac-catalog-pill">{section.count} docs</span>
                </div>
                {firstDoc && (
                  <p className="ac-catalog-preview">{firstDoc.excerpt || firstDoc.path}</p>
                )}
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
