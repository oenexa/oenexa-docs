import React from 'react'
import type { DocsIndex } from '../utils/docPaths'
import { VisualArchitectureAtlas } from './VisualArchitectureAtlas'
import { CurriculumTelemetryDeck } from './CurriculumTelemetryDeck'
import { MathDeepDiveLab } from './MathDeepDiveLab'

export interface HomeLandingProps {
  index: DocsIndex
  onSelectDoc: (path: string) => void
}

const FEATURED_TRACKS = [
  {
    badge: 'START HERE',
    accent: 'cyan',
    title: 'Beginner Visual Curriculum (Ch. 1–12)',
    desc: 'Zero-jargon blockchain analogies, Keccak SHA-3-256 math, ML-DSA-65 lattices, EIP-1559 fees, SMTs, BFT finality, Turnstile privacy & OenexaVM.',
    docPath: 'README.md',
    cta: 'Open Academy Guide',
  },
  {
    badge: 'DEVELOPER PATH',
    accent: 'indigo',
    title: '11-Stage Blockchain Engineering Track',
    desc: 'Structured mastery path from Go, WASM & Bitcoin UTXO/Ethereum fundamentals to DeFi AMMs, smart-contract security, and building a Layer-1 chain.',
    docPath: '00-developer-roadmap/01_programming_languages_and_oenexa_depth.md',
    cta: 'Start Stage 1',
  },
  {
    badge: 'NODE CORE',
    accent: 'emerald',
    title: 'oenexa-node Exhaustive Technical Reference',
    desc: 'Code-backed engineering suite: block codec, consensus state machine, LevelDB storage, ADRs, threat model, checklists, and testing evidence.',
    docPath: 'node/README.md',
    cta: 'Browse Node Suite',
  },
  {
    badge: 'API & INTEGRATIONS',
    accent: 'sky',
    title: 'JSON-RPC 2.0, Rosetta 1.4.14 & OpenAPI 3.1',
    desc: 'Complete RPC method reference (onxc_* & eth_*), Coinbase Rosetta Data/Construction endpoints, CLI usage, and Bearer token security.',
    docPath: 'api/README.md',
    cta: 'Open API Docs',
  },
  {
    badge: 'INTERACTIVE SANDBOX',
    accent: 'amber',
    title: 'Visual Learning Studio (7 Live Labs)',
    desc: 'Run real client-side SHA-3-256 avalanche tests, scrub halving supply curves, trigger BFT slashing, verify Merkle sibling proofs, and test DeFi swaps.',
    href: '/visual-lab/index.html',
    cta: 'Launch Visual Studio',
  },
  {
    badge: 'GLOSSARY & OPS',
    accent: 'violet',
    title: 'A-to-Z Glossary, Operations & Runbooks',
    desc: 'Complete blockchain dictionary alongside oenexa-node operations guides, key-rotation runbooks, Prometheus alerts, and incident response procedures.',
    docPath: 'GLOSSARY.md',
    cta: 'Open Glossary',
  },
]

const SECTION_ACCENTS: Record<string, string> = {
  overview: 'cyan',
  'roadmap-foundations': 'sky',
  cryptography: 'indigo',
  'tx-state': 'amber',
  consensus: 'emerald',
  'privacy-contracts': 'violet',
  'labs-mastery': 'indigo',
  'node-suite': 'cyan',
  'api-contracts': 'sky',
  'architecture-node': 'emerald',
  'ops-testing': 'amber',
}

export const HomeLanding: React.FC<HomeLandingProps> = ({ index, onSelectDoc }) => {
  return (
    <div className="ac-home">
      <section className="ac-hero">
        <div className="ac-hero-glow" aria-hidden="true" />
        <div className="ac-hero-kicker">OENEXA NODE, ONXC COIN &amp; BLOCKCHAIN ACADEMY</div>
        <h1 className="ac-hero-title">Master Post-Quantum Layer-1 Blockchain &amp; Node Engineering</h1>
        <p className="ac-hero-desc">
          Dedicated visual documentation portal strictly covering <code>oenexa-node</code> internals,{' '}
          <code>ONXC</code> cryptocurrency mechanics, post-quantum cryptography, typeset protocol mathematics,
          interactive <code>Mermaid</code> blueprints, JSON-RPC / Rosetta APIs, and production operations runbooks.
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
            <span className="ac-stat-val">
              {index.totals?.diagrams ?? 0} Diagrams • {index.totals?.tables ?? 0} Tables
            </span>
            <span className="ac-stat-label">Structured Visuals &amp; Live 7-Tab Lab</span>
          </div>
          <div className="ac-stat-box">
            <span className="ac-stat-val">FIPS 202/203/204</span>
            <span className="ac-stat-label">SHA-3 • ML-KEM • ML-DSA</span>
          </div>
        </div>
      </section>

      <VisualArchitectureAtlas onSelectDoc={onSelectDoc} />

      <CurriculumTelemetryDeck index={index} onSelectDoc={onSelectDoc} />

      <MathDeepDiveLab onSelectDoc={onSelectDoc} />

      <section aria-label="Featured Learning Paths">
        <h2 className="ac-section-heading">Featured Learning Tracks</h2>
        <div className="ac-track-grid">
          {FEATURED_TRACKS.map((track) => (
            <div key={track.title} className={`ac-track-card accent-${track.accent}`}>
              <span className="ac-track-badge">{track.badge}</span>
              <h3 className="ac-track-title">{track.title}</h3>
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
        </div>
      </section>

      <section className="ac-catalog">
        <h2 className="ac-section-heading">Node, Coin &amp; Blockchain Tracks ({index.totalDocs} Documents)</h2>
        <div className="ac-catalog-grid">
          {index.sections.map((section) => {
            const firstDoc = index.docs.find((d) => d.sectionId === section.id)
            const accent = SECTION_ACCENTS[section.id] ?? 'cyan'
            return (
              <button
                key={section.id}
                type="button"
                className={`ac-catalog-card accent-${accent}`}
                onClick={() => firstDoc && onSelectDoc(firstDoc.path)}
              >
                <div className="ac-catalog-card-top">
                  <span className="ac-catalog-card-title">{section.label}</span>
                  <span className="ac-catalog-pill">{section.count} docs</span>
                </div>
                <div className="ac-catalog-visuals">
                  {section.diagrams > 0 && <span>{section.diagrams} diagrams</span>}
                  {section.tables > 0 && <span>{section.tables} tables</span>}
                  {section.equations > 0 && <span>{section.equations} eqs</span>}
                  <span>{section.minutes} min</span>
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
