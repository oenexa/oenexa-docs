import katex from 'katex'
import type { TokenizerAndRendererExtension } from 'marked'
import { SVG_ICON_HTML } from './iconHtml'

export interface DiagramClassification {
  kindLabel: string
  subtitle: string
}

const DIAGRAM_KINDS: Array<{ match: RegExp; kindLabel: string; subtitle: string }> = [
  { match: /^(flowchart|graph)\b/i, kindLabel: 'FLOWCHART', subtitle: 'Interactive Data & Logic Flow' },
  { match: /^sequenceDiagram\b/i, kindLabel: 'SEQUENCE', subtitle: 'Message & Call Timeline' },
  { match: /^stateDiagram/i, kindLabel: 'STATE MACHINE', subtitle: 'Consensus & Lifecycle States' },
  { match: /^erDiagram\b/i, kindLabel: 'DATA MODEL', subtitle: 'Entity & Schema Relationships' },
  { match: /^classDiagram/i, kindLabel: 'ARCHITECTURE', subtitle: 'Component & Interface Structure' },
  { match: /^architecture/i, kindLabel: 'SYSTEM MAP', subtitle: 'Layered Node Topology' },
  { match: /^gitGraph\b/i, kindLabel: 'BRANCH GRAPH', subtitle: 'Chain History Progression' },
  { match: /^pie\b/i, kindLabel: 'DISTRIBUTION', subtitle: 'Proportional Breakdown' },
  { match: /^gantt\b/i, kindLabel: 'TIMELINE', subtitle: 'Execution Schedule' },
]

/** Classify a Mermaid source block into a badge label and subtitle. */
export function classifyMermaidDiagram(source: string): DiagramClassification {
  const firstLine = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('%%')) || ''

  for (const item of DIAGRAM_KINDS) {
    if (item.match.test(firstLine)) {
      return { kindLabel: item.kindLabel, subtitle: item.subtitle }
    }
  }
  return { kindLabel: 'DIAGRAM', subtitle: 'Protocol Visual Blueprint' }
}

/** Detect whether a plain text fenced block is an ASCII/Unicode box architecture diagram. */
export function isAsciiDiagramBlock(lang: string, text: string): boolean {
  if (lang && lang !== 'text' && lang !== 'plaintext' && lang !== 'ascii') {
    return false
  }
  return /[┌┐└┘├┤┬┴┼╔╗╚╝═║▶◀▼▲]|\+[--=+]{3,}\+/.test(text)
}

/** Encode UTF-8 string cleanly into Base64 for safe HTML data-* embedding. */
export function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach((b) => {
    bin += String.fromCharCode(b)
  })
  return btoa(bin)
}

/** Decode Base64-encoded UTF-8 data-* payload back to original text. */
export function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export interface CalloutSpec {
  kind: 'objectives' | 'visual' | 'proof' | 'tip' | 'warn' | 'important' | 'note' | 'keyidea'
  icon: string
  label: string
  bodyHtml: string
}

