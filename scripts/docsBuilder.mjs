import fs from 'node:fs'
import path from 'node:path'

const IGNORED_DIRS = new Set([
  '.git',
  '.agents',
  '.github',
  '.idea',
  'node_modules',
  'dist',
  'src',
  'scripts',
  'visual-lab',
  'deploy',
  'monitoring',
])

const ALLOWED_ROOT_DOCS = new Set([
  'README.md',
])

const ALLOWED_DIR_PREFIXES = [
  '00-developer-roadmap/',
  '01-foundations/',
  '02-cryptography/',
  '03-transactions-and-state/',
  '04-consensus-and-validators/',
  '05-privacy-contracts-and-scaling/',
  '06-hands-on-guides/',
  '07-developer-mastery/',
  'node/',
  'api/',
  'operations/',
  'runbooks/',
  'tests/',
]

const ALLOWED_EXACT_PATHS = new Set([
  'docs/GLOSSARY.md',
  'architecture/NODE_RUNTIME_ARCHITECTURE.md',
])

export function isBlockchainNodeDoc(relPath) {
  if (ALLOWED_ROOT_DOCS.has(relPath) || ALLOWED_EXACT_PATHS.has(relPath)) {
    return true
  }
  return ALLOWED_DIR_PREFIXES.some((prefix) => relPath.startsWith(prefix))
}

const SECTION_RULES = [
  { id: 'overview', label: 'Start & Roadmap', order: 0, match: (p) => p === 'README.md' || p.startsWith('00-developer-roadmap/') },
  { id: 'foundations', label: 'Module 1 · Blockchain & ONXC', order: 1, match: (p) => p.startsWith('01-foundations/') },
  { id: 'cryptography', label: 'Module 2 · Cryptography & Math', order: 2, match: (p) => p.startsWith('02-cryptography/') },
  { id: 'tx-state', label: 'Module 3 · Transactions & Trie', order: 3, match: (p) => p.startsWith('03-transactions-and-state/') },
  { id: 'consensus', label: 'Module 4 · Consensus & Staking', order: 4, match: (p) => p.startsWith('04-consensus-and-validators/') },
  { id: 'privacy-contracts', label: 'Module 5 · Privacy, VM & Scaling', order: 5, match: (p) => p.startsWith('05-privacy-contracts-and-scaling/') },
  { id: 'hands-on-labs', label: 'Module 6 · Node & API Labs', order: 6, match: (p) => p.startsWith('06-hands-on-guides/') },
  { id: 'developer-mastery', label: 'Module 7 · Developer Mastery', order: 7, match: (p) => p.startsWith('07-developer-mastery/') },
  { id: 'glossary', label: 'Glossary & Terminology', order: 8, match: (p) => p === 'docs/GLOSSARY.md' },
  {
    id: 'architecture-node',
    label: 'System Architecture',
    order: 9,
    match: (p) => p === 'architecture/NODE_RUNTIME_ARCHITECTURE.md' || p === 'node/README.md' || p === 'node/DOCUMENTATION_COVERAGE.md',
  },
  { id: 'node-volumes', label: 'Node Engineering Volumes (01–08)', order: 10, match: (p) => /^node\/0[1-8]_/.test(p) },
  { id: 'adr-records', label: 'Architecture Decisions (ADRs)', order: 11, match: (p) => p.startsWith('node/appendices/ADR/') },
  { id: 'api-contracts', label: 'API, RPC, Rosetta & CLI', order: 12, match: (p) => p.startsWith('api/') },
  {
    id: 'testing-qa',
    label: 'Verification & Test Evidence',
    order: 14,
    match: (p) => p.startsWith('tests/') || p === 'node/appendices/TESTING_EVIDENCE.md',
  },
  {
    id: 'ops-security',
    label: 'Operations, Security & Runbooks',
    order: 13,
    match: () => true,
  },
]

