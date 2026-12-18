import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { DocMeta } from '../utils/docPaths'
import { docPathToRoute } from '../utils/routes'
import { CloseIcon, SearchIcon } from './Icons'

export interface SearchResultItem {
  doc: DocMeta
  matchedHeading?: { id: string; text: string }
}

export interface SearchDialogProps {
  open: boolean
  docs: DocMeta[]
  onClose: () => void
  onSelectResult: (docPath: string, anchor?: string) => void
}

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim()
  if (!q) return text
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'))
  return parts.map((part, idx) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={idx} className="ac-search-mark">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  )
}

export const SearchDialog: React.FC<SearchDialogProps> = ({
  open,
  docs,
  onClose,
  onSelectResult,
}) => {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setActiveIndex(0)
      const timer = setTimeout(() => inputRef.current?.focus(), 10)
      return () => clearTimeout(timer)
    }
  }, [open])

  const { groups, flat } = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches: SearchResultItem[] = []

    if (!q) {
      for (const doc of docs.slice(0, 12)) {
        matches.push({ doc })
      }
    } else {
      const scored: Array<{ item: SearchResultItem; score: number; idx: number }> = []
      docs.forEach((doc, idx) => {
        const titleLower = doc.title.toLowerCase()
        const pathNormalized = doc.path.toLowerCase().replace(/[_-]/g, ' ')
        const qNormalized = q.replace(/[_-]/g, ' ')
        const headingHit = doc.headings.find((h) => h.text.toLowerCase().includes(q))
        const titleHit = titleLower.includes(q)
        const pathHit = doc.path.toLowerCase().includes(q) || pathNormalized.includes(qNormalized)
        const bodyHit = doc.searchText.includes(q)

        if (titleHit || headingHit || pathHit || bodyHit) {
          let score = 0
          if (titleLower === q) score += 300
          else if (titleLower.startsWith(q)) score += 220
          else if (titleHit) score += 120
          if (pathHit) score += 60
          if (headingHit) score += 35
          if (doc.sectionLabel.toLowerCase().includes(q)) score += 20
          if (bodyHit) score += 10
          scored.push({
            item: {
              doc,
              matchedHeading:
                !titleHit && headingHit ? { id: headingHit.id, text: headingHit.text } : undefined,
            },
            score,
            idx,
          })
        }
      })
      scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
      for (const entry of scored.slice(0, 24)) {
        matches.push(entry.item)
      }
    }

    const grouped = new Map<string, SearchResultItem[]>()
    for (const item of matches) {
      const label = item.doc.sectionLabel
      const arr = grouped.get(label) ?? []
      arr.push(item)
      grouped.set(label, arr)
    }

    const groupList = Array.from(grouped.entries()).map(([sectionLabel, items]) => ({
      sectionLabel,
      items,
    }))

    const flatOrdered = groupList.flatMap((g) => g.items)
    return { groups: groupList, flat: flatOrdered }
  }, [docs, query])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  if (!open) return null

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (e.key === 'ArrowDown' && flat.length > 0) {
      e.preventDefault()
      setActiveIndex((prev) => (prev + 1) % flat.length)
      return
    }
    if (e.key === 'ArrowUp' && flat.length > 0) {
      e.preventDefault()
      setActiveIndex((prev) => (prev - 1 + flat.length) % flat.length)
      return
    }
    if (e.key === 'Enter' && flat.length > 0) {
      e.preventDefault()
      const chosen = flat[activeIndex] ?? flat[0]
      if (chosen) {
        onSelectResult(chosen.doc.path, chosen.matchedHeading?.id)
        onClose()
      }
    }
  }

  let runningFlatIdx = -1

  return (
    <div
      className="ac-search-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Search documentation"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div className="ac-search-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ac-search-modal-head">
          <SearchIcon size={18} />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chapters, RPC methods, BFT, ML-DSA-65, runbooks..."
            className="ac-search-modal-input"
            aria-label="Search Academy and Reference documentation"
          />
          <button
            type="button"
            className="ac-icon-btn"
            onClick={onClose}
            aria-label="Close search dialog"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="ac-search-results">
          {groups.length > 0 ? (
            groups.map((grp) => (
              <div key={grp.sectionLabel}>
                <h3 className="ac-search-group-label">{grp.sectionLabel}</h3>
                <div role="listbox" aria-label={grp.sectionLabel}>
                  {grp.items.map((item) => {
                    runningFlatIdx += 1
                    const idx = runningFlatIdx
                    const isActive = idx === activeIndex
                    const route = docPathToRoute(item.doc.path, item.matchedHeading?.id)
                    return (
                      <button
                        key={item.doc.path}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        className={`ac-search-item ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          onSelectResult(item.doc.path, item.matchedHeading?.id)
                          onClose()
                        }}
                      >
                        <div className="ac-search-item-top">
                          <span className="ac-search-item-title">
                            {highlightMatch(item.doc.title, query)}
                          </span>
                          {item.doc.docKind && <span className="ac-chip">{item.doc.docKind}</span>}
                        </div>
                        {item.matchedHeading && (
                          <div className="ac-search-item-meta">
                            <span>Heading: {highlightMatch(item.matchedHeading.text, query)}</span>
                          </div>
                        )}
                        <div className="ac-search-item-meta">
                          <span>{highlightMatch(route, query)}</span>
                          <span>
                            {item.doc.path} · {item.doc.visuals.diagrams} diag · {item.doc.visuals.tables} tbl
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          ) : (
            <div className="ac-search-empty">
              No matching documents found for &ldquo;{query}&rdquo;.
            </div>
          )}
        </div>

        <div className="ac-search-footer">
          <span>Use Arrow keys to select, Enter to jump to route</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  )
}
