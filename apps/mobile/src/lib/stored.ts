import { useSyncExternalStore } from 'react'
import { createMMKV } from 'react-native-mmkv'

/** Kanjo's on-device store: preferences, the wallets on this device, the session and the query cache (S02 check 8). */
export const storage = createMMKV({ id: 'kanjo' })

/**
 * A value kept in MMKV and shared by every component that reads it, the native twin of the web
 * app's `localStorage` store. MMKV reads are synchronous, so preferences apply on the first frame.
 * A value that fails `parse` (an old shape) falls back to the default.
 */
export interface Stored<T> {
  get(): T
  set(next: T | ((current: T) => T)): void
  subscribe(listener: () => void): () => void
  /**
   * Export this under a `use…` name (`export const usePrefs = prefs.use`) and call that. The React
   * Compiler doesn't see `store.use()` as a hook: it caches the call, skips it on the next render
   * and the screen crashes with "Rendered fewer hooks than expected".
   */
  use(): T
}

export function stored<T>(key: string, fallback: () => T, parse: (raw: unknown) => T | null): Stored<T> {
  const listeners = new Set<() => void>()
  let cache: { raw: string | undefined; value: T } | null = null

  const read = (): T => {
    const raw = storage.getString(key)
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
      storage.set(key, raw)
      cache = { raw, value }
      for (const listener of listeners) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    use: () => useSyncExternalStore(store.subscribe, read),
  }
  return store
}
