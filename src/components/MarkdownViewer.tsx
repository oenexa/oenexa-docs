import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Marked } from 'marked'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js/lib/core'
import bash from 'highlight.js/lib/languages/bash'
import css from 'highlight.js/lib/languages/css'
import diff from 'highlight.js/lib/languages/diff'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import go from 'highlight.js/lib/languages/go'
import ini from 'highlight.js/lib/languages/ini'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import markdownLang from 'highlight.js/lib/languages/markdown'
import plaintext from 'highlight.js/lib/languages/plaintext'
import powershell from 'highlight.js/lib/languages/powershell'
import python from 'highlight.js/lib/languages/python'
import rust from 'highlight.js/lib/languages/rust'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import yaml from 'highlight.js/lib/languages/yaml'
import 'highlight.js/styles/github-dark.css'
import 'katex/dist/katex.min.css'
import { resolveDocLink, slugifyHeading, type DocMeta } from '../utils/docPaths'
import {
  applyNumericCellBars,
  buildTableChartPanelHtml,
  classifyCalloutHtml,
  classifyMermaidDiagram,
  computeDocVisualStats,
  createKatexExtensions,
  decodeBase64Utf8,
  detectChartableColumns,
  encodeBase64Utf8,
  exportTableToCsv,
  formatTableCellVisual,
  getMermaidConfig,
  isAsciiDiagramBlock,
  sortTableElement,
} from '../utils/markdownVisuals'

const LANGUAGE_MAP: Array<[string, typeof go]> = [
  ['bash', bash],
  ['sh', bash],
  ['shell', bash],
  ['css', css],
  ['diff', diff],
  ['dockerfile', dockerfile],
  ['go', go],
  ['golang', go],
  ['ini', ini],
  ['toml', ini],
  ['javascript', javascript],
  ['js', javascript],
  ['json', json],
  ['markdown', markdownLang],
  ['md', markdownLang],
  ['plaintext', plaintext],
  ['text', plaintext],
  ['powershell', powershell],
  ['pwsh', powershell],
  ['python', python],
  ['py', python],
  ['rust', rust],
  ['sql', sql],
  ['typescript', typescript],
  ['ts', typescript],
  ['xml', xml],
  ['html', xml],
  ['yaml', yaml],
  ['yml', yaml],
]

for (const [name, grammar] of LANGUAGE_MAP) {
  hljs.registerLanguage(name, grammar)
}

export interface MarkdownViewerProps {
  doc: DocMeta
  markdown: string
  loading: boolean
  error: string | null
  prevDoc: DocMeta | null
  nextDoc: DocMeta | null
  theme: 'dark' | 'light'
  onSelectDoc: (docPath: string, anchor?: string) => void
  onSelectAnchor: (id: string) => void
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function parseSvgViewBox(svg: SVGElement): { w: number; h: number } | null {
  const vb = svg.getAttribute('viewBox')
  if (!vb) return null
  const parts = vb.trim().split(/[\s,]+/).map(Number)
  if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
    return { w: parts[2], h: parts[3] }
  }
  return null
}

function applyDiagramScale(card: HTMLElement, mode: 'fit' | 'zoom', zoomPct = 100) {
  const clamped = Math.max(60, Math.min(220, zoomPct))
  card.setAttribute('data-zoom', String(clamped))
  card.setAttribute('data-fit-mode', mode)
  const zoomLabel = card.querySelector<HTMLElement>('[data-zoom-label="true"]')
  if (zoomLabel) {
    zoomLabel.textContent = mode === 'fit' ? 'Fit' : `${clamped}%`
  }
  const fitBtn = card.querySelector<HTMLButtonElement>('button[data-diagram-action="fit"]')
  if (fitBtn) {
    fitBtn.classList.toggle('active', mode === 'fit')
  }

  const svg = card.querySelector<SVGElement>('[data-diagram-canvas="true"] svg')
  if (!svg) return
  const dims = parseSvgViewBox(svg)

  if (mode === 'fit') {
    svg.style.width = '100%'
    svg.style.height = 'auto'
    svg.style.maxHeight = '440px'
    if (dims) {
      svg.style.maxWidth = dims.w < 460 ? `${Math.max(360, Math.round(dims.w))}px` : '100%'
    } else {
      svg.style.maxWidth = '100%'
    }
    return
  }

  svg.style.maxHeight = 'none'
  svg.style.height = 'auto'
  if (clamped === 100 && dims) {
    svg.style.width = `${Math.round(dims.w)}px`
    svg.style.maxWidth = 'none'
  } else {
    const baseW = dims ? Math.round((dims.w * clamped) / 100) : null
    svg.style.maxWidth = 'none'
    svg.style.width = baseW ? `${baseW}px` : `${clamped}%`
  }
}

