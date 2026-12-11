import React from 'react'
import type { HeadingItem } from '../utils/docPaths'

export interface TableOfContentsProps {
  headings: HeadingItem[]
  onSelectAnchor: (id: string) => void
}

export const TableOfContents: React.FC<TableOfContentsProps> = ({ headings, onSelectAnchor }) => {
  if (!headings || headings.length === 0) {
    return null
  }

  return (
    <aside className="ac-toc" aria-label="On this page">
      <div className="ac-toc-inner">
        <div className="ac-toc-title">On This Page</div>
        <ul className="ac-toc-list">
          {headings.map((h) => (
            <li key={h.id} className={`ac-toc-item level-${h.level}`}>
              <a
                href={`#${h.id}`}
                onClick={(e) => {
                  e.preventDefault()
                  onSelectAnchor(h.id)
                }}
              >
                {h.text}
              </a>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="ac-toc-top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          ↑ Back to Top
        </button>
      </div>
    </aside>
  )
}
