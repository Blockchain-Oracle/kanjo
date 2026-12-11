/**
 * Counts every outbound provider call per UTC day and endpoint (S01 check 10), flushes the counts to
 * `call_counts` every minute, and keeps a minute-by-minute window so the budget can see the pace.
 * CoinGecko socket messages count as credits (0.1 each), not calls.
 */
import { sql } from 'drizzle-orm'

import type { Db } from '../db/client'
import { callCounts } from '../db/schema'

export type Provider = 'coingecko' | 'helius' | 'solana-public-rpc' | 'jupiter'

interface Tally {
  calls: number
  credits: number
}

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
const WINDOW_MINUTES = 60

export class Usage {
  /** Not yet written to Postgres, keyed `day|provider|endpoint`. */
  private pending = new Map<string, Tally>()
  /** What Postgres held at start plus everything since, for the status page. */
  private totals = new Map<string, Tally>()
  /** Credits per minute for the last hour, per provider. */
  private minutes = new Map<Provider, Map<number, number>>()
  private flushing: Promise<void> | null = null

  constructor(private readonly db: Db) {}

  count(provider: Provider, endpoint: string, tally: Partial<Tally> = {}) {
    const calls = tally.calls ?? 1
    const credits = tally.credits ?? calls
    const now = Date.now()
    const key = `${utcDay(now)}|${provider}|${endpoint}`
    for (const map of [this.pending, this.totals]) {
      const entry = map.get(key) ?? { calls: 0, credits: 0 }
      entry.calls += calls
      entry.credits += credits
      map.set(key, entry)
    }
    const minute = Math.floor(now / 60_000)
    const perMinute = this.minutes.get(provider) ?? new Map<number, number>()
    perMinute.set(minute, (perMinute.get(minute) ?? 0) + credits)
    for (const old of perMinute.keys()) if (old <= minute - WINDOW_MINUTES) perMinute.delete(old)
    this.minutes.set(provider, perMinute)
  }

  /** Credits used in the last hour (the budget's pace × 24 is the day's projection). */
  lastHourCredits(provider: Provider): number {
    const minute = Math.floor(Date.now() / 60_000)
    let sum = 0
    for (const [at, credits] of this.minutes.get(provider) ?? []) if (at > minute - WINDOW_MINUTES) sum += credits
    return sum
  }

  /** Reads this month's rows so the status page shows totals that survive a restart. */
  async load() {
    const monthStart = `${new Date().toISOString().slice(0, 7)}-01`
    const rows = await this.db.select().from(callCounts).where(sql`${callCounts.day} >= ${monthStart}`)
    for (const row of rows) {
      const key = `${row.day}|${row.provider}|${row.endpoint}`
      const entry = this.totals.get(key) ?? { calls: 0, credits: 0 }
      entry.calls += row.calls
      entry.credits += Number(row.credits)
      this.totals.set(key, entry)
    }
  }

  async flush() {
    if (this.flushing) return this.flushing
    const batch = this.pending
    this.pending = new Map()
    if (!batch.size) return
    this.flushing = (async () => {
      try {
        const values = [...batch].map(([key, tally]) => {
          const [day, provider, endpoint] = key.split('|') as [string, string, string]
          return { day, provider, endpoint, calls: tally.calls, credits: tally.credits }
        })
        await this.db
          .insert(callCounts)
          .values(values)
          .onConflictDoUpdate({
            target: [callCounts.day, callCounts.provider, callCounts.endpoint],
            set: {
              calls: sql`${callCounts.calls} + excluded.calls`,
              credits: sql`${callCounts.credits} + excluded.credits`,
            },
          })
      } catch (error) {
        // Put the batch back so the next flush writes it; counts are never dropped silently.
        for (const [key, tally] of batch) {
          const entry = this.pending.get(key) ?? { calls: 0, credits: 0 }
          entry.calls += tally.calls
          entry.credits += tally.credits
          this.pending.set(key, entry)
        }
        console.error('usage flush failed', (error as Error).message)
      } finally {
        this.flushing = null
      }
    })()
    return this.flushing
  }

  /** Calls and credits per provider and endpoint, today and this month (UTC). */
  report() {
    const today = utcDay(Date.now())
    const month = today.slice(0, 7)
    const out: Record<string, { today: Record<string, Tally>; month: Record<string, Tally>; lastHourCredits: number }> = {}
    for (const [key, tally] of this.totals) {
      const [day, provider, endpoint] = key.split('|') as [string, Provider, string]
      if (!day.startsWith(month)) continue
      const entry = (out[provider] ??= { today: {}, month: {}, lastHourCredits: this.lastHourCredits(provider) })
      const add = (into: Record<string, Tally>) => {
        const sum = (into[endpoint] ??= { calls: 0, credits: 0 })
        sum.calls += tally.calls
        sum.credits = Math.round((sum.credits + tally.credits) * 10) / 10
      }
      add(entry.month)
      if (day === today) add(entry.today)
    }
    return out
  }
}
