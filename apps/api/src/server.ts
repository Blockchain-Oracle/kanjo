import { serve } from '@hono/node-server'

import { createApp } from './app'
import type { Config } from './config'
import { createDb } from './db/client'

export function startServer(config: Config) {
  const { db, pool } = createDb(config.DATABASE_URL)
  const app = createApp({ db })

  const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
    console.log(`api listening on :${info.port}`)
  })

  // Node is PID 1 in the container, so it receives the stop signal directly on redeploy.
  function shutdown(signal: NodeJS.Signals) {
    console.log(`${signal}: closing`)
    server.close(() => {
      void pool.end().finally(() => process.exit(0))
    })
  }
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}
