export interface HeadingItem {
  level: number
  text: string
  id: string
}

export interface DocVisualMetrics {
  diagrams: number
  tables: number
  equations: number
  codeBlocks: number
  asciiBlueprints: number
}

export interface DocMeta {
  path: string
  title: string
  sectionId: string
  sectionLabel: string
  sectionOrder: number
  docKind?: string
  audience?: string
  headings: HeadingItem[]
  excerpt: string
  readingMinutes: number
  wordCount: number
  visuals: DocVisualMetrics
  searchText: string
}

export interface SectionSummary {
  id: string
  label: string
  order: number
  count: number
  words: number
  minutes: number
  diagrams: number
  tables: number
  equations: number
}

export interface CorpusTotals {
  words: number
  minutes: number
  diagrams: number
  tables: number
  equations: number
  codeBlocks: number
  asciiBlueprints: number
}

export interface DocsIndex {
  generatedAt: string
  totalDocs: number
  totals: CorpusTotals
  sections: SectionSummary[]
  docs: DocMeta[]
}

export type ResolvedLink =
  | { kind: 'external'; href: string }
  | { kind: 'anchor'; anchor: string }
  | { kind: 'doc'; path: string; anchor?: string }
  | { kind: 'asset'; url: string }

export function slugifyHeading(text: string): string {
  return String(text || '')
    .replace(/&amp;/gi, '&')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'section'
}

export function resolveDocLink(currentDocPath: string, rawHref: string): ResolvedLink {
  const href = String(rawHref || '').trim()
  if (!href) {
    return { kind: 'anchor', anchor: '' }
  }
  if (/^(https?:|mailto:|tel:)/i.test(href)) {
    return { kind: 'external', href }
  }
  if (href.startsWith('#')) {
    return { kind: 'anchor', anchor: href.slice(1) }
  }

  const baseDir = currentDocPath.includes('/')
    ? currentDocPath.slice(0, currentDocPath.lastIndexOf('/') + 1)
    : ''

  let parsed: URL
  try {
    parsed = new URL(href, `https://academy.local/${baseDir}`)
  } catch {
    return { kind: 'external', href }
  }

  const normalizedPath = parsed.pathname.replace(/^\/+/, '')
  const anchor = parsed.hash ? parsed.hash.slice(1) : undefined

  if (normalizedPath.startsWith('visual-lab')) {
    const hash = anchor ? `#${anchor}` : ''
    return { kind: 'asset', url: `/${normalizedPath}${hash}` }
  }

  if (normalizedPath.toLowerCase().endsWith('.md')) {
    return { kind: 'doc', path: normalizedPath, anchor }
  }

  if (normalizedPath.toLowerCase().endsWith('.json') || normalizedPath.toLowerCase().endsWith('.yaml')) {
    return { kind: 'asset', url: `/raw/${normalizedPath}` }
  }

  return { kind: 'asset', url: `/${normalizedPath}${anchor ? `#${anchor}` : ''}` }
}
