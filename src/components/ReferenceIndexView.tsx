import React, { useMemo, useState } from 'react'
import type { DocsIndex } from '../utils/docPaths'
import { docPathToRoute, isReferenceDoc } from '../utils/routes'
import { ArrowRightIcon, BookIcon, SearchIcon, ServerIcon } from './Icons'

export interface ReferenceIndexViewProps {
  index: DocsIndex
  onSelectDoc: (docPath: string) => void
  onNavigate: (path: string) => void
}

const REFERENCE_FILTERS: Array<{ id: string; label: string; sectionIds?: string[] }> = [
  { id: 'all', label: 'All Reference' },
  { id: 'glossary', label: 'Glossary', sectionIds: ['glossary'] },
  { id: 'architecture-node', label: 'Architecture', sectionIds: ['architecture-node'] },
  { id: 'node-volumes', label: 'Node Volumes (01–08)', sectionIds: ['node-volumes'] },
  { id: 'adr-records', label: 'ADRs (001–009)', sectionIds: ['adr-records'] },
  { id: 'api-contracts', label: 'API & CLI', sectionIds: ['api-contracts'] },
  { id: 'ops-security', label: 'Ops & Security', sectionIds: ['ops-security'] },
  { id: 'testing-qa', label: 'Testing & QA', sectionIds: ['testing-qa'] },
]

