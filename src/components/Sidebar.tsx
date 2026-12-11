import React, { useState, useEffect } from 'react'
import type { DocMeta, SectionSummary } from '../utils/docPaths'

export interface SidebarProps {
  sections: SectionSummary[]
  docs: DocMeta[]
  activeDocPath: string | null
  onSelectDoc: (docPath: string) => void
  onOpenHome: () => void
  mobileOpen: boolean
  onCloseMobile: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  sections,
  docs,
  activeDocPath,
  onSelectDoc,
  onOpenHome,
  mobileOpen,
  onCloseMobile,
}) => {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  useEffect(() => {
    if (!activeDocPath) return
    const active = docs.find((d) => d.path === activeDocPath)
    if (active && collapsed[active.sectionId]) {
      setCollapsed((prev) => ({ ...prev, [active.sectionId]: false }))
    }
  }, [activeDocPath, docs])

  const toggleSection = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  return (
    <>
      {mobileOpen && <div className="ac-backdrop" onClick={onCloseMobile} aria-hidden="true" />}
      <aside className={`ac-sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Documentation Sidebar">
        <div className="ac-sidebar-top">
          <button
            type="button"
            className={`ac-home-btn ${activeDocPath === null ? 'active' : ''}`}
            onClick={() => {
              onOpenHome()
              onCloseMobile()
            }}
          >
            <span>🏠 Academy Home &amp; Paths</span>
          </button>
        </div>

        <div className="ac-sidebar-sections">
          {sections.map((section) => {
            const sectionDocs = docs.filter((d) => d.sectionId === section.id)
            const isCollapsed = Boolean(collapsed[section.id])

            return (
              <div key={section.id} className="ac-section-group">
                <button
                  type="button"
                  className="ac-section-toggle"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={!isCollapsed}
                >
                  <span className="ac-section-title">{section.label}</span>
                  <span className="ac-section-count">
                    {section.count} {isCollapsed ? '▸' : '▾'}
                  </span>
                </button>

                {!isCollapsed && (
                  <ul className="ac-doc-list">
                    {sectionDocs.map((doc) => {
                      const isActive = doc.path === activeDocPath
                      return (
                        <li key={doc.path}>
                          <button
                            type="button"
                            className={`ac-doc-link ${isActive ? 'active' : ''}`}
                            onClick={() => {
                              onSelectDoc(doc.path)
                              onCloseMobile()
                            }}
                            title={doc.path}
                          >
                            {doc.title}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      </aside>
    </>
  )
}