const CALLOUT_PREFIXES: Array<{
  regex: RegExp
  kind: CalloutSpec['kind']
  icon: string
  label: string
  stripPrefix: boolean
}> = [
  {
    regex: /^<p>\s*(?:<strong>)?(?:Key Idea|Why This Matters):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'keyidea',
    icon: SVG_ICON_HTML.bulb,
    label: 'Key Idea',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*(?:<strong>)?(?:Key Takeaways|Chapter Takeaways|Summary &amp; Takeaways):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'keyidea',
    icon: SVG_ICON_HTML.bulb,
    label: 'Key Takeaways',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*(?:<strong>)?(?:Prerequisites?|Audience &amp; Scope|Before You Begin|Document Metadata):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'note',
    icon: SVG_ICON_HTML.compass,
    label: 'Orientation & Prerequisites',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*(?:<strong>)?(?:Core Names to Remember|Where You Are in the Blockchain Developer Path|Lab Goal):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'note',
    icon: SVG_ICON_HTML.layers,
    label: 'Module Context',
    stripPrefix: false,
  },
  {
    regex: /^<p>\s*(?:<strong>)?Learning Objectives:?<\/strong>?:?\s*(?:<br\s*\/?>)?/i,
    kind: 'objectives',
    icon: SVG_ICON_HTML.check,
    label: 'Learning Objectives',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>Try It Visually:?<\/strong>:?\s*/i,
    kind: 'visual',
    icon: SVG_ICON_HTML.lab,
    label: 'Interactive Lab',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*(?:<strong>)?(?:Mathematical Meaning(?: Explained Step by Step)?|Mathematical Proof|Proof|Theorem|Algebraic Identity|Why This Works):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'proof',
    icon: SVG_ICON_HTML.sigma,
    label: 'Mathematical Proof & Intuition',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*(?:<strong>)?(?:Beginner Rule|Key Rule|Important):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'important',
    icon: SVG_ICON_HTML.bolt,
    label: 'Key Protocol Rule',
    stripPrefix: false,
  },
  {
    regex: /^<p>\s*\[!(IMPORTANT)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'important',
    icon: SVG_ICON_HTML.bolt,
    label: 'Important',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*\[!(TIP)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'tip',
    icon: SVG_ICON_HTML.bulb,
    label: 'Engineering Tip',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>(?:Pro )?Tip:?<\/strong>:?\s*/i,
    kind: 'tip',
    icon: SVG_ICON_HTML.bulb,
    label: 'Engineering Tip',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*\[!(WARNING|CAUTION)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'warn',
    icon: SVG_ICON_HTML.warn,
    label: 'Security & Pitfall Alert',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>(?:Warning|Caution|Pitfall):?<\/strong>:?\s*/i,
    kind: 'warn',
    icon: SVG_ICON_HTML.warn,
    label: 'Warning',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*\[!(NOTE)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'note',
    icon: SVG_ICON_HTML.book,
    label: 'Note',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>Note:?<\/strong>:?\s*/i,
    kind: 'note',
    icon: SVG_ICON_HTML.book,
    label: 'Note',
    stripPrefix: true,
  },
]

/** Classify a rendered blockquote HTML fragment into a styled semantic callout when applicable. */
export function classifyCalloutHtml(innerHtml: string): CalloutSpec | null {
  const trimmed = innerHtml.trim()
  for (const spec of CALLOUT_PREFIXES) {
    const m = trimmed.match(spec.regex)
    if (m) {
      let bodyHtml = trimmed
      if (spec.stripPrefix) {
        bodyHtml = `<p>${trimmed.slice(m[0].length)}`.replace(/^<p>\s*<\/p>/i, '')
      }
      return {
        kind: spec.kind,
        icon: spec.icon,
        label: spec.label,
        bodyHtml,
      }
    }
  }
  return null
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  const trimmed = tex.trim()
  try {
    const rendered = katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'html',
    })
    return displayMode
      ? `<figure class="ac-math-block"><div class="ac-math-head"><span class="ac-math-badge">EQ</span><button type="button" class="ac-tool-btn" data-copy-tex="${encodeBase64Utf8(trimmed)}">Copy LaTeX</button></div><div class="ac-math-body" tabindex="0" role="region" aria-label="Scrollable equation">${rendered}</div></figure>\n`
      : `<span class="ac-math-inline">${rendered}</span>`
  } catch {
    return tex
  }
}

/** Build Marked block and inline extensions for $$...$$ and $...$ KaTeX formulas. */
export function createKatexExtensions(): TokenizerAndRendererExtension[] {
  const blockMath: TokenizerAndRendererExtension = {
    name: 'acBlockMath',
    level: 'block',
    start(src: string) {
      const idx = src.indexOf('$$')
      return idx >= 0 ? idx : undefined
    },
    tokenizer(src: string) {
      const match = src.match(/^[ \t]*\$\$([\s\S]+?)\$\$[ \t]*(?:\r?\n|$)/)
      if (!match) return undefined
      return {
        type: 'acBlockMath',
        raw: match[0],
        text: match[1].trim(),
      }
    },
    renderer(token) {
      return renderKatexSafe(String(token.text ?? ''), true)
    },
  }

  const inlineMath: TokenizerAndRendererExtension = {
    name: 'acInlineMath',
    level: 'inline',
    start(src: string) {
      const idx = src.indexOf('$')
      return idx >= 0 ? idx : undefined
    },
    tokenizer(src: string) {
      if (src.startsWith('$$')) return undefined
      const match = src.match(/^\$(?!\s)((?:\\\$|[^$\r\n])+?)(?<!\s)\$(?!\d)/)
      if (!match) return undefined
      const expr = match[1]
      if (/^\d[\d,.\s]*$/.test(expr)) return undefined
      return {
        type: 'acInlineMath',
        raw: match[0],
        text: expr,
      }
    },
    renderer(token) {
      return renderKatexSafe(String(token.text ?? ''), false)
    },
  }

  return [blockMath, inlineMath]
}

/** Return theme-matched Mermaid configuration for dark or light Academy mode. */
export function getMermaidConfig(theme: 'dark' | 'light') {
  const isDark = theme === 'dark'
  return {
    startOnLoad: false,
    suppressErrorRendering: true,
    securityLevel: 'strict' as const,
    theme: 'base' as const,
    fontFamily: "'Inter', system-ui, sans-serif",
    flowchart: {
      useMaxWidth: true,
      wrappingWidth: 165,
      curve: 'basis' as const,
      padding: 12,
      nodeSpacing: 26,
      rankSpacing: 34,
    },
    sequence: {
      useMaxWidth: true,
      actorMargin: 42,
      messageMargin: 28,
      boxMargin: 8,
      width: 132,
      height: 38,
    },
    er: {
      useMaxWidth: true,
      entityPadding: 10,
      fontSize: 12,
    },
    themeVariables: isDark
      ? {
          darkMode: true,
          background: '#07080D',
          primaryColor: '#0E111B',
          primaryBorderColor: '#14F195',
          primaryTextColor: '#F2F5FB',
          secondaryColor: '#141927',
          secondaryBorderColor: '#2A3250',
          secondaryTextColor: '#F2F5FB',
          tertiaryColor: '#0E111B',
          tertiaryBorderColor: '#9945FF',
          tertiaryTextColor: '#F2F5FB',
          lineColor: '#14F195',
          textColor: '#F2F5FB',
          edgeLabelBackground: '#0E111B',
          clusterBkg: '#0A0C13',
          clusterBorder: '#1B2133',
          noteBkgColor: '#141927',
          noteBorderColor: '#9945FF',
          noteTextColor: '#F2F5FB',
          actorBkg: '#0E111B',
          actorBorder: '#14F195',
          actorTextColor: '#F2F5FB',
          signalColor: '#A3ADC2',
          signalTextColor: '#F2F5FB',
          labelBoxBkgColor: '#0E111B',
          labelBoxBorderColor: '#14F195',
          fontSize: '13px',
        }
      : {
          darkMode: false,
          background: '#F8FAFD',
          primaryColor: '#FFFFFF',
          primaryBorderColor: '#047857',
          primaryTextColor: '#0B1120',
          secondaryColor: '#EEF2F7',
          secondaryBorderColor: '#64748B',
          secondaryTextColor: '#0B1120',
          tertiaryColor: '#FFFFFF',
          tertiaryBorderColor: '#7C3AED',
          tertiaryTextColor: '#0B1120',
          lineColor: '#047857',
          textColor: '#0B1120',
          edgeLabelBackground: '#FFFFFF',
          clusterBkg: '#F1F5F9',
          clusterBorder: '#CBD5E1',
          noteBkgColor: '#EEF2F7',
          noteBorderColor: '#64748B',
          noteTextColor: '#0B1120',
          actorBkg: '#FFFFFF',
          actorBorder: '#047857',
          actorTextColor: '#0B1120',
          signalColor: '#1E293B',
          signalTextColor: '#0B1120',
          labelBoxBkgColor: '#FFFFFF',
          labelBoxBorderColor: '#047857',
          fontSize: '13px',
        },
  }
}

/** Decorate short standalone status cells inside Markdown tables with semantic pills. */
export function formatTableCellVisual(cellHtml: string): string {
  const plain = cellHtml.replace(/<[^>]+>/g, '').trim()
  if (!plain || plain.length > 26 || cellHtml.includes('<code')) {
    return cellHtml
  }
  if (/^(valid|finalized|conserved|safe|quantum[- ]safe|passed?|active|enabled|healthy|ok|yes)$/i.test(plain)) {
    return `<span class="ac-cell-pill ok">${cellHtml}</span>`
  }
  if (/^(broken|rejected|tampered|exploited|slashed|vulnerable|failed?|critical|disabled|no)$/i.test(plain)) {
    return `<span class="ac-cell-pill bad">${cellHtml}</span>`
  }
  return cellHtml
}

export interface DocVisualStats {
  diagrams: number
  equations: number
  tables: number
  codeBlocks: number
}

/** Compute visual element counts from raw Markdown source for the document header strip. */
export function computeDocVisualStats(markdown: string): DocVisualStats {
  if (!markdown) return { diagrams: 0, equations: 0, tables: 0, codeBlocks: 0 }
  const diagrams = (markdown.match(/```mermaid/gi) ?? []).length
  const codeBlocks = Math.max(0, Math.floor((markdown.match(/```/g) ?? []).length / 2) - diagrams)
  const blockEqs = (markdown.match(/\$\$[\s\S]+?\$\$/g) ?? []).length
  const inlineEqs = (markdown.replace(/\$\$[\s\S]+?\$\$/g, '').match(/\$(?!\s)([^$\r\n]+?)(?<!\s)\$(?!\d)/g) ?? []).length
  const tables = (markdown.match(/\n\|(?:\s*:?-+:?\s*\|)+/g) ?? []).length
  return { diagrams, equations: blockEqs + inlineEqs, tables, codeBlocks }
}

