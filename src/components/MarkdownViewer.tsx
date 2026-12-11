import React, { useEffect, useMemo, useRef } from 'react'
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
import { resolveDocLink, slugifyHeading, type DocMeta } from '../utils/docPaths'

hljs.registerLanguage('bash', bash)
hljs.registerLanguage('sh', bash)
hljs.registerLanguage('shell', bash)
hljs.registerLanguage('css', css)
hljs.registerLanguage('diff', diff)
hljs.registerLanguage('dockerfile', dockerfile)
hljs.registerLanguage('go', go)
hljs.registerLanguage('golang', go)
hljs.registerLanguage('ini', ini)
hljs.registerLanguage('toml', ini)
hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('js', javascript)
hljs.registerLanguage('json', json)
hljs.registerLanguage('markdown', markdownLang)
hljs.registerLanguage('md', markdownLang)
hljs.registerLanguage('plaintext', plaintext)
hljs.registerLanguage('text', plaintext)
hljs.registerLanguage('powershell', powershell)
hljs.registerLanguage('pwsh', powershell)
hljs.registerLanguage('python', python)
hljs.registerLanguage('py', python)
hljs.registerLanguage('rust', rust)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('ts', typescript)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('html', xml)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('yml', yaml)

export interface MarkdownViewerProps {
  doc: DocMeta
  markdown: string
  loading: boolean
  error: string | null
  prevDoc: DocMeta | null
  nextDoc: DocMeta | null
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

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach((b) => {
    bin += String.fromCharCode(b)
  })
  return btoa(bin)
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({
  doc,
  markdown,
  loading,
  error,
  prevDoc,
  nextDoc,
  onSelectDoc,
  onSelectAnchor,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)

  const sanitizedHtml = useMemo(() => {
    if (!markdown) return ''
    const seenIds = new Map<string, number>()

    const renderer = new Marked({
      gfm: true,
      breaks: false,
      renderer: {
        heading({ tokens, depth }) {
          const renderedText = this.parser.parseInline(tokens)
          const base = slugifyHeading(renderedText)
          const count = seenIds.get(base) ?? 0
          seenIds.set(base, count + 1)
          const id = count === 0 ? base : `${base}-${count}`
          return `<h${depth} id="${escapeHtml(id)}">${renderedText}</h${depth}>\n`
        },
        code({ text, lang }) {
          const cleanLang = (lang || '').trim().toLowerCase()
          if (cleanLang === 'mermaid') {
            const payload = encodeBase64Utf8(text)
            return `<div class="ac-mermaid" data-mermaid="${escapeHtml(payload)}"><pre class="ac-mermaid-fallback"><code>${escapeHtml(text)}</code></pre></div>\n`
          }
          let highlighted = ''
          if (cleanLang && hljs.getLanguage(cleanLang)) {
            highlighted = hljs.highlight(text, { language: cleanLang }).value
          } else {
            highlighted = hljs.highlightAuto(text).value
          }
          const label = cleanLang || 'text'
          return `<div class="ac-code-wrap"><div class="ac-code-head"><span class="ac-code-lang">${escapeHtml(label)}</span><button type="button" class="ac-copy-btn" data-copy="true">Copy</button></div><pre><code class="hljs language-${escapeHtml(label)}">${highlighted}</code></pre></div>\n`
        },
        table(token) {
          const headCells = token.header
            .map((cell) => `<th>${this.parser.parseInline(cell.tokens)}</th>`)
            .join('')
          const bodyRows = token.rows
            .map(
              (row) =>
                `<tr>${row.map((cell) => `<td>${this.parser.parseInline(cell.tokens)}</td>`).join('')}</tr>`
            )
            .join('')
          return `<div class="ac-table-wrap"><table><thead><tr>${headCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>\n`
        },
      },
    })

    const rawHtml = renderer.parse(markdown) as string
    return DOMPurify.sanitize(rawHtml, {
      ADD_TAGS: ['button'],
      ADD_ATTR: ['data-mermaid', 'data-copy', 'target', 'rel', 'class', 'id', 'type'],
    })
  }, [markdown])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !sanitizedHtml) return

    let cancelled = false
    const mermaidNodes = Array.from(el.querySelectorAll<HTMLElement>('.ac-mermaid[data-mermaid]'))
    if (mermaidNodes.length === 0) return

    import('mermaid')
      .then(async (mod) => {
        if (cancelled) return
        const mermaid = mod.default
        mermaid.initialize({
          startOnLoad: false,
          theme: 'dark',
          securityLevel: 'strict',
        })
        for (let i = 0; i < mermaidNodes.length; i += 1) {
          const node = mermaidNodes[i]
          const encoded = node.getAttribute('data-mermaid')
          if (!encoded) continue
          try {
            const source = decodeBase64Utf8(encoded)
            const id = `ac-mmd-${Date.now()}-${i}`
            const { svg } = await mermaid.render(id, source)
            if (!cancelled) {
              node.innerHTML = svg
            }
          } catch {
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
  }, [sanitizedHtml])

  const handleContentClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const copyBtn = target.closest('button[data-copy="true"]') as HTMLButtonElement | null
    if (copyBtn) {
      const wrap = copyBtn.closest('.ac-code-wrap')
      const codeEl = wrap?.querySelector('pre code')
      if (codeEl?.textContent && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(codeEl.textContent)
        copyBtn.textContent = 'Copied!'
        setTimeout(() => {
          copyBtn.textContent = 'Copy'
        }, 1600)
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

  return (
    <article className="ac-article">
      <div className="ac-breadcrumb">
        <span className="ac-crumb-section">{doc.sectionLabel}</span>
        <span aria-hidden="true">/</span>
        <code className="ac-crumb-path">{doc.path}</code>
        <span className="ac-crumb-meta">{doc.readingMinutes} min read</span>
      </div>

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