let mermaidRenderSeq = 0

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  doc,
  markdown,
  loading,
  error,
  prevDoc,
  nextDoc,
  theme,
  onSelectDoc,
  onSelectAnchor,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [expandedDiagram, setExpandedDiagram] = useState<{
    title: string
    svgHtml: string
  } | null>(null)
  const [modalZoom, setModalZoom] = useState<number>(100)

  const sanitizedHtml = useMemo(() => {
    if (!markdown) return ''
    const cleanMarkdown = markdown.replace(/^\uFEFF/, '')
    const seenIds = new Map<string, number>()

    const renderer = new Marked({
      gfm: true,
      breaks: false,
      extensions: createKatexExtensions(),
      renderer: {
        heading({ tokens, depth }) {
          const renderedText = this.parser.parseInline(tokens)
          const base = slugifyHeading(renderedText)
          const count = seenIds.get(base) ?? 0
          seenIds.set(base, count + 1)
          const id = count === 0 ? base : `${base}-${count}`
          const anchor =
            depth >= 2
              ? `<a class="ac-heading-anchor" href="#${escapeHtml(id)}" aria-label="Jump to section">#</a>`
              : ''
          return `<h${depth} id="${escapeHtml(id)}">${renderedText}${anchor}</h${depth}>\n`
        },
        blockquote({ tokens }) {
          const body = this.parser.parse(tokens)
          const spec = classifyCalloutHtml(body)
          if (spec) {
            return (
              `<div class="ac-callout ac-callout-${spec.kind}">` +
              `<div class="ac-callout-head"><span class="ac-callout-icon" aria-hidden="true">${spec.icon}</span>` +
              `<span class="ac-callout-label">${escapeHtml(spec.label)}</span></div>` +
              `<div class="ac-callout-body">${spec.bodyHtml}</div>` +
              `</div>\n`
            )
          }
          return `<blockquote class="ac-quote">${body}</blockquote>\n`
        },
        code({ text, lang }) {
          const cleanLang = (lang || '').trim().toLowerCase()
          if (cleanLang === 'mermaid') {
            const payload = encodeBase64Utf8(text)
            const info = classifyMermaidDiagram(text)
            const escaped = escapeHtml(text)
            return (
              `<figure class="ac-diagram-card" data-mermaid="${escapeHtml(payload)}" data-diagram-kind="${escapeHtml(info.kindLabel)}" data-zoom="100">` +
              `<figcaption class="ac-diagram-bar">` +
              `<div class="ac-diagram-title-wrap">` +
              `<span class="ac-diagram-dot" aria-hidden="true"></span>` +
              `<span class="ac-diagram-badge">${escapeHtml(info.kindLabel)}</span>` +
              `<span class="ac-diagram-subtitle">${escapeHtml(info.subtitle)}</span>` +
              `</div>` +
              `<div class="ac-diagram-tools">` +
              `<button type="button" class="ac-tool-btn active" data-diagram-action="fit" title="Auto-fit inside viewport">Fit</button>` +
              `<button type="button" class="ac-tool-btn" data-diagram-action="zoom-out" title="Zoom out">−</button>` +
              `<span class="ac-diagram-zoom" data-zoom-label="true">Fit</span>` +
              `<button type="button" class="ac-tool-btn" data-diagram-action="zoom-in" title="Zoom in">+</button>` +
              `<button type="button" class="ac-tool-btn" data-diagram-action="reset" title="Actual 1:1 size">1:1</button>` +
              `<button type="button" class="ac-tool-btn" data-diagram-action="source" title="Toggle Mermaid source">{ }</button>` +
              `<button type="button" class="ac-tool-btn" data-diagram-action="download" title="Download SVG">⬇ SVG</button>` +
              `<button type="button" class="ac-tool-btn ac-tool-primary" data-diagram-action="expand" title="Inspect fullscreen">⤢ Expand</button>` +
              `</div>` +
              `</figcaption>` +
              `<div class="ac-diagram-stage"><div class="ac-diagram-canvas" data-diagram-canvas="true"><pre class="ac-mermaid-fallback"><code>${escaped}</code></pre></div></div>` +
              `<pre class="ac-diagram-source" hidden><code>${escaped}</code></pre>` +
              `</figure>\n`
            )
          }

          const ascii = isAsciiDiagramBlock(cleanLang, text)
          const highlighted = ascii
            ? escapeHtml(text)
            : cleanLang && hljs.getLanguage(cleanLang)
              ? hljs.highlight(text, { language: cleanLang }).value
              : hljs.highlightAuto(text).value
          const label = ascii ? 'architecture blueprint' : cleanLang || 'text'
          const wrapClass = ascii ? 'ac-code-wrap ac-code-ascii' : 'ac-code-wrap'
          return (
            `<div class="${wrapClass}">` +
            `<div class="ac-code-head">` +
            `<div class="ac-code-meta"><span class="ac-code-dots" aria-hidden="true"><span></span><span></span><span></span></span>` +
            `<span class="ac-code-lang">${escapeHtml(label)}</span></div>` +
            `<button type="button" class="ac-copy-btn" data-copy="true">Copy</button>` +
            `</div>` +
            `<pre><code class="hljs language-${escapeHtml(cleanLang || 'text')}">${highlighted}</code></pre>` +
            `</div>\n`
          )
        },
        table(token) {
          const headCells = token.header
            .map(
              (cell, colIdx) =>
                `<th><button type="button" class="ac-th-sort" data-sort-col="${colIdx}" data-sort-dir="none"><span>${this.parser.parseInline(cell.tokens)}</span><span class="ac-sort-ind" aria-hidden="true">⇅</span></button></th>`
            )
            .join('')
          const bodyRows = token.rows
            .map(
              (row) =>
                `<tr>${row.map((cell) => `<td>${formatTableCellVisual(this.parser.parseInline(cell.tokens))}</td>`).join('')}</tr>`
            )
            .join('')
          const showFilter = token.rows.length >= 4
          const filterInput = showFilter
            ? `<input type="search" class="ac-table-filter" data-table-filter="true" placeholder="Filter ${token.rows.length} rows..." aria-label="Filter table rows" />`
            : ''
          return (
            `<div class="ac-table-card">` +
            `<div class="ac-table-bar">` +
            `<div class="ac-table-meta"><span class="ac-table-badge">DATA TABLE</span>` +
            `<span class="ac-table-count">${token.rows.length} rows • ${token.header.length} cols</span></div>` +
            `<div class="ac-table-actions">${filterInput}` +
            `<button type="button" class="ac-tool-btn ac-tool-primary" data-table-chart="true" title="Toggle visual bar chart view" hidden>📊 Chart</button>` +
            `<button type="button" class="ac-tool-btn" data-table-csv="true" title="Copy CSV to clipboard">Copy CSV</button>` +
            `<button type="button" class="ac-tool-btn" data-table-dl-csv="true" title="Download CSV file">⬇ CSV</button></div>` +
            `</div>` +
            `<div class="ac-table-chart-panel" data-table-chart-panel="true" hidden></div>` +
            `<div class="ac-table-wrap"><table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>` +
            `</div>\n`
          )
        },
        list(token) {
          if (!token.ordered || token.items.length < 2) {
            return false
          }
          const start = Number(token.start || 1)
          const body = token.items.map((item) => this.listitem(item)).join('')
          const startAttr = start !== 1 ? ` start="${start}" style="--step-start:${start - 1}"` : ''
          return `<ol class="ac-step-list"${startAttr}>\n${body}</ol>\n`
        },
      },
    })

    const rawHtml = renderer.parse(cleanMarkdown) as string
    return DOMPurify.sanitize(rawHtml, {
      ADD_TAGS: ['button', 'figure', 'figcaption', 'input'],
      ADD_ATTR: [
        'data-mermaid',
        'data-copy',
        'data-copy-tex',
        'data-diagram-action',
        'data-diagram-canvas',
        'data-zoom-label',
        'data-diagram-kind',
        'data-zoom',
        'data-fit-mode',
        'data-table-filter',
        'data-table-csv',
        'data-table-dl-csv',
        'data-table-chart',
        'data-table-chart-panel',
        'data-sort-col',
        'data-sort-dir',
        'placeholder',
        'start',
        'hidden',
        'target',
        'rel',
        'class',
        'id',
        'type',
        'aria-hidden',
        'aria-label',
        'title',
      ],
    })
  }, [markdown])

  const visualStats = useMemo(() => computeDocVisualStats(markdown), [markdown])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !sanitizedHtml || loading || error) return

    let cancelled = false
    const diagramCards = Array.from(el.querySelectorAll<HTMLElement>('.ac-diagram-card[data-mermaid]'))
    if (diagramCards.length === 0) return

    import('mermaid')
      .then(async (mod) => {
        if (cancelled) return
        const mermaid = mod.default
        mermaid.initialize(getMermaidConfig(theme))
        for (let i = 0; i < diagramCards.length; i += 1) {
          const card = diagramCards[i]
          const encoded = card.getAttribute('data-mermaid')
          const canvas = card.querySelector<HTMLElement>('[data-diagram-canvas="true"]')
          if (!encoded || !canvas) continue
          mermaidRenderSeq += 1
          const id = `ac-mmd-${mermaidRenderSeq}-${i}`
          try {
            const source = decodeBase64Utf8(encoded)
            await mermaid.parse(source)
            const { svg } = await mermaid.render(id, source)
            if (!cancelled) {
              canvas.innerHTML = svg
              const mode = card.getAttribute('data-fit-mode') === 'zoom' ? 'zoom' : 'fit'
              const currentZoom = Number(card.getAttribute('data-zoom') || '100')
              applyDiagramScale(card, mode, currentZoom)
            }
          } catch {
            document.getElementById(`d${id}`)?.remove()
            document.getElementById(id)?.remove()
            // Keep preformatted Mermaid source fallback cleanly on syntax edge cases
          }
        }
      })
      .catch(() => {
        // Keep raw fallback cleanly if mermaid bundle fails
      })

    return () => {
      cancelled = true
    }
  }, [sanitizedHtml, theme, loading, error])

  useEffect(() => {
    if (!expandedDiagram) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpandedDiagram(null)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [expandedDiagram])

  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement

    const copyBtn = target.closest('button[data-copy="true"]') as HTMLButtonElement | null
    if (copyBtn) {
      const wrap = copyBtn.closest('.ac-code-wrap')
      const codeEl = wrap?.querySelector('pre code')
      if (codeEl?.textContent && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(codeEl.textContent)
        copyBtn.textContent = 'Copied ✓'
        setTimeout(() => {
          copyBtn.textContent = 'Copy'
        }, 1600)
      }
      return
    }

    const copyTexBtn = target.closest('button[data-copy-tex]') as HTMLButtonElement | null
    if (copyTexBtn) {
      const encodedTex = copyTexBtn.getAttribute('data-copy-tex')
      if (encodedTex) {
        try {
          const rawTex = decodeBase64Utf8(encodedTex)
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(rawTex)
          }
          copyTexBtn.textContent = 'Copied LaTeX ✓'
          setTimeout(() => {
            copyTexBtn.textContent = 'Copy LaTeX'
          }, 1600)
        } catch {
          // Ignore malformed encoded attributes cleanly
        }
      }
      return
    }

    const sortBtn = target.closest('button[data-sort-col]') as HTMLButtonElement | null
    if (sortBtn) {
      const colIdx = Number(sortBtn.getAttribute('data-sort-col') || '0')
      const curDir = sortBtn.getAttribute('data-sort-dir') || 'none'
      const nextDir = curDir === 'asc' ? 'desc' : 'asc'
      const table = sortBtn.closest('table')
      if (table) {
        table.querySelectorAll<HTMLButtonElement>('button[data-sort-col]').forEach((btn) => {
          btn.setAttribute('data-sort-dir', 'none')
          const ind = btn.querySelector('.ac-sort-ind')
          if (ind) ind.textContent = '⇅'
        })
        sortBtn.setAttribute('data-sort-dir', nextDir)
        const activeInd = sortBtn.querySelector('.ac-sort-ind')
        if (activeInd) activeInd.textContent = nextDir === 'asc' ? '↑' : '↓'
        sortTableElement(table, colIdx, nextDir)
      }
      return
    }

    const chartBtn = target.closest('button[data-table-chart="true"]') as HTMLButtonElement | null
    if (chartBtn) {
      const card = chartBtn.closest('.ac-table-card') as HTMLElement | null
      const table = card?.querySelector('table') as HTMLTableElement | null
      const wrap = card?.querySelector('.ac-table-wrap') as HTMLElement | null
      const panel = card?.querySelector('[data-table-chart-panel="true"]') as HTMLElement | null
      if (!card || !table || !wrap || !panel) return
      const showChart = panel.hidden
      panel.hidden = !showChart
      wrap.hidden = showChart
      chartBtn.classList.toggle('active', showChart)
      chartBtn.textContent = showChart ? '📋 Table' : '📊 Chart'
      if (showChart) {
        panel.innerHTML = buildTableChartPanelHtml(table)
      }
      return
    }

    const metricTab = target.closest('button[data-chart-col]') as HTMLButtonElement | null
    if (metricTab) {
      const card = metricTab.closest('.ac-table-card') as HTMLElement | null
      const table = card?.querySelector('table') as HTMLTableElement | null
      const panel = card?.querySelector('[data-table-chart-panel="true"]') as HTMLElement | null
      const colIdx = Number(metricTab.getAttribute('data-chart-col') || '1')
      const chartMode = metricTab.getAttribute('data-chart-mode') === 'donut' ? 'donut' : 'bar'
      if (table && panel) {
        panel.innerHTML = buildTableChartPanelHtml(table, colIdx, chartMode)
      }
      return
    }

    const dlCsvBtn = target.closest('button[data-table-dl-csv="true"]') as HTMLButtonElement | null
    if (dlCsvBtn) {
      const table = dlCsvBtn.closest('.ac-table-card')?.querySelector('table') as HTMLTableElement | null
      if (table) {
        const blob = new Blob([exportTableToCsv(table)], { type: 'text/csv;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = 'oenexa-table.csv'
        document.body.appendChild(a)
        a.click()
        a.remove()
        URL.revokeObjectURL(url)
      }
      return
    }

    const csvBtn = target.closest('button[data-table-csv="true"]') as HTMLButtonElement | null
    if (csvBtn) {
      const table = csvBtn.closest('.ac-table-card')?.querySelector('table')
      if (table && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(exportTableToCsv(table))
        csvBtn.textContent = 'Copied CSV ✓'
        setTimeout(() => {
          csvBtn.textContent = 'Copy CSV'
        }, 1600)
      }
      return
    }

    const diagramBtn = target.closest('button[data-diagram-action]') as HTMLButtonElement | null
    if (diagramBtn) {
      const action = diagramBtn.getAttribute('data-diagram-action')
      const card = diagramBtn.closest('.ac-diagram-card') as HTMLElement | null
      if (!card || !action) return
      const curZoom = Number(card.getAttribute('data-zoom') || '100')

      if (action === 'fit') {
        applyDiagramScale(card, 'fit', 100)
      } else if (action === 'zoom-in') {
        applyDiagramScale(card, 'zoom', curZoom + 25)
      } else if (action === 'zoom-out') {
        applyDiagramScale(card, 'zoom', curZoom - 25)
      } else if (action === 'reset') {
        applyDiagramScale(card, 'zoom', 100)
      } else if (action === 'source') {
        const srcPre = card.querySelector<HTMLElement>('.ac-diagram-source')
        if (srcPre) {
          srcPre.hidden = !srcPre.hidden
          diagramBtn.classList.toggle('active', !srcPre.hidden)
        }
      } else if (action === 'download') {
        const svgEl = card.querySelector<SVGElement>('[data-diagram-canvas="true"] svg')
        if (svgEl) {
          const blob = new Blob([svgEl.outerHTML], { type: 'image/svg+xml;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          const kind = (card.getAttribute('data-diagram-kind') || 'diagram').toLowerCase().replace(/\s+/g, '-')
          a.href = url
          a.download = `oenexa-${kind}.svg`
          document.body.appendChild(a)
          a.click()
          a.remove()
          URL.revokeObjectURL(url)
        }
      } else if (action === 'expand') {
        const canvas = card.querySelector<HTMLElement>('[data-diagram-canvas="true"]')
        const kind = card.getAttribute('data-diagram-kind') || 'DIAGRAM'
        if (canvas) {
          setModalZoom(100)
          setExpandedDiagram({ title: `${doc.title} — ${kind}`, svgHtml: canvas.innerHTML })
        }
      }
      return
    }

    const link = target.closest('a')
    if (!link) return
    const rawHref = link.getAttribute('href')
    if (!rawHref) return

    const resolved = resolveDocLink(doc.path, rawHref)
    if (resolved.kind === 'external') {
      link.setAttribute('target', '_blank')
      link.setAttribute('rel', 'noopener noreferrer')
      return
    }

    if (resolved.kind === 'anchor') {
      e.preventDefault()
      if (resolved.anchor) onSelectAnchor(resolved.anchor)
      return
    }

    if (resolved.kind === 'doc') {
      e.preventDefault()
      onSelectDoc(resolved.path, resolved.anchor)
      return
    }

    if (resolved.kind === 'asset') {
      e.preventDefault()
      window.location.assign(resolved.url)
    }
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el || !sanitizedHtml || loading || error) return

    el.querySelectorAll<HTMLElement>('.ac-table-card').forEach((card) => {
      const table = card.querySelector('table') as HTMLTableElement | null
      const chartBtn = card.querySelector<HTMLButtonElement>('button[data-table-chart="true"]')
      if (!table) return
      applyNumericCellBars(table)
      if (chartBtn && detectChartableColumns(table).length > 0) {
        chartBtn.hidden = false
      }
    })

    const onFilter = (evt: Event) => {
      const inputEl = evt.target as HTMLInputElement | null
      if (!inputEl || !inputEl.matches('input[data-table-filter="true"]')) return
      const card = inputEl.closest('.ac-table-card')
      const table = card?.querySelector('table') as HTMLTableElement | null
      const tbody = table?.tBodies[0]
      if (!card || !table || !tbody) return

      const q = inputEl.value.trim().toLowerCase()
      const rows = Array.from(tbody.rows)
      let visible = 0
      rows.forEach((tr) => {
        const match = !q || (tr.textContent ?? '').toLowerCase().includes(q)
        tr.hidden = !match
        if (match) visible += 1
      })
      const countEl = card.querySelector('.ac-table-count')
      if (countEl) {
        const cols = table.tHead?.rows[0]?.cells.length ?? 0
        countEl.textContent = q
          ? `${visible}/${rows.length} rows • ${cols} cols`
          : `${rows.length} rows • ${cols} cols`
      }
      const panel = card.querySelector('[data-table-chart-panel="true"]') as HTMLElement | null
      if (panel && !panel.hidden) {
        panel.innerHTML = buildTableChartPanelHtml(table)
      }
    }

    el.addEventListener('input', onFilter)
    el.addEventListener('change', onFilter)
    return () => {
      el.removeEventListener('input', onFilter)
      el.removeEventListener('change', onFilter)
    }
  }, [sanitizedHtml, loading, error])

  return (
    <article className="ac-article">
      <div className="ac-breadcrumb">
        <span className="ac-crumb-section">{doc.sectionLabel}</span>
        <span aria-hidden="true">/</span>
        <code className="ac-crumb-path">{doc.path}</code>
        {doc.docKind && <span className="ac-crumb-kind">{doc.docKind}</span>}
        <span className="ac-crumb-pill">⏱ {doc.readingMinutes} min • {doc.wordCount.toLocaleString()} words</span>
      </div>

      {!loading && !error && (
        <div className="ac-doc-summary" aria-label="Document visual summary">
          <div className="ac-doc-badges">
            {doc.audience && <span className="ac-doc-chip">Audience: {doc.audience}</span>}
            <span className="ac-doc-chip">{doc.headings.length} sections</span>
            {visualStats.diagrams > 0 && (
              <span className="ac-doc-chip cyan">{visualStats.diagrams} interactive diagrams</span>
            )}
            {visualStats.equations > 0 && (
              <span className="ac-doc-chip indigo">{visualStats.equations} equations</span>
            )}
            {visualStats.tables > 0 && (
              <span className="ac-doc-chip amber">{visualStats.tables} data tables</span>
            )}
            {visualStats.codeBlocks > 0 && (
              <span className="ac-doc-chip">{visualStats.codeBlocks} code blocks</span>
            )}
          </div>
          {visualStats.diagrams > 0 && (
            <button
              type="button"
              className="ac-tool-btn ac-tool-primary"
              onClick={() => {
                const firstDiagram = containerRef.current?.querySelector('.ac-diagram-card')
                firstDiagram?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }}
            >
              Jump to First Diagram ↓
            </button>
          )}
        </div>
      )}

      {loading && (
        <div className="ac-loading">
          <div className="ac-spinner" />
          <span>Loading document...</span>
        </div>
      )}

      {error && (
        <div className="ac-error-box" role="alert">
          <strong>Unable to load document:</strong> {error}
        </div>
      )}

      {!loading && !error && (
        <div
          ref={containerRef}
          className="ac-markdown"
          onClick={handleContentClick}
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />
      )}

      {expandedDiagram && (
        <div
          className="ac-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={expandedDiagram.title}
          onClick={() => setExpandedDiagram(null)}
        >
          <div className="ac-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="ac-modal-head">
              <div>
                <span className="ac-diagram-badge">FULLSCREEN INSPECTOR</span>
                <h2 className="ac-modal-title">{expandedDiagram.title}</h2>
              </div>
              <div className="ac-diagram-tools">
                <button
                  type="button"
                  className="ac-tool-btn"
                  onClick={() => setModalZoom((z) => Math.max(60, z - 25))}
                >
                  −
                </button>
                <span className="ac-diagram-zoom">{modalZoom}%</span>
                <button
                  type="button"
                  className="ac-tool-btn"
                  onClick={() => setModalZoom((z) => Math.min(240, z + 25))}
                >
                  +
                </button>
                <button type="button" className="ac-tool-btn" onClick={() => setModalZoom(100)}>
                  1:1
                </button>
                <button
                  type="button"
                  className="ac-tool-btn ac-tool-close"
                  onClick={() => setExpandedDiagram(null)}
                >
                  ✕ Close
                </button>
              </div>
            </div>
            <div className="ac-modal-stage">
              <div
                className="ac-modal-canvas"
                style={{ width: `${modalZoom}%` }}
                dangerouslySetInnerHTML={{ __html: expandedDiagram.svgHtml }}
              />
            </div>
          </div>
        </div>
      )}

      <nav className="ac-pager" aria-label="Chapter Navigation">
        {prevDoc ? (
          <button
            type="button"
            className="ac-pager-btn prev"
            onClick={() => onSelectDoc(prevDoc.path)}
          >
            <span className="ac-pager-dir">← Previous</span>
            <span className="ac-pager-title">{prevDoc.title}</span>
          </button>
        ) : (
          <div />
        )}

        {nextDoc ? (
          <button
            type="button"
            className="ac-pager-btn next"
            onClick={() => onSelectDoc(nextDoc.path)}
          >
            <span className="ac-pager-dir">Next →</span>
            <span className="ac-pager-title">{nextDoc.title}</span>
          </button>
        ) : (
          <div />
        )}
      </nav>
    </article>
  )
}
