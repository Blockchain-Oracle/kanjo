import { useSyncExternalStore } from 'react'

/**
 * A value kept in `localStorage` and shared by every component that reads it. Writes notify the
 * page at once, and other tabs through the `storage` event, so a theme or wallet change in one tab
 * shows in the others. A value that fails `parse` (an old shape, a hand edit) falls back to the default.
 */
export interface Stored<T> {
  get(): T
  set(next: T | ((current: T) => T)): void
  subscribe(listener: () => void): () => void
  use(): T
}

export function stored<T>(key: string, fallback: () => T, parse: (raw: unknown) => T | null): Stored<T> {
  const listeners = new Set<() => void>()
  let cache: { raw: string | null; value: T } | null = null

  const read = (): T => {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(key)
    } catch {
      // Storage can be blocked (some private modes): the value lives for this page only.
    }
    if (cache && cache.raw === raw) return cache.value
    let value: T | null = null
    if (raw != null) {
      try {
        value = parse(JSON.parse(raw))
      } catch {
        value = null
      }
    }
    cache = { raw, value: value ?? cache?.value ?? fallback() }
    return cache.value
  }

  const store: Stored<T> = {
    get: read,
    set(next) {
      const value = typeof next === 'function' ? (next as (current: T) => T)(read()) : next
      const raw = JSON.stringify(value)
      try {
        localStorage.setItem(key, raw)
      } catch {
        // Kept in memory below.
      }
      cache = { raw, value }
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      const onStorage = (event: StorageEvent) => {
        if (event.key === key) listener()
      }
      addEventListener('storage', onStorage)
      return () => {
        listeners.delete(listener)
        removeEventListener('storage', onStorage)
      }
    },
    use: () => useSyncExternalStore(store.subscribe, read),
  }
  return store
}
