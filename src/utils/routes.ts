import type { DocMeta } from './docPaths'

export type LabId =
  | 'blockchain'
  | 'tokenomics'
  | 'fees'
  | 'trie'
  | 'bft'
  | 'privacy'
  | 'devlab'

export const LAB_IDS: readonly LabId[] = [
  'blockchain',
  'tokenomics',
  'fees',
  'trie',
  'bft',
  'privacy',
  'devlab',
] as const

export const LAB_CATALOG: Array<{
  id: LabId
  number: string
  title: string
  shortTitle: string
  summary: string
  chaptersLabel: string
  relatedDocPath: string
}> = [
  {
    id: 'blockchain',
    number: 'Lab 01',
    title: 'Blockchain, Hashing & ML-DSA-65 Lattice',
    shortTitle: '1. Blockchain & Hash',
    summary:
      'Tamper with block transactions, inspect 256-bit SHA-3-256 avalanche bit-flips, derive onxc addresses, trace Keccak sponge capacity, and trigger ML-DSA-65 rejection aborts.',
    chaptersLabel: 'Ch. 1, Ch. 3, Ch. 4',
    relatedDocPath: '02-cryptography/01_hashing_and_addresses.md',
  },
  {
    id: 'tokenomics',
    number: 'Lab 02',
    title: 'ONXC Tokenomics, Halving & APY',
    shortTitle: '2. ONXC Tokenomics',
    summary:
      'Scrub block heights from 0 to 8,000,000+, watch emission approach the 100M ONXC hard cap, convert integer nano-ONXC, and estimate staking APY.',
    chaptersLabel: 'Ch. 2',
    relatedDocPath: '01-foundations/02_what_is_onxc_coin_and_tokenomics.md',
  },
  {
    id: 'fees',
    number: 'Lab 03',
    title: 'EIP-1559 BaseFee & Mempool Priority Heap',
    shortTitle: '3. Mempool & Gas',
    summary:
      'Drag block utilization around the 250M gas target, simulate spam spikes, split burned BaseFee vs validator tips, and step through FIFO tie-breaking in the mempool heap.',
    chaptersLabel: 'Ch. 5, Ch. 6',
    relatedDocPath: '03-transactions-and-state/02_mempool_and_dynamic_fees.md',
  },
  {
    id: 'trie',
    number: 'Lab 04',
    title: '256-Bit Sparse Merkle Trie Proofs',
    shortTitle: '4. Merkle Trie',
    summary:
      'Modify account balances to recompute live SHA-3-256 Merkle sibling paths, inspect empty zeroHash non-membership proofs, and verify order independence.',
    chaptersLabel: 'Ch. 7',
    relatedDocPath: '03-transactions-and-state/03_state_and_sparse_merkle_trie.md',
  },
  {
    id: 'bft',
    number: 'Lab 05',
    title: 'BFT Quorum, Finality & Slashing',
    shortTitle: '5. BFT & Staking',
    summary:
      'Cycle validators through Honest, Offline, and Double-Sign states, advance Propose -> Prevote -> Precommit -> Commit rounds, trigger 10% slashing, and calculate delegator payouts.',
    chaptersLabel: 'Ch. 8, Ch. 9',
    relatedDocPath: '04-consensus-and-validators/01_bft_consensus_and_finality.md',
  },
  {
    id: 'privacy',
    number: 'Lab 06',
    title: 'Turnstile Privacy Pool & OenexaVM',
    shortTitle: '6. Privacy & VM',
    summary:
      'Shield and unshield ONXC notes while verifying Transparent + Shielded == TotalSupply, replay a spent nullifier to watch rejection, and trace OenexaVM gas rollbacks.',
    chaptersLabel: 'Ch. 10, Ch. 11',
    relatedDocPath: '05-privacy-contracts-and-scaling/01_shielded_privacy_pool.md',
  },
  {
    id: 'devlab',
    number: 'Lab 07',
    title: 'DeFi AMM, Reentrancy & UTXO vs Account',
    shortTitle: '7. Dev Path & DeFi',
    summary:
      'Execute constant-product x * y = k swaps, compare Checks-Effects-Interactions against reentrancy drains, and contrast UTXO change outputs with ONX account updates.',
    chaptersLabel: 'Stages 3, 8, 9',
    relatedDocPath: '07-developer-mastery/06_defi_primitives_amm_oracles_staking.md',
  },
]

const MODULE_PREFIX_TO_SLUG: Record<string, string> = {
  '00-developer-roadmap': 'roadmap',
  '01-foundations': 'foundations',
  '02-cryptography': 'cryptography',
  '03-transactions-and-state': 'transactions',
  '04-consensus-and-validators': 'consensus',
  '05-privacy-contracts-and-scaling': 'privacy-scaling',
  '06-hands-on-guides': 'hands-on',
  '07-developer-mastery': 'mastery',
}