/** Sort rows inside an HTML table element by column index, auto-detecting numeric prefixes. */
export function sortTableElement(table: HTMLTableElement, colIdx: number, nextDir: 'asc' | 'desc'): void {
  const tbody = table.tBodies[0]
  if (!tbody) return
  const rows = Array.from(tbody.rows)
  const parseSortVal = (text: string): number | string => {
    const clean = text.replace(/,/g, '').trim()
    const numMatch = clean.match(/^-?\d+(?:\.\d+)?/)
    if (numMatch && clean.length <= 32) {
      return Number(numMatch[0])
    }
    return clean.toLowerCase()
  }

  rows.sort((a, b) => {
    const av = parseSortVal(a.cells[colIdx]?.textContent ?? '')
    const bv = parseSortVal(b.cells[colIdx]?.textContent ?? '')
    let cmp = 0
    if (typeof av === 'number' && typeof bv === 'number') {
      cmp = av - bv
    } else {
      cmp = String(av).localeCompare(String(bv))
    }
    return nextDir === 'asc' ? cmp : -cmp
  })

  rows.forEach((row) => tbody.appendChild(row))
}

/** Serialize an HTML table's visible rows into CSV text. */
export function exportTableToCsv(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr')).filter(
    (tr) => !tr.hidden && tr.style.display !== 'none'
  )
  return rows
    .map((tr) =>
      Array.from(tr.cells)
        .map((cell) => {
          const txt = (cell.textContent ?? '').replace(/[\u21c5\u2191\u2193]/g, '').trim()
          return `"${txt.replace(/"/g, '""')}"`
        })
        .join(',')
    )
    .join('\n')
}

