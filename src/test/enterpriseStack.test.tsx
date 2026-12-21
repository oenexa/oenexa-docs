import React from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { z } from '../lib/zodConfig'
import { cn } from '../lib/utils'
import { academySearchSchema } from '../schemas/search'
import { useAcademyStore } from '../store/academyStore'
import { Badge, Button } from '../components/ui'

describe('OENEXA Academy Enterprise Stack', () => {
  it('runs on React 19 runtime, enforces CSP-safe Zod jitless mode, and merges classes via cn', () => {
    expect(React.version.startsWith('19.')).toBe(true)
    expect(z.config().jitless).toBe(true)
    const isHidden = false
    expect(cn('ac-btn', isHidden && 'hidden', 'primary')).toBe('ac-btn primary')
    expect(cn('px-2 py-2', 'px-4')).toBe('py-2 px-4')
  })

  it('validates search queries with academySearchSchema', () => {
    expect(academySearchSchema.safeParse({ query: 'ML-DSA-65' }).success).toBe(true)
    expect(academySearchSchema.safeParse({ query: 'x'.repeat(121) }).success).toBe(false)
  })

  it('manages theme, reader scale, and modal toggles in Zustand store', () => {
    const store = useAcademyStore.getState()
    store.setTheme('light')
    expect(useAcademyStore.getState().theme).toBe('light')
    store.toggleTheme()
    expect(useAcademyStore.getState().theme).toBe('dark')

    store.setScale('lg')
    expect(useAcademyStore.getState().scale).toBe('lg')
    store.setScale('md')

    store.setSearchOpen(true)
    expect(useAcademyStore.getState().searchOpen).toBe(true)
    store.setSearchOpen(false)
  })

  it('renders Button with React 19 direct ref forwarding and Badge CVA variants', () => {
    const btnRef = React.createRef<HTMLButtonElement>()
    render(
      <div>
        <Button ref={btnRef} variant="primary" size="sm">
          Start Lesson
        </Button>
        <Badge variant="accent">ONX Chain</Badge>
      </div>,
    )

    expect(btnRef.current).toBeInstanceOf(HTMLButtonElement)
    expect(btnRef.current).toHaveClass('ac-ui-btn', 'ac-btn-primary', 'ac-btn-sm')
    expect(screen.getByText('ONX Chain')).toHaveClass('ac-ui-badge', 'ac-badge-accent')
  })
})
