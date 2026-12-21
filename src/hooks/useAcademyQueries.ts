import { useContext } from 'react'
import { QueryClientContext, useQuery } from '@tanstack/react-query'
import { academyQueryClient } from '../lib/queryClient'
import type { DocsIndex } from '../utils/docPaths'

async function fetchDocsIndex(): Promise<DocsIndex> {
  const res = await fetch('/docs-index.json')
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }
  return (await res.json()) as DocsIndex
}

async function fetchDocMarkdown(docPath: string): Promise<string> {
  const res = await fetch(`/raw/${docPath}`)
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }
  return res.text()
}

export function useDocsIndexQuery() {
  const client = useContext(QueryClientContext) ?? academyQueryClient
  return useQuery<DocsIndex>(
    {
      queryKey: ['academy', 'docs-index'],
      queryFn: fetchDocsIndex,
      staleTime: 5 * 60_000,
    },
    client,
  )
}

export function useDocMarkdownQuery(docPath: string | null) {
  const client = useContext(QueryClientContext) ?? academyQueryClient
  return useQuery<string>(
    {
      queryKey: ['academy', 'doc-raw', docPath],
      queryFn: () => fetchDocMarkdown(docPath!),
      enabled: Boolean(docPath),
      staleTime: 2 * 60_000,
    },
    client,
  )
}
