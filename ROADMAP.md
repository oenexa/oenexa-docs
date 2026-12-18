# Roadmap: OENEXA Academy (`oenexa-docs` / `academy.oenexa.com`)

This repository builds and serves **OENEXA Academy** (`oenexa-academy`), the visual learning portal and engineering reference for **ONX Chain**, **ONXC**, and **`oenexa-node`**.

## Completed Milestones
- **Curriculum & Reference Corpus (`scripts/docsBuilder.mjs`)**: Indexed 70 strictly blockchain/node Markdown documents across 11 tracks (Visual Curriculum Modules 0–7, `GLOSSARY.md`, `node/` engineering suite, API/JSON-RPC/Rosetta/CLI references, architecture, operations, runbooks, and test strategies).
- **Interactive Typography & Diagrams**: Added `Space Grotesk`, `Inter`, and `JetBrains Mono` typography tokens (`#07080D` dark canvas, `#0E111B` surface, `#14F195` mint accent, `#9945FF` violet strictly on logo gradient and key-idea callouts), responsive KaTeX equations, interactive Mermaid viewers with SVG export/zoom, and filterable/chartable Markdown tables.
- **Canonical Path Routing & Separation**: Replaced `?doc=` query parameters with History API path routes (`/`, `/learn/<module>/<chapter>`, `/labs/<labId>`, `/reference/<doc>`), legacy `?doc=` redirects, per-route document metadata, grouped `Ctrl/Cmd+K` search, and glossary cross-linking.
- **Integrated Offline Visual Labs**: Brought all 7 interactive simulators running real FIPS 202 `SHA-3-256` math into `/labs/*` inside the shared shell while retaining offline standalone capability in `visual-lab/`.
- **Route-Level Code Splitting & Contrast Compliance**: Lazy-loaded `MarkdownViewer`, `LabsView`, `katex`, and `mermaid`, deduplicated `katex` chunks via Vite config, and enforced WCAG 2.2 AA contrast, keyboard navigation, and `>= 44px` interactive controls.

## Active & Next Priorities
- **Cross-Link Depth & Exercise Checkpoints**: Expand glossary hover/link coverage across newer node volumes and keep interactive Knowledge Checkpoints aligned with `oenexa-node` releases.
- **Multi-Browser & Automated CI Gates**: Gate pull requests on `tsc --noEmit`, `vitest run`, Playwright Chromium E2E + `@axe-core/playwright` WCAG 2.2 AA scans, and Desktop/Mobile Lighthouse audits.
- **Versioned Release Snapshots**: Tag Academy documentation releases alongside `oenexa-node` protocol milestones so RPC and consensus constants stay synchronized with deployed testnet/mainnet networks.
