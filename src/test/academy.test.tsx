import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import path from 'node:path'
import { collectDocsIndex } from '../../scripts/docsBuilder.mjs'
import { resolveDocLink, slugifyHeading } from '../utils/docPaths'
import { App, parseInitialDocParam } from '../App'

describe('OENEXA Academy Portal Suite', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('collects complete documentation corpus cleanly', () => {
    const index = collectDocsIndex(path.resolve(process.cwd()))
    expect(index.totalDocs).toBeGreaterThanOrEqual(85)
    expect(index.docs.some((d) => d.path === 'README.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'GLOSSARY.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'node/README.md')).toBe(true)
    expect(index.docs.some((d) => d.path === 'api/JSON_RPC_REFERENCE.md')).toBe(true)
  })

  it('resolves relative doc, anchor, visual-lab, and external links accurately', () => {
    expect(slugifyHeading('Module 2: `ML-DSA-65` Math & Security')).toBe(
      'module-2-ml-dsa-65-math-security'
    )

    expect(
      resolveDocLink(
        '02-cryptography/02_post_quantum_signatures_mldsa65.md',
        '../01-foundations/02_what_is_onxc_coin_and_tokenomics.md#halving'
      )
    ).toEqual({
      kind: 'doc',
      path: '01-foundations/02_what_is_onxc_coin_and_tokenomics.md',
      anchor: 'halving',
    })

    expect(resolveDocLink('README.md', './visual-lab/index.html#blockchain')).toEqual({
      kind: 'asset',
      url: '/visual-lab/index.html#blockchain',
    })

    expect(resolveDocLink('README.md', 'https://explorer.oenexa.com/')).toEqual({
      kind: 'external',
      href: 'https://explorer.oenexa.com/',
    })

    expect(parseInitialDocParam('?doc=api/JSON_RPC_REFERENCE.md', '/')).toBe(
      'api/JSON_RPC_REFERENCE.md'
    )
  })

  it('renders Academy landing, searches docs, and loads Markdown content', async () => {
    const realIndex = collectDocsIndex(path.resolve(process.cwd()))
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/docs-index.json') {
        return { ok: true, json: async () => realIndex } as Response
      }
      if (url.startsWith('/raw/')) {
        return {
          ok: true,
          text: async () => '# OENEXA JSON-RPC Spec\n\n## Chain Methods\n\nCall `onxc_chainInfo`.',
        } as Response
      }
      return { ok: false, status: 404, text: async () => 'Not found' } as Response
    })

    render(<App />)

    await waitFor(() => {
      expect(
        screen.getByText(/Master Post-Quantum Layer-1 Blockchain Engineering/i)
      ).toBeInTheDocument()
    })

    const searchInput = screen.getByLabelText('Search documentation')
    fireEvent.change(searchInput, { target: { value: 'JSON-RPC' } })
    const match = await screen.findByText(/api\/JSON_RPC_REFERENCE\.md/i)
    fireEvent.click(match)

    await waitFor(() => {
      expect(screen.getByText('OENEXA JSON-RPC Spec')).toBeInTheDocument()
    })
    expect(fetchSpy).toHaveBeenCalled()
  })
})
