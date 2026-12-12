import React from 'react'
import type { DocMeta } from '../utils/docPaths'

export type AcademyTheme = 'dark' | 'light'
export type ReaderScale = 'sm' | 'md' | 'lg'

export interface HeaderProps {
  totalDocs: number
  searchQuery: string
  onSearchChange: (value: string) => void
  searchInputRef: React.RefObject<HTMLInputElement>
  searchResults: DocMeta[]
  onSelectDoc: (docPath: string) => void
  onOpenHome: () => void
  mobileNavOpen: boolean
  onToggleMobileNav: () => void
  theme: AcademyTheme
  onToggleTheme: () => void
  scale: ReaderScale
  onCycleScale: () => void
}

const SCALE_LABELS: Record<ReaderScale, string> = {
  sm: 'A−',
  md: 'A',
  lg: 'A+',
}

export const Header: React.FC<HeaderProps> = ({
  totalDocs,
  searchQuery,
  onSearchChange,
  searchInputRef,
  searchResults,
  onSelectDoc,
  onOpenHome,
  mobileNavOpen,
  onToggleMobileNav,
  theme,
  onToggleTheme,
  scale,
  onCycleScale,
}) => {
  const showDropdown = searchQuery.trim().length > 0

  return (
    <header className="ac-header">
      <div className="ac-header-left">
        <button
          type="button"
          className="ac-menu-btn"
          onClick={onToggleMobileNav}
          aria-label="Toggle documentation navigation"
          aria-expanded={mobileNavOpen}
        >
          {mobileNavOpen ? '✕' : '☰'}
        </button>

        <button type="button" className="ac-brand" onClick={onOpenHome}>
          <span className="ac-brand-mark" aria-hidden="true">
            📘
          </span>
          <span className="ac-brand-copy">
            <span className="ac-brand-title">OENEXA ACADEMY</span>
            <span className="ac-brand-sub">{totalDocs} Docs • Visual Learning Studio</span>
          </span>
        </button>
      </div>

      <div className="ac-search-wrap">
        <div className="ac-search-box">
          <span className="ac-search-icon" aria-hidden="true">
            🔍
          </span>
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search chapters, RPC, BFT, ML-DSA-65, runbooks... (Ctrl+K)"
            className="ac-search-input"
            aria-label="Search documentation"
          />
          {searchQuery && (
            <button
              type="button"
              className="ac-search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        {showDropdown && (
          <div className="ac-search-dropdown" role="listbox" aria-label="Search results">
            {searchResults.length > 0 ? (
              searchResults.slice(0, 12).map((doc) => (
                <button
                  key={doc.path}
                  type="button"
                  role="option"
                  className="ac-search-item"
                  onClick={() => {
                    onSelectDoc(doc.path)
                    onSearchChange('')
                  }}
                >
                  <div className="ac-search-item-top">
                    <span className="ac-search-item-title">{doc.title}</span>
                    <span className="ac-search-item-section">{doc.sectionLabel}</span>
                  </div>
                  <div className="ac-search-item-meta">
                    <span className="ac-search-item-path">{doc.path}</span>
                    <span className="ac-search-badges">
                      {doc.visuals?.diagrams > 0 && <span>{doc.visuals.diagrams} diag</span>}
                      {doc.visuals?.tables > 0 && <span>{doc.visuals.tables} tbl</span>}
                    </span>
                  </div>
                </button>
              ))
            ) : (
              <div className="ac-search-empty">No matching documents found.</div>
            )}
          </div>
        )}
      </div>

      <nav className="ac-header-actions" aria-label="Display and external links">
        <div className="ac-pref-group">
          <button
            type="button"
            className="ac-icon-btn"
            onClick={onCycleScale}
            title={`Reading text size (${scale.toUpperCase()}). Click to cycle.`}
            aria-label={`Change reading font size (current ${scale})`}
          >
            {SCALE_LABELS[scale]}
          </button>
          <button
            type="button"
            className="ac-icon-btn"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Daylight Reading Mode' : 'Switch to Midnight Glass Mode'}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>

        <a href="/visual-lab/index.html" className="ac-action-btn primary">
          🧪 Visual Lab
        </a>
        <a
          href="https://explorer.oenexa.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="ac-action-btn secondary"
        >
          ⛓️ Live Explorer
        </a>
      </nav>
    </header>
  )
}
