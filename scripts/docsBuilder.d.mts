import type { DocsIndex, DocMeta } from '../src/utils/docPaths'

export function slugifyHeading(text: string): string
export function classifyDoc(relPath: string): { id: string; label: string; order: number }
export function parseMarkdownMeta(relPath: string, content: string): DocMeta
export function collectDocsIndex(rootDir: string): DocsIndex
export function createDocsPortalPlugin(rootDir: string): unknown
