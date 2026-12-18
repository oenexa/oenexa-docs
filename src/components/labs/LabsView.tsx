import React from 'react'
import { LAB_CATALOG, type LabId, docPathToRoute } from '../../utils/routes'
import { BookIcon, ExternalLinkIcon, FlaskIcon } from '../Icons'
import { BlockchainHashLab, MempoolFeesLab, TokenomicsLab } from './CoreChainLabs'
import { BftStakingLab, DevDefiLab, MerkleTrieLab, PrivacyVmLab } from './ProtocolLabs'

export interface LabsViewProps {
  activeLabId: LabId
  onNavigate: (path: string) => void
  onSelectDoc: (docPath: string) => void
}

export const LabsView: React.FC<LabsViewProps> = ({
  activeLabId,
  onNavigate,
  onSelectDoc,
}) => {
  const activeLab = LAB_CATALOG.find((l) => l.id === activeLabId) ?? LAB_CATALOG[0]

  return (
    <div className="ac-labs-shell">
      <section className="ac-hero">
        <div className="ac-hero-kicker">INTERACTIVE VISUAL LEARNING STUDIO · OFFLINE FIPS 202 ENGINE</div>
        <h1 className="ac-hero-title">{activeLab.number}: {activeLab.title}</h1>
        <p className="ac-hero-desc">{activeLab.summary}</p>

        <div className="ac-hero-cta-row">
          <a
            href={docPathToRoute(activeLab.relatedDocPath)}
            className="ac-btn primary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc(activeLab.relatedDocPath)
            }}
          >
            <BookIcon size={17} />
            <span>Read {activeLab.chaptersLabel}</span>
          </a>
          <a
            href={`/visual-lab/index.html#${activeLab.id}`}
            className="ac-btn secondary"
          >
            <ExternalLinkIcon size={16} />
            <span>Open Standalone Offline Studio</span>
          </a>
        </div>

        <nav className="ac-lab-tabs" aria-label="Interactive Lab Modules">
          {LAB_CATALOG.map((lab) => {
            const isCurrent = lab.id === activeLab.id
            return (
              <a
                key={lab.id}
                href={`/labs/${lab.id}`}
                className={`ac-lab-tab ${isCurrent ? 'active' : ''}`}
                aria-current={isCurrent ? 'page' : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                  e.preventDefault()
                  onNavigate(`/labs/${lab.id}`)
                }}
              >
                <FlaskIcon size={15} />
                <span>{lab.shortTitle}</span>
              </a>
            )
          })}
        </nav>
      </section>

      {activeLab.id === 'blockchain' && <BlockchainHashLab />}
      {activeLab.id === 'tokenomics' && <TokenomicsLab />}
      {activeLab.id === 'fees' && <MempoolFeesLab />}
      {activeLab.id === 'trie' && <MerkleTrieLab />}
      {activeLab.id === 'bft' && <BftStakingLab />}
      {activeLab.id === 'privacy' && <PrivacyVmLab />}
      {activeLab.id === 'devlab' && <DevDefiLab />}
    </div>
  )
}
