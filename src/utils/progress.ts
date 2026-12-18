import { useCallback, useState } from 'react'

export const PROGRESS_STORAGE_KEY = 'oenexa_academy_progress_v1'

export interface LearningProgressState {
  completed: string[]
  lastDocPath: string | null
}

function canUseStorage(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false
    const testKey = '__oenexa_storage_probe__'
    window.localStorage.setItem(testKey, '1')
    window.localStorage.removeItem(testKey)
    return true
  } catch {
    return false
  }
}

export function loadProgressFromStorage(): {
  state: LearningProgressState
  storageAvailable: boolean
} {
  if (!canUseStorage()) {
    return {
      state: { completed: [], lastDocPath: null },
      storageAvailable: false,
    }
  }
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY)
    if (!raw) {
      return {
        state: { completed: [], lastDocPath: null },
        storageAvailable: true,
      }
    }
    const parsed = JSON.parse(raw) as Partial<LearningProgressState>
    const completed = Array.isArray(parsed.completed)
      ? Array.from(new Set(parsed.completed.filter((p): p is string => typeof p === 'string')))
      : []
    const lastDocPath = typeof parsed.lastDocPath === 'string' ? parsed.lastDocPath : null
    return {
      state: { completed, lastDocPath },
      storageAvailable: true,
    }
  } catch {
    return {
      state: { completed: [], lastDocPath: null },
      storageAvailable: false,
    }
  }
}

export function saveProgressToStorage(state: LearningProgressState): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function useLearningProgress() {
  const initial = loadProgressFromStorage()
  const [state, setState] = useState<LearningProgressState>(initial.state)
  const [storageAvailable, setStorageAvailable] = useState<boolean>(initial.storageAvailable)

  const toggleComplete = useCallback((docPath: string) => {
    setState((prev) => {
      const exists = prev.completed.includes(docPath)
      const completed = exists
        ? prev.completed.filter((p) => p !== docPath)
        : [...prev.completed, docPath]
      const next: LearningProgressState = { ...prev, completed }
      const saved = saveProgressToStorage(next)
      setStorageAvailable(saved)
      return next
    })
  }, [])

  const recordVisit = useCallback((docPath: string) => {
    setState((prev) => {
      if (prev.lastDocPath === docPath) return prev
      const next: LearningProgressState = { ...prev, lastDocPath: docPath }
      const saved = saveProgressToStorage(next)
      setStorageAvailable(saved)
      return next
    })
  }, [])

  const isCompleted = useCallback(
    (docPath: string) => state.completed.includes(docPath),
    [state.completed]
  )

  return {
    completedPaths: state.completed,
    lastDocPath: state.lastDocPath,
    storageAvailable,
    isCompleted,
    toggleComplete,
    recordVisit,
  }
}
