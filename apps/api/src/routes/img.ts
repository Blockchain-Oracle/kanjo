/**
 * Token and exchange logos through our server (S02 check 5): the apps never hotlink CoinGecko's
 * image hosts. Only CoinGecko and GeckoTerminal hosts are fetched; only raster images under a size
 * cap are passed on; each answer is kept in a small in-memory LRU and cached by the client for a week.
 * A miss costs one fetch, limited per address like every other cache miss.
 */
import { Hono, type Context } from 'hono'
import { z } from 'zod'

import { badRequest, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'

const HOSTS = new Set(['coin-images.coingecko.com', 'assets.coingecko.com', 'assets.geckoterminal.com'])
// SVG is left out on purpose: it can carry script.
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const MAX_BYTES = 512 * 1024
const LRU_ENTRIES = 600
const LRU_BYTES = 48 * 1024 * 1024
const FETCH_TIMEOUT_MS = 8_000
const BROWSER_CACHE = 'public, max-age=604800, immutable'

interface Entry {
  body: Uint8Array
  type: string
}

class ImageCache {
  private entries = new Map<string, Entry>()
  private bytes = 0

  get(key: string) {
    const entry = this.entries.get(key)
    if (!entry) return null
    // Re-insert so the Map's order is least recently used first.
    this.entries.delete(key)
    this.entries.set(key, entry)
    return entry
  }

  set(key: string, entry: Entry) {
    const old = this.entries.get(key)
    if (old) this.bytes -= old.body.byteLength
    this.entries.set(key, entry)
    this.bytes += entry.body.byteLength
    for (const [oldest, value] of this.entries) {
      if (this.entries.size <= LRU_ENTRIES && this.bytes <= LRU_BYTES) break
      this.entries.delete(oldest)
      this.bytes -= value.body.byteLength
    }
  }
}

const Src = z.object({
  src: z
    .string()
    .max(512)
    .transform((text, ctx) => {
      try {
        const url = new URL(text)
        if (url.protocol === 'https:' && HOSTS.has(url.hostname) && !url.username && !url.password && !url.port) return url
      } catch {
        // falls through
      }
      ctx.addIssue({ code: 'custom', message: 'Only CoinGecko and GeckoTerminal image addresses are served' })
      return z.NEVER
    }),
})

export function imageRoutes() {
  const cache = new ImageCache()
  const inflight = new Map<string, Promise<Entry>>()
  const misses = new MissLimiter(60, 900)

  const send = (c: Context, entry: Entry) =>
    c.body(entry.body as Uint8Array<ArrayBuffer>, 200, {
      'Content-Type': entry.type,
      'Cache-Control': BROWSER_CACHE,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
      'Cross-Origin-Resource-Policy': 'cross-origin',
    })

  async function load(url: URL): Promise<Entry> {
    // No redirects: a redirect could leave the allowed hosts.
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { Accept: [...TYPES].join(', ') } })
    if (response.status !== 200) throw notFound('No image at that address', 'image-unavailable')
    const type = (response.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase()
    if (!TYPES.has(type)) throw badRequest('That address is not a raster image', 'not-an-image')
    const declared = Number(response.headers.get('content-length') ?? 0)
    if (declared > MAX_BYTES) throw badRequest('That image is too large', 'image-too-large')
    const reader = response.body?.getReader()
    if (!reader) throw notFound('No image at that address', 'image-unavailable')
    const chunks: Uint8Array[] = []
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_BYTES) {
        await reader.cancel()
        throw badRequest('That image is too large', 'image-too-large')
      }
      chunks.push(value)
    }
    const body = new Uint8Array(size)
    let offset = 0
    for (const chunk of chunks) {
      body.set(chunk, offset)
      offset += chunk.byteLength
    }
    return { body, type }
  }

  return new Hono().get('/img', valid('query', Src), async (c) => {
    const url = c.req.valid('query').src
    const key = url.href
    const hit = cache.get(key)
    if (hit) return send(c, hit)

    let pending = inflight.get(key)
    if (!pending) {
      misses.take(clientIp(c))
      pending = load(url).finally(() => inflight.delete(key))
      inflight.set(key, pending)
    }
    try {
      const entry = await pending
      cache.set(key, entry)
      return send(c, entry)
    } catch (error) {
      if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'TypeError')) throw notFound('No image at that address', 'image-unavailable')
      throw error
    }
  })
}
