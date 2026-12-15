/**
 * The one cache every provider answer goes through (PLAN §2.5):
 * - memory first (bounded by lru-cache), then the key's row in `market_snapshots`, so a restart
 *   serves warm with each value's real times;
 * - concurrent misses for a key share one load;
 * - a copy past its time is refreshed; the caller waits a moment for the new value and otherwise
 *   gets the old one marked stale (a provider outage serves the last good answer with its age);
 * - every good load is written back to its snapshot row.
 *
 * Three times are kept apart (pre-mortem #8): the source's own time (`sourceAt`), our fetch time
 * (`fetchedAt`), and how long the value counts as fresh.
 */
import type { Fresh } from '@kanjo/domain'
import { eq } from 'drizzle-orm'
import { LRUCache } from 'lru-cache'

import type { Db } from '../db/client'
import { marketSnapshots } from '../db/schema'

export interface Loaded<T> {
  value: T
  /** The source's own time for the data, when it gives one. */
  sourceAt?: string | number | Date | null
}

export interface GetOptions<T> {
  /** How long a value counts as fresh, before the budget's stretch. */
  ttlMs: number
  /** Who the data comes from, shown with it (`coingecko`, `helius`…). */
  source: string
  load: () => Promise<Loaded<T>>
  /** Write good loads to `market_snapshots` (market data). Chain reads per wallet don't. */
  persist?: boolean
  /** Lengthen the TTL when the CoinGecko budget runs hot (market data only). */
  stretch?: boolean
  /** Called just before a real load, never for a hit; throws to refuse the miss (rate limit, budget). */
  gate?: () => void
  /** Refresh even if fresh (the hot set keeping a key warm ahead of its viewers). */
  force?: boolean
  /** Zero returns a stale copy immediately. Without a copy the caller always awaits the load. */
  waitMs?: number
}

interface Entry {
  value: unknown
  source: string
  sourceAt: number | null
  fetchedAt: number
  ttlMs: number
}

const DEFAULT_WAIT_MS = 2_500

const toMs = (at: string | number | Date | null | undefined): number | null => {
  if (at == null) return null
  const ms = at instanceof Date ? at.getTime() : typeof at === 'number' ? (at < 1e12 ? at * 1000 : at) : Date.parse(at)
  return Number.isFinite(ms) ? ms : null
}

export class SnapshotCache {
  private memory = new LRUCache<string, Entry>({ max: 5_000 })
  private inflight = new Map<string, Promise<Entry>>()
  readonly stats = { hits: 0, snapshotHits: 0, loads: 0, failures: 0, staleServed: 0 }

  constructor(
    private readonly db: Db,
    /** The budget's current stretch factor (1 when the pace is fine). */
    private readonly stretch: () => number,
  ) {}

  async get<T>(key: string, options: GetOptions<T>): Promise<Fresh<T>> {
    const persist = options.persist ?? true
    let entry = this.memory.get(key)
    let cold = false
    if (!entry && persist) {
      entry = await this.readSnapshot(key)
      cold = entry != null
    }
    const ttl = options.ttlMs * (options.stretch === false ? 1 : this.stretch())
    if (entry && !options.force && Date.now() - entry.fetchedAt < ttl) {
      this.stats.hits += 1
      return this.answer<T>(entry, false)
    }

    let refresh: Promise<Entry>
    try {
      refresh = this.refresh(key, options, persist)
    } catch (error) {
      // The gate refused a new load: a stale copy is still better than nothing.
      if (entry) return this.served<T>(entry)
      throw error
    }
    refresh.catch(() => {}) // a caller that already took the stale copy must not leave it unhandled
    if (!entry) return this.answer<T>(await refresh, false)
    // Browsing can opt into the same background refresh we use after a restart.
    if (options.waitMs === 0 || (cold && options.waitMs == null)) return this.served<T>(entry)

    try {
      const waited = await Promise.race([refresh, sleep(options.waitMs ?? DEFAULT_WAIT_MS).then(() => null)])
      if (waited) return this.answer<T>(waited, false)
    } catch {
      // The provider failed; serve the last good copy with its age.
    }
    return this.served<T>(entry)
  }

