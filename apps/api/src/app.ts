import { Hono } from 'hono'
import { sql } from 'drizzle-orm'
import { CLUSTER_IDS } from '@kanjo/domain'

import type { Db } from './db/client'

export function createApp(deps: { db: Db }) {
  const app = new Hono()

  app.get('/health', async (c) => {
    try {
      await deps.db.execute(sql`select 1`)
      return c.json({ ok: true, database: 'up', clusters: CLUSTER_IDS }, 200)
    } catch {
      return c.json({ ok: false, database: 'down' }, 503)
    }
  })

  return app
}

export type AppType = ReturnType<typeof createApp>
