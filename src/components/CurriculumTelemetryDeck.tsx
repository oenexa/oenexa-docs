import React from 'react'
import type { DocsIndex } from '../utils/docPaths'
import { CorpusAnalyticsCard } from './telemetry/CorpusAnalyticsCard'
import { ProtocolMetricsCard } from './telemetry/ProtocolMetricsCard'

export interface CurriculumTelemetryDeckProps {
  index: DocsIndex
  onSelectDoc: (path: string) => void
}

export const CurriculumTelemetryDeck: React.FC<CurriculumTelemetryDeckProps> = ({
  index,
  onSelectDoc,
}) => {
  return (
    <section className="ac-data-deck" aria-label="Protocol and Curriculum Data Visualizations">
      <div className="ac-deck-grid">
        <CorpusAnalyticsCard index={index} onSelectDoc={onSelectDoc} />
        <ProtocolMetricsCard />
      </div>
    </section>
  )
}
