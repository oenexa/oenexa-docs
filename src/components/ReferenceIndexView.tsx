import React from 'react'
import type { DocsIndex } from '../utils/docPaths'
import { docPathToRoute, isReferenceDoc } from '../utils/routes'
import { ArrowRightIcon, BookIcon, ServerIcon } from './Icons'

export interface ReferenceIndexViewProps {
  index: DocsIndex
  onSelectDoc: (docPath: string) => void
  onNavigate: (path: string) => void
}

export const ReferenceIndexView: React.FC<ReferenceIndexViewProps> = ({
  index,
  onSelectDoc,
  onNavigate,
}) => {
  const referenceDocs = index.docs.filter((d) => isReferenceDoc(d.path))
  const glossaryDoc = referenceDocs.find((d) => d.path === 'docs/GLOSSARY.md')
  const adrDocs = referenceDocs.filter((d) => d.path.startsWith('node/appendices/ADR/'))

  const refSections = index.sections
    .map((sec) => ({
      ...sec,
      docs: referenceDocs.filter((d) => d.sectionId === sec.id),
    }))
    .filter((sec) => sec.docs.length > 0)

  return (
    <div className="ac-home">
      <section className="ac-hero">
        <div className="ac-hero-kicker">ENGINEERING &amp; OPERATOR REFERENCE</div>
        <h1 className="ac-hero-title">
          oenexa-node, APIs, Operations, Runbooks &amp; Glossary
        </h1>
        <p className="ac-hero-desc">
          Separated cleanly from the beginner curriculum: explore {referenceDocs.length}{' '}
          code-backed technical specifications covering JSON-RPC 2.0, Rosetta 1.4.14, CLI
          references, node internals, deployment operations, incident runbooks, {adrDocs.length}{' '}
          architecture decision records, and the A-to-Z protocol glossary.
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
            href="/reference/node/README"
            className="ac-btn secondary"
            onClick={(e) => {
              e.preventDefault()
              onSelectDoc('node/README.md')
            }}
          >
            <ServerIcon size={17} />
            <span>Browse Node Suite</span>
          </a>
          <a
            href="/learn/foundations/01_what_is_blockchain_and_oenexa"
            className="ac-btn ghost"
            onClick={(e) => {
              e.preventDefault()
              onNavigate('/learn/foundations/01_what_is_blockchain_and_oenexa')
            }}
          >
            <span>Switch to Beginner Curriculum</span>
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

      {refSections.map((section) => (
        <section key={section.id} className="ac-section-block">
          <div className="ac-section-head">
            <div>
              <span className="ac-section-kicker">REFERENCE SECTION · {section.docs.length} DOCS</span>
              <h2 className="ac-section-heading">{section.label}</h2>
            </div>
          </div>

          <div className="ac-card-grid">
            {section.docs.map((doc) => {
              const route = docPathToRoute(doc.path)
              return (
                <a
                  key={doc.path}
                  href={route}
                  className="ac-card"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                    e.preventDefault()
                    onSelectDoc(doc.path)
                  }}
                >
                  <div>
                    <div className="ac-stage-top" style={{ marginBottom: '0.5rem' }}>
                      <span className="ac-chip">{doc.docKind || 'Reference'}</span>
                      <span className="ac-stage-num">{doc.readingMinutes} min</span>
                    </div>
                    <h3 className="ac-card-title">{doc.title}</h3>
                    <p className="ac-card-desc" style={{ marginTop: '0.45rem' }}>
                      {doc.excerpt || doc.path}
                    </p>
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
      ))}
    </div>
  )
}
