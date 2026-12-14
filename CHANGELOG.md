# Changelog: oenexa-docs

All notable changes to this project will be documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]
### Changed
- Updated the `Live Explorer` header link (`src/components/Header.tsx`) and navigation test suite (`src/test/academy.test.tsx`) from `https://explorer.oenexa.com/` to canonical `https://oenexa.com/`.

### Added
- **Mathematical Foundations Deep-Dive Guide (`02-cryptography/00_mathematical_foundations_deep_dive.md`, 70 total docs)** + **`MathDeepDiveLab` Interactive Workbench**: Explains step-by-step mathematical & algorithmic internals with worked concrete numbers instead of surface jargon—Modular Polynomial Rings ($R_q$), `ML-DSA-65` (`M-LWE`/`M-SIS` + Rejection Sampling aborts + Verifier Cancellation Proof), `NTT` `~77 µs` Butterfly acceleration (`65,536 -> 2,048`), `ML-KEM-768` noise cancellation, Shor's QFT vs Grover's $\sqrt{N}$, Keccak `χ` non-linear `(¬b) ∧ c` one-way gate, $\text{GF}(2^{128})$ GHASH, geometric supply cap, EIP-1559 exponential fee stability, Pigeonhole BFT $S_1 \cap S_2$ overlap, AMM hyperbolic slippage, and Sparse Merkle `2^256` proofs.
- **Numbered Equation Plates & Proof Callouts**: Upgraded KaTeX display math into `.ac-math-block` numbered engineering equation plates (`EQUATION #N` + one-click `Copy LaTeX`) and added `.ac-callout-proof` styling for inline proofs and algebraic intuitions.

### Changed
- Removed `Student Practice Exercises (With Answers)` sections across all 21 curriculum/developer-mastery chapters to keep OENEXA Academy strictly technical and reference-focused.
  - **Interactive Visual Stepper & Clear Step-by-Step Walkthroughs**: Ordered procedural lists render as `.ac-step-list` timeline cards with numbered glowing badges (`01`, `02`...), all 6 Architecture Atlas stages include concrete 4-step execution cards (`Input → Output`), Chapter 1 (`01_what_is_blockchain_and_oenexa.md`) covers deep Layer-1 blockchain mechanics (5 invariants, 8 sequential block lifecycle steps, $\text{State}_n = \Upsilon(\text{State}_{n-1}, \text{Block}_n)$, no-fork overlap proof, and tamper detection), `GLOSSARY.md` is organized into 4 categorized sortable/filterable reference tables, and Lab/Developer Mastery guides (`06-hands-on-guides/01–02`, `07-developer-mastery/02, 03, 07, 08`) feature expanded step-by-step explanations.
- Upgraded the end-to-end data representation process: build-time extraction of per-doc and per-section visual telemetry (`diagrams`, `tables`, `equations`, `codeBlocks`, `asciiBlueprints`) in `docs-index.json`, automatic quantitative table **`📊 Chart`** bar & **`🍩 Share`** donut breakdown toggling with min/avg/max/sum KPIs (`detectChartableColumns` / `buildTableChartPanelHtml`), inline proportional numeric cell bars (`data-num-bar`), CSV downloads (`⬇ CSV`), interactive BFT Quorum & Safety Overlap visualizer (`N=4..21`), auto-fit viewport clamping + SVG styling on Mermaid diagrams, compact horizontal refactoring of oversized `node/` diagrams (`DIAGRAMS.md`, `THREAT_MODEL.md`, `01_OVERVIEW_VISION_FUNDAMENTALS.md`, `04_NODE_ARCHITECTURE_CATALOG.md`), and one-click SVG diagram downloads (`⬇ SVG`).

### Added
- OENEXA Academy visual representation & reading system (`academy.oenexa.com`):
  - **Interactive Node Architecture Atlas**: 6-stage visual pipeline (`Crypto`, `Mempool`, `BFT Finality`, `Execution & Turnstile`, `256-Bit SMT & LevelDB`, `RPC & Rosetta`) with inline spec inspector and deep links into docs & labs.
  - **KaTeX Mathematical Typesetting & Semantic Callouts**: Live LaTeX math rendering (`$...$` / `$$...$$` with currency-dollar safety), color-coded admonition cards (`Learning Objectives`, `Interactive Lab`, `Key Protocol Rule`, `Warning`), collapsible self-check exercise spoilers, and ASCII/Unicode blueprint styling.
  - **Mermaid Diagram Studio**: Theme-aware custom dark/light Mermaid palettes with zoom (`60%–220%`), `{ }` source drawer, dot-grid engineering canvas, and fullscreen lightbox inspector.
  - **Editorial Readability Controls**: `Space Grotesk` / `Plus Jakarta Sans` / `JetBrains Mono` typography, Midnight Glass Dark ↔ Daylight Reading Light mode switcher, `A−/A/A+` font-size scaler, and top scroll progress indicator synced with `/visual-lab/`.
  - **Curriculum Telemetry & Protocol Data Deck + Smart Data Tables**: Real-time 69-doc corpus donut/bar analytics, interactive ONXC Supply Cap / Block Gas Matrix / Post-Quantum Crypto Size visualizers, annotated Visual Lab SVG charts + `5×5` Keccak state matrix + 4-stage BFT phase pipeline, plus sortable/filterable CSV-exportable Markdown tables with semantic status pills and document visual asset inventories.
- OENEXA Academy web documentation portal (`academy.oenexa.com`): Vite + React + TypeScript reader indexing strictly node, ONXC cryptocurrency, and blockchain guides (`README.md`, `GLOSSARY.md`, `API.md`, `ARCHITECTURE.md`, `OPERATIONS.md`, `RUNBOOK.md`, `00`–`07` curriculum, `node/`, `api/`, `architecture/NODE_RUNTIME_ARCHITECTURE.md`, `operations/`, `runbooks/`, `tests/`), excluding unrelated planning, ecosystem deployment, and AI governance documents, while serving the interactive `/visual-lab/` studio and `api/v1/openapi.json`.
- Standalone multi-stage `Dockerfile` (`node:24-alpine` -> `nginx:1.27-alpine`), `nginx.conf` (`/healthz`), `docker-compose.yml`, and `.github/workflows/ci-cd.yml` for isolated deployment to `/opt/oenexa/services/oenexa-docs`.
- Synchronized enterprise governance files across `.cursorrules`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.github/copilot-instructions.md`, and `.agents/rules/oenexa-governance-policy.md`.
- Exhaustive 20-part node documentation suite with coverage map, appendices, diagrams, runbooks, checklists, testing evidence, and ADRs.
- Node API reference set: JSON-RPC, Rosetta, CLI, and OpenAPI 3.1 description.
- Node runtime architecture documentation and architecture index.
- Node operations reference set: startup/config, upgrades, observability, and RB-001.
- Node test strategy documentation for unit, integration, e2e, race, and fuzz suites.

### Changed
- Corrected root API, operations, deployment, runbook, and contribution pointers to the current node implementation.
- Corrected hands-on guide JSON-RPC/Rosetta caveats, fee-operation accounting, and CLI wallet-generation examples.

## [1.0.0] - 2026-11-15
### Added
- Enterprise repository template alignment and standardized directory layout.
- Formalized ADR, Security, Deployment, Operations, and Runbook specifications.
- Baseline API contract and CloudEvents schema definitions.