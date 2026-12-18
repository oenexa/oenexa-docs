import React from 'react'
import type { DocsIndex } from '../utils/docPaths'
import {
  LAB_CATALOG,
  docPathToRoute,
  isCurriculumDoc,
  isReferenceDoc,
} from '../utils/routes'
import { CurriculumTelemetryDeck } from './CurriculumTelemetryDeck'
import {
  ArrowRightIcon,
  BookIcon,
  CheckCircleIcon,
  FlaskIcon,
  ServerIcon,
} from './Icons'
import { MathDeepDiveLab } from './MathDeepDiveLab'
import { VisualArchitectureAtlas } from './VisualArchitectureAtlas'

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
    step: 'LAYER 01',
    title: 'Everyday Analogy',
    desc: 'Zero jargon at the start: shared notebooks, tamper-evident envelopes, and cash vs. accounts.',
  },
  {
    step: 'LAYER 02',
    title: 'Visual Diagram',
    desc: 'Interactive Mermaid flowcharts, sequence timelines, state machines, and entity models.',
  },
  {
    step: 'LAYER 03',
    title: 'Worked Example',
    desc: 'Real arithmetic with nano-ONXC integers, BaseFee elasticity, lattice vectors, and BFT quorums.',
  },
  {
    step: 'LAYER 04',
    title: 'Interactive Lab',
    desc: 'Client-side sandbox executing real FIPS 202 SHA-3-256 math matching oenexa-node rules.',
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

export const HomeLanding: React.FC<HomeLandingProps> = ({
  index,
  completedPaths,
  lastDocPath,
  storageAvailable,
  onSelectDoc,
  onNavigate,
}) => {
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

  const nextUnfinished =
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
              Structured technical curriculum across {curriculumChapters.length} guided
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
                <span className="ac-stat-label">Indexed Docs (README &amp; Catalog)</span>
              </div>
              <div className="ac-stat-box">
                <span className="ac-stat-val">{index.sections.length}</span>
                <span className="ac-stat-label">Learning &amp; Reference Tracks</span>
              </div>
              <div className="ac-stat-box">
                <span className="ac-stat-val">{index.totals?.diagrams ?? 0}</span>
                <span className="ac-stat-label">Verified Mermaid Diagrams</span>
              </div>
              <div className="ac-stat-box">
                <span className="ac-stat-val">
                  {index.totals?.tables ?? 0} · {index.totals?.equations ?? 0}
                </span>
                <span className="ac-stat-label">Data Tables &amp; Equations</span>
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
                  {lastDocPath ? 'Resume last chapter' : 'Recommended next chapter'}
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
      </section>

      <section className="ac-section-block" aria-label="Four-layer learning method">
        <div className="ac-section-head">
          <div>
            <span className="ac-section-kicker">TEACHING METHODOLOGY</span>
            <h2 className="ac-section-heading">The Four-Layer Learning Method</h2>
          </div>
          <a
            href="/learn/overview/academy-guide"
            className="ac-btn ghost"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('README.md')
            }}
          >
            <span>Read Full Curriculum Overview</span>
            <ArrowRightIcon size={16} />
          </a>
        </div>

        <div className="ac-method-grid">
          {FOUR_LAYERS.map((layer) => (
            <div key={layer.step} className="ac-method-card">
              <span className="ac-method-step">{layer.step}</span>
              <h3 className="ac-method-title">{layer.title}</h3>
              <p className="ac-method-desc">{layer.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="ac-section-block" aria-label="11-Stage Developer Learning Path">
        <div className="ac-section-head">
          <div>
            <span className="ac-section-kicker">STRUCTURED PROGRESSION · STAGES 1 TO 11</span>
            <h2 className="ac-section-heading">11-Stage Blockchain Developer Path</h2>
          </div>
        </div>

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
        </div>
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

        <div className="ac-card-grid">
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
                <span>Deep link: /labs/{lab.id}</span>
                <span>Launch Lab →</span>
              </div>
            </a>
          ))}
        </div>
      </section>

      <VisualArchitectureAtlas onSelectDoc={onSelectDoc} onNavigate={onNavigate} />

      <CurriculumTelemetryDeck index={index} onSelectDoc={onSelectDoc} />

      <MathDeepDiveLab onSelectDoc={onSelectDoc} />
    </div>
  )
}
