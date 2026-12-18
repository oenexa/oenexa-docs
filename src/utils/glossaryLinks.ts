export interface GlossaryTermEntry {
  term: string
  sectionAnchor: string
  href: string
}

const GLOSSARY_ENTRIES: GlossaryTermEntry[] = [
  { term: 'Sparse Merkle Trie', sectionAnchor: '3-transactions-tokenomics-state-storage', href: '/reference/glossary#3-transactions-tokenomics-state-storage' },
  { term: 'Byzantine Fault Tolerance', sectionAnchor: '1-network-blocks-bft-consensus', href: '/reference/glossary#1-network-blocks-bft-consensus' },
  { term: 'ML-DSA-65', sectionAnchor: '2-post-quantum-cryptography-keystore', href: '/reference/glossary#2-post-quantum-cryptography-keystore' },
  { term: 'ML-KEM-768', sectionAnchor: '2-post-quantum-cryptography-keystore', href: '/reference/glossary#2-post-quantum-cryptography-keystore' },
  { term: 'SHA-3-256', sectionAnchor: '2-post-quantum-cryptography-keystore', href: '/reference/glossary#2-post-quantum-cryptography-keystore' },
  { term: 'Argon2id', sectionAnchor: '2-post-quantum-cryptography-keystore', href: '/reference/glossary#2-post-quantum-cryptography-keystore' },
  { term: 'nano-ONXC', sectionAnchor: '3-transactions-tokenomics-state-storage', href: '/reference/glossary#3-transactions-tokenomics-state-storage' },
  { term: 'NullifierSet', sectionAnchor: '4-privacy-engine-smart-contracts-external-apis', href: '/reference/glossary#4-privacy-engine-smart-contracts-external-apis' },
  { term: 'Rejection Sampling', sectionAnchor: '2-post-quantum-cryptography-keystore', href: '/reference/glossary#2-post-quantum-cryptography-keystore' },
  { term: 'Equivocation', sectionAnchor: '1-network-blocks-bft-consensus', href: '/reference/glossary#1-network-blocks-bft-consensus' },
  { term: 'Viewing Key', sectionAnchor: '4-privacy-engine-smart-contracts-external-apis', href: '/reference/glossary#4-privacy-engine-smart-contracts-external-apis' },
  { term: 'Rosetta API', sectionAnchor: '4-privacy-engine-smart-contracts-external-apis', href: '/reference/glossary#4-privacy-engine-smart-contracts-external-apis' },
  { term: 'Turnstile', sectionAnchor: '4-privacy-engine-smart-contracts-external-apis', href: '/reference/glossary#4-privacy-engine-smart-contracts-external-apis' },
  { term: 'OenexaVM', sectionAnchor: '4-privacy-engine-smart-contracts-external-apis', href: '/reference/glossary#4-privacy-engine-smart-contracts-external-apis' },
  { term: 'StateRoot', sectionAnchor: '3-transactions-tokenomics-state-storage', href: '/reference/glossary#3-transactions-tokenomics-state-storage' },
  { term: 'BaseFee', sectionAnchor: '3-transactions-tokenomics-state-storage', href: '/reference/glossary#3-transactions-tokenomics-state-storage' },
  { term: 'Priority Tip', sectionAnchor: '3-transactions-tokenomics-state-storage', href: '/reference/glossary#3-transactions-tokenomics-state-storage' },
]

const SKIP_TAGS = new Set(['A', 'CODE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'BUTTON', 'SCRIPT', 'STYLE', 'SVG'])

/**
 * Link the first plain-text mention of glossary terms inside a curriculum lesson DOM container
 * without modifying code blocks, headings, math, diagrams, tables, or existing links.
 */
export function annotateGlossaryTermsInContainer(container: HTMLElement): void {
  const linkedTerms = new Set<string>()
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT)
  const textNodes: Text[] = []

  let current: Node | null = walker.nextNode()
  while (current) {
    const parent = current.parentElement
    if (
      parent &&
      !SKIP_TAGS.has(parent.tagName) &&
      !parent.closest('a, code, pre, h1, h2, h3, h4, button, svg, .katex, .ac-diagram-card, .ac-table-card, .ac-math-block')
    ) {
      if (current.nodeValue && current.nodeValue.trim().length > 2) {
        textNodes.push(current as Text)
      }
    }
    current = walker.nextNode()
  }

  for (const node of textNodes) {
    const text = node.nodeValue
    if (!text) continue

    let matchedEntry: GlossaryTermEntry | null = null
    let matchIndex = -1
    let matchLen = 0

    for (const entry of GLOSSARY_ENTRIES) {
      if (linkedTerms.has(entry.term)) continue
      const escaped = entry.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const rx = new RegExp(`(?<![A-Za-z0-9-])${escaped}(?![A-Za-z0-9-])`, 'i')
      const m = rx.exec(text)
      if (m && (matchIndex === -1 || m.index < matchIndex)) {
        matchedEntry = entry
        matchIndex = m.index
        matchLen = m[0].length
      }
    }

    if (!matchedEntry || matchIndex < 0) continue
    linkedTerms.add(matchedEntry.term)

    const before = text.slice(0, matchIndex)
    const hit = text.slice(matchIndex, matchIndex + matchLen)
    const after = text.slice(matchIndex + matchLen)

    const frag = document.createDocumentFragment()
    if (before) frag.appendChild(document.createTextNode(before))
    const link = document.createElement('a')
    link.href = matchedEntry.href
    link.className = 'ac-glossary-link'
    link.setAttribute('data-glossary-link', matchedEntry.href)
    link.title = `View "${matchedEntry.term}" definition in ONX Chain Glossary`
    link.textContent = hit
    frag.appendChild(link)
    if (after) frag.appendChild(document.createTextNode(after))

    node.parentNode?.replaceChild(frag, node)
  }
}