export function slugifyHeading(text) {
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

export function classifyDocKind(relPath) {
  if (relPath === 'README.md') return { docKind: 'Academy Overview', audience: 'All Readers' }
  if (relPath === 'docs/GLOSSARY.md') return { docKind: 'Glossary', audience: 'All Readers' }
  if (relPath.startsWith('06-hands-on-guides/')) {
    return { docKind: 'Hands-On Lab', audience: 'Developers & Node Operators' }
  }
  if (relPath === '02-cryptography/00_mathematical_foundations_deep_dive.md') {
    return { docKind: 'Math Deep Dive', audience: 'Developers & Cryptographers' }
  }
  if (/^0[0-7]-/.test(relPath)) {
    return { docKind: 'Curriculum Guide', audience: 'Learners & Developers' }
  }
  if (relPath.startsWith('node/appendices/ADR/')) {
    return { docKind: 'Architecture Decision', audience: 'Architects & Auditors' }
  }
  if (relPath === 'node/appendices/RECOVERY_AND_RUNBOOKS.md' || relPath.startsWith('runbooks/')) {
    return { docKind: 'Incident Runbook', audience: 'Operators & SRE' }
  }
  if (relPath === 'node/appendices/TESTING_EVIDENCE.md' || relPath.startsWith('tests/')) {
    return { docKind: 'Verification & QA', audience: 'QA, Engineers & Auditors' }
  }
  if (relPath.startsWith('api/')) {
    return { docKind: 'API & CLI Reference', audience: 'Developers & Integrators' }
  }
  if (relPath.startsWith('architecture/') || relPath === 'node/README.md' || relPath === 'node/DOCUMENTATION_COVERAGE.md') {
    return { docKind: 'System Architecture', audience: 'Engineers & Architects' }
  }
  if (relPath.startsWith('operations/')) {
    return { docKind: 'Operations Guide', audience: 'Operators & SRE' }
  }
  if (relPath === 'node/appendices/THREAT_MODEL.md') {
    return { docKind: 'Security & Threat Model', audience: 'Security Auditors & Engineers' }
  }
  if (relPath.startsWith('node/')) {
    return { docKind: 'Engineering Reference', audience: 'Core Engineers & Auditors' }
  }
  return { docKind: 'Documentation', audience: 'Developers & Operators' }
}

export function classifyDoc(relPath) {
  for (const rule of SECTION_RULES) {
    if (rule.match(relPath)) {
      return { id: rule.id, label: rule.label, order: rule.order }
    }
  }
  return { id: 'ops-security', label: 'Operations, Security & Runbooks', order: 13 }
}

function titleFromPath(relPath) {
  const base = path.basename(relPath, '.md')
  return base
    .replace(/^\d+[_-]/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function extractVisualMetrics(content) {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
  const diagrams = (normalized.match(/^`{3,}mermaid\b/gm) ?? []).length
  const codeFenceMatches = [...normalized.matchAll(/^`{3,}([^\n]*)\n([\s\S]*?)^`{3,}/gm)]
  let codeBlocks = 0
  let asciiBlueprints = 0
  for (const m of codeFenceMatches) {
    const lang = (m[1] || '').trim().toLowerCase()
    const body = m[2] || ''
    if (lang === 'mermaid') continue
    codeBlocks += 1
    if ((!lang || lang === 'text' || lang === 'plaintext' || lang === 'ascii') &&
        (/[┌┐└┘├┤┬┴┼╔╗╚╝═║▶◀▼▲]|\+[--=+]{3,}\+/.test(body))) {
      asciiBlueprints += 1
    }
  }
  const withoutCode = normalized.replace(/^`{3,}[\s\S]*?^`{3,}/gm, '').replace(/`[^`\n]+`/g, '')
  const tables = (withoutCode.match(/^\|(?:\s*:?-+:?\s*\|)+\s*$/gm) ?? []).length
  const blockEqs = (withoutCode.match(/\$\$[\s\S]+?\$\$/g) ?? []).length
  const inlineEqs = (withoutCode.replace(/\$\$[\s\S]+?\$\$/g, '').match(/\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)/g) ?? []).length
  return {
    diagrams,
    tables,
    equations: blockEqs + inlineEqs,
    codeBlocks,
    asciiBlueprints,
  }
}

export function parseMarkdownMeta(relPath, content) {
  const lines = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n')
  let inFence = false
  let title = ''
  const headings = []
  const seenIds = new Map()
  const bodyLines = []

  for (const line of lines) {
    if (/^(`{3,}|~{3,})/.test(line.trim())) {
      inFence = !inFence
      continue
    }
    if (inFence) continue

    const hMatch = /^(#{1,3})\s+(.+?)\s*#*$/.exec(line)
    if (hMatch) {
      const level = hMatch[1].length
      const rawText = hMatch[2].replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim()
      if (level === 1 && !title) {
        title = rawText
      } else if (level >= 2 && level <= 3) {
        const baseId = slugifyHeading(rawText)
        const count = seenIds.get(baseId) ?? 0
        seenIds.set(baseId, count + 1)
        const id = count === 0 ? baseId : `${baseId}-${count}`
        headings.push({ level, text: rawText, id })
      }
      continue
    }

    const stripped = line
      .replace(/^>\s?/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_~]/g, '')
      .trim()
    if (!stripped || stripped.startsWith('---') || stripped.startsWith('<!')) {
      continue
    }
    if (stripped.startsWith('|')) {
      if (/^[|\s:-]+$/.test(stripped)) continue
      const cellWords = stripped.replace(/\|/g, ' ').replace(/\s+/g, ' ').trim()
      if (cellWords) bodyLines.push(cellWords)
      continue
    }
    bodyLines.push(stripped)
  }

  const plainBody = bodyLines.join(' ')
  const wordCount = plainBody ? plainBody.split(/\s+/).filter(Boolean).length : 0
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220))
  const excerpt = plainBody.slice(0, 180) + (plainBody.length > 180 ? '...' : '')
  const section = classifyDoc(relPath)
  const docClass = classifyDocKind(relPath)
  const visuals = extractVisualMetrics(content)

  return {
    path: relPath,
    title: title || titleFromPath(relPath),
    sectionId: section.id,
    sectionLabel: section.label,
    sectionOrder: section.order,
    docKind: docClass.docKind,
    audience: docClass.audience,
    headings,
    excerpt,
    readingMinutes,
    wordCount,
    visuals,
    searchText: `${title} ${headings.map((h) => h.text).join(' ')} ${plainBody.slice(0, 3200)}`.toLowerCase(),
  }
}

function walkMarkdownFiles(rootDir, currentDir = rootDir, results = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true })
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue
      walkMarkdownFiles(rootDir, path.join(currentDir, entry.name), results)
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      const full = path.join(currentDir, entry.name)
      const rel = path.relative(rootDir, full).replace(/\\/g, '/')
      if (isBlockchainNodeDoc(rel)) {
        results.push({ full, rel })
      }
    }
  }
  return results
}

function docSortKey(doc) {
  const isReadme = path.basename(doc.path).toUpperCase() === 'README.md' ? 0 : 1
  return `${String(doc.sectionOrder).padStart(2, '0')}-${isReadme}-${doc.path.toLowerCase()}`
}

export function collectDocsIndex(rootDir) {
  const files = walkMarkdownFiles(rootDir)
  const docs = files.map(({ full, rel }) => {
    const content = fs.readFileSync(full, 'utf8')
    return parseMarkdownMeta(rel, content)
  })
  docs.sort((a, b) => docSortKey(a).localeCompare(docSortKey(b)))

  const sectionsMap = new Map()
  const totals = {
    words: 0,
    minutes: 0,
    diagrams: 0,
    tables: 0,
    equations: 0,
    codeBlocks: 0,
    asciiBlueprints: 0,
  }

  for (const doc of docs) {
    if (!sectionsMap.has(doc.sectionId)) {
      sectionsMap.set(doc.sectionId, {
        id: doc.sectionId,
        label: doc.sectionLabel,
        order: doc.sectionOrder,
        count: 0,
        words: 0,
        minutes: 0,
        diagrams: 0,
        tables: 0,
        equations: 0,
      })
    }
    const sec = sectionsMap.get(doc.sectionId)
    sec.count += 1
    sec.words += doc.wordCount
    sec.minutes += doc.readingMinutes
    sec.diagrams += doc.visuals.diagrams
    sec.tables += doc.visuals.tables
    sec.equations += doc.visuals.equations

    totals.words += doc.wordCount
    totals.minutes += doc.readingMinutes
    totals.diagrams += doc.visuals.diagrams
    totals.tables += doc.visuals.tables
    totals.equations += doc.visuals.equations
    totals.codeBlocks += doc.visuals.codeBlocks
    totals.asciiBlueprints += doc.visuals.asciiBlueprints
  }

  return {
    generatedAt: new Date().toISOString(),
    totalDocs: docs.length,
    totals,
    sections: Array.from(sectionsMap.values()).sort((a, b) => a.order - b.order),
    docs,
  }
}

function copyDirRecursive(srcDir, destDir) {
  if (!fs.existsSync(srcDir)) return
  fs.mkdirSync(destDir, { recursive: true })
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name)
    const dst = path.join(destDir, entry.name)
    if (entry.isDirectory()) {
      copyDirRecursive(src, dst)
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst)
    }
  }
}

export function createDocsPortalPlugin(rootDir) {
  return {
    name: 'oenexa-docs-portal-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '/').split('?')[0]
        if (cleanUrl === '/docs-index.json') {
          const index = collectDocsIndex(rootDir)
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(index))
          return
        }
        if (cleanUrl.startsWith('/raw/')) {
          const rel = decodeURIComponent(cleanUrl.slice('/raw/'.length)).replace(/\\/g, '/')
          const allowed = rel === 'api/v1/openapi.json' || (rel.toLowerCase().endsWith('.md') && isBlockchainNodeDoc(rel))
          const safeTarget = path.resolve(rootDir, rel)
          if (allowed && safeTarget.startsWith(path.resolve(rootDir) + path.sep) && fs.existsSync(safeTarget) && fs.statSync(safeTarget).isFile()) {
            const ct = rel.endsWith('.json') ? 'application/json; charset=utf-8' : 'text/markdown; charset=utf-8'
            res.setHeader('Content-Type', ct)
            fs.createReadStream(safeTarget).pipe(res)
            return
          }
        }
        if (cleanUrl.startsWith('/visual-lab')) {
          const sub = cleanUrl === '/visual-lab' || cleanUrl === '/visual-lab/' ? 'index.html' : cleanUrl.slice('/visual-lab/'.length)
          const labRoot = path.resolve(rootDir, 'visual-lab')
          const safeTarget = path.resolve(labRoot, sub)
          if (safeTarget.startsWith(labRoot) && fs.existsSync(safeTarget) && fs.statSync(safeTarget).isFile()) {
            const ext = path.extname(safeTarget)
            const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }
            res.setHeader('Content-Type', types[ext] || 'application/octet-stream')
            fs.createReadStream(safeTarget).pipe(res)
            return
          }
        }
        next()
      })
    },
    writeBundle(options) {
      const outDir = options.dir ? path.resolve(options.dir) : path.resolve(rootDir, 'dist')
      const index = collectDocsIndex(rootDir)
      fs.writeFileSync(path.join(outDir, 'docs-index.json'), JSON.stringify(index), 'utf8')

      for (const doc of index.docs) {
        const src = path.join(rootDir, doc.path)
        const dst = path.join(outDir, 'raw', doc.path)
        fs.mkdirSync(path.dirname(dst), { recursive: true })
        fs.copyFileSync(src, dst)
      }

      const openApiSrc = path.join(rootDir, 'api', 'v1', 'openapi.json')
      if (fs.existsSync(openApiSrc)) {
        const openApiDst = path.join(outDir, 'raw', 'api', 'v1', 'openapi.json')
        fs.mkdirSync(path.dirname(openApiDst), { recursive: true })
        fs.copyFileSync(openApiSrc, openApiDst)
      }

      copyDirRecursive(path.join(rootDir, 'visual-lab'), path.join(outDir, 'visual-lab'))
    },
  }
}
