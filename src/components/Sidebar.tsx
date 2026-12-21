import React, { useEffect, useState } from 'react'
import type { DocMeta, SectionSummary } from '../utils/docPaths'
import { docPathToRoute, isCurriculumDoc, isReferenceDoc } from '../utils/routes'
import {
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
} from './Icons'

export interface SidebarProps {
  area: 'learn' | 'reference' | 'global'
  sections: SectionSummary[]
  docs: DocMeta[]
  activeDocPath: string | null
  completedPaths: string[]
  onSelectDoc: (docPath: string) => void
  onNavigate: (path: string) => void
  mobileOpen: boolean
  onCloseMobile: () => void
  theme: 'dark' | 'light'
  onToggleTheme: () => void
  scale: 'sm' | 'md' | 'lg'
  onCycleScale: () => void
}

export const Sidebar: React.FC<SidebarProps> = ({
  area,
  sections,
  docs,
  activeDocPath,
  completedPaths,
  onSelectDoc,
  onNavigate,
  mobileOpen,
  onCloseMobile,
  theme,
  onToggleTheme,
  scale,
  onCycleScale,
}) => {
  const showReference = area === 'reference'
  const filteredDocs = docs.filter((d) =>
    showReference ? isReferenceDoc(d.path) : isCurriculumDoc(d.path)
  )

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    'adr-records': true,
    'testing-qa': true,
  })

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

  const completedSet = new Set(completedPaths)

  const visibleSections = sections
    .map((sec) => {
      const items = filteredDocs.filter((d) => d.sectionId === sec.id)
      const doneCount = items.filter((d) => completedSet.has(d.path)).length
      return {
        ...sec,
        items,
        doneCount,
      }
    })
    .filter((sec) => sec.items.length > 0)

  const navTo = (e: React.MouseEvent, targetPath: string) => {
    e.preventDefault()
    onNavigate(targetPath)
    onCloseMobile()
  }

  return (
    <>
      {mobileOpen && (
        <div
          className="ac-mobile-drawer-overlay"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`ac-sidebar ${mobileOpen ? 'open' : ''}`}
        aria-label={showReference ? 'Reference Navigation' : 'Curriculum Module Navigation'}
      >
        <div className="ac-drawer-close-row">
          <strong className="ac-toc-title">OENEXA Academy Navigation</strong>
          <button
            type="button"
            className="ac-icon-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="ac-drawer-nav" aria-label="Mobile sections">
          <a href="/" className="ac-sidebar-pill" onClick={(e) => navTo(e, '/')}>
            Overview
          </a>
          <a
            href="/labs/blockchain"
            className="ac-sidebar-pill"
            onClick={(e) => navTo(e, '/labs/blockchain')}
          >
            Visual Labs
          </a>
          <button type="button" className="ac-sidebar-pill" onClick={onCycleScale}>
            Font: {scale.toUpperCase()}
          </button>
          <button type="button" className="ac-sidebar-pill" onClick={onToggleTheme}>
            Theme: {theme === 'dark' ? 'Dark' : 'Light'}
          </button>
        </div>

        <div className="ac-sidebar-mode-pills">
          <a
            href="/learn/foundations/01_what_is_blockchain_and_oenexa"
            className={`ac-sidebar-pill ${!showReference ? 'active' : ''}`}
            onClick={(e) => navTo(e, '/learn/foundations/01_what_is_blockchain_and_oenexa')}
          >
            Curriculum
          </a>
          <a
            href="/reference"
            className={`ac-sidebar-pill ${showReference ? 'active' : ''}`}
            onClick={(e) => navTo(e, '/reference')}
          >
            Reference
          </a>
        </div>

        <div className="ac-sidebar-sections">
          {visibleSections.map((section) => {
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
                    <span>
                      {!showReference && section.doneCount > 0
                        ? `${section.doneCount}/${section.items.length}`
                        : section.items.length}
                    </span>
                    {isCollapsed ? <ChevronRightIcon size={14} /> : <ChevronDownIcon size={14} />}
                  </span>
                </button>

                {!isCollapsed && (
                  <ul className="ac-doc-list">
                    {section.items.map((doc) => {
                      const isActive = doc.path === activeDocPath
                      const completed = completedPaths.includes(doc.path)
                      const route = docPathToRoute(doc.path)
                      return (
                        <li key={doc.path}>
                          <a
                            href={route}
                            className={`ac-doc-link ${isActive ? 'active' : ''}`}
                            aria-current={isActive ? 'page' : undefined}
                            onClick={(e) => {
                              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                              e.preventDefault()
                              onSelectDoc(doc.path)
                              onCloseMobile()
                            }}
                            title={doc.path}
                          >
                            <span>{doc.title}</span>
                            {completed && (
                              <span className="ac-doc-check" aria-label="Completed">
                                <CheckCircleIcon size={15} />
                              </span>
                            )}
                          </a>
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