  /** The current copy without loading anything (status page, live fallbacks, batch loaders). */
  peek<T>(key: string): Fresh<T> | null {
    const entry = this.memory.get(key)
    if (!entry) return null
    return this.answer<T>(entry, Date.now() - entry.fetchedAt >= entry.ttlMs * this.stretch())
  }

  /** Stores a value a batch call returned, under its own key (one `getMultipleAccounts` → many mints). */
  put<T>(key: string, loaded: Loaded<T>, options: { ttlMs: number; source: string; persist?: boolean }) {
    const entry: Entry = { value: loaded.value, source: options.source, sourceAt: toMs(loaded.sourceAt), fetchedAt: Date.now(), ttlMs: options.ttlMs }
    this.memory.set(key, entry)
    if (options.persist) void this.writeSnapshot(key, entry)
  }

  /** Forgets a value we know has just changed, so the next reader loads it again. */
  drop(key: string) {
    this.memory.delete(key)
  }

  /** Age of each key in memory, for `/internal/status`. */
  ages(filter: (key: string) => boolean) {
    const now = Date.now()
    const rows: { key: string; ageSeconds: number; ttlSeconds: number; source: string }[] = []
    for (const [key, entry] of this.memory.entries()) {
      if (!filter(key)) continue
      rows.push({ key, ageSeconds: Math.round((now - entry.fetchedAt) / 1000), ttlSeconds: Math.round((entry.ttlMs * this.stretch()) / 1000), source: entry.source })
    }
    return rows.sort((a, b) => a.key.localeCompare(b.key))
  }

  get size() {
    return this.memory.size
  }

  private refresh<T>(key: string, options: GetOptions<T>, persist: boolean): Promise<Entry> {
    const running = this.inflight.get(key)
    if (running) return running
    if (!options.force) options.gate?.()
    const work = (async () => {
      this.stats.loads += 1
      try {
        const loaded = await options.load()
        const entry: Entry = {
          value: loaded.value,
          source: options.source,
          sourceAt: toMs(loaded.sourceAt),
          fetchedAt: Date.now(),
          ttlMs: options.ttlMs,
        }
        this.memory.set(key, entry)
        if (persist) void this.writeSnapshot(key, entry)
        return entry
      } catch (error) {
        this.stats.failures += 1
        throw error
      } finally {
        this.inflight.delete(key)
      }
    })()
    this.inflight.set(key, work)
    return work
  }

  private served<T>(entry: Entry): Fresh<T> {
    this.stats.staleServed += 1
    return this.answer<T>(entry, true)
  }

  private answer<T>(entry: Entry, stale: boolean): Fresh<T> {
    return {
      value: entry.value as T,
      sourceAt: entry.sourceAt == null ? null : new Date(entry.sourceAt).toISOString(),
      fetchedAt: new Date(entry.fetchedAt).toISOString(),
      source: entry.source,
      stale,
    }
  }

  private async readSnapshot(key: string): Promise<Entry | undefined> {
    try {
      const [row] = await this.db.select().from(marketSnapshots).where(eq(marketSnapshots.key, key)).limit(1)
      if (!row) return undefined
      const fetchedAt = row.updatedAt.getTime()
      const entry: Entry = {
        value: row.value,
        source: row.source,
        sourceAt: row.sourceAt?.getTime() ?? null,
        fetchedAt,
        ttlMs: row.expiresAt ? Math.max(0, row.expiresAt.getTime() - fetchedAt) : 0,
      }
      this.memory.set(key, entry)
      this.stats.snapshotHits += 1
      return entry
    } catch (error) {
      console.error('snapshot read failed', key, (error as Error).message)
      return undefined
    }
  }

  private async writeSnapshot(key: string, entry: Entry) {
    const row = {
      key,
      value: entry.value,
      source: entry.source,
      updatedAt: new Date(entry.fetchedAt),
      sourceAt: entry.sourceAt == null ? null : new Date(entry.sourceAt),
      expiresAt: new Date(entry.fetchedAt + entry.ttlMs),
    }
    try {
      await this.db
        .insert(marketSnapshots)
        .values(row)
        .onConflictDoUpdate({ target: marketSnapshots.key, set: { value: row.value, source: row.source, updatedAt: row.updatedAt, sourceAt: row.sourceAt, expiresAt: row.expiresAt } })
    } catch (error) {
      console.error('snapshot write failed', key, (error as Error).message)
    }
  }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
