import fs from 'node:fs'
import path from 'node:path'
import { test, expect, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

const SCREENSHOT_DIR = path.resolve(
  process.env.ACADEMY_SCREENSHOT_DIR ||
    'C:\\Users\\tilak\\.gemini\\antigravity\\brain\\d9efdc13-637a-4a9d-a036-c7b2e0fb1cd9\\screenshots\\academy'
)

const VIEWPORTS = [
  { name: '390px', width: 390, height: 844 },
  { name: '768px', width: 768, height: 1024 },
  { name: '1280px', width: 1280, height: 800 },
  { name: '1440px', width: 1440, height: 900 },
  { name: '1920px', width: 1920, height: 1080 },
] as const

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })

async function assertNoSeriousA11y(page: Page, contextLabel: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()

  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  )
  expect(
    severe,
    `Critical/serious axe violations on ${contextLabel}: ${JSON.stringify(
      severe.map((s) => ({ id: s.id, impact: s.impact, nodes: s.nodes.length }))
    )}`
  ).toEqual([])
}

async function captureAcrossViewports(page: Page, prefix: string, fullPage = true) {
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.waitForTimeout(120)
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(overflow, `Horizontal overflow on ${prefix} at ${vp.name}`).toBeLessThanOrEqual(2)
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `${prefix}-${vp.name}.png`),
      fullPage,
    })
  }
}

