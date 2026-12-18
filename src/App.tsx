import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import './styles/index.css'
import type { DocMeta, DocsIndex } from './utils/docPaths'
import { useLearningProgress } from './utils/progress'
import {
  docPathToRoute,
  getRouteMeta,
  isCurriculumDoc,
  isReferenceDoc,
  parseRoute,
  resolveLegacyRedirect,
} from './utils/routes'
import { Header, type AcademyTheme, type ReaderScale } from './components/Header'
import { HomeLanding } from './components/HomeLanding'
import { ReferenceIndexView } from './components/ReferenceIndexView'
import { SearchDialog } from './components/SearchDialog'
import { Sidebar } from './components/Sidebar'
import { MobileOutline, TableOfContents } from './components/TableOfContents'

const MarkdownViewer = lazy(() =>
  import('./components/MarkdownViewer').then((m) => ({ default: m.MarkdownViewer }))
)
const LabsView = lazy(() =>
  import('./components/labs/LabsView').then((m) => ({ default: m.LabsView }))
)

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

function readStoredString(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null
  } catch {
    return null
  }
}

function writeStoredString(key: string, val: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val)
    }
  } catch {
    // Storage unavailable in restricted browser context
  }
}

export function App() {
  const [index, setIndex] = useState<DocsIndex | null>(null)
  const [indexError, setIndexError] = useState<string | null>(null)
  const [locationState, setLocationState] = useState<{ pathname: string; hash: string }>(() => {
    if (typeof window === 'undefined') return { pathname: '/', hash: '' }
    const redirected = resolveLegacyRedirect(
      window.location.search,
      window.location.pathname,
      window.location.hash
    )
    if (redirected) {
      window.history.replaceState({}, '', redirected)
      const [p, h] = redirected.split('#')
      return { pathname: p || '/', hash: h ? `#${h}` : '' }
    }
    return { pathname: window.location.pathname, hash: window.location.hash }
  })

  const [markdown, setMarkdown] = useState<string>('')
  const [docLoading, setDocLoading] = useState<boolean>(false)
  const [docError, setDocError] = useState<string | null>(null)
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false)
  const [searchOpen, setSearchOpen] = useState<boolean>(false)
  const [readProgress, setReadProgress] = useState<number>(0)

  const [theme, setTheme] = useState<AcademyTheme>(() => {
    const saved = readStoredString('oenexa_academy_theme')
    return saved === 'light' ? 'light' : 'dark'
  })

  const [scale, setScale] = useState<ReaderScale>(() => {
    const saved = readStoredString('oenexa_academy_scale')
    return saved === 'sm' || saved === 'lg' ? saved : 'md'
  })

  const {
    completedPaths,
    lastDocPath,
    storageAvailable,
    isCompleted,
    toggleComplete,
    recordVisit,
  } = useLearningProgress()

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme)
    }
    writeStoredString('oenexa_academy_theme', theme)
  }, [theme])

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-scale', scale)
    }
    writeStoredString('oenexa_academy_scale', scale)
  }, [scale])

  useEffect(() => {
    let active = true
    fetch('/docs-index.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.json()
      })
      .then((data: DocsIndex) => {
        if (active) setIndex(data)
      })
      .catch((err) => {
        if (active) setIndexError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const handlePopState = () => {
      const redirected = resolveLegacyRedirect(
        window.location.search,
        window.location.pathname,
        window.location.hash
      )
      if (redirected) {
        window.history.replaceState({}, '', redirected)
        const [p, h] = redirected.split('#')
        setLocationState({ pathname: p || '/', hash: h ? `#${h}` : '' })
        return
      }
      setLocationState({ pathname: window.location.pathname, hash: window.location.hash })
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const navigate = useCallback((rawTarget: string) => {
    if (typeof window === 'undefined') return
    const [rawPath, rawHash] = rawTarget.split('#')
    const pathname = rawPath || '/'
    const hash = rawHash ? `#${rawHash}` : ''
    const nextUrl = `${pathname}${hash}`
    window.history.pushState({}, '', nextUrl)
    setLocationState({ pathname, hash })
    setMobileNavOpen(false)
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  const selectDoc = useCallback(
    (docPath: string, anchor?: string) => {
      navigate(docPathToRoute(docPath, anchor))
    },
    [navigate]
  )

  const parsedRoute = useMemo(
    () => parseRoute(locationState.pathname, locationState.hash, index?.docs ?? []),
    [locationState.pathname, locationState.hash, index]
  )

  const activeDoc = useMemo<DocMeta | null>(() => {
    if (parsedRoute.kind !== 'doc' || !index) return null
    return index.docs.find((d) => d.path === parsedRoute.docPath) ?? null
  }, [parsedRoute, index])

  useEffect(() => {
    if (typeof document === 'undefined' || !index) return
    const meta = getRouteMeta(parsedRoute, index.docs)
    document.title = meta.title
    const descEl = document.querySelector('meta[name="description"]')
    if (descEl) {
      descEl.setAttribute('content', meta.description)
    }
  }, [parsedRoute, index])

  useEffect(() => {
    if (activeDoc) {
      recordVisit(activeDoc.path)
    }
  }, [activeDoc, recordVisit])

  useEffect(() => {
    const activePath = parsedRoute.kind === 'doc' ? parsedRoute.docPath : null
    if (!activePath) {
      setMarkdown('')
      setDocError(null)
      return
    }
    let active = true
    setDocLoading(true)
    setDocError(null)
    fetch(`/raw/${activePath}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to fetch ${activePath} (HTTP ${res.status})`)
        return res.text()
      })
      .then((text) => {
        if (!active) return
        setMarkdown(text)
        setDocLoading(false)
        if (locationState.hash) {
          const id = locationState.hash.replace(/^#/, '')
          setTimeout(() => {
            document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }, 80)
        }
      })
      .catch((err) => {
        if (!active) return
        setDocError(err instanceof Error ? err.message : String(err))
        setDocLoading(false)
      })
    return () => {
      active = false
    }
  }, [parsedRoute, locationState.hash])

  useEffect(() => {
    if (!activeDoc) {
      setReadProgress(0)
      return
    }
    const handleScroll = () => {
      const el = document.documentElement
      const scrollable = el.scrollHeight - el.clientHeight
      if (scrollable <= 0) {
        setReadProgress(0)
        return
      }
      setReadProgress(Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)))
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [activeDoc])

  const scrollToAnchor = useCallback((id: string) => {
    const cleanId = id.replace(/^#/, '')
    const el = document.getElementById(cleanId)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', `${window.location.pathname}#${cleanId}`)
    }
  }, [])

  const { prevDoc, nextDoc } = useMemo(() => {
    if (!index || !activeDoc) return { prevDoc: null, nextDoc: null }
    const pool = isReferenceDoc(activeDoc.path)
      ? index.docs.filter((d) => isReferenceDoc(d.path))
      : index.docs.filter((d) => isCurriculumDoc(d.path))
    const idx = pool.findIndex((d) => d.path === activeDoc.path)
    return {
      prevDoc: idx > 0 ? pool[idx - 1] : null,
      nextDoc: idx >= 0 && idx < pool.length - 1 ? pool[idx + 1] : null,
    }
  }, [index, activeDoc])

  const cycleScale = () => {
    setScale((prev) => (prev === 'sm' ? 'md' : prev === 'md' ? 'lg' : 'sm'))
  }

  const activeArea =
    parsedRoute.kind === 'labs'
      ? 'labs'
      : parsedRoute.kind === 'reference-index' ||
          (parsedRoute.kind === 'doc' && parsedRoute.area === 'reference')
        ? 'reference'
        : parsedRoute.kind === 'doc'
          ? 'learn'
          : 'home'

  const isReaderView = parsedRoute.kind === 'doc' && activeDoc !== null

  return (
    <div className="ac-shell">
      <a href="#main-content" className="ac-skip-link">
        Skip to main content
      </a>

      {activeDoc && (
        <div
          className="ac-read-progress"
          style={{ width: `${readProgress}%` }}
          aria-hidden="true"
        />
      )}

      <Header
        activeArea={activeArea}
        totalDocs={index?.totalDocs ?? 0}
        onNavigate={navigate}
        onOpenSearch={() => setSearchOpen(true)}
        mobileNavOpen={mobileNavOpen}
        onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        scale={scale}
        onCycleScale={cycleScale}
      />

      <SearchDialog
        open={searchOpen}
        docs={index?.docs ?? []}
        onClose={() => setSearchOpen(false)}
        onSelectResult={(path, anchor) => selectDoc(path, anchor)}
      />

      <main id="main-content" className={`ac-main ${isReaderView ? 'is-reader' : ''}`}>
        {!index && !indexError && (
          <div className="ac-loading" aria-live="polite">
            <div className="ac-spinner" />
            <span>Loading OENEXA Academy curriculum...</span>
          </div>
        )}

        {indexError && (
          <div className="ac-error-box" role="alert">
            <strong>Failed to load OENEXA Academy catalog:</strong> {indexError}
          </div>
        )}

        {index && !isReaderView && (
          <div className="ac-drawer-host">
            <Sidebar
              area={activeArea === 'reference' ? 'reference' : 'learn'}
              sections={index.sections}
              docs={index.docs}
              activeDocPath={null}
              completedPaths={completedPaths}
              onSelectDoc={(p) => selectDoc(p)}
              onNavigate={navigate}
              mobileOpen={mobileNavOpen}
              onCloseMobile={() => setMobileNavOpen(false)}
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              scale={scale}
              onCycleScale={cycleScale}
            />
          </div>
        )}

        {index && parsedRoute.kind === 'home' && (
          <HomeLanding
            index={index}
            completedPaths={completedPaths}
            lastDocPath={lastDocPath}
            storageAvailable={storageAvailable}
            onSelectDoc={(p) => selectDoc(p)}
            onNavigate={navigate}
          />
        )}

        {parsedRoute.kind === 'labs' && (
          <Suspense
            fallback={
              <div className="ac-loading">
                <div className="ac-spinner" />
                <span>Loading Interactive Visual Lab...</span>
              </div>
            }
          >
            <LabsView
              activeLabId={parsedRoute.labId}
              onNavigate={navigate}
              onSelectDoc={(p) => selectDoc(p)}
            />
          </Suspense>
        )}

        {index && parsedRoute.kind === 'reference-index' && (
          <ReferenceIndexView
            index={index}
            onSelectDoc={(p) => selectDoc(p)}
            onNavigate={navigate}
          />
        )}

        {isReaderView && activeDoc && index && (
          <div className="ac-reader-shell">
            <Sidebar
              area={parsedRoute.kind === 'doc' && parsedRoute.area === 'reference' ? 'reference' : 'learn'}
              sections={index.sections}
              docs={index.docs}
              activeDocPath={activeDoc.path}
              completedPaths={completedPaths}
              onSelectDoc={(p) => selectDoc(p)}
              onNavigate={navigate}
              mobileOpen={mobileNavOpen}
              onCloseMobile={() => setMobileNavOpen(false)}
              theme={theme}
              onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              scale={scale}
              onCycleScale={cycleScale}
            />

            <div style={{ minWidth: 0 }}>
              <MobileOutline
                headings={activeDoc.headings}
                isCompleted={isCompleted(activeDoc.path)}
                onToggleComplete={() => toggleComplete(activeDoc.path)}
                onSelectAnchor={scrollToAnchor}
              />

              <Suspense
                fallback={
                  <div className="ac-loading">
                    <div className="ac-spinner" />
                    <span>Loading lesson renderer...</span>
                  </div>
                }
              >
                <MarkdownViewer
                  doc={activeDoc}
                  markdown={markdown}
                  loading={docLoading}
                  error={docError}
                  prevDoc={prevDoc}
                  nextDoc={nextDoc}
                  theme={theme}
                  isCompleted={isCompleted(activeDoc.path)}
                  onToggleComplete={() => toggleComplete(activeDoc.path)}
                  onSelectDoc={selectDoc}
                  onSelectAnchor={scrollToAnchor}
                  onNavigate={navigate}
                />
              </Suspense>
            </div>

            <TableOfContents
              headings={activeDoc.headings}
              isCompleted={isCompleted(activeDoc.path)}
              onToggleComplete={() => toggleComplete(activeDoc.path)}
              onSelectAnchor={scrollToAnchor}
            />
          </div>
        )}

        {index && parsedRoute.kind === 'not-found' && (
          <div className="ac-error-box" role="alert">
            <strong>Route not found:</strong> <code>{parsedRoute.pathname}</code> is not an
            indexed Academy lesson, lab, or reference document.{' '}
            <button
              type="button"
              className="ac-btn primary"
              style={{ marginLeft: '0.75rem' }}
              onClick={() => navigate('/')}
            >
              Return to Academy Home
            </button>
          </div>
        )}
      </main>

      <footer className="ac-footer">
        <div className="ac-footer-inner">
          <span>
            OENEXA Academy · academy.oenexa.com · ONX Chain, ONXC &amp; oenexa-node Knowledge Hub
          </span>
          <span>
            All {index?.totalDocs ?? 0} Node, Coin &amp; Blockchain Docs · Offline FIPS 202 Visual Labs
          </span>
        </div>
      </footer>
    </div>
  )
}

export default App