const SLUG_TO_MODULE_PREFIX: Record<string, string> = Object.fromEntries(
  Object.entries(MODULE_PREFIX_TO_SLUG).map(([k, v]) => [v, k])
)

const SPECIAL_REFERENCE_SLUGS: Record<string, string> = {
  'docs/GLOSSARY.md': 'glossary',
}

const LEGACY_ROOT_DOC_ALIASES: Record<string, string> = {
  'GLOSSARY.md': 'docs/GLOSSARY.md',
  'API.md': 'api/README.md',
  'docs/API.md': 'api/README.md',
  'ARCHITECTURE.md': 'architecture/NODE_RUNTIME_ARCHITECTURE.md',
  'docs/ARCHITECTURE.md': 'architecture/NODE_RUNTIME_ARCHITECTURE.md',
  'OPERATIONS.md': 'operations/NODE_OPERATIONS_GUIDE.md',
  'docs/OPERATIONS.md': 'operations/NODE_OPERATIONS_GUIDE.md',
  'RUNBOOK.md': 'runbooks/RB-001-service-degradation.md',
  'docs/RUNBOOK.md': 'runbooks/RB-001-service-degradation.md',
}

const REFERENCE_SLUG_TO_PATH: Record<string, string> = {
  glossary: 'docs/GLOSSARY.md',
  'api-overview': 'api/README.md',
  'architecture-overview': 'architecture/NODE_RUNTIME_ARCHITECTURE.md',
  'operations-overview': 'operations/NODE_OPERATIONS_GUIDE.md',
  'runbook-overview': 'runbooks/RB-001-service-degradation.md',
}

export function isCurriculumDoc(docPath: string): boolean {
  if (docPath === 'README.md') return true
  return /^0[0-7]-/.test(docPath)
}

export function isReferenceDoc(docPath: string): boolean {
  return !isCurriculumDoc(docPath)
}

export function docPathToRoute(docPath: string, anchor?: string): string {
  const normalizedDocPath = LEGACY_ROOT_DOC_ALIASES[docPath] ?? docPath
  const hash = anchor ? `#${anchor.replace(/^#/, '')}` : ''
  if (normalizedDocPath === 'README.md') {
    return `/learn/overview/academy-guide${hash}`
  }

  const parts = normalizedDocPath.split('/')
  if (parts.length === 2 && MODULE_PREFIX_TO_SLUG[parts[0]]) {
    const modSlug = MODULE_PREFIX_TO_SLUG[parts[0]]
    const chSlug = parts[1].replace(/\.md$/i, '')
    return `/learn/${modSlug}/${chSlug}${hash}`
  }

  if (SPECIAL_REFERENCE_SLUGS[normalizedDocPath]) {
    return `/reference/${SPECIAL_REFERENCE_SLUGS[normalizedDocPath]}${hash}`
  }

  return `/reference/${normalizedDocPath.replace(/\.md$/i, '')}${hash}`
}

export function normalizeLabId(raw?: string | null): LabId {
  const cleaned = (raw || '').trim().toLowerCase()
  if ((LAB_IDS as readonly string[]).includes(cleaned)) {
    return cleaned as LabId
  }
  return 'blockchain'
}

export type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'labs'; labId: LabId }
  | { kind: 'reference-index' }
  | { kind: 'doc'; area: 'learn' | 'reference'; docPath: string; anchor?: string }
  | { kind: 'not-found'; pathname: string }

export function resolveDocBySlug(pathname: string, docs: DocMeta[]): string | null {
  const clean = pathname.replace(/\/+$/, '') || '/'
  if (clean.startsWith('/learn/')) {
    const rest = clean.slice('/learn/'.length)
    if (rest === 'overview/academy-guide' || rest === 'overview/readme') {
      return docs.some((d) => d.path === 'README.md') ? 'README.md' : null
    }
    const slashIdx = rest.indexOf('/')
    if (slashIdx <= 0) return null
    const modSlug = rest.slice(0, slashIdx)
    const chSlug = rest.slice(slashIdx + 1)
    const dirPrefix = SLUG_TO_MODULE_PREFIX[modSlug] ?? modSlug
    const candidate = `${dirPrefix}/${chSlug}.md`
    const found =
      docs.find((d) => d.path === candidate) ||
      docs.find((d) => d.path.toLowerCase() === candidate.toLowerCase())
    return found ? found.path : null
  }

  if (clean.startsWith('/reference/')) {
    const rest = decodeURIComponent(clean.slice('/reference/'.length))
    if (REFERENCE_SLUG_TO_PATH[rest.toLowerCase()]) {
      return REFERENCE_SLUG_TO_PATH[rest.toLowerCase()]
    }
    const withMd = rest.toLowerCase().endsWith('.md') ? rest : `${rest}.md`
    const found =
      docs.find((d) => d.path === withMd) ||
      docs.find((d) => d.path.toLowerCase() === withMd.toLowerCase())
    return found ? found.path : null
  }

  return null
}

