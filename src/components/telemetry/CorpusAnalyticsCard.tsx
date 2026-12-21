import React, { useMemo, useState } from 'react'
import { Cell, Pie, PieChart, Tooltip } from 'recharts'
import type { DocsIndex, SectionSummary } from '../../utils/docPaths'

export interface CorpusAnalyticsCardProps {
  index: DocsIndex
  onSelectDoc: (path: string) => void
}

const DOMAIN_GROUPS: Array<{
  id: string
  label: string
  color: string
  sectionIds: string[]
}> = [
  {
    id: 'curriculum',
    label: 'Visual Curriculum (Ch. 0–7)',
    color: '#14F195',
    sectionIds: [
      'overview',
      'foundations',
      'cryptography',
      'tx-state',
      'consensus',
      'privacy-contracts',
      'hands-on-labs',
      'developer-mastery',
    ],
  },
  {
    id: 'node-core',
    label: 'Architecture & Volumes (01–08)',
    color: '#34D399',
    sectionIds: ['glossary', 'architecture-node', 'node-volumes'],
  },
  {
    id: 'api-arch',
    label: 'ADRs, API, RPC & CLI',
    color: '#A3ADC2',
    sectionIds: ['adr-records', 'api-contracts'],
  },
  {
    id: 'ops',
    label: 'Ops, Security & Testing',
    color: '#64748B',
    sectionIds: ['ops-security', 'testing-qa'],
  },
]

function buildSectionStats(sections: SectionSummary[], docs: DocsIndex['docs']) {
  return sections.map((s) => {
    const matching = docs.filter((d) => d.sectionId === s.id)
    const words = matching.reduce((acc, d) => acc + d.wordCount, 0)
    const minutes = matching.reduce((acc, d) => acc + d.readingMinutes, 0)
    return {
      ...s,
      words,
      minutes,
      firstPath: matching[0]?.path ?? '',
    }
  })
}

