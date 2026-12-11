/**
 * `/internal/*`, behind `INTERNAL_STATUS_TOKEN` (S01 check 17). Not for the apps: it shows what the
 * server spends and holds, so the budget can be watched and the walk can prove the checks.
 */
import { ChannelSchema } from '@kanjo/domain'
import { Hono } from 'hono'
import { bearerAuth } from 'hono/bearer-auth'
import { z } from 'zod'

import { valid } from '../lib/validate'
import type { Services } from '../services'

class ProbeRollback extends Error {}

export function internalRoutes(s: Services) {
  return new Hono()
    .use(bearerAuth({ token: s.config.INTERNAL_STATUS_TOKEN }))
    .get('/status', (c) =>
      c.json({
        now: new Date().toISOString(),
        startedAt: new Date(s.startedAt).toISOString(),
        uptimeSeconds: Math.round((Date.now() - s.startedAt) / 1000),
        calls: s.usage.report(),
        budget: s.budget.report(),
        coingeckoQueue: s.cg.queued,
        cache: {
          entries: s.cache.size,
          ...s.cache.stats,
          market: s.cache.ages((key) => key.startsWith('cg:')),
        },
        hotSet: s.hot.report(),
        live: s.live.report(),
        restFallback: { coins: s.hub.restCoins(), held: [...s.restPrices.keys()] },
        hub: s.hub.report(),
        jupiter: s.jupiter.report(),
        outbox: s.jobs.stats,
        rpc: { helius: Boolean(s.config.HELIUS_API_KEY) },
      }),
    )
    /**
     * Sends one outbox event inside a transaction, committed or rolled back, so the walk can prove a
     * committed change reaches a subscribed socket and a rolled-back one sends nothing (check 4).
     */
    .post('/outbox/probe', valid('json', z.object({ channel: ChannelSchema, rollback: z.boolean().default(false) })), async (c) => {
      const { channel, rollback } = c.req.valid('json')
      let event: unknown = null
      try {
        await s.db.transaction(async (tx) => {
          event = await s.jobs.send(tx, { channel, version: Date.now(), data: { probe: true, rollback } })
          if (rollback) throw new ProbeRollback()
        })
      } catch (error) {
        if (!(error instanceof ProbeRollback)) throw error
        return c.json({ committed: false as const, event })
      }
      return c.json({ committed: true as const, event })
    })
}