export const ReferenceIndexView: React.FC<ReferenceIndexViewProps> = ({
  index,
  onSelectDoc,
  onNavigate,
}) => {
  const [selectedFilter, setSelectedFilter] = useState<string>('all')
  const [query, setQuery] = useState<string>('')

  const referenceDocs = useMemo(
    () => index.docs.filter((d) => isReferenceDoc(d.path)),
    [index.docs]
  )
  const glossaryDoc = useMemo(
    () => referenceDocs.find((d) => d.path === 'docs/GLOSSARY.md'),
    [referenceDocs]
  )
  const adrCount = useMemo(
    () => referenceDocs.filter((d) => d.path.startsWith('node/appendices/ADR/ADR-')).length,
    [referenceDocs]
  )

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filterRule = REFERENCE_FILTERS.find((f) => f.id === selectedFilter)
    const allowedSet = filterRule?.sectionIds ? new Set(filterRule.sectionIds) : null

    return index.sections
      .filter((sec) => !allowedSet || allowedSet.has(sec.id))
      .map((sec) => {
        const docs = referenceDocs.filter((d) => {
          if (d.sectionId !== sec.id) return false
          if (!q) return true
          return (
            d.title.toLowerCase().includes(q) ||
            d.path.toLowerCase().includes(q) ||
            (d.docKind ?? '').toLowerCase().includes(q) ||
            d.excerpt.toLowerCase().includes(q)
          )
        })
        return { ...sec, docs }
      })
      .filter((sec) => sec.docs.length > 0)
  }, [index.sections, referenceDocs, selectedFilter, query])

  return (
    <div className="ac-home">
      <section className="ac-hero">
        <div className="ac-hero-kicker">ENGINEERING &amp; OPERATOR REFERENCE</div>
        <h1 className="ac-hero-title">
          oenexa-node, APIs, Operations, Runbooks &amp; Glossary
        </h1>
        <p className="ac-hero-desc">
          Cleanly organized across {referenceDocs.length} code-backed engineering references: runtime
          architecture, 8 core node volumes, JSON-RPC 2.0, Rosetta 1.4.14, CLI commands, operations,
          incident runbooks, {adrCount} architecture decisions, and the A-to-Z glossary.
        </p>

        <div className="ac-hero-cta-row">
          <a
            href="/reference/glossary"
            className="ac-btn primary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('docs/GLOSSARY.md')
            }}
          >
            <BookIcon size={17} />
            <span>Open A-to-Z Glossary</span>
          </a>
          <a
            href="/reference/architecture/NODE_RUNTIME_ARCHITECTURE"
            className="ac-btn secondary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('architecture/NODE_RUNTIME_ARCHITECTURE.md')
            }}
          >
            <ServerIcon size={17} />
            <span>Runtime Architecture</span>
          </a>
          <a
            href="/reference/api/JSON_RPC_REFERENCE"
            className="ac-btn secondary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('api/JSON_RPC_REFERENCE.md')
            }}
          >
            <span>JSON-RPC 2.0 API</span>
          </a>
          <a
            href="/reference/operations/MAINNET_UPGRADE_RELEASE_NOTE"
            className="ac-btn secondary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('operations/MAINNET_UPGRADE_RELEASE_NOTE.md')
            }}
          >
            <span>2026-12-27 Upgrade Note</span>
          </a>
          <a
            href="/reference/api/SDK_AND_EXCHANGE_INTEGRATION"
            className="ac-btn secondary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('api/SDK_AND_EXCHANGE_INTEGRATION.md')
            }}
          >
            <span>Go &amp; TS SDKs</span>
          </a>
          <a
            href="/learn/foundations/01_what_is_blockchain_and_oenexa"
            className="ac-btn ghost"
            onClick={(e) => {
              e.preventDefault()
              onNavigate('/learn/foundations/01_what_is_blockchain_and_oenexa')
            }}
          >
            <span>Beginner Curriculum</span>
            <ArrowRightIcon size={16} />
          </a>
        </div>
      </section>

      {glossaryDoc && (
        <section className="ac-section-block" aria-label="Glossary Highlight">
          <div className="ac-section-head">
            <div>
              <span className="ac-section-kicker">PROTOCOL TERMINOLOGY</span>
              <h2 className="ac-section-heading">{glossaryDoc.title}</h2>
            </div>
            <a
              href="/reference/glossary"
              className="ac-btn secondary"
              onClick={(e) => {
                e.preventDefault()
                onSelectDoc('docs/GLOSSARY.md')
              }}
            >
              <span>Open Full Glossary</span>
              <ArrowRightIcon size={16} />
            </a>
          </div>
          <p className="ac-section-sub">{glossaryDoc.excerpt}</p>
        </section>
      )}

      <section className="ac-ref-controls" aria-label="Filter engineering references">
        <div className="ac-seg-tabs" role="tablist" aria-label="Reference categories">
          {REFERENCE_FILTERS.map((flt) => (
            <button
              key={flt.id}
              type="button"
              role="tab"
              aria-selected={selectedFilter === flt.id}
              className={`ac-seg-btn ${selectedFilter === flt.id ? 'active' : ''}`}
              onClick={() => setSelectedFilter(flt.id)}
            >
              {flt.label}
            </button>
          ))}
        </div>

        <label className="ac-ref-search-wrap">
          <SearchIcon size={16} />
          <input
            type="search"
            className="ac-ref-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Filter ${referenceDocs.length} reference docs by title or path...`}
            aria-label="Filter engineering reference documents"
          />
        </label>
      </section>

      {filteredSections.length === 0 ? (
        <div className="ac-deck-card">
          <p className="ac-card-desc">No reference documents match "{query}". Clear the search or choose All Reference.</p>
        </div>
      ) : (
        filteredSections.map((section) => {
          const isAdrSection = section.id === 'adr-records'
          return (
            <section key={section.id} className="ac-section-block" aria-label={section.label}>
              <div className="ac-section-head">
                <div>
                  <span className="ac-section-kicker">
                    REFERENCE TRACK · {section.docs.length} DOCS
                  </span>
                  <h2 className="ac-section-heading">{section.label}</h2>
                </div>
              </div>

              <div className={isAdrSection ? 'ac-adr-grid' : 'ac-card-grid'}>
                {section.docs.map((doc) => {
                  const route = docPathToRoute(doc.path)
                  return (
                    <a
                      key={doc.path}
                      href={route}
                      className={isAdrSection ? 'ac-adr-card' : 'ac-card'}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                        e.preventDefault()
                        onSelectDoc(doc.path)
                      }}
                    >
                      <div>
                        <div className="ac-stage-top" style={{ marginBottom: '0.45rem' }}>
                          <span className="ac-chip">{doc.docKind || 'Reference'}</span>
                          <span className="ac-stage-num">{doc.readingMinutes} min</span>
                        </div>
                        <h3 className="ac-card-title">{doc.title}</h3>
                        {!isAdrSection && (
                          <p className="ac-card-desc" style={{ marginTop: '0.45rem' }}>
                            {doc.excerpt || doc.path}
                          </p>
                        )}
                      </div>
                      <div className="ac-stage-foot">
                        <span>{doc.path}</span>
                        <span>Open →</span>
                      </div>
                    </a>
                  )
                })}
              </div>
            </section>
          )
        })
      )}
    </div>
  )
}
