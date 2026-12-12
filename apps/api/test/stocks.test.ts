import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import { CACHE_TTL_MS } from '@kanjo/domain'

import type { Chain } from '../src/chain/service'
import type { Db } from '../src/db/client'
import { SnapshotCache } from '../src/market/cache'
import type { CoinGecko } from '../src/market/coingecko'
import { HotSet } from '../src/market/hot-set'
import { Market, RWA_IDS } from '../src/market/service'
import { marketRoutes } from '../src/routes/market'
import type { Services } from '../src/services'

function catalog() {
  const db = {
    select() {
      return this
    },
    from() {
      return this
    },
    where() {
      return this
    },
    limit() {
      return []
    },
    insert() {
      return this
    },
    values() {
      return this
    },
    onConflictDoUpdate() {},
  } as unknown as Db
  const cache = new SnapshotCache(db, () => 1)
  const requests = RWA_IDS.map(() => {
    let resolve!: (value: unknown) => void
    let reject!: (reason: Error) => void
    const promise = new Promise((done, fail) => {
      resolve = done
      reject = fail
    })
    return { promise, resolve, reject }
  })
  const calls: string[] = []
  const cg = {
    get(_endpoint: string, path: string) {
      const index = RWA_IDS.findIndex((id) => path === '/rwas/' + id)
      calls.push(RWA_IDS[index]!)
      return requests[index]!.promise
    },
  } as unknown as CoinGecko
  const chain = { mintConfigs: async () => new Map() } as unknown as Chain
  const market = new Market(cg, cache, new HotSet(() => 1), chain)
  return { market, cache, calls, requests }
}

test('cold stock reads overlap and keep catalog order even if one issuer fails', async () => {
  const { market, calls, requests } = catalog()
  const loading = market.stocks({ waitMs: 0 })
  await setImmediate()
  assert.deepEqual(calls, RWA_IDS)
  for (const [i, id] of [...RWA_IDS.entries()].reverse()) {
    if (i === 2) requests[i]!.reject(new Error('provider detail'))
    else requests[i]!.resolve({ id, name: id })
  }
  const { value } = await loading
  assert.deepEqual(
    value.map((row) => row.id),
    RWA_IDS,
  )
  assert.deepEqual(value[2], { id: RWA_IDS[2], error: 'unavailable' })
})

test('Explore immediately serves dated rows during refresh, then reads the fresh rows without another provider call', async (t) => {
  const now = Date.UTC(2026, 11, 12, 12)
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now })
  const { market, cache, calls, requests } = catalog()
  const routes = marketRoutes({ market } as Services)
  for (const id of RWA_IDS) {
    cache.put('cg:rwa:' + id, { value: { id }, sourceAt: now - 1000 }, { source: 'coingecko', ttlMs: CACHE_TTL_MS.rwa })
  }
  t.mock.timers.tick(CACHE_TTL_MS.rwa + 1)
  const browse = await routes.request('/stocks')
  const result = await browse.json()
  assert.equal(result.stale, true)
  assert.equal(result.fetchedAt, new Date(now).toISOString())
  assert.equal(result.sourceAt, new Date(now - 1000).toISOString())
  assert.equal(result.value.length, RWA_IDS.length)
  assert.equal(result.value[0].stale, true)

  // A trade still waits for the in-flight refresh instead of adopting Explore's display policy.
  const trade = market.stocks()
  const next = await routes.request('/stocks')
  assert.equal((await next.json()).stale, true)
  assert.deepEqual(calls, RWA_IDS)
  requests.forEach((request, index) => request.resolve({ id: RWA_IDS[index], name: 'refreshed' }))
  assert.equal((await trade).stale, false)
  const updated = await (await routes.request('/stocks')).json()
  assert.equal(updated.stale, false)
  assert.equal(updated.value[0].name, 'refreshed')
  assert.deepEqual(calls, RWA_IDS)
})