export function parseRoute(pathname: string, hash: string, docs: DocMeta[]): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/'
  const anchor = hash ? hash.replace(/^#/, '') : undefined

  if (clean === '/' || clean === '/index.html') {
    return { kind: 'home' }
  }

  if (clean === '/labs') {
    return { kind: 'labs', labId: anchor ? normalizeLabId(anchor) : 'blockchain' }
  }

  if (clean.startsWith('/labs/')) {
    const labSlug = clean.slice('/labs/'.length)
    return { kind: 'labs', labId: normalizeLabId(labSlug) }
  }

  if (clean === '/learn') {
    return {
      kind: 'doc',
      area: 'learn',
      docPath: '01-foundations/01_what_is_blockchain_and_oenexa.md',
    }
  }

  if (clean === '/reference') {
    return { kind: 'reference-index' }
  }

  if (clean.startsWith('/learn/') || clean.startsWith('/reference/')) {
    const docPath = resolveDocBySlug(clean, docs)
    if (docPath) {
      return {
        kind: 'doc',
        area: clean.startsWith('/reference/') ? 'reference' : 'learn',
        docPath,
        anchor,
      }
    }
    return { kind: 'not-found', pathname: clean }
  }

  return { kind: 'not-found', pathname: clean }
}

/** Resolve legacy ?doc=..., .md paths, or /visual-lab/ links into canonical SPA paths. */
export function resolveLegacyRedirect(
  search: string,
  pathname: string,
  hash: string
): string | null {
  const params = new URLSearchParams(search)
  const q = params.get('doc')
  const anchor = hash ? hash.replace(/^#/, '') : ''

  if (q && q.trim()) {
    const docPath = q.trim().replace(/^\/+/, '')
    return docPathToRoute(docPath, anchor || undefined)
  }

  const clean = pathname.replace(/^\/+/, '')
  if (clean && clean.toLowerCase().endsWith('.md') && !pathname.startsWith('/reference/') && !pathname.startsWith('/learn/')) {
    return docPathToRoute(clean, anchor || undefined)
  }

  if (pathname.startsWith('/visual-lab')) {
    const lab = normalizeLabId(anchor)
    return `/labs/${lab}`
  }

  return null
}

/** Compute page title and meta description for the current route. */
export function getRouteMeta(
  route: ParsedRoute,
  docs: DocMeta[]
): { title: string; description: string } {
  const baseTitle = 'OENEXA Academy'

  if (route.kind === 'home') {
    return {
      title: `${baseTitle} — Learn ONX Chain, ONXC & oenexa-node`,
      description:
        'Learn ONX Chain from first principles to running an oenexa-node: post-quantum cryptography, ONXC tokenomics, BFT consensus, Sparse Merkle Tries, and 7 interactive visual labs.',
    }
  }

  if (route.kind === 'labs') {
    const lab = LAB_CATALOG.find((l) => l.id === route.labId) ?? LAB_CATALOG[0]
    return {
      title: `${lab.title} | ${baseTitle} Visual Labs`,
      description: lab.summary,
    }
  }

  if (route.kind === 'reference-index') {
    return {
      title: `Node, API & Operations Reference | ${baseTitle}`,
      description:
        'Code-backed technical reference for oenexa-node architecture, JSON-RPC 2.0, Rosetta 1.4.14, CLI, operations, runbooks, ADRs, and the ONX Chain glossary.',
    }
  }

  if (route.kind === 'doc') {
    const doc = docs.find((d) => d.path === route.docPath)
    if (doc) {
      return {
        title: `${doc.title} | ${baseTitle}`,
        description:
          doc.excerpt ||
          `${doc.sectionLabel} documentation for ONX Chain, ONXC, and oenexa-node.`,
      }
    }
  }

  return {
    title: `Page Not Found | ${baseTitle}`,
    description: 'The requested OENEXA Academy document route was not found.',
  }
}

export function getRelatedLabForDoc(docPath: string): (typeof LAB_CATALOG)[number] {
  if (docPath.startsWith('01-foundations/02_')) return LAB_CATALOG[1]
  if (docPath.startsWith('02-cryptography/')) return LAB_CATALOG[0]
  if (docPath.startsWith('03-transactions-and-state/03_')) return LAB_CATALOG[3]
  if (docPath.startsWith('03-transactions-and-state/')) return LAB_CATALOG[2]
  if (docPath.startsWith('04-consensus-and-validators/')) return LAB_CATALOG[4]
  if (docPath.startsWith('05-privacy-contracts-and-scaling/')) return LAB_CATALOG[5]
  if (docPath.startsWith('07-developer-mastery/')) return LAB_CATALOG[6]
  return LAB_CATALOG[0]
}
