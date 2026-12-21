# OENEXA Academy UI Upgrade — Status Report

**Branch:** `feat/academy-ui-upgrade`  
**Package:** `oenexa-academy` (`C:\workspace\oenexarepo\oenexa-docs`)  
**Status:** Complete on local feature branch; awaiting approval before pushing or deploying.

## Summary of Changes

1. **Design System & Modular CSS (`src/styles/{tokens,layout,components,markdown}.css`, `index.html`)**
   - Replaced the monolithic 2,854-line `src/App.css` (and removed dead exercise spoiler CSS) with four layered stylesheets (`tokens.css`, `layout.css`, `components.css`, `markdown.css`), lazy-loading `markdown.css` and `katex/dist/katex.min.css` strictly inside `MarkdownViewer`.
   - Applied the dark canvas palette (`#07080D` canvas, `#0A0C13` header, `#0E111B` cards, `#1B2133` borders, `#2A3250` inputs, `#F2F5FB` primary text, `#A3ADC2` secondary text, single mint accent `#14F195`, and violet `#9945FF` / `#C4B5FD` restricted to the logo gradient and Key Idea callouts), `16px`/`14px`/`10px` radii, `>= 44px` tap targets, `65ch` prose reading measure, `Space Grotesk` / `Inter` / `JetBrains Mono` typography (`font-display: optional`), `prefers-reduced-motion`, and a contrast-verified WCAG AA light theme toggle.
   - Replaced all UI and Markdown callout/toolbar emoji characters with inline SVG icons (`src/components/Icons.tsx`, `src/utils/iconHtml.ts`).

2. **Canonical Path Routing, Progress & Search (`src/utils/{routes,progress,glossaryLinks}.ts`, `src/components/SearchDialog.tsx`)**
   - Replaced `?doc=` query routing with zero-dependency History API routes: `/`, `/learn/<module>/<chapter>`, `/labs/<labId>`, and `/reference/<doc>`, alongside automatic `?doc=` and `.md` redirects, Back/Forward support, and per-route `<title>` / `<meta name="description">` updates.
   - Added `Ctrl/Cmd+K` grouped modal search over `docs-index.json` with title/path relevance ranking, highlighted `<mark>` snippets, keyboard navigation, and heading anchor jumps.
   - Added `localStorage` chapter completion progress (`useLearningProgress`) powering the Home `"Your path"` card and `"Mark Chapter Complete"` controls, with safe in-memory fallback when browser storage is unavailable.
   - Separated beginner curriculum lessons (`/learn/...`) from Node/API/CLI/Operations/Runbooks/ADRs/Glossary (`/reference`, `/reference/<doc>`), and added automatic first-mention glossary cross-linking inside lessons (`src/utils/glossaryLinks.ts`).

3. **Home, 3-Column Lesson Layout & Integrated Offline Visual Labs**
   - Updated Home (`src/components/HomeLanding.tsx`) with live stats derived from `docs-index.json`, the `"Your path"` card, the 4-layer learning method, all 11 developer stages, and direct links to all 7 interactive labs.
   - Updated Lesson view (`src/components/MarkdownViewer.tsx`, `src/components/TableOfContents.tsx`, `src/components/DiagramLightbox.tsx`, `src/utils/tableEnhancer.ts`) into a 3-column desktop grid (collapsible module nav, article with layer jump pills, right `"On This Page"` scroll-spy outline & completion button) collapsing cleanly under `1100px` into a mobile drawer and collapsible outline.
   - Integrated all 7 Visual Labs (`src/components/labs/{LabsView,CoreChainLabs,ProtocolLabs}.tsx`) natively inside the unified shell using pure-TypeScript FIPS 202 `SHA-3-256` (`src/utils/cryptoSha3.ts`), accessible form labels/chart descriptions, deep links (`/labs/blockchain` ... `/labs/devlab`), and links to keep standalone offline `visual-lab/index.html` accessible.
   - Decomposed `CurriculumTelemetryDeck.tsx` into `src/components/telemetry/{CorpusAnalyticsCard,ProtocolMetricsCard}.tsx`.

