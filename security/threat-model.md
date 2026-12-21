# Threat Model: `oenexa-docs` (`academy.oenexa.com`)

`oenexa-docs` is a static frontend documentation portal built with React 18, TypeScript, Vite, and served by `nginx:1.27-alpine`. It stores no user accounts, runs no database, and executes no server-side API or key custody.

## STRIDE Analysis

- **Spoofing:** Static HTTPS origin served behind Caddy TLS termination (`academy.oenexa.com`); no session cookies, local JWT custody, or identity backend required.
- **Tampering:** Markdown documents are compiled at build time (`scripts/docsBuilder.mjs`) and sanitized client-side via `DOMPurify` (`src/utils/markdownVisuals.ts`) before rendering alongside strict CSP headers in `nginx.conf`.
- **Repudiation:** All documentation and UI changes are version-controlled in Git with automated Vitest and Playwright verification gates before image build/deploy.
- **Information Disclosure:** CI unit tests (`src/test/academy.test.tsx`) enforce zero exposed production IPs, UTF-8 BOM hygiene, and exclusion of internal non-blockchain files from `dist/docs-index.json`. Visual Lab cryptographic demos (`SHA-3-256`, `ML-DSA-65`) run locally in browser memory using synthetic values only.
- **Denial of Service:** Pre-rendered static assets gzipped and cached cleanly behind Nginx + Caddy without dynamic DB queries or SSR compute exhaustion.
- **Elevation of Privilege:** Non-privileged read-only Nginx container with no writeable runtime secrets, Docker socket access, or privileged node keys.