export const CorpusAnalyticsCard: React.FC<CorpusAnalyticsCardProps> = ({
  index,
  onSelectDoc,
}) => {
  const [activeDomainId, setActiveDomainId] = useState<string>('all')

  const { totalWords, totalMinutes, sectionStats, domainStats } = useMemo(() => {
    const wordsSum = index.docs.reduce((acc, d) => acc + d.wordCount, 0)
    const minsSum = index.docs.reduce((acc, d) => acc + d.readingMinutes, 0)
    const secStats = buildSectionStats(index.sections, index.docs)

    const dStats = DOMAIN_GROUPS.map((grp) => {
      const secSet = new Set(grp.sectionIds)
      const matchingDocs = index.docs.filter((d) => secSet.has(d.sectionId))
      const words = matchingDocs.reduce((acc, d) => acc + d.wordCount, 0)
      const mins = matchingDocs.reduce((acc, d) => acc + d.readingMinutes, 0)
      return {
        ...grp,
        docCount: matchingDocs.length,
        words,
        mins,
        pct: index.totalDocs > 0 ? Math.round((matchingDocs.length / index.totalDocs) * 100) : 0,
      }
    })

    return {
      totalWords: wordsSum,
      totalMinutes: minsSum,
      sectionStats: secStats,
      domainStats: dStats,
    }
  }, [index])

  const filteredSections = useMemo(() => {
    if (activeDomainId === 'all') return sectionStats
    const grp = DOMAIN_GROUPS.find((g) => g.id === activeDomainId)
    if (!grp) return sectionStats
    const allowed = new Set(grp.sectionIds)
    return sectionStats.filter((s) => allowed.has(s.id))
  }, [activeDomainId, sectionStats])

  const maxSectionWords = useMemo(
    () => Math.max(1, ...filteredSections.map((s) => s.words)),
    [filteredSections]
  )

  return (
    <div className="ac-deck-card">
      <div className="ac-deck-head">
        <div>
          <span className="ac-deck-kicker">CORPUS ANALYTICS</span>
          <h2 className="ac-deck-title">Knowledge Depth Across {index.totalDocs} Docs</h2>
        </div>
        <div className="ac-kpi-pills">
          <span className="ac-kpi-pill">{(index.totals?.words ?? totalWords).toLocaleString()} words</span>
          <span className="ac-kpi-pill">{index.totals?.diagrams ?? 0} diagrams</span>
          <span className="ac-kpi-pill">{index.totals?.tables ?? 0} tables</span>
          <span className="ac-kpi-pill">{((index.totals?.minutes ?? totalMinutes) / 60).toFixed(1)} hrs</span>
        </div>
      </div>

      <div className="ac-corpus-overview">
        <div
          className="ac-donut-svg"
          role="img"
          aria-label="Documentation domain split"
          style={{ position: 'relative', width: 140, height: 140 }}
        >
          <PieChart width={140} height={140}>
            <Pie
              data={domainStats}
              dataKey="docCount"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={45}
              outerRadius={60}
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
              onClick={(_entry, idx) => {
                const seg = domainStats[idx]
                if (seg) setActiveDomainId((prev) => (prev === seg.id ? 'all' : seg.id))
              }}
            >
              {domainStats.map((seg) => (
                <Cell
                  key={seg.id}
                  fill={seg.color}
                  fillOpacity={activeDomainId === 'all' || activeDomainId === seg.id ? 1 : 0.35}
                  style={{ cursor: 'pointer' }}
                />
              ))}
            </Pie>
            <Tooltip
              formatter={(value) => [`${String(value ?? 0)} docs`, 'Track']}
              contentStyle={{
                background: 'var(--bg-elevated, #0e111b)',
                border: '1px solid var(--border, #1b2133)',
                borderRadius: 8,
                fontSize: 12,
              }}
            />
          </PieChart>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
            }}
          >
            <span className="ac-donut-val" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
              {index.totalDocs}
            </span>
            <span className="ac-donut-sub" style={{ fontSize: '0.65rem', letterSpacing: '0.08em' }}>
              DOCS
            </span>
          </div>
        </div>

        <div className="ac-domain-legend">
          <button
            type="button"
            className={`ac-domain-btn ${activeDomainId === 'all' ? 'active' : ''}`}
            onClick={() => setActiveDomainId('all')}
          >
            <span className="ac-domain-dot" style={{ background: 'var(--accent)' }} />
            <span className="ac-domain-name">All Knowledge Tracks</span>
            <span className="ac-domain-meta">{index.totalDocs} docs • 100%</span>
          </button>
          {domainStats.map((dom) => (
            <button
              key={dom.id}
              type="button"
              className={`ac-domain-btn ${activeDomainId === dom.id ? 'active' : ''}`}
              onClick={() => setActiveDomainId(dom.id)}
            >
              <span className="ac-domain-dot" style={{ background: dom.color }} />
              <span className="ac-domain-name">{dom.label}</span>
              <span className="ac-domain-meta">
                {dom.docCount} docs ({dom.pct}%)
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="ac-bar-list" aria-label="Track density breakdown">
        {filteredSections.map((sec) => {
          const widthPct = Math.max(6, Math.round((sec.words / maxSectionWords) * 100))
          return (
            <button
              key={sec.id}
              type="button"
              className="ac-bar-row"
              onClick={() => sec.firstPath && onSelectDoc(sec.firstPath)}
              title={`Open ${sec.label}`}
            >
              <div className="ac-bar-top">
                <span className="ac-bar-label">{sec.label}</span>
                <span className="ac-bar-stats">
                  {sec.count} docs • {sec.diagrams} diag • {sec.tables} tbl • {sec.words.toLocaleString()}w
                </span>
              </div>
              <div className="ac-bar-track">
                <div className="ac-bar-fill" style={{ width: `${widthPct}%` }} />
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
