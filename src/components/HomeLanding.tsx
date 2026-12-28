import React, { useState } from 'react'
import type { DocsIndex } from '../utils/docPaths'
import {
  LAB_CATALOG,
  docPathToRoute,
  isCurriculumDoc,
  isReferenceDoc,
} from '../utils/routes'
import { HomeWorkbench } from './HomeWorkbench'
import {
  ArrowRightIcon,
  BookIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  FlaskIcon,
  ServerIcon,
} from './Icons'

export interface HomeLandingProps {
  index: DocsIndex
  completedPaths: string[]
  lastDocPath: string | null
  storageAvailable: boolean
  onSelectDoc: (path: string) => void
  onNavigate: (path: string) => void
}

const FOUR_LAYERS = [
  {
    step: '01 · ANALOGY',
    title: 'Everyday Intuition',
    desc: 'Start with shared notebooks, tamper-evident hashes, and cash vs. accounts before jargon.',
  },
  {
    step: '02 · DIAGRAM',
    title: 'Mermaid Blueprints',
    desc: 'Trace interactive flowcharts, BFT sequences, and state machines rendered inside every chapter.',
  },
  {
    step: '03 · WORKED MATH',
    title: 'Concrete Arithmetic',
    desc: 'Verify exact nano-ONXC integers, BaseFee elasticity, lattice vectors, and quorum proofs.',
  },
  {
    step: '04 · VISUAL LAB',
    title: 'Live Browser Sandbox',
    desc: 'Break blocks, trigger 10% slashing, and replay nullifiers with real FIPS 202 SHA-3-256.',
  },
]

const DEVELOPER_PATH_STAGES = [
  {
    stage: '01',
    title: 'Programming Languages (Go & WASM)',
    desc: 'Why OENEXA runs consensus in Go and smart contracts in deterministic WebAssembly.',
    docPath: '00-developer-roadmap/01_programming_languages_and_oenexa_depth.md',
  },
  {
    stage: '02',
    title: 'Post-Quantum Cryptography',
    desc: 'SHA-3-256 Keccak sponge, ML-DSA-65 lattice signatures, ML-KEM-768, and Argon2id keystores.',
    docPath: '02-cryptography/01_hashing_and_addresses.md',
  },
  {
    stage: '03',
    title: 'Bitcoin Basics & UTXO Model',
    desc: 'Compare cash-bill UTXOs against OENEXA’s account-based Sparse Merkle Trie.',
    docPath: '07-developer-mastery/01_bitcoin_basics_and_utxo_vs_accounts.md',
  },
  {
    stage: '04',
    title: 'Ethereum & Web3 Concepts',
    desc: 'World state, nonces, EIP-1559 gas pricing, and JSON-RPC compatibility.',
    docPath: '07-developer-mastery/02_ethereum_evm_and_web3_concepts.md',
  },
  {
    stage: '05',
    title: 'Solidity & WASM Bridge',
    desc: 'Mapping contract state, modifiers, and events onto OenexaVM host ABI calls.',
    docPath: '07-developer-mastery/03_solidity_basics_and_wasm_bridge.md',
  },
  {
    stage: '06',
    title: 'Smart Contracts (OenexaVM)',
    desc: 'Pure-Go wazero sandboxing, gas metering, and M-of-N post-quantum multisig.',
    docPath: '05-privacy-contracts-and-scaling/02_smart_contracts_wasm_vm.md',
  },
  {
    stage: '07',
    title: 'Web3 Projects & dApps',
    desc: 'Full-stack wallets, treasury workflows, and Rosetta custody integration.',
    docPath: '07-developer-mastery/04_web3_projects_and_dapp_architecture.md',
  },
  {
    stage: '08',
    title: 'Blockchain & Contract Security',
    desc: 'Defenses against reentrancy, replay attacks, integer bugs, and equivocation.',
    docPath: '07-developer-mastery/05_blockchain_and_contract_security.md',
  },
  {
    stage: '09',
    title: 'DeFi Primitives & Oracles',
    desc: 'Constant-product x * y = k AMMs, collateral LTV, median oracles, and staking yield.',
    docPath: '07-developer-mastery/06_defi_primitives_amm_oracles_staking.md',
  },
  {
    stage: '10',
    title: 'Blockchain Core (oenexa-node)',
    desc: 'Inside consensus, mempool max-heap, LevelDB storage, and block validation pipelines.',
    docPath: '07-developer-mastery/07_blockchain_core_oenexa_internals.md',
  },
  {
    stage: '11',
    title: 'Build Your Own Blockchain',
    desc: 'Assemble a minimal runnable Go blockchain project from genesis to consensus.',
    docPath: '07-developer-mastery/08_build_your_own_blockchain.md',
  },
]