test.describe('OENEXA Academy E2E, Axe & Multi-Viewport Verification', () => {
  test('home loads index stats without heavy doc chunks, passes axe, and renders cleanly across viewports', async ({
    page,
  }) => {
    const errors: string[] = []
    const requestedUrls: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
    })
    page.on('request', (req) => requestedUrls.push(req.url()))

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'networkidle' })

    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Learn the ONX Chain from first principles to running a node/i,
      })
    ).toBeVisible()
    await expect(page.getByLabel('Your learning progress')).toBeVisible()
    await expect(page.getByLabel('Academy index statistics').getByText('66')).toBeVisible()
    await expect(page.getByRole('heading', { name: /11-Stage Blockchain Developer Path/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /Seven Interactive Visual Labs/i })).toBeVisible()

    // Heavy Markdown / Mermaid / KaTeX bundles must NOT load on the home route
    const heavyOnHome = requestedUrls.filter((u) =>
      /mermaid|cytoscape|katex|MarkdownViewer|cynefin/i.test(u)
    )
    expect(heavyOnHome).toEqual([])

    // Switch Workbench tabs smoothly on Home
    await page.getByRole('tab', { name: /2\. Crypto & Consensus Math/i }).click()
    await expect(page.getByLabel('Interactive Mathematical Foundations Workbench')).toBeVisible()
    await page.getByRole('tab', { name: /1\. ONX System Pipeline/i }).click()

    await assertNoSeriousA11y(page, 'home-1440')
    await captureAcrossViewports(page, 'home')
    expect(errors).toEqual([])
  })

  test('chapter renders 3-column layout, KaTeX, Mermaid SVG, progress, and collapses on mobile', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/learn/cryptography/01_hashing_and_addresses', {
      waitUntil: 'networkidle',
    })

    await expect(
      page.getByRole('heading', { level: 1, name: /Chapter 3: Cryptographic Hashing/i })
    ).toBeVisible()

    // Sidebar + On This Page TOC visible on desktop >= 1100px
    await expect(page.getByRole('complementary', { name: 'Curriculum Module Navigation' })).toBeVisible()
    const toc = page.getByRole('complementary', { name: 'On this page' })
    await expect(toc).toBeVisible()

    // Mermaid SVG renders inside diagram card at readable scale (never crushed to 44px height)
    const firstSvg = page.locator('.ac-diagram-canvas svg').first()
    await expect(firstSvg).toBeVisible({ timeout: 15000 })
    const svgBox = await firstSvg.boundingBox()
    expect(svgBox && svgBox.height >= 60).toBe(true)
    expect(await page.locator('.katex').count()).toBeGreaterThan(0)

    // Complete chapter toggles button and saves progress to Home
    await toc.getByRole('button', { name: /Mark Chapter Complete/i }).click()
    await expect(toc.getByRole('button', { name: /Chapter Completed/i })).toBeVisible()

    await assertNoSeriousA11y(page, 'chapter-1440')
    await captureAcrossViewports(page, 'chapter')

    // Mobile 390px: verify no clipped header search input & working menu drawer button
    await page.setViewportSize({ width: 390, height: 844 })
    const header = page.locator('header.ac-header')
    const headerBox = await header.boundingBox()
    const menuBtn = header.getByRole('button', { name: 'Toggle documentation navigation' })
    const searchBtn = header.getByRole('button', { name: 'Open documentation search' })
    await expect(menuBtn).toBeVisible()
    await expect(searchBtn).toBeVisible()

    const menuBox = await menuBtn.boundingBox()
    const searchBox = await searchBtn.boundingBox()
    expect(menuBox && menuBox.height >= 44 && menuBox.width >= 44).toBe(true)
    expect(searchBox && searchBox.height >= 44 && searchBox.width >= 44).toBe(true)
    expect(headerBox && searchBox && searchBox.x + searchBox.width <= headerBox.x + headerBox.width).toBe(true)

    await assertNoSeriousA11y(page, 'chapter-390')
    expect(errors).toEqual([])
  })

  test('legacy ?doc= URL redirects to canonical path and Ctrl+K search navigates to matching doc', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/?doc=GLOSSARY.md', { waitUntil: 'networkidle' })
    await expect(page).toHaveURL(/\/reference\/glossary$/)
    await expect(
      page.getByRole('heading', { level: 1, name: /A-to-Z Blockchain & ONXC Student Glossary/i })
    ).toBeVisible()

    // Open Ctrl+K Search dialog & verify grouped highlighted results
    await page.keyboard.press('Control+k')
    const dialog = page.getByRole('dialog', { name: 'Search documentation' })
    await expect(dialog).toBeVisible()
    const searchInput = dialog.getByLabel('Search Academy and Reference documentation')
    await searchInput.fill('JSON-RPC')
    await expect(dialog.locator('mark.ac-search-mark').first()).toBeVisible()

    await assertNoSeriousA11y(page, 'search-dialog-1440')
    await captureAcrossViewports(page, 'search', false)

    await page.setViewportSize({ width: 1440, height: 900 })
    await dialog.getByRole('option', { name: /JSON-RPC 2\.0 Reference/i }).click()
    await expect(page).toHaveURL(/\/reference\/api\/JSON_RPC_REFERENCE$/)
  })

  test('integrated Visual Labs run SHA-3-256 tamper math, switch deep routes, and pass axe', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/labs/blockchain', { waitUntil: 'networkidle' })

    await expect(
      page.getByRole('heading', { level: 1, name: /Lab 01: Blockchain, Hashing & ML-DSA-65 Lattice/i })
    ).toBeVisible()

    // Edit Block 1 to break downstream blocks live
    await page.locator('#blk-data-1').fill('Tampered Transaction')
    await expect(page.getByText('BROKEN').first()).toBeVisible()

    await assertNoSeriousA11y(page, 'lab-blockchain-1440')
    await captureAcrossViewports(page, 'lab')

    // Deep-link to BFT lab via nav tab
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.getByRole('link', { name: /5\. BFT & Staking/i }).click()
    await expect(page).toHaveURL(/\/labs\/bft$/)
    await expect(
      page.getByRole('heading', { level: 1, name: /Lab 05: BFT Quorum, Finality & Slashing/i })
    ).toBeVisible()
    await assertNoSeriousA11y(page, 'lab-bft-1440')

    // Reference Hub renders clean filtered categories and compact ADR grid
    await page.goto('/reference', { waitUntil: 'networkidle' })
    await expect(
      page.getByRole('heading', { level: 1, name: /oenexa-node, APIs, Operations, Runbooks & Glossary/i })
    ).toBeVisible()
    await page.getByRole('tab', { name: /ADRs \(001–008\)/i }).click()
    await expect(page.locator('.ac-adr-card').first()).toBeVisible()
    await assertNoSeriousA11y(page, 'reference-1440')

    expect(errors).toEqual([])
  })
})
