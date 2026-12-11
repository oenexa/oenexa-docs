import React from 'react'
import type { DocMeta } from '../utils/docPaths'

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
          <span className="ac-brand-mark" aria-hidden="true">📘</span>
          <span className="ac-brand-copy">
            <span className="ac-brand-title">OENEXA ACADEMY</span>
            <span className="ac-brand-sub">{totalDocs} Docs • Visual Learning Studio</span>
          </span>
        </button>
      </div>

      <div className="ac-search-wrap">
        <div className="ac-search-box">
          <span className="ac-search-icon" aria-hidden="true">🔍</span>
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
                  <div className="ac-search-item-path">{doc.path}</div>
                </button>
              ))
            ) : (
              <div className="ac-search-empty">No matching documents found.</div>
            )}
          </div>
        )}
      </div>

      <nav className="ac-header-actions" aria-label="External links">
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
