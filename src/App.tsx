import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { Header, type AcademyTheme, type ReaderScale } from './components/Header'
import { Sidebar } from './components/Sidebar'
import { HomeLanding } from './components/HomeLanding'
import { MarkdownViewer } from './components/MarkdownViewer'
import { TableOfContents } from './components/TableOfContents'
import type { DocsIndex } from './utils/docPaths'
import './App.css'

export function parseInitialDocParam(search: string, pathname: string): string | null {
  const params = new URLSearchParams(search)
  const q = params.get('doc')
  if (q && q.trim()) {
    return q.trim().replace(/^\/+/, '')
  }
  const cleanPath = pathname.replace(/^\/+/, '')
  if (cleanPath && cleanPath.toLowerCase().endsWith('.md')) {
    return cleanPath
  }
  return null
}

function getStoredTheme(): AcademyTheme {
  if (typeof window === 'undefined') return 'dark'
  try {
    const saved = window.localStorage.getItem('oenexa_academy_theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // Ignore storage restriction errors in sandboxed frames
  }
  return 'dark'
}

function getStoredScale(): ReaderScale {
  if (typeof window === 'undefined') return 'md'
  try {
    const saved = window.localStorage.getItem('oenexa_academy_scale')
    if (saved === 'sm' || saved === 'md' || saved === 'lg') return saved
  } catch {
    // Ignore storage restriction errors in sandboxed frames
  }
  return 'md'
}

export const App: React.FC = () => {
  const [index, setIndex] = useState<DocsIndex | null>(null)
  const [indexError, setIndexError] = useState<string | null>(null)
  const [activeDocPath, setActiveDocPath] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null
    return parseInitialDocParam(window.location.search, window.location.pathname)
  })
  const [pendingAnchor, setPendingAnchor] = useState<string | null>(null)
  const [markdown, setMarkdown] = useState<string>('')
  const [docLoading, setDocLoading] = useState<boolean>(false)
  const [docError, setDocError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false)
  const [theme, setTheme] = useState<AcademyTheme>(getStoredTheme)
  const [scale, setScale] = useState<ReaderScale>(getStoredScale)
  const [readProgress, setReadProgress] = useState<number>(0)

  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try {
      window.localStorage.setItem('oenexa_academy_theme', theme)
    } catch {
      // Ignore storage restriction errors
    }
  }, [theme])

  useEffect(() => {
    document.documentElement.setAttribute('data-scale', scale)
    try {
      window.localStorage.setItem('oenexa_academy_scale', scale)
    } catch {
      // Ignore storage restriction errors
    }
  }, [scale])

  useEffect(() => {
    fetch('/docs-index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json() as Promise<DocsIndex>
      })
      .then((data) => {
        setIndex(data)
        setIndexError(null)
      })
      .catch((err: Error) => {
        setIndexError(err.message || 'Failed to load documentation index')
      })
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchInputRef.current?.focus()
      }
      if (e.key === 'Escape') {
        setSearchQuery('')
        setMobileNavOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const onPopState = () => {
      setActiveDocPath(parseInitialDocParam(window.location.search, window.location.pathname))
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  useEffect(() => {
    const updateProgress = () => {
      if (!activeDocPath) {
        setReadProgress(0)
        return
      }
      const scrollTop = window.scrollY || document.documentElement.scrollTop
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight
      if (maxScroll <= 0) {
        setReadProgress(100)
        return
      }
      setReadProgress(Math.min(100, Math.max(0, Math.round((scrollTop / maxScroll) * 100))))
    }
    updateProgress()
    window.addEventListener('scroll', updateProgress, { passive: true })
    return () => window.removeEventListener('scroll', updateProgress)
  }, [activeDocPath, markdown])

  const scrollToAnchor = useCallback((id: string) => {
    const cleanId = decodeURIComponent(id).replace(/^#/, '')
    const target = document.getElementById(cleanId)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [])

  const openHome = useCallback(() => {
    setActiveDocPath(null)
    setPendingAnchor(null)
    const url = new URL(window.location.href)
    url.searchParams.delete('doc')
    url.pathname = '/'
    url.hash = ''
    window.history.pushState({}, '', url.toString())
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const selectDoc = useCallback(
    (docPath: string, anchor?: string) => {
      const normalized = docPath.replace(/^\/+/, '')
      if (normalized === activeDocPath && anchor) {
        scrollToAnchor(anchor)
        return
      }
      setActiveDocPath(normalized)
      setPendingAnchor(anchor ?? null)
      const url = new URL(window.location.href)
      url.pathname = '/'
      url.searchParams.set('doc', normalized)
      url.hash = anchor ? `#${anchor}` : ''
      window.history.pushState({}, '', url.toString())
      if (!anchor) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },
    [activeDocPath, scrollToAnchor]
  )

  useEffect(() => {
    if (!activeDocPath) {
      setMarkdown('')
      setDocError(null)
      return
    }
    let cancelled = false
    setDocLoading(true)
    setDocError(null)
    const encodedPath = activeDocPath.split('/').map(encodeURIComponent).join('/')
    fetch(`/raw/${encodedPath}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Document not found (${res.status})`)
        return res.text()
      })
      .then((text) => {
        if (cancelled) return
        setMarkdown(text)
        setDocLoading(false)
      })
      .catch((err: Error) => {
        if (cancelled) return
        setDocError(err.message || 'Failed to fetch markdown content')
        setDocLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeDocPath])

  useEffect(() => {
    if (!docLoading && pendingAnchor && markdown) {
      const id = setTimeout(() => {
        scrollToAnchor(pendingAnchor)
        setPendingAnchor(null)
      }, 60)
      return () => clearTimeout(id)
    }
  }, [docLoading, pendingAnchor, markdown, scrollToAnchor])

  const searchResults = useMemo(() => {
    if (!index || !searchQuery.trim()) return []
    const q = searchQuery.trim().toLowerCase()
    const terms = q.split(/\s+/).filter(Boolean)
    return index.docs
      .filter((doc) => terms.every((t) => doc.searchText.includes(t) || doc.path.toLowerCase().includes(t)))
      .sort((a, b) => {
        const aTitle = a.title.toLowerCase().includes(q) ? 0 : 1
        const bTitle = b.title.toLowerCase().includes(q) ? 0 : 1
        if (aTitle !== bTitle) return aTitle - bTitle
        return a.sectionOrder - b.sectionOrder
      })
  }, [index, searchQuery])

  const activeDocIndex = useMemo(() => {
    if (!index || !activeDocPath) return -1
    return index.docs.findIndex((d) => d.path === activeDocPath)
  }, [index, activeDocPath])

  const activeDoc = activeDocIndex >= 0 && index ? index.docs[activeDocIndex] : null
  const prevDoc = activeDocIndex > 0 && index ? index.docs[activeDocIndex - 1] : null
  const nextDoc =
    activeDocIndex >= 0 && index && activeDocIndex < index.docs.length - 1
      ? index.docs[activeDocIndex + 1]
      : null

  const cycleScale = () => {
    setScale((prev) => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'))
  }

  return (
    <div className="ac-shell">
      {activeDoc && (
        <div
          className="ac-read-progress"
          style={{ width: `${readProgress}%` }}
          aria-hidden="true"
        />
      )}

      <Header
        totalDocs={index?.totalDocs ?? 0}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchInputRef={searchInputRef}
        searchResults={searchResults}
        onSelectDoc={selectDoc}
        onOpenHome={openHome}
        mobileNavOpen={mobileNavOpen}
        onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        scale={scale}
        onCycleScale={cycleScale}
      />

      <div className="ac-layout">
        {index && (
          <Sidebar
            sections={index.sections}
            docs={index.docs}
            activeDocPath={activeDoc?.path ?? null}
            onSelectDoc={selectDoc}
            onOpenHome={openHome}
            mobileOpen={mobileNavOpen}
            onCloseMobile={() => setMobileNavOpen(false)}
          />
        )}

        <main className="ac-main">
          {indexError && (
            <div className="ac-error-box" role="alert">
              <strong>Failed to load OENEXA Academy catalog:</strong> {indexError}
            </div>
          )}

          {!activeDoc && index && <HomeLanding index={index} onSelectDoc={selectDoc} />}

          {activeDoc && (
            <div className="ac-doc-frame">
              <MarkdownViewer
                doc={activeDoc}
                markdown={markdown}
                loading={docLoading}
                error={docError}
                prevDoc={prevDoc}
                nextDoc={nextDoc}
                theme={theme}
                onSelectDoc={selectDoc}
                onSelectAnchor={scrollToAnchor}
              />
              <TableOfContents headings={activeDoc.headings} onSelectAnchor={scrollToAnchor} />
            </div>
          )}

          {activeDocPath && index && !activeDoc && (
            <div className="ac-error-box" role="alert">
              Document <code>{activeDocPath}</code> was not found in the documentation index.{' '}
              <button type="button" className="ac-inline-link" onClick={openHome}>
                Return to Academy Home
              </button>
            </div>
          )}
        </main>
      </div>

      <footer className="ac-footer">
        <span>OENEXA Academy • academy.oenexa.com • ONXC Post-Quantum Layer-1 Knowledge Hub</span>
        <span>All {index?.totalDocs ?? 0} Node, Coin &amp; Blockchain Docs • Visual Learning Studio</span>
      </footer>
    </div>
  )
}
export default App
