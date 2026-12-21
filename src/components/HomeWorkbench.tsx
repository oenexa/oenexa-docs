import React, { useState } from 'react'
import type { DocsIndex } from '../utils/docPaths'
import { CurriculumTelemetryDeck } from './CurriculumTelemetryDeck'
import { MathDeepDiveLab } from './MathDeepDiveLab'
import { VisualArchitectureAtlas } from './VisualArchitectureAtlas'

export type WorkbenchTabId = 'pipeline' | 'math' | 'telemetry'

export interface HomeWorkbenchProps {
  index: DocsIndex
  onSelectDoc: (docPath: string) => void
  onNavigate: (path: string) => void
}

const WORKBENCH_TABS: Array<{ id: WorkbenchTabId; label: string; badge: string }> = [
  { id: 'pipeline', label: '1. ONX System Pipeline', badge: '6 Subsystems' },
  { id: 'math', label: '2. Crypto & Consensus Math', badge: '4 Proofs' },
  { id: 'telemetry', label: '3. Corpus & Protocol Specs', badge: `${'ONXC'}` },
]

export const HomeWorkbench: React.FC<HomeWorkbenchProps> = ({
  index,
  onSelectDoc,
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<WorkbenchTabId>('pipeline')

  return (
    <section className="ac-section-block" aria-label="Interactive Protocol Explorer">
      <div className="ac-section-head">
        <div>
          <span className="ac-section-kicker">INTERACTIVE SYSTEM WORKBENCH</span>
          <h2 className="ac-section-heading">Explore Node Pipeline, Math Proofs &amp; Specs</h2>
        </div>

        <div className="ac-seg-tabs" role="tablist" aria-label="Protocol workbench views">
          {WORKBENCH_TABS.map((tab) => {
            const active = activeTab === tab.id
            const badge = tab.id === 'telemetry' ? `${index.totalDocs} Docs` : tab.badge
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ac-seg-btn ${active ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="ac-tag-mini">{badge}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div role="tabpanel" aria-label={WORKBENCH_TABS.find((t) => t.id === activeTab)?.label}>
        {activeTab === 'pipeline' && (
          <VisualArchitectureAtlas onSelectDoc={onSelectDoc} onNavigate={onNavigate} />
        )}
        {activeTab === 'math' && <MathDeepDiveLab onSelectDoc={onSelectDoc} />}
        {activeTab === 'telemetry' && (
          <CurriculumTelemetryDeck index={index} onSelectDoc={onSelectDoc} />
        )}
      </div>
    </section>
  )
}