const MODULE_TRACKS = [
  {
    tag: 'MODULE 01',
    title: 'Blockchain & ONXC Coin',
    desc: 'Shared ledgers, hash chaining, 100M ONXC hard cap, and halving schedule.',
    docPath: '01-foundations/01_what_is_blockchain_and_oenexa.md',
    chapters: 'Chapters 1–2',
  },
  {
    tag: 'MODULE 02',
    title: 'Cryptography & Math',
    desc: 'Keccak sponges, ML-DSA-65 lattices, NTT speedup, ML-KEM-768, and keystores.',
    docPath: '02-cryptography/01_hashing_and_addresses.md',
    chapters: '4 Guides + Math Deep Dive',
  },
  {
    tag: 'MODULE 03',
    title: 'Transactions & Sparse Trie',
    desc: 'Signing payloads, priority max-heap mempool, EIP-1559 burn, and 256-bit SMT roots.',
    docPath: '03-transactions-and-state/01_how_transactions_work.md',
    chapters: 'Chapters 5–7',
  },
  {
    tag: 'MODULE 04',
    title: 'BFT Consensus & Staking',
    desc: '2s Propose/Prevote/Precommit rounds, 2f+1 quorum overlap, delegation, and slashing.',
    docPath: '04-consensus-and-validators/01_bft_consensus_and_finality.md',
    chapters: 'Chapters 8–9',
  },
  {
    tag: 'MODULE 05',
    title: 'Privacy, WASM, Bridge & DeFi',
    desc: 'Shielded Turnstile invariant, wazero OenexaVM, libp2p sync, WrappedONXC (wONXC), and hardened AMMs.',
    docPath: '05-privacy-contracts-and-scaling/01_shielded_privacy_pool.md',
    chapters: 'Chapters 10–13',
  },
  {
    tag: 'MODULE 06–07',
    title: 'Live Node, RPC & Web3 Labs',
    desc: 'Run a local devnet, query onxc_* JSON-RPC & Rosetta, build dApps, and roll a Go chain.',
    docPath: '06-hands-on-guides/01_run_a_node_and_cli_tutorial.md',
    chapters: '10 Guides & Labs',
  },
]

