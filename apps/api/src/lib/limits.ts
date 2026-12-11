/**
 * Who is asking, and how fast. Coolify's Traefik is the edge: it appends the address it saw to
 * `X-Forwarded-For`, so the right-most entry is the real client and anything to its left is
 * whatever the client claimed. Locally (no proxy) the socket address is used.
 */
import type { Context } from 'hono'
import { getConnInfo } from '@hono/node-server/conninfo'

import { tooMany } from './errors'

export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) {
    const last = forwarded.split(',').at(-1)?.trim()
    if (last) return last
  }
  try {
    return getConnInfo(c).remote.address ?? 'unknown'
  } catch {
    return 'unknown'
  }
}

/**
 * A token bucket per key plus one for everyone. Used on cache misses only: a lookup that is
 * already cached costs nothing and is never limited, so browsing stays free while a script
 * cycling through random mints can't spend the CoinGecko budget (pre-mortem #4).
 */
export class MissLimiter {
  private buckets = new Map<string, { tokens: number; at: number }>()
  private global: { tokens: number; at: number }

  constructor(
    private readonly perKeyPerMinute: number,
    private readonly globalPerMinute: number,
  ) {
    this.global = { tokens: globalPerMinute, at: Date.now() }
  }

  /** Spends one miss for `key`; throws a 429 when its bucket or the global one is empty. */
  take(key: string) {
    const now = Date.now()
    const mine = this.refill(this.buckets.get(key) ?? { tokens: this.perKeyPerMinute, at: now }, this.perKeyPerMinute, now)
    this.global = this.refill(this.global, this.globalPerMinute, now)
    if (mine.tokens < 1) throw tooMany(Math.ceil(60 / this.perKeyPerMinute))
    if (this.global.tokens < 1) throw tooMany(Math.ceil(60 / this.globalPerMinute), 'The server is busy with new lookups; try again shortly')
    mine.tokens -= 1
    this.global.tokens -= 1
    this.buckets.set(key, mine)
    if (this.buckets.size > 10_000) this.prune(now)
  }

  private refill(bucket: { tokens: number; at: number }, perMinute: number, now: number) {
    const tokens = Math.min(perMinute, bucket.tokens + ((now - bucket.at) / 60_000) * perMinute)
    return { tokens, at: now }
  }

  private prune(now: number) {
    for (const [key, bucket] of this.buckets) if (now - bucket.at > 10 * 60_000) this.buckets.delete(key)
  }
}
