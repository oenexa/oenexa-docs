import type { DocsIndex, DocMeta, DocVisualMetrics } from '../src/utils/docPaths'

export function isBlockchainNodeDoc(relPath: string): boolean
export function slugifyHeading(text: string): string
export function classifyDoc(relPath: string): { id: string; label: string; order: number }
export function extractVisualMetrics(content: string): DocVisualMetrics
export function parseMarkdownMeta(relPath: string, content: string): DocMeta
export function collectDocsIndex(rootDir: string): DocsIndex
export function createDocsPortalPlugin(rootDir: string): unknown
