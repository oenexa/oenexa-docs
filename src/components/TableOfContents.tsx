import React, { useEffect, useState } from 'react'
import type { HeadingItem } from '../utils/docPaths'
import { ArrowUpIcon, CheckCircleIcon } from './Icons'

export interface TableOfContentsProps {
  headings: HeadingItem[]
  isCompleted: boolean
  onToggleComplete: () => void
  onSelectAnchor: (id: string) => void
  showCompleteButton?: boolean
}

export function computeActiveHeadingId(
  headings: HeadingItem[],
  scrollY: number,
  offsetTop = 120
): string | null {
  if (!headings || headings.length === 0 || typeof document === 'undefined') return null
  let activeId = headings[0].id
  for (const h of headings) {
    const el = document.getElementById(h.id)
    if (!el) continue
    const top = el.getBoundingClientRect().top + scrollY
    if (top - offsetTop <= scrollY) {
      activeId = h.id
    }
  }
  return activeId
}

export const TableOfContents: React.FC<TableOfContentsProps> = ({
  headings,
  isCompleted,
  onToggleComplete,
  onSelectAnchor,
  showCompleteButton = true,
}) => {
  const [activeId, setActiveId] = useState<string | null>(headings[0]?.id ?? null)

  useEffect(() => {
    setActiveId(headings[0]?.id ?? null)
  }, [headings])

  useEffect(() => {
    if (!headings || headings.length === 0) return

    const updateActive = () => {
      const next = computeActiveHeadingId(headings, window.scrollY)
      if (next) setActiveId(next)
    }

    updateActive()

    let observer: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          const visible = entries
            .filter((entry) => entry.isIntersecting)
            .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
          if (visible[0]?.target?.id) {
            setActiveId(visible[0].target.id)
          }
        },
        { rootMargin: '-96px 0px -65% 0px', threshold: 0 }
      )

      for (const h of headings) {
        const el = document.getElementById(h.id)
        if (el) observer.observe(el)
      }
    }

    window.addEventListener('scroll', updateActive, { passive: true })
    return () => {
      observer?.disconnect()
      window.removeEventListener('scroll', updateActive)
    }
  }, [headings])

  return (
    <aside className="ac-toc" aria-label="On this page">
      <div className="ac-toc-inner">
        {showCompleteButton && (
          <button
            type="button"
            className={`ac-btn full ${isCompleted ? 'secondary' : 'primary'}`}
            onClick={onToggleComplete}
            aria-pressed={isCompleted}
          >
            <CheckCircleIcon size={17} />
            <span>{isCompleted ? 'Chapter Completed' : 'Mark Chapter Complete'}</span>
          </button>
        )}

        {headings.length > 0 && (
          <>
            <div className="ac-toc-title">On This Page</div>
            <ul className="ac-toc-list">
              {headings.map((h) => {
                const isActive = activeId === h.id
                return (
                  <li key={h.id} className={`ac-toc-item level-${h.level}`}>
                    <a
                      href={`#${h.id}`}
                      className={isActive ? 'active' : undefined}
                      aria-current={isActive ? 'location' : undefined}
                      onClick={(e) => {
                        e.preventDefault()
                        setActiveId(h.id)
                        onSelectAnchor(h.id)
                      }}
                    >
                      {h.text}
                    </a>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        <button
          type="button"
          className="ac-btn ghost full"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowUpIcon size={16} />
          <span>Back to Top</span>
        </button>
      </div>
    </aside>
  )
}

export const MobileOutline: React.FC<TableOfContentsProps> = ({
  headings,
  isCompleted,
  onToggleComplete,
  onSelectAnchor,
  showCompleteButton = true,
}) => {
  return (
    <div className="ac-mobile-outline">
      <div className="ac-toc-inner">
        {showCompleteButton && (
          <button
            type="button"
            className={`ac-btn full ${isCompleted ? 'secondary' : 'primary'}`}
            onClick={onToggleComplete}
            aria-pressed={isCompleted}
          >
            <CheckCircleIcon size={17} />
            <span>{isCompleted ? 'Chapter Completed' : 'Mark Chapter Complete'}</span>
          </button>
        )}
        {headings.length > 0 && (
          <details>
            <summary className="ac-toc-title" style={{ cursor: 'pointer' }}>
              On This Page ({headings.length} sections)
            </summary>
            <ul className="ac-toc-list" style={{ marginTop: '0.65rem' }}>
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
          </details>
        )}
      </div>
    </div>
  )
}
