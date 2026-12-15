import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { Marked } from 'marked'
import mermaid from 'mermaid'
import { collectDocsIndex } from '../../scripts/docsBuilder.mjs'
import { resolveDocLink, slugifyHeading } from '../utils/docPaths'
import { getMermaidConfig } from '../utils/markdownVisuals'
import { App, parseInitialDocParam } from '../App'

describe('OENEXA Academy Portal Suite', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('collects strictly node, cryptocurrency, and blockchain docs and excludes unrelated files', () => {
    const index = collectDocsIndex(path.resolve(process.cwd()))
    expect(index.totalDocs).toBe(70)
    expect(index.totals.diagrams).toBeGreaterThan(20)
    expect(index.totals.tables).toBeGreaterThan(20)
    expect(index.docs.some((d) => d.path === 'README.md')).toBe(true)
    expect(index.docs.some((d) => d.path === '02-cryptography/00_mathematical_foundations_deep_dive.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'GLOSSARY.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'node/README.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'api/JSON_RPC_REFERENCE.md')).toBe(true)

    for (const d of index.docs) {
      const raw = fs.readFileSync(path.resolve(process.cwd(), d.path), 'utf8')
      expect(raw).not.toMatch(/Student Practice Exercises/i)
      expect(raw).not.toMatch(/Show Answer/i)
    }

    const excluded = [
      'planning/OENGO_DEVELOPMENT_PLAN.md',
      'planning/OENEXA_AI_SYSTEM_NOTE.md',
      'deployment/PRODUCTION_DEPLOYMENT_GUIDE.md',
      'deployment/ECOSYSTEM_DOCKER_GUIDE.md',
      'architecture/OENEXA_ECOSYSTEM_MANIFEST.md',
      'architecture/OENEXA_AI_DEVELOPER_MANIFEST.md',
      'EVENTS.md',
      'AGENTS.md',
      'ROADMAP.md',
    ]
    for (const p of excluded) {
      expect(index.docs.some((d) => d.path === p)).toBe(false)
    }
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

  it('renders Academy landing, searches docs, and loads Markdown content', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      if (url.startsWith('/raw/')) {
        return {
          ok: true,
          text: async () => '# OENEXA JSON-RPC Spec\n\n## Chain Methods\n\nCall `onxc_chainInfo`.',
        } as Response
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as Response
    })

    render(<App />)

    await waitFor(() => {
      expect(
        screen.getByText(/Master Post-Quantum Layer-1 Blockchain & Node Engineering/i)
      ).toBeInTheDocument()
    })

    const searchInput = screen.getByLabelText('Search documentation')
    fireEvent.change(searchInput, { target: { value: 'JSON-RPC' } })
    const match = await screen.findByText(/api\/JSON_RPC_REFERENCE\.md/i)
    fireEvent.click(match)

    await waitFor(() => {
      expect(screen.getByText('OENEXA JSON-RPC Spec')).toBeInTheDocument()
    })
    expect(fetchSpy).toHaveBeenCalled()
  })

  it('renders KaTeX equations, semantic callouts, Mermaid diagram studio frame, atlas, and theme controls', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    const richMarkdown = [
      '# Chapter 8: BFT Consensus & Tokenomics',
      '',
      '> **Learning Objectives**',
      '> - Verify quorum $Q = \\lfloor 2N/3 \\rfloor + 1$',
      '',
      '> **Mathematical Meaning Explained Step by Step**',
      '> 1. $+c A s_1 - c A s_1 = 0$ cancels secret keys cleanly during verification.',
      '',
      '$$\\text{MaxSupply} = 100,000,000 \\times 10^9 = 10^{17}\\text{ nano-ONXC}$$',
      '',
      'Legacy chains often charge $5 or $20 per swap.',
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

    // Interact with Architecture Atlas stage 03 & inspect its 4-step breakdown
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

    // Verify semantic callouts (objectives + proof), numbered equation copy plate, stepper, ASCII box, Mermaid studio
    expect(document.querySelector('.ac-callout-objectives')).not.toBeNull()
    expect(document.querySelector('.ac-callout-proof')?.textContent).toContain('cancels secret keys cleanly')
    expect(document.querySelector('.ac-math-block .ac-math-badge')).not.toBeNull()
    const copyTexBtn = screen.getByRole('button', { name: 'Copy LaTeX' })
    fireEvent.click(copyTexBtn)
    expect(screen.getByRole('button', { name: 'Copied LaTeX ✓' })).toBeInTheDocument()
    expect(document.querySelectorAll('.ac-step-list > li').length).toBe(2)
    expect(document.querySelector('.ac-code-ascii')).not.toBeNull()
    expect(screen.getByText('FLOWCHART')).toBeInTheDocument()

    const zoomInBtn = screen.getByTitle('Zoom in')
    fireEvent.click(zoomInBtn)
    expect(screen.getByText('125%')).toBeInTheDocument()
  })

  it('renders telemetry data deck tabs and interactive sortable filterable Markdown tables', async () => {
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
      expect(screen.getByText(/Knowledge Depth Across 70 Docs/i)).toBeInTheDocument()
    })

    // Interact with MathDeepDiveLab tabs (ML-DSA rejection abort, NTT, Keccak chi, BFT overlap)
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

    // Switch Telemetry Deck tabs (Gas Matrix & Crypto Size)
    fireEvent.click(screen.getByRole('tab', { name: 'Gas Matrix' }))
    expect(screen.getByText('TxShieldedTransfer (0x08)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Crypto Size' }))
    expect(screen.getByText(/3,309 bytes/i)).toBeInTheDocument()

    const telemetryDeck = within(screen.getByLabelText('Protocol and Curriculum Data Visualizations'))
    fireEvent.click(telemetryDeck.getByRole('tab', { name: /Quorum & BFT/i }))
    expect(telemetryDeck.getByText(/Required Quorum/i)).toBeInTheDocument()
    fireEvent.click(telemetryDeck.getByRole('button', { name: 'N=10' }))
    expect(telemetryDeck.getByText(/7 \/ 10 votes/i)).toBeInTheDocument()

    // Open doc with sortable/filterable table
    fireEvent.click(screen.getByText(/Open Glossary/i))
    await waitFor(() => {
      expect(screen.getByText('DATA TABLE')).toBeInTheDocument()
    })

    // Sort by GasCost ascending -> first data row becomes TxTransfer (21)
    fireEvent.click(screen.getByRole('button', { name: /GasCost/i }))
    const tbodyRows = Array.from(document.querySelectorAll('tbody tr'))
    expect(tbodyRows[0].textContent).toContain('TxTransfer')

    // Filter rows to "Deploy" -> 1/5 rows visible
    const filterInput = screen.getByLabelText('Filter table rows')
    fireEvent.change(filterInput, { target: { value: 'Deploy' } })
    expect(screen.getByText('1/5 rows • 3 cols')).toBeInTheDocument()

    // Clear filter and switch table into Chart View & Share Donut breakdown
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
})
