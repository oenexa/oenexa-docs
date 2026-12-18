import {
  applyNumericCellBars,
  buildTableChartPanelHtml,
  detectChartableColumns,
} from './markdownVisuals'

/** Attach numeric bar annotations and live filter listeners to all Markdown tables inside container. */
export function wireInteractiveTables(container: HTMLElement): () => void {
  container.querySelectorAll<HTMLElement>('.ac-table-card').forEach((card) => {
    const table = card.querySelector('table') as HTMLTableElement | null
    const chartBtn = card.querySelector<HTMLButtonElement>('button[data-table-chart="true"]')
    if (!table) return
    applyNumericCellBars(table)
    if (chartBtn && detectChartableColumns(table).length > 0) {
      chartBtn.hidden = false
    }
  })

  const onFilter = (evt: Event) => {
    const inputEl = evt.target as HTMLInputElement | null
    if (!inputEl || !inputEl.matches('input[data-table-filter="true"]')) return
    const card = inputEl.closest('.ac-table-card')
    const table = card?.querySelector('table') as HTMLTableElement | null
    const tbody = table?.tBodies[0]
    if (!card || !table || !tbody) return

    const q = inputEl.value.trim().toLowerCase()
    const rows = Array.from(tbody.rows)
    let visible = 0
    rows.forEach((tr) => {
      const match = !q || (tr.textContent ?? '').toLowerCase().includes(q)
      tr.hidden = !match
      if (match) visible += 1
    })

    const countEl = card.querySelector('.ac-table-count')
    if (countEl) {
      const cols = table.tHead?.rows[0]?.cells.length ?? 0
      countEl.textContent = q
        ? `${visible}/${rows.length} rows • ${cols} cols`
        : `${rows.length} rows • ${cols} cols`
    }

    const panel = card.querySelector('[data-table-chart-panel="true"]') as HTMLElement | null
    if (panel && !panel.hidden) {
      panel.innerHTML = buildTableChartPanelHtml(table)
    }
  }

  container.addEventListener('input', onFilter)
  container.addEventListener('change', onFilter)
  return () => {
    container.removeEventListener('input', onFilter)
    container.removeEventListener('change', onFilter)
  }
}

export function applyDiagramScale(
  card: HTMLElement,
  mode: 'fit' | 'zoom',
  zoomPct = 100
): void {
  const clamped = Math.max(60, Math.min(220, zoomPct))
  card.setAttribute('data-zoom', String(clamped))
  card.setAttribute('data-fit-mode', mode)

  const zoomLabel = card.querySelector<HTMLElement>('[data-zoom-label="true"]')
  if (zoomLabel) {
    zoomLabel.textContent = mode === 'fit' ? 'Fit' : `${clamped}%`
  }

  const fitBtn = card.querySelector<HTMLButtonElement>('button[data-diagram-action="fit"]')
  if (fitBtn) {
    fitBtn.classList.toggle('active', mode === 'fit')
  }

  const svg = card.querySelector<SVGElement>('[data-diagram-canvas="true"] svg')
  if (!svg) return
  const vb = svg.getAttribute('viewBox')
  const parts = vb ? vb.trim().split(/[\s,]+/).map(Number) : []
  const dims =
    parts.length === 4 && Number.isFinite(parts[2]) && parts[2] > 0
      ? { w: parts[2], h: parts[3] }
      : null

  if (mode === 'fit') {
    svg.style.width = '100%'
    svg.style.height = 'auto'
    svg.style.maxHeight = '440px'
    svg.style.maxWidth = dims && dims.w < 460 ? `${Math.max(360, Math.round(dims.w))}px` : '100%'
    return
  }

  svg.style.maxHeight = 'none'
  svg.style.height = 'auto'
  svg.style.maxWidth = 'none'
  if (clamped === 100 && dims) {
    svg.style.width = `${Math.round(dims.w)}px`
  } else {
    const baseW = dims ? Math.round((dims.w * clamped) / 100) : null
    svg.style.width = baseW ? `${baseW}px` : `${clamped}%`
  }
}
