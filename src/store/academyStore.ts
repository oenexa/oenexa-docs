import { create } from 'zustand'
import type { AcademyTheme, ReaderScale } from '../components/Header'

function readStoredString(key: string): string | null {
  try {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null
  } catch {
    return null
  }
}

function writeStoredString(key: string, val: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, val)
    }
  } catch {
    // Storage unavailable in restricted browser context
  }
}

export interface AcademyUIState {
  theme: AcademyTheme
  scale: ReaderScale
  mobileNavOpen: boolean
  searchOpen: boolean
  readProgress: number
  setTheme: (theme: AcademyTheme) => void
  toggleTheme: () => void
  setScale: (scale: ReaderScale) => void
  setMobileNavOpen: (open: boolean) => void
  toggleMobileNav: () => void
  setSearchOpen: (open: boolean) => void
  setReadProgress: (pct: number) => void
}

export const useAcademyStore = create<AcademyUIState>((set) => ({
  theme: readStoredString('oenexa_academy_theme') === 'light' ? 'light' : 'dark',
  scale: (() => {
    const saved = readStoredString('oenexa_academy_scale')
    return saved === 'sm' || saved === 'lg' ? saved : 'md'
  })(),
  mobileNavOpen: false,
  searchOpen: false,
  readProgress: 0,
  setTheme: (theme) => {
    writeStoredString('oenexa_academy_theme', theme)
    set({ theme })
  },
  toggleTheme: () =>
    set((s) => {
      const next: AcademyTheme = s.theme === 'dark' ? 'light' : 'dark'
      writeStoredString('oenexa_academy_theme', next)
      return { theme: next }
    }),
  setScale: (scale) => {
    writeStoredString('oenexa_academy_scale', scale)
    set({ scale })
  },
  setMobileNavOpen: (mobileNavOpen) => set({ mobileNavOpen }),
  toggleMobileNav: () => set((s) => ({ mobileNavOpen: !s.mobileNavOpen })),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setReadProgress: (readProgress) => set({ readProgress }),
}))
