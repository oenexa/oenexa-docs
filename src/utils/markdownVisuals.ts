import katex from 'katex'
import type { TokenizerAndRendererExtension } from 'marked'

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

export interface CalloutSpec {
  kind: 'objectives' | 'visual' | 'tip' | 'warn' | 'important' | 'note'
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
    regex: /^<p>\s*(?:<strong>)?Learning Objectives:?<\/strong>?:?\s*(?:<br\s*\/?>)?/i,
    kind: 'objectives',
    icon: '🎯',
    label: 'Learning Objectives',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>Try It Visually:?<\/strong>:?\s*/i,
    kind: 'visual',
    icon: '🧪',
    label: 'Interactive Lab',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*(?:<strong>)?(?:Beginner Rule|Key Rule|Important):?(?:<\/strong>)?\s*(?:<br\s*\/?>)?/i,
    kind: 'important',
    icon: '⚡',
    label: 'Key Protocol Rule',
    stripPrefix: false,
  },
  {
    regex: /^<p>\s*\[!(IMPORTANT)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'important',
    icon: '⚡',
    label: 'Important',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*\[!(TIP)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'tip',
    icon: '💡',
    label: 'Engineering Tip',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>(?:Pro )?Tip:?<\/strong>:?\s*/i,
    kind: 'tip',
    icon: '💡',
    label: 'Engineering Tip',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*\[!(WARNING|CAUTION)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'warn',
    icon: '⚠️',
    label: 'Security & Pitfall Alert',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>(?:Warning|Caution|Pitfall):?<\/strong>:?\s*/i,
    kind: 'warn',
    icon: '⚠️',
    label: 'Warning',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*\[!(NOTE)\]\s*(?:<br\s*\/?>)?/i,
    kind: 'note',
    icon: '📘',
    label: 'Note',
    stripPrefix: true,
  },
  {
    regex: /^<p>\s*<strong>Note:?<\/strong>:?\s*/i,
    kind: 'note',
    icon: '📘',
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
  try {
    const rendered = katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'html',
    })
    return displayMode
      ? `<div class="ac-math-block">${rendered}</div>\n`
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
    securityLevel: 'strict' as const,
    theme: 'base' as const,
    fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
    flowchart: { curve: 'basis' as const, padding: 14, nodeSpacing: 36, rankSpacing: 44 },
    themeVariables: isDark
      ? {
          darkMode: true,
          background: '#081020',
          primaryColor: '#0f1f3d',
          primaryBorderColor: '#38bdf8',
          primaryTextColor: '#f1f5f9',
          secondaryColor: '#172554',
          secondaryBorderColor: '#818cf8',
          secondaryTextColor: '#e2e8f0',
          tertiaryColor: '#132a2e',
          tertiaryBorderColor: '#10b981',
          tertiaryTextColor: '#ecfdf5',
          lineColor: '#38bdf8',
          textColor: '#e2e8f0',
          edgeLabelBackground: '#0b1529',
          clusterBkg: '#0b1528',
          clusterBorder: '#1e3a5f',
          noteBkgColor: '#172554',
          noteBorderColor: '#818cf8',
          noteTextColor: '#f1f5f9',
          actorBkg: '#0f1f3d',
          actorBorder: '#38bdf8',
          actorTextColor: '#f8fafc',
          signalColor: '#93c5fd',
          signalTextColor: '#f8fafc',
          labelBoxBkgColor: '#0f1f3d',
          labelBoxBorderColor: '#38bdf8',
          fontSize: '14px',
        }
      : {
          darkMode: false,
          background: '#f8fbff',
          primaryColor: '#e0f2fe',
          primaryBorderColor: '#0284c7',
          primaryTextColor: '#0f172a',
          secondaryColor: '#eef2ff',
          secondaryBorderColor: '#4f46e5',
          secondaryTextColor: '#1e1b4b',
          tertiaryColor: '#ecfdf5',
          tertiaryBorderColor: '#059669',
          tertiaryTextColor: '#064e3b',
          lineColor: '#0284c7',
          textColor: '#0f172a',
          edgeLabelBackground: '#ffffff',
          clusterBkg: '#f1f5f9',
          clusterBorder: '#cbd5e1',
          noteBkgColor: '#fef3c7',
          noteBorderColor: '#d97706',
          noteTextColor: '#78350f',
          actorBkg: '#e0f2fe',
          actorBorder: '#0284c7',
          actorTextColor: '#0f172a',
          signalColor: '#0369a1',
          signalTextColor: '#0f172a',
          labelBoxBkgColor: '#ffffff',
          labelBoxBorderColor: '#0284c7',
          fontSize: '14px',
        },
  }
}