function escapeHtmlAttr(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Parse leading or embedded quantitative numeric magnitude from a formatted table cell string. */
export function parseNumericMetric(text: string): number | null {
  const clean = text.replace(/,/g, '').trim()
  if (!clean || /^0x[0-9a-f]+/i.test(clean) || /\.\.\./.test(clean)) {
    return null
  }
  const m = clean.match(/^-?\d+(?:\.\d+)?/)
  if (!m) return null
  const val = Number(m[0])
  return Number.isFinite(val) ? val : null
}

/** Identify chartable quantitative columns (>= 2 numeric non-negative values in col >= 1). */
export function detectChartableColumns(table: HTMLTableElement): Array<{ colIdx: number; label: string }> {
  const headerCells = Array.from(table.tHead?.rows[0]?.cells ?? [])
  const tbody = table.tBodies[0]
  if (!tbody || headerCells.length < 2) return []
  const visibleRows = Array.from(tbody.rows).filter((r) => !r.hidden)
  if (visibleRows.length < 2) return []

  const results: Array<{ colIdx: number; label: string }> = []
  for (let c = 1; c < headerCells.length; c += 1) {
    let numericHits = 0
    let maxVal = 0
    for (const r of visibleRows) {
      const v = parseNumericMetric(r.cells[c]?.textContent ?? '')
      if (v !== null && v >= 0) {
        numericHits += 1
        if (v > maxVal) maxVal = v
      }
    }
    if (numericHits >= 2 && numericHits / visibleRows.length >= 0.6 && maxVal > 0) {
      const label = (headerCells[c].textContent ?? '')
        .replace(/[\u21c5\u2191\u2193]/g, '')
        .trim()
      results.push({ colIdx: c, label: label || `Col ${c + 1}` })
    }
  }
  return results
}

/** Annotate quantitative table columns with subtle inline proportional magnitude bars. */
export function applyNumericCellBars(table: HTMLTableElement): void {
  const cols = detectChartableColumns(table)
  const tbody = table.tBodies[0]
  if (!tbody || cols.length === 0) return
  const rows = Array.from(tbody.rows)
  if (rows.length < 3) return

  for (const col of cols) {
    let maxVal = 0
    const vals: Array<number | null> = rows.map((r) => {
      const v = parseNumericMetric(r.cells[col.colIdx]?.textContent ?? '')
      if (v !== null && v > maxVal) maxVal = v
      return v
    })
    if (maxVal <= 0) continue
    rows.forEach((r, idx) => {
      const cell = r.cells[col.colIdx]
      const v = vals[idx]
      if (cell && v !== null && v >= 0) {
        const pct = Math.max(4, Math.min(100, Math.round((v / maxVal) * 100)))
        cell.setAttribute('data-num-bar', 'true')
        cell.style.setProperty('--cell-pct', `${pct}%`)
      }
    })
  }
}

const CHART_PALETTE = ['#14F195', '#A3ADC2', '#6EE7B7', '#CBD5E1', '#C4B5FD', '#475569', '#059669']

/** Render an interactive bar chart or proportional donut breakdown for a quantitative table. */
export function buildTableChartPanelHtml(
  table: HTMLTableElement,
  selectedColIdx?: number,
  mode: 'bar' | 'donut' = 'bar'
): string {
  const cols = detectChartableColumns(table)
  if (cols.length === 0) {
    return '<div class="ac-table-chart-empty">No numeric comparison columns detected in this view.</div>'
  }
  const activeCol = cols.find((c) => c.colIdx === selectedColIdx) ?? cols[0]
  const tbody = table.tBodies[0]
  const rows = Array.from(tbody?.rows ?? []).filter((r) => !r.hidden)

  const items = rows.map((r, idx) => {
    const label = (r.cells[0]?.textContent ?? '').trim() || `Row ${idx + 1}`
    const rawValueText = (r.cells[activeCol.colIdx]?.textContent ?? '').trim()
    const num = Math.max(0, parseNumericMetric(rawValueText) ?? 0)
    return { label, rawValueText, num, color: CHART_PALETTE[idx % CHART_PALETTE.length] }
  })

  const maxVal = Math.max(1, ...items.map((it) => it.num))
  const minVal = items.length ? Math.min(...items.map((it) => it.num)) : 0
  const sumVal = items.reduce((acc, it) => acc + it.num, 0)
  const avgVal = items.length ? sumVal / items.length : 0

  const metricTabs =
    cols.length > 1
      ? `<div class="ac-chart-metrics">${cols
          .map(
            (c) =>
              `<button type="button" class="ac-tool-btn ${c.colIdx === activeCol.colIdx ? 'active' : ''}" data-chart-col="${c.colIdx}" data-chart-mode="${mode}">${escapeHtmlAttr(c.label)}</button>`
          )
          .join('')}</div>`
      : `<span class="ac-chart-metric-title">Metric: <strong>${escapeHtmlAttr(activeCol.label)}</strong></span>`

  const modeTabs =
    `<div class="ac-chart-modes">` +
    `<button type="button" class="ac-tool-btn ${mode === 'bar' ? 'active' : ''}" data-chart-col="${activeCol.colIdx}" data-chart-mode="bar">${SVG_ICON_HTML.chart}<span>Bar</span></button>` +
    `<button type="button" class="ac-tool-btn ${mode === 'donut' ? 'active' : ''}" data-chart-col="${activeCol.colIdx}" data-chart-mode="donut">${SVG_ICON_HTML.donut}<span>Share</span></button>` +
    `</div>`

  const kpiStrip =
    `<div class="ac-tchart-kpis">` +
    `<span>Rows: <strong>${items.length}</strong></span>` +
    `<span>Min: <strong>${minVal.toLocaleString()}</strong></span>` +
    `<span>Avg: <strong>${avgVal.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>` +
    `<span>Max: <strong>${maxVal.toLocaleString()}</strong></span>` +
    `<span>Total: <strong>${sumVal.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>` +
    `</div>`

  let bodyHtml = ''
  if (mode === 'donut' && sumVal > 0) {
    const r = 48
    const circ = 2 * Math.PI * r
    let offset = 0
    const circles = items
      .map((it) => {
        const segLen = (it.num / sumVal) * circ
        const el =
          `<circle cx="64" cy="64" r="${r}" fill="none" stroke="${it.color}" stroke-width="15" ` +
          `stroke-dasharray="${segLen.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 64 64)" />`
        offset += segLen
        return el
      })
      .join('')
    const legendRows = items
      .map((it) => {
        const sharePct = ((it.num / sumVal) * 100).toFixed(1)
        return (
          `<div class="ac-donut-leg-row">` +
          `<span class="ac-domain-dot" style="background:${it.color}"></span>` +
          `<span class="ac-tchart-lbl">${escapeHtmlAttr(it.label)}</span>` +
          `<span class="ac-tchart-val">${escapeHtmlAttr(it.rawValueText)} (${sharePct}%)</span>` +
          `</div>`
        )
      })
      .join('')
    bodyHtml =
      `<div class="ac-tchart-donut-wrap">` +
      `<svg viewBox="0 0 128 128" class="ac-tchart-donut"><circle cx="64" cy="64" r="${r}" fill="none" class="ac-donut-track" stroke-width="15" />${circles}` +
      `<text x="64" y="61" text-anchor="middle" class="ac-donut-val" style="font-size:16px">${items.length}</text>` +
      `<text x="64" y="76" text-anchor="middle" class="ac-donut-sub" style="font-size:8px">ITEMS</text></svg>` +
      `<div class="ac-donut-leg-list">${legendRows}</div>` +
      `</div>`
  } else {
    bodyHtml = `<div class="ac-tchart-list">${items
      .map((it) => {
        const pct = Math.max(4, Math.round((it.num / maxVal) * 100))
        return (
          `<div class="ac-tchart-row">` +
          `<div class="ac-tchart-top"><span class="ac-tchart-lbl">${escapeHtmlAttr(it.label)}</span>` +
          `<span class="ac-tchart-val">${escapeHtmlAttr(it.rawValueText)}</span></div>` +
          `<div class="ac-tchart-track"><div class="ac-tchart-fill" style="width:${pct}%;background:${it.color}"></div></div>` +
          `</div>`
        )
      })
      .join('')}</div>`
  }

  return `<div class="ac-table-chart-head">${metricTabs}${modeTabs}</div>${kpiStrip}${bodyHtml}`
}

