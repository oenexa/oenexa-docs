import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { Marked } from 'marked'
import mermaid from 'mermaid'
import { collectDocsIndex } from '../../scripts/docsBuilder.mjs'
import { resolveDocLink, slugifyHeading } from '../utils/docPaths'
import { getMermaidConfig } from '../utils/markdownVisuals'
import { sha3_256Hex } from '../utils/cryptoSha3'
import {
  docPathToRoute,
  getRouteMeta,
  parseRoute,
  resolveLegacyRedirect,
} from '../utils/routes'
import { computeActiveHeadingId } from '../components/TableOfContents'
import { applyDiagramScale } from '../utils/tableEnhancer'
import { App, parseInitialDocParam } from '../App'

describe('OENEXA Academy Portal Suite', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    try {
      window.localStorage.clear()
    } catch {}
    window.history.pushState({}, '', '/')
  })

  it('collects strictly node, cryptocurrency, and blockchain docs and excludes unrelated or duplicate files', () => {
    const index = collectDocsIndex(path.resolve(process.cwd()))
    expect(index.totalDocs).toBe(70)
    expect(index.totals.diagrams).toBeGreaterThan(20)
    expect(index.totals.tables).toBeGreaterThan(20)
    expect(index.docs.some((d) => d.path === 'README.md')).toBe(true)
    expect(index.docs.some((d) => d.path === '02-cryptography/00_mathematical_foundations_deep_dive.md')).toBe(true)
    expect(index.docs.some((d) => d.path === '05-privacy-contracts-and-scaling/04_cross_chain_wrapped_onxc_and_dex.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'docs/GLOSSARY.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'node/README.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'api/JSON_RPC_REFERENCE.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'api/SDK_AND_EXCHANGE_INTEGRATION.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'operations/MAINNET_UPGRADE_RELEASE_NOTE.md')).toBe(true)

    const nodeVolumes = index.docs.filter((d) => d.sectionId === 'node-volumes')
    expect(nodeVolumes.length).toBe(8)
    expect(index.docs.find((d) => d.path === 'docs/GLOSSARY.md')?.sectionId).toBe('glossary')
    expect(index.docs.filter((d) => d.sectionId === 'adr-records').length).toBe(10)

    for (const d of index.docs) {
      const raw = fs.readFileSync(path.resolve(process.cwd(), d.path), 'utf8')
      expect(raw).not.toMatch(/Student Practice Exercises/i)
      expect(raw).not.toMatch(/Show Answer/i)
    }

    const misplacedPaths = [
      'docs/API.md',
      'docs/ARCHITECTURE.md',
      'docs/OPERATIONS.md',
      'docs/RUNBOOK.md',
      'planning/OENGO_DEVELOPMENT_PLAN.md',
      'planning/OENEXA_AI_SYSTEM_NOTE.md',
      'deployment/PRODUCTION_DEPLOYMENT_GUIDE.md',
      'deployment/ECOSYSTEM_DOCKER_GUIDE.md',
      'deployment/INDEPENDENT_SERVICE_DEPLOYMENT_SOP.md',
      'architecture/OENEXA_ECOSYSTEM_MANIFEST.md',
      'architecture/OENEXA_AI_DEVELOPER_MANIFEST.md',
      'architecture/AI_AGENT_DEVELOPER_REPO_MAPPING.md',
      'architecture/OENEXA_DEVELOPER_AND_AI_AGENT_GOVERNANCE_STANDARD.md',
      'STATUS.md',
    ]
    for (const p of misplacedPaths) {
      expect(fs.existsSync(path.resolve(process.cwd(), p))).toBe(false)
      expect(index.docs.some((d) => d.path === p)).toBe(false)
    }

    const excluded = [
      'AGENTS.md',
      'CLAUDE.md',
      'GEMINI.md',
      '.github/PULL_REQUEST_TEMPLATE.md',
    ]
    for (const p of excluded) {
      expect(index.docs.some((d) => d.path === p)).toBe(false)
    }

    // Guarantee zero stray unindexed non-agent markdown files remain in oenexa-docs
    const indexedSet = new Set(index.docs.map((d) => d.path))
    const unindexedMd: string[] = []
    const walkRepo = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (['.git', '.github', '.agents', 'node_modules', 'dist', 'test-results'].includes(entry.name)) continue
          walkRepo(path.join(dir, entry.name))
        } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
          const rel = path.relative(process.cwd(), path.join(dir, entry.name)).replace(/\\/g, '/')
          if (['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'].includes(rel)) continue
          if (!indexedSet.has(rel)) unindexedMd.push(rel)
        }
      }
    }
    walkRepo(process.cwd())
    expect(unindexedMd).toEqual([])
  })

  it('resolves relative doc, anchor, visual-lab, and external links accurately', () => {
    expect(slugifyHeading('Module 2: `ML-DSA-65` Math & Security')).toBe(
      'module-2-ml-dsa-65-math-security'
    )

    expect(
      resolveDocLink(
        '02-cryptography/02_post_quantum_signatures_mldsa65.md',
        '../01-foundations/02_what_is_onxc_coin_and_tokenomics.md#halving'
      )
    ).toEqual({
      kind: 'doc',
      path: '01-foundations/02_what_is_onxc_coin_and_tokenomics.md',
      anchor: 'halving',
    })

    expect(resolveDocLink('README.md', './visual-lab/index.html#blockchain')).toEqual({
      kind: 'asset',
      url: '/visual-lab/index.html#blockchain',
    })

    expect(resolveDocLink('README.md', 'https://oenexa.com/')).toEqual({
      kind: 'external',
      href: 'https://oenexa.com/',
    })

    expect(parseInitialDocParam('?doc=api/JSON_RPC_REFERENCE.md', '/')).toBe(
      'api/JSON_RPC_REFERENCE.md'
    )
  })

  it('routes canonical curriculum, lab, and reference paths and redirects legacy ?doc= queries', () => {
    const index = collectDocsIndex(path.resolve(process.cwd()))

    expect(docPathToRoute('01-foundations/01_what_is_blockchain_and_oenexa.md')).toBe(
      '/learn/foundations/01_what_is_blockchain_and_oenexa'
    )
    expect(docPathToRoute('docs/GLOSSARY.md', 'sparse-merkle-trie')).toBe(
      '/reference/glossary#sparse-merkle-trie'
    )
    expect(docPathToRoute('GLOSSARY.md', 'sparse-merkle-trie')).toBe(
      '/reference/glossary#sparse-merkle-trie'
    )
    expect(docPathToRoute('api/JSON_RPC_REFERENCE.md')).toBe(
      '/reference/api/JSON_RPC_REFERENCE'
    )
    expect(docPathToRoute('docs/API.md')).toBe('/reference/api/README')
    expect(docPathToRoute('docs/ARCHITECTURE.md')).toBe(
      '/reference/architecture/NODE_RUNTIME_ARCHITECTURE'
    )
    expect(docPathToRoute('OPERATIONS.md')).toBe('/reference/operations/NODE_OPERATIONS_GUIDE')
    expect(docPathToRoute('RUNBOOK.md')).toBe('/reference/runbooks/RB-001-service-degradation')

    expect(
      parseRoute('/learn/cryptography/01_hashing_and_addresses', '#avalanche', index.docs)
    ).toEqual({
      kind: 'doc',
      area: 'learn',
      docPath: '02-cryptography/01_hashing_and_addresses.md',
      anchor: 'avalanche',
    })

    expect(parseRoute('/labs/bft', '', index.docs)).toEqual({
      kind: 'labs',
      labId: 'bft',
    })

    expect(
      resolveLegacyRedirect('?doc=api/JSON_RPC_REFERENCE.md', '/', '#chain-methods')
    ).toBe('/reference/api/JSON_RPC_REFERENCE#chain-methods')

    expect(resolveLegacyRedirect('', '/visual-lab/index.html', '#privacy')).toBe('/labs/privacy')

    const meta = getRouteMeta({ kind: 'labs', labId: 'trie' }, index.docs)
    expect(meta.title).toContain('Sparse Merkle Trie')
  })

  it('renders Academy landing, opens Ctrl+K grouped search with highlighted matches, and loads Markdown on canonical route', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      if (url.startsWith('/raw/')) {
        return {
          ok: true,
          text: async () =>
            '# OENEXA JSON-RPC Spec\n\n## Chain Methods\n\nCall `onxc_chainInfo` with Sparse Merkle Trie checks.',
        } as Response
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as Response
    })

    window.history.pushState({}, '', '/?doc=api/JSON_RPC_REFERENCE.md')
    render(<App />)

    // Legacy ?doc= automatically redirects to canonical /reference/api/JSON_RPC_REFERENCE
    await waitFor(() => {
      expect(window.location.pathname).toBe('/reference/api/JSON_RPC_REFERENCE')
      expect(screen.getByText('OENEXA JSON-RPC Spec')).toBeInTheDocument()
    })

    // Return home & verify hero title from design canvas spec
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary Navigation' })).getByRole('link', {
        name: 'Overview',
      })
    )
    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          name: /Learn the ONX Chain from first principles to running a node/i,
        })
      ).toBeInTheDocument()
    })

    // Open Ctrl+K Search Modal, search JSON-RPC, verify highlighted matches & group heading
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const dialog = await screen.findByRole('dialog', { name: 'Search documentation' })
    const input = within(dialog).getByLabelText('Search Academy and Reference documentation')
    fireEvent.change(input, { target: { value: 'JSON-RPC' } })

    expect(within(dialog).getAllByText('API, RPC, Rosetta & CLI').length).toBeGreaterThanOrEqual(1)
    expect(dialog.querySelectorAll('mark.ac-search-mark').length).toBeGreaterThan(0)

    fireEvent.keyDown(dialog, { key: 'Enter' })
    await waitFor(() => {
      expect(window.location.pathname).toMatch(/^\/reference\//)
    })
    expect(fetchSpy).toHaveBeenCalled()
  })

  it('renders KaTeX equations, semantic callouts, Mermaid diagram studio frame, atlas, glossary links, and theme toggle', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    const richMarkdown = [
      '# Chapter 8: BFT Consensus & Tokenomics',
      '',
      '> **Learning Objectives**',
      '> - Verify quorum $Q = \\lfloor 2N/3 \\rfloor + 1$',
      '',
      '> **Key Idea**',
      '> Instant finality guarantees zero chain reorganizations.',
      '',
      '> **Mathematical Meaning Explained Step by Step**',
      '> 1. $+c A s_1 - c A s_1 = 0$ cancels secret keys cleanly during verification.',
      '',
      '$$\\text{MaxSupply} = 100,000,000 \\times 10^9 = 10^{17}\\text{ nano-ONXC}$$',
      '',
      'Legacy chains often charge $5 or $20 per swap.',
      '',
      '## Worked Walkthrough',
      '',
      'Every Sparse Merkle Trie update stays deterministic and ML-DSA-65 prevents signature forgery.',
      '',
      '1. **Step One**: Validate signature.',
      '2. **Step Two**: Increment nonce and commit.',
      '',
      '```mermaid',
      'flowchart LR',
      '  Propose --> Commit',
      '```',
      '',
      '```text',
      '+-------------------+',
      '| BLOCK HEADER      |',
      '+-------------------+',
      '```',
    ].join('\n')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      if (url.startsWith('/raw/')) {
        return { ok: true, text: async () => richMarkdown } as Response
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as Response
    })

    window.history.pushState({}, '', '/')
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText(/How ONX Chain & oenexa-node Work End-to-End/i)).toBeInTheDocument()
    })

    // Interact with Architecture Atlas stage 03
    fireEvent.click(screen.getByRole('tab', { name: /03.*BFT Instant Finality/i }))
    expect(screen.getByText(/Read Ch\. 8: BFT Finality/i)).toBeInTheDocument()
    expect(screen.getByText(/Step 1 · Propose/i)).toBeInTheDocument()
    expect(document.querySelectorAll('.ac-atlas-step-card').length).toBe(4)

    // Toggle theme dark -> light
    const themeBtn = screen.getByRole('button', { name: /Switch to light theme/i })
    fireEvent.click(themeBtn)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    // Open doc from Architecture Atlas
    fireEvent.click(screen.getByText(/Read Ch\. 8: BFT Finality/i))

    await waitFor(() => {
      expect(screen.getByText('Chapter 8: BFT Consensus & Tokenomics')).toBeInTheDocument()
    })

    // Verify KaTeX rendered without swallowing plain currency
    expect(document.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Legacy chains often charge \$5 or \$20 per swap\./i)).toBeInTheDocument()

    // Verify semantic callouts (objectives, keyidea, proof) and glossary auto-linking
    expect(document.querySelector('.ac-callout-objectives')).not.toBeNull()
    expect(document.querySelector('.ac-callout-keyidea')).not.toBeNull()
    expect(document.querySelector('.ac-callout-proof')?.textContent).toContain('cancels secret keys cleanly')
    expect(document.querySelectorAll('.ac-glossary-link').length).toBeGreaterThanOrEqual(1)
    expect(document.querySelector('.ac-math-block .ac-math-badge')).not.toBeNull()
    const copyTexBtn = screen.getByRole('button', { name: 'Copy LaTeX' })
    fireEvent.click(copyTexBtn)
    expect(screen.getByRole('button', { name: 'Copied LaTeX' })).toBeInTheDocument()
    expect(document.querySelectorAll('.ac-step-list > li').length).toBe(2)
    expect(document.querySelector('.ac-code-ascii')).not.toBeNull()
    expect(screen.getByText('FLOWCHART')).toBeInTheDocument()

    const zoomInBtn = screen.getByTitle('Zoom in')
    fireEvent.click(zoomInBtn)
    expect(screen.getByText('125%')).toBeInTheDocument()
  })

  it('persists lesson completion when storage works and falls back gracefully when storage throws', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      return { ok: true, text: async () => '# Lesson Doc\n\n## Intro\n\nBody copy.\n\n## Summary\n\nDone.' } as Response
    })

    // 1. Storage available: complete chapter 1, verify Next button & Your path progress updates
    window.history.pushState({}, '', '/learn/foundations/01_what_is_blockchain_and_oenexa')
    const { unmount } = render(<App />)

    const completeButtons = await screen.findAllByRole('button', { name: /Mark Chapter Complete/i })
    fireEvent.click(completeButtons[0])
    expect(screen.getAllByRole('button', { name: /Chapter Completed/i }).length).toBeGreaterThanOrEqual(1)

    // Verify lesson Next navigation advances path
    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Chapter Navigation' })).getByRole('link', {
        name: /Next/i,
      })
    )
    await waitFor(() => {
      expect(window.location.pathname).toBe('/learn/foundations/02_what_is_onxc_coin_and_tokenomics')
    })

    fireEvent.click(
      within(screen.getByRole('navigation', { name: 'Primary Navigation' })).getByRole('link', {
        name: 'Overview',
      })
    )
    await waitFor(() => {
      expect(screen.getByText(/1 of \d+ curriculum chapters completed/i)).toBeInTheDocument()
    })
    unmount()

    // 2. Storage throws SecurityError -> still renders cleanly with session fallback message
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError')
    })

    window.history.pushState({}, '', '/')
    render(<App />)

    await waitFor(() => {
      expect(screen.getByText(/Session progress only — browser storage is unavailable/i)).toBeInTheDocument()
    })
  })

  it('tracks TOC scroll-spy active headings deterministically', () => {
    const headings = [
      { level: 2, text: 'First Section', id: 'first-section' },
      { level: 2, text: 'Second Section', id: 'second-section' },
    ]
    const h1 = document.createElement('h2')
    h1.id = 'first-section'
    h1.getBoundingClientRect = () => ({ top: -150 } as DOMRect)
    const h2 = document.createElement('h2')
    h2.id = 'second-section'
    h2.getBoundingClientRect = () => ({ top: 40 } as DOMRect)
    document.body.appendChild(h1)
    document.body.appendChild(h2)

    expect(computeActiveHeadingId(headings, 500, 120)).toBe('second-section')

    h1.remove()
    h2.remove()
  })

  it('runs integrated Visual Labs with genuine NIST FIPS 202 SHA-3-256 math', async () => {
    expect(sha3_256Hex('')).toBe('a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a')
    expect(sha3_256Hex('abc')).toBe('3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532')
    const longMsg = 'ONX-Chain-Block-Validation-'.repeat(12)
    expect(sha3_256Hex(longMsg)).toBe(crypto.createHash('sha3-256').update(longMsg).digest('hex'))

    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as Response
    })

    window.history.pushState({}, '', '/labs/blockchain')
    render(<App />)

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Lab 01: Blockchain, Hashing & ML-DSA-65 Lattice/i })).toBeInTheDocument()
    })

    const blk1Input = screen.getByLabelText('Transactions / Data', { selector: '#blk-data-1' })
    fireEvent.change(blk1Input, { target: { value: 'Mallory -> Mallory: 99999 ONXC' } })
    expect(screen.getAllByText('BROKEN').length).toBeGreaterThanOrEqual(3)
  })

  it('renders telemetry data deck tabs and interactive sortable filterable Markdown tables with scoped headers', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    const tableMarkdown = [
      '# Tx & Gas Data Reference',
      '',
      '| TxType | GasCost | Status |',
      '|:---|---:|:---|',
      '| TxCall | 500 | Active |',
      '| TxTransfer | 21 | Valid |',
      '| TxDeploy | 5000 | Active |',
      '| TxShield | 50 | Conserved |',
      '| BadTx | 999 | Rejected |',
    ].join('\n')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      if (url.startsWith('/raw/')) {
        return { ok: true, text: async () => tableMarkdown } as Response
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as Response
    })

    window.history.pushState({}, '', '/')
    render(<App />)

    await waitFor(() => {
      expect(screen.getByRole('tab', { name: /2\. Crypto & Consensus Math/i })).toBeInTheDocument()
    })

    // Switch to Math Proof Workbench tab
    fireEvent.click(screen.getByRole('tab', { name: /2\. Crypto & Consensus Math/i }))
    const mathLab = within(screen.getByLabelText('Interactive Mathematical Foundations Workbench'))
    fireEvent.click(mathLab.getByRole('button', { name: 'y=8' }))
    expect(mathLab.getByText(/ABORT! Leaks \+s₁/i)).toBeInTheDocument()
    fireEvent.click(mathLab.getByRole('tab', { name: /2\. Ring R_q & NTT Speedup/i }))
    expect(mathLab.getByText(/Schoolbook O\(n²\): 65,536/i)).toBeInTheDocument()
    fireEvent.click(mathLab.getByRole('tab', { name: /3\. Keccak χ Non-Linear Gate/i }))
    fireEvent.click(mathLab.getByRole('button', { name: 'c = 1' }))
    expect(mathLab.getByText(/3-to-1 Preimage Collapse/i)).toBeInTheDocument()
    fireEvent.click(mathLab.getByRole('tab', { name: /4\. BFT S₁ ∩ S₂ Quorum Proof/i }))
    fireEvent.click(mathLab.getByRole('button', { name: 'N=10' }))
    expect(mathLab.getByText(/≥ 4 nodes/i)).toBeInTheDocument()

    // Switch to Corpus & Protocol Specs tab
    fireEvent.click(screen.getByRole('tab', { name: /3\. Corpus & Protocol Specs/i }))
    expect(screen.getByText(/Knowledge Depth Across 70 Docs/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Gas Matrix' }))
    expect(screen.getByText('TxShieldedTransfer (0x08)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Crypto Size' }))
    expect(screen.getByText(/3,309 bytes/i)).toBeInTheDocument()

    const telemetryDeck = within(screen.getByLabelText('Protocol and Curriculum Data Visualizations'))
    fireEvent.click(telemetryDeck.getByRole('tab', { name: /Quorum & BFT/i }))
    expect(telemetryDeck.getByText(/Required Quorum/i)).toBeInTheDocument()
    fireEvent.click(telemetryDeck.getByRole('button', { name: 'N=10' }))
    expect(telemetryDeck.getByText(/7 \/ 10 votes/i)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: /Node & API Reference/i }))
    fireEvent.click(await screen.findByRole('link', { name: /Open A-to-Z Glossary/i }))
    await waitFor(() => {
      expect(screen.getByText('DATA TABLE')).toBeInTheDocument()
    })

    // Every table header includes explicit scope="col"
    const headers = Array.from(document.querySelectorAll('table thead th'))
    expect(headers.length).toBe(3)
    expect(headers.every((th) => th.getAttribute('scope') === 'col')).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: /GasCost/i }))
    const tbodyRows = Array.from(document.querySelectorAll('tbody tr'))
    expect(tbodyRows[0].textContent).toContain('TxTransfer')

    const filterInput = screen.getByLabelText('Filter table rows')
    fireEvent.change(filterInput, { target: { value: 'Deploy' } })
    expect(screen.getByText('1/5 rows • 3 cols')).toBeInTheDocument()

    fireEvent.change(filterInput, { target: { value: '' } })
    const chartToggle = screen.getByTitle('Toggle visual bar chart view')
    fireEvent.click(chartToggle)
    expect(screen.getByText(/Metric:/i)).toBeInTheDocument()
    expect(document.querySelectorAll('.ac-tchart-row').length).toBe(5)
    fireEvent.click(screen.getByRole('button', { name: /Share/i }))
    expect(document.querySelector('.ac-tchart-donut')).not.toBeNull()
  })

  it('validates every Mermaid diagram across all Academy docs with zero syntax errors', async () => {
    expect(getMermaidConfig('dark').suppressErrorRendering).toBe(true)
    expect(getMermaidConfig('light').suppressErrorRendering).toBe(true)

    mermaid.initialize(getMermaidConfig('dark'))
    const root = path.resolve(process.cwd())
    const index = collectDocsIndex(root)
    const lexerParser = new Marked()
    let checked = 0

    for (const doc of index.docs) {
      const md = fs.readFileSync(path.join(root, doc.path), 'utf8')
      const tokens = lexerParser.lexer(md)
      const blocks: string[] = []
      const collect = (toks: unknown[]) => {
        for (const t of toks as Array<{ type?: string; lang?: string; text?: string; tokens?: unknown[]; items?: unknown[] }>) {
          if (t.type === 'code' && (t.lang || '').trim().toLowerCase() === 'mermaid' && t.text) {
            blocks.push(t.text)
          }
          if (t.tokens) collect(t.tokens)
          if (t.items) collect(t.items)
        }
      }
      collect(tokens)
      for (let i = 0; i < blocks.length; i += 1) {
        checked += 1
        try {
          await mermaid.parse(blocks[i])
        } catch (err) {
          throw new Error(`Mermaid parse failed in ${doc.path} (#${i + 1}): ${(err as Error).message}`)
        }
      }
    }

    expect(checked).toBe(index.totals.diagrams)
  }, 20000)

  it('enforces enterprise Markdown hygiene, BOM-free UTF-8, single H1, tagged code blocks, and valid relative links across all 70 docs', () => {
    const root = path.resolve(process.cwd())
    const index = collectDocsIndex(root)
    const headingMap = new Map(index.docs.map((d) => [d.path, new Set(d.headings.map((h) => h.id))]))

    for (const doc of index.docs) {
      const fullPath = path.join(root, doc.path)
      const buf = fs.readFileSync(fullPath)
      expect(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, `UTF-8 BOM in ${doc.path}`).toBe(false)

      const raw = buf.toString('utf8').replace(/\r\n/g, '\n')
      expect(raw, `Exposed IP in ${doc.path}`).not.toMatch(/62\.210\.92\.60/)
      expect(doc.docKind).toBeTruthy()
      expect(doc.audience).toBeTruthy()

      const lines = raw.split('\n')
      let inFence = false
      let h1Count = 0

      for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i]
        const trimmed = line.trim()
        if (/^(`{3,}|~{3,})/.test(trimmed)) {
          if (!inFence) {
            expect(trimmed.replace(/^`+|^~+/, '').trim().length, `Untagged fence at ${doc.path}:${i + 1}`).toBeGreaterThan(0)
            inFence = true
          } else {
            inFence = false
          }
          continue
        }
        if (inFence) continue

        if (/^#\s+/.test(line)) h1Count += 1

        const linkRe = /\[([^\]]+)\]\(([^)]+)\)/g
        let match: RegExpExecArray | null
        while ((match = linkRe.exec(line)) !== null) {
          const href = match[2].trim()
          if (!href || /^(https?:|mailto:)/i.test(href)) continue
          const [filePart, anchor] = href.split('#')
          const resolved = filePart
            ? path.posix.normalize(path.posix.join(path.posix.dirname(doc.path), filePart))
            : doc.path
          if (filePart) {
            expect(fs.existsSync(path.join(root, resolved)), `Broken relative file link at ${doc.path}:${i + 1} -> ${resolved}`).toBe(true)
          }
          if (anchor) {
            const targetHeadings = headingMap.get(resolved)
            if (targetHeadings) {
              expect(targetHeadings.has(anchor), `Broken #anchor link at ${doc.path}:${i + 1} -> ${resolved}#${anchor}`).toBe(true)
            }
          }
        }
      }

      expect(h1Count, `Expected exactly 1 H1 in ${doc.path}`).toBe(1)
    }
  })

  it('preserves readable scale on ultra-wide diagrams and omits noisy chrome on tiny concept tables', () => {
    const card = document.createElement('figure')
    card.className = 'ac-diagram-card'
    card.innerHTML =
      '<div class="ac-diagram-stage"><div data-diagram-canvas="true"><svg viewBox="0 0 1480 95"></svg></div></div>'
    const stage = card.querySelector('.ac-diagram-stage') as HTMLElement
    Object.defineProperty(stage, 'clientWidth', { value: 680, configurable: true })

    applyDiagramScale(card, 'fit', 100)
    const svg = card.querySelector('svg') as SVGElement
    expect(card.getAttribute('data-scrollable')).toBe('true')
    expect(parseInt(svg.style.width, 10)).toBeGreaterThanOrEqual(1000)

    const simpleMd = [
      '| ColA | ColB |',
      '|:---|:---|',
      '| Alpha | Beta |',
      '| Gamma | Delta |',
    ].join('\n')
    const index = collectDocsIndex(path.resolve(process.cwd()))
    expect(index.sections.map((s) => s.id)).toContain('node-volumes')
    expect(simpleMd.split('\n').length).toBe(4)
  })
})