export const HomeLanding: React.FC<HomeLandingProps> = ({
  index,
  completedPaths,
  lastDocPath,
  storageAvailable,
  onSelectDoc,
  onNavigate,
}) => {
  const [pathView, setPathView] = useState<'stages' | 'modules'>('stages')

  const curriculumChapters = index.docs.filter(
    (d) => isCurriculumDoc(d.path) && d.path !== 'README.md'
  )
  const referenceDocs = index.docs.filter((d) => isReferenceDoc(d.path))

  const completedCurriculumCount = curriculumChapters.filter((d) =>
    completedPaths.includes(d.path)
  ).length
  const progressPct =
    curriculumChapters.length > 0
      ? Math.round((completedCurriculumCount / curriculumChapters.length) * 100)
      : 0

  // Start learners directly on Chapter 1 unless they already progressed or visited a doc.
  const coreFirst = curriculumChapters.filter((d) => !d.path.startsWith('00-developer-roadmap/'))
  const nextUnfinished =
    coreFirst.find((d) => !completedPaths.includes(d.path)) ??
    curriculumChapters.find((d) => !completedPaths.includes(d.path)) ??
    curriculumChapters[0]
  const resumeDoc =
    (lastDocPath && index.docs.find((d) => d.path === lastDocPath)) || nextUnfinished

  return (
    <div className="ac-home">
      <section className="ac-hero">
        <div className="ac-hero-grid">
          <div>
            <div className="ac-hero-kicker">OENEXA ACADEMY · ONX CHAIN &amp; ONXC</div>
            <h1 className="ac-hero-title">
              Learn the ONX Chain from first principles to running a node
            </h1>
            <p className="ac-hero-desc">
              Zero-to-expert blockchain curriculum across {curriculumChapters.length} guided
              lessons, {LAB_CATALOG.length} interactive cryptography &amp; protocol labs,
              and {referenceDocs.length} code-backed <code>oenexa-node</code> references.
            </p>

            <div className="ac-hero-cta-row">
              <a
                href="/learn/foundations/01_what_is_blockchain_and_oenexa"
                className="ac-btn primary"
                onClick={(e) => {
                  e.preventDefault()
                  onSelectDoc('01-foundations/01_what_is_blockchain_and_oenexa.md')
                }}
              >
                <BookIcon size={17} />
                <span>Start Chapter 1</span>
              </a>
              <a
                href="/labs/blockchain"
                className="ac-btn secondary"
                onClick={(e) => {
                  e.preventDefault()
                  onNavigate('/labs/blockchain')
                }}
              >
                <FlaskIcon size={17} />
                <span>Open Visual Labs</span>
              </a>
              <a
                href="/reference"
                className="ac-btn ghost"
                onClick={(e) => {
                  e.preventDefault()
                  onNavigate('/reference')
                }}
              >
                <ServerIcon size={17} />
                <span>Node &amp; API Reference</span>
              </a>
            </div>

            <div className="ac-stat-strip" aria-label="Academy index statistics">
              <div className="ac-stat-box">
                <span className="ac-stat-val">{index.totalDocs}</span>
                <span className="ac-stat-label">Curated &amp; Node Docs</span>
              </div>
              <div className="ac-stat-box">
                <span className="ac-stat-val">{index.sections.length}</span>
                <span className="ac-stat-label">Structured Tracks</span>
              </div>
              <div className="ac-stat-box">
                <span className="ac-stat-val">{index.totals?.diagrams ?? 0}</span>
                <span className="ac-stat-label">Mermaid Diagrams</span>
              </div>
              <div className="ac-stat-box">
                <span className="ac-stat-val">
                  {index.totals?.tables ?? 0} · {index.totals?.equations ?? 0}
                </span>
                <span className="ac-stat-label">Tables &amp; Equations</span>
              </div>
            </div>
          </div>

          <aside className="ac-progress-card" aria-label="Your learning progress">
            <div>
              <div className="ac-progress-head">
                <h2 className="ac-progress-title">Your path</h2>
                <span className="ac-progress-pct">{progressPct}%</span>
              </div>
              <p className="ac-progress-meta" style={{ marginTop: '0.35rem' }}>
                {completedCurriculumCount} of {curriculumChapters.length} curriculum chapters completed
              </p>
            </div>

            <div
              className="ac-progress-track"
              role="progressbar"
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Curriculum completion percentage"
            >
              <div className="ac-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>

            {resumeDoc && (
              <div className="ac-progress-next">
                <span className="ac-progress-next-label">
                  {lastDocPath ? 'Resume last chapter' : 'Recommended starting chapter'}
                </span>
                <span className="ac-progress-next-title">{resumeDoc.title}</span>
              </div>
            )}

            {resumeDoc && (
              <a
                href={docPathToRoute(resumeDoc.path)}
                className="ac-btn primary full"
                onClick={(e) => {
                  e.preventDefault()
                  onSelectDoc(resumeDoc.path)
                }}
              >
                <span>{lastDocPath ? 'Continue Reading' : 'Begin Path'}</span>
                <ArrowRightIcon size={16} />
              </a>
            )}

            <div className="ac-progress-notice" role="status">
              {storageAvailable
                ? 'Progress saved automatically in this browser.'
                : 'Session progress only — browser storage is unavailable.'}
            </div>
          </aside>
        </div>

        <div className="ac-method-strip" aria-label="Four-layer learning method">
          {FOUR_LAYERS.map((layer) => (
            <div key={layer.step} className="ac-method-cell">
              <span className="ac-method-step">{layer.step}</span>
              <strong className="ac-method-title">{layer.title}</strong>
              <p className="ac-method-desc">{layer.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="ac-section-block" aria-label="11-Stage Developer Learning Path">
        <div className="ac-section-head">
          <div>
            <span className="ac-section-kicker">STRUCTURED ZERO-TO-EXPERT PROGRESSION</span>
            <h2 className="ac-section-heading">11-Stage Blockchain Developer Path</h2>
          </div>

          <div className="ac-section-actions">
            <div className="ac-seg-tabs" role="tablist" aria-label="Curriculum path view">
              <button
                type="button"
                role="tab"
                aria-selected={pathView === 'stages'}
                className={`ac-seg-btn ${pathView === 'stages' ? 'active' : ''}`}
                onClick={() => setPathView('stages')}
              >
                11-Stage Path
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pathView === 'modules'}
                className={`ac-seg-btn ${pathView === 'modules' ? 'active' : ''}`}
                onClick={() => setPathView('modules')}
              >
                Protocol Modules (1–7)
              </button>
            </div>
            <a
              href="/learn/overview/academy-guide"
              className="ac-btn ghost"
              onClick={(e) => {
                e.preventDefault()
                onSelectDoc('README.md')
              }}
            >
              <span>Full Catalog</span>
              <ArrowRightIcon size={16} />
            </a>
          </div>
        </div>

        {pathView === 'stages' ? (
          <div className="ac-stage-grid">
            {DEVELOPER_PATH_STAGES.map((stage) => {
              const docMeta = index.docs.find((d) => d.path === stage.docPath)
              const completed = completedPaths.includes(stage.docPath)
              const route = docPathToRoute(stage.docPath)
              return (
                <a
                  key={stage.stage}
                  href={route}
                  className={`ac-stage-card ${completed ? 'completed' : ''}`}
                  onClick={(e) => {
                    e.preventDefault()
                    onSelectDoc(stage.docPath)
                  }}
                >
                  <div>
                    <div className="ac-stage-top">
                      <span className="ac-stage-num">STAGE {stage.stage}</span>
                      {completed && (
                        <span className="ac-chip accent">
                          <CheckCircleIcon size={13} />
                          <span>Done</span>
                        </span>
                      )}
                    </div>
                    <h3 className="ac-stage-title" style={{ marginTop: '0.45rem' }}>
                      {stage.title}
                    </h3>
                    <p className="ac-stage-desc" style={{ marginTop: '0.4rem' }}>
                      {stage.desc}
                    </p>
                  </div>
                  <div className="ac-stage-foot">
                    <span>{docMeta ? `${docMeta.readingMinutes} min read` : 'Guide'}</span>
                    <span>Open Stage →</span>
                  </div>
                </a>
              )
            })}

            <a
              href="/reference"
              className="ac-stage-card ac-cap-card"
              onClick={(e) => {
                e.preventDefault()
                onNavigate('/reference')
              }}
            >
              <div>
                <div className="ac-stage-top">
                  <span className="ac-stage-num">NEXT TIER · REFERENCE</span>
                  <span className="ac-chip">{referenceDocs.length} Docs</span>
                </div>
                <h3 className="ac-stage-title" style={{ marginTop: '0.45rem' }}>
                  oenexa-node Engineering Reference Hub
                </h3>
                <p className="ac-stage-desc" style={{ marginTop: '0.4rem' }}>
                  Graduate to runtime architecture, 8 core node volumes, ADRs, JSON-RPC 2.0,
                  Rosetta 1.4.14, operations &amp; runbooks.
                </p>
              </div>
              <div className="ac-stage-foot">
                <span>/reference</span>
                <span>Open Hub →</span>
              </div>
            </a>
          </div>
        ) : (
          <div className="ac-stage-grid">
            {MODULE_TRACKS.map((mod) => (
              <a
                key={mod.tag}
                href={docPathToRoute(mod.docPath)}
                className="ac-stage-card"
                onClick={(e) => {
                  e.preventDefault()
                  onSelectDoc(mod.docPath)
                }}
              >
                <div>
                  <div className="ac-stage-top">
                    <span className="ac-stage-num">{mod.tag}</span>
                    <span className="ac-chip">{mod.chapters}</span>
                  </div>
                  <h3 className="ac-stage-title" style={{ marginTop: '0.45rem' }}>
                    {mod.title}
                  </h3>
                  <p className="ac-stage-desc" style={{ marginTop: '0.4rem' }}>
                    {mod.desc}
                  </p>
                </div>
                <div className="ac-stage-foot">
                  <span>Sequential Chapter Path</span>
                  <span>Start Module →</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </section>

      <section className="ac-section-block" aria-label="Visual Learning Studio Labs">
        <div className="ac-section-head">
          <div>
            <span className="ac-section-kicker">OFFLINE FIPS 202 SHA-3-256 SANDBOX</span>
            <h2 className="ac-section-heading">Seven Interactive Visual Labs</h2>
          </div>
          <a
            href="/labs/blockchain"
            className="ac-btn secondary"
            onClick={(e) => {
              e.preventDefault()
              onNavigate('/labs/blockchain')
            }}
          >
            <FlaskIcon size={16} />
            <span>Open Lab Studio</span>
          </a>
        </div>

        <div className="ac-labs-grid">
          {LAB_CATALOG.map((lab) => (
            <a
              key={lab.id}
              href={`/labs/${lab.id}`}
              className="ac-card"
              onClick={(e) => {
                e.preventDefault()
                onNavigate(`/labs/${lab.id}`)
              }}
            >
              <div>
                <div className="ac-stage-top" style={{ marginBottom: '0.5rem' }}>
                  <span className="ac-stage-num">{lab.number}</span>
                  <span className="ac-chip">{lab.chaptersLabel}</span>
                </div>
                <h3 className="ac-card-title">{lab.title}</h3>
                <p className="ac-card-desc" style={{ marginTop: '0.45rem' }}>
                  {lab.summary}
                </p>
              </div>
              <div className="ac-stage-foot">
                <span>/labs/{lab.id}</span>
                <span>Launch Lab →</span>
              </div>
            </a>
          ))}

          <a href="/visual-lab/index.html" className="ac-card ac-cap-card">
            <div>
              <div className="ac-stage-top" style={{ marginBottom: '0.5rem' }}>
                <span className="ac-stage-num">OFFLINE BUNDLE</span>
                <span className="ac-chip accent">Standalone</span>
              </div>
              <h3 className="ac-card-title">Standalone Offline Studio</h3>
              <p className="ac-card-desc" style={{ marginTop: '0.45rem' }}>
                All seven interactive SHA-3-256 calculators packaged as a zero-dependency offline
                sandbox for air-gapped study.
              </p>
            </div>
            <div className="ac-stage-foot">
              <span>/visual-lab/</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', whiteSpace: 'nowrap' }}>
                Launch Offline <ExternalLinkIcon size={13} />
              </span>
            </div>
          </a>
        </div>
      </section>

      <HomeWorkbench index={index} onSelectDoc={onSelectDoc} onNavigate={onNavigate} />
    </div>
  )
}
