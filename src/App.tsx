import React, { Suspense, lazy, useCallback, useEffect, useMemo } from 'react'
import { BrowserRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { MotionConfig, motion } from 'motion/react'
import './styles/index.css'
import type { DocMeta } from './utils/docPaths'
import { useLearningProgress } from './utils/progress'
import { useAcademyStore } from './store/academyStore'
import { useDocMarkdownQuery, useDocsIndexQuery } from './hooks/useAcademyQueries'
import {
  docPathToRoute,
  getRouteMeta,
  isCurriculumDoc,
  isReferenceDoc,
  parseRoute,
  resolveLegacyRedirect,
} from './utils/routes'
import { Header } from './components/Header'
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

function AppShell() {
  const location = useLocation()
  const routerNavigate = useNavigate()

  const {
    theme,
    scale,
    mobileNavOpen,
    searchOpen,
    readProgress,
    toggleTheme,
    setScale,
    setMobileNavOpen,
    toggleMobileNav,
    setSearchOpen,
    setReadProgress,
  } = useAcademyStore()

  const docsIndexQuery = useDocsIndexQuery()
  const index = docsIndexQuery.data ?? null
  const indexError = docsIndexQuery.error
    ? docsIndexQuery.error instanceof Error
      ? docsIndexQuery.error.message
      : String(docsIndexQuery.error)
    : null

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
  }, [theme])

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-scale', scale)
    }
  }, [scale])

  useEffect(() => {
    const redirected = resolveLegacyRedirect(location.search, location.pathname, location.hash)
    if (redirected) {
      routerNavigate(redirected, { replace: true })
    }
  }, [location.search, location.pathname, location.hash, routerNavigate])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen(!useAcademyStore.getState().searchOpen)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [setSearchOpen])

  const navigate = useCallback(
    (rawTarget: string) => {
      const [rawPath, rawHash] = rawTarget.split('#')
      const pathname = rawPath || '/'
      const hash = rawHash ? `#${rawHash}` : ''
      routerNavigate(`${pathname}${hash}`)
      setMobileNavOpen(false)
      if (!hash && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },
    [routerNavigate, setMobileNavOpen],
  )

  const selectDoc = useCallback(
    (docPath: string, anchor?: string) => {
      navigate(docPathToRoute(docPath, anchor))
    },
    [navigate],
  )

  const parsedRoute = useMemo(
    () => parseRoute(location.pathname, location.hash, index?.docs ?? []),
    [location.pathname, location.hash, index],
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

  const activeDocPath = parsedRoute.kind === 'doc' ? parsedRoute.docPath : null
  const docQuery = useDocMarkdownQuery(activeDocPath)
  const markdown = activeDocPath ? (docQuery.data ?? '') : ''
  const docLoading = Boolean(activeDocPath) && docQuery.isPending
  const docError =
    activeDocPath && docQuery.error
      ? docQuery.error instanceof Error
        ? `Failed to fetch ${activeDocPath} (${docQuery.error.message})`
        : String(docQuery.error)
      : null

  useEffect(() => {
    if (!activeDocPath || !docQuery.data || !location.hash) return
    const id = location.hash.replace(/^#/, '')
    const timer = setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 80)
    return () => clearTimeout(timer)
  }, [activeDocPath, docQuery.data, location.hash])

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
    setScale(scale === 'sm' ? 'md' : scale === 'md' ? 'lg' : 'sm')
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
    <MotionConfig reducedMotion="user">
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
        onToggleMobileNav={toggleMobileNav}
        theme={theme}
        onToggleTheme={toggleTheme}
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
              onToggleTheme={toggleTheme}
              scale={scale}
              onCycleScale={cycleScale}
            />
          </div>
        )}

        <Routes>
          <Route
            path="/"
            element={
              index ? (
                <motion.div
                  key="home"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.16 }}
                >
                  <HomeLanding
                    index={index}
                    completedPaths={completedPaths}
                    lastDocPath={lastDocPath}
                    storageAvailable={storageAvailable}
                    onSelectDoc={(p) => selectDoc(p)}
                    onNavigate={navigate}
                  />
                </motion.div>
              ) : null
            }
          />
          <Route
            path="/labs"
            element={
              <Suspense
                fallback={
                  <div className="ac-loading">
                    <div className="ac-spinner" />
                    <span>Loading Interactive Visual Lab...</span>
                  </div>
                }
              >
                {parsedRoute.kind === 'labs' ? (
                  <LabsView
                    activeLabId={parsedRoute.labId}
                    onNavigate={navigate}
                    onSelectDoc={(p) => selectDoc(p)}
                  />
                ) : null}
              </Suspense>
            }
          />
          <Route
            path="/labs/:labId"
            element={
              <Suspense
                fallback={
                  <div className="ac-loading">
                    <div className="ac-spinner" />
                    <span>Loading Interactive Visual Lab...</span>
                  </div>
                }
              >
                {parsedRoute.kind === 'labs' ? (
                  <LabsView
                    activeLabId={parsedRoute.labId}
                    onNavigate={navigate}
                    onSelectDoc={(p) => selectDoc(p)}
                  />
                ) : null}
              </Suspense>
            }
          />
          <Route
            path="/reference"
            element={
              index ? (
                <ReferenceIndexView
                  index={index}
                  onSelectDoc={(p) => selectDoc(p)}
                  onNavigate={navigate}
                />
              ) : null
            }
          />
          <Route
            path="*"
            element={
              isReaderView && activeDoc && index ? (
                <div className="ac-reader-shell">
                  <Sidebar
                    area={
                      parsedRoute.kind === 'doc' && parsedRoute.area === 'reference'
                        ? 'reference'
                        : 'learn'
                    }
                    sections={index.sections}
                    docs={index.docs}
                    activeDocPath={activeDoc.path}
                    completedPaths={completedPaths}
                    onSelectDoc={(p) => selectDoc(p)}
                    onNavigate={navigate}
                    mobileOpen={mobileNavOpen}
                    onCloseMobile={() => setMobileNavOpen(false)}
                    theme={theme}
                    onToggleTheme={toggleTheme}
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
              ) : index && parsedRoute.kind === 'not-found' ? (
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
              ) : null
            }
          />
        </Routes>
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
    </MotionConfig>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

export default App
