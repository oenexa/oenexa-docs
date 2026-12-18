import React from 'react'
import { LAB_CATALOG } from '../utils/routes'
import {
  AcademyLogoMark,
  BookIcon,
  CloseIcon,
  FlaskIcon,
  MenuIcon,
  MoonIcon,
  SearchIcon,
  ServerIcon,
  SunIcon,
} from './Icons'

export type AcademyTheme = 'dark' | 'light'
export type ReaderScale = 'sm' | 'md' | 'lg'
export type PrimaryArea = 'home' | 'learn' | 'labs' | 'reference'

export interface HeaderProps {
  activeArea: PrimaryArea
  totalDocs: number
  onNavigate: (to: string) => void
  onOpenSearch: () => void
  mobileNavOpen: boolean
  onToggleMobileNav: () => void
  theme: AcademyTheme
  onToggleTheme: () => void
  scale: ReaderScale
  onCycleScale: () => void
}

const SCALE_LABELS: Record<ReaderScale, string> = {
  sm: 'A-',
  md: 'A',
  lg: 'A+',
}

export const Header: React.FC<HeaderProps> = ({
  activeArea,
  totalDocs,
  onNavigate,
  onOpenSearch,
  mobileNavOpen,
  onToggleMobileNav,
  theme,
  onToggleTheme,
  scale,
  onCycleScale,
}) => {
  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    onNavigate(path)
  }

  return (
    <header className="ac-header">
      <div className="ac-header-inner">
        <div className="ac-header-left">
          <button
            type="button"
            className="ac-menu-btn"
            onClick={onToggleMobileNav}
            aria-label="Toggle documentation navigation"
            aria-expanded={mobileNavOpen}
          >
            {mobileNavOpen ? <CloseIcon size={20} /> : <MenuIcon size={20} />}
          </button>

          <a
            href="/"
            className="ac-brand"
            onClick={(e) => handleLinkClick(e, '/')}
          >
            <span className="ac-brand-mark">
              <AcademyLogoMark size={34} />
            </span>
            <span className="ac-brand-copy">
              <span className="ac-brand-title">OENEXA ACADEMY</span>
              <span className="ac-brand-sub">{totalDocs} Docs · ONX Chain</span>
            </span>
          </a>
        </div>

        <nav className="ac-primary-nav" aria-label="Primary Navigation">
          <a
            href="/"
            className={`ac-nav-link ${activeArea === 'home' ? 'active' : ''}`}
            aria-current={activeArea === 'home' ? 'page' : undefined}
            onClick={(e) => handleLinkClick(e, '/')}
          >
            Overview
          </a>
          <a
            href="/learn/foundations/01_what_is_blockchain_and_oenexa"
            className={`ac-nav-link ${activeArea === 'learn' ? 'active' : ''}`}
            aria-current={activeArea === 'learn' ? 'page' : undefined}
            onClick={(e) => handleLinkClick(e, '/learn/foundations/01_what_is_blockchain_and_oenexa')}
          >
            <BookIcon size={16} />
            <span>Curriculum</span>
          </a>
          <a
            href="/labs/blockchain"
            className={`ac-nav-link ${activeArea === 'labs' ? 'active' : ''}`}
            aria-current={activeArea === 'labs' ? 'page' : undefined}
            onClick={(e) => handleLinkClick(e, '/labs/blockchain')}
          >
            <FlaskIcon size={16} />
            <span>Visual Labs ({LAB_CATALOG.length})</span>
          </a>
          <a
            href="/reference"
            className={`ac-nav-link ${activeArea === 'reference' ? 'active' : ''}`}
            aria-current={activeArea === 'reference' ? 'page' : undefined}
            onClick={(e) => handleLinkClick(e, '/reference')}
          >
            <ServerIcon size={16} />
            <span>Reference</span>
          </a>
        </nav>

        <div className="ac-header-right">
          <button
            type="button"
            className="ac-search-trigger"
            onClick={onOpenSearch}
            aria-label="Search documentation"
          >
            <SearchIcon size={16} />
            <span>Search</span>
            <kbd className="ac-search-kbd">Ctrl+K</kbd>
          </button>

          <button
            type="button"
            className="ac-icon-btn ac-mobile-search-btn"
            onClick={onOpenSearch}
            aria-label="Open documentation search"
          >
            <SearchIcon size={18} />
          </button>

          <div className="ac-pref-group">
            <button
              type="button"
              className="ac-icon-btn"
              onClick={onCycleScale}
              title={`Reading font size (${scale.toUpperCase()}). Click to cycle.`}
              aria-label={`Change reading font size (current ${scale})`}
            >
              {SCALE_LABELS[scale]}
            </button>
            <button
              type="button"
              className="ac-icon-btn"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <SunIcon size={18} /> : <MoonIcon size={18} />}
            </button>
          </div>
        </div>
      </div>
    </header>
  )
}