4. **Documentation & Build Optimization (`ROADMAP.md`, `README.md`, `vite.config.ts`, `public/robots.txt`)**
   - Rewrote stale `ROADMAP.md` for `oenexa-academy` and aligned curriculum chapter titles and numbering in `README.md` with actual headings and sidebar titles.
   - Changed Vite `base` to `'/'`, lazy-loaded `MarkdownViewer` and `LabsView` via `React.lazy`, and added `resolve.alias` + `dedupe` for `katex` (eliminating the duplicate `261.86 kB` `katex` chunk pulled via `mermaid/node_modules/katex` while leaving `mermaid`/`cytoscape` strictly lazy on diagram pages).

## Verification Evidence

### Before vs. After Build Bundle Sizes (`npm run build`)

| Asset | Baseline (Before) | Upgraded (After) | Change |
|---|---:|---:|---:|
| Initial Home JS (`dist/assets/index-*.js`) | `148.69 kB` (`47.17 kB` gzip) | `91.28 kB` (`27.51 kB` gzip) | `-38.6%` (`-41.7%` gzip) |
| Initial Home CSS (`dist/assets/index-*.css`) | `85.47 kB` (`19.39 kB` gzip) | `45.37 kB` (`8.45 kB` gzip) | `-46.9%` (`-56.4%` gzip) |
| React vendor chunk | `141.63 kB` (`45.44 kB` gzip) | `141.74 kB` (`45.48 kB` gzip) | Shared base |
| Duplicate `katex` chunk | Two `~261 kB` chunks (`0.19.1` + nested `0.16.47`) | Deduplicated into lazy `MarkdownViewer` | Fixed |
| Lazy `MarkdownViewer` / `LabsView` chunks | Eager (`markdown` + `index` combined on boot) | `MarkdownViewer` `456.25 kB` (`141.76 kB` gzip) + `44.16 kB` CSS; `LabsView` `49.05 kB` (`12.40 kB` gzip) | Loaded only on demand |

### Baseline vs. After Lighthouse (`vite preview` + Headless Chromium)

| Route & Form Factor | Baseline (`Perf / A11y / BP / SEO`) | Upgraded (`Perf / A11y / BP / SEO`) |
|---|---|---|
| Home `/` Mobile | `90 / 96 / 100 / 82` (`color-contrast`) | `93 / 100 / 100 / 100` |
| Home `/` Desktop | `95 / 96 / 100 / 82` (`color-contrast`) | `97 / 100 / 100 / 100` |
| Long Chapter Mobile (`/learn/cryptography/00_mathematical_foundations_deep_dive`) | `66 / 96 / 100 / 82` | `70 / 100 / 100 / 100` |
| Long Chapter Desktop (`/learn/cryptography/00_mathematical_foundations_deep_dive`) | `88 / 96 / 100 / 82` | `99 / 100 / 100 / 100` |

### Automated Test & Audit Results
- **`npm run typecheck`:** Passed (`tsc --noEmit`, 0 errors).
- **`npm test`:** `11 passed (11)` in `src/test/academy.test.tsx`, validating:
  - Strict filtering of 70 blockchain/node docs (`102,434` words, `80` diagrams, `265` tables, `508` equations)
  - All `80` Mermaid diagrams parsed with zero syntax errors (`mermaid.parse`)
  - Enterprise Markdown hygiene (BOM-free UTF-8, single H1, tagged code fences, valid relative links & anchors)
  - Canonical routing, legacy `?doc=` redirects, `Ctrl+K` grouped search & highlighting, progress persistence with/without `localStorage`, TOC scroll-spy, lesson navigation, NIST FIPS 202 `SHA-3-256` vectors, telemetry tabs, and interactive sortable/filterable chart tables
- **`npm run test:e2e` (Chromium + `@axe-core/playwright` WCAG 2.2 AA):** `4 passed (4)`, zero console/page errors, zero critical or serious axe violations, zero heavy doc chunks requested on `/`, and zero horizontal overflow across `390px`, `768px`, `1280px`, `1440px`, and `1920px` viewports. Screenshots captured in the artifact directory.

## Not Done / Decisions Needed

- **Remote Push & Deployment:** Changes remain local on branch `feat/academy-ui-upgrade` per instructions; approval is needed before pushing to Git or deploying to `academy.oenexa.com`.
- **Cross-Browser Matrix:** Automated E2E verification ran on Chromium (`tests/e2e/academy.spec.ts`); confirm if Firefox/WebKit projects should also be enabled in `playwright.config.ts` prior to release.
