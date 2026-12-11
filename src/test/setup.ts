import '@testing-library/jest-dom'
import { vi } from 'vitest'

if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn()
}

if (typeof window !== 'undefined') {
  window.scrollTo = vi.fn()
}
