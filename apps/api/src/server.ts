import { liveSweep } from './alerts/live'
import { alertSweep } from './alerts/engine'
import { pushSweep } from './alerts/push'
import { loanSweep } from './jobs/loans'
import { basketSweep } from './jobs/basket-orders'
import { tradeSweep } from './jobs/trades'
import { cardSweep } from './funding/delivery'
import { refundSweep } from './jobs/refunds'
import { creditSweep } from './chain/review'
import { startPayments } from './jobs/payments'
/**
 * Starts the API: services, pg-boss and the outbox worker, the hub, the timers, then the HTTP and
 * WebSocket server. Shutdown runs in order (S01 check 4): stop taking jobs, close sockets, stop
 * pg-boss, flush the call counts, close the pool.
 */
import { CACHE_TTL_MS, WS_MAX_MESSAGE_BYTES } from '@kanjo/domain'
import { serve } from '@hono/node-server'
import { WebSocketServer } from 'ws'

import { createApp } from './app'
import type { Config } from './config'
import { createDb } from './db/client'
import { expireRequests } from './routes/requests'
import { OUTBOX } from './jobs/outbox'
import { createServices } from './services'

export async function startServer(config: Config) {
  const { db, pool } = createDb(config.DATABASE_URL)
  const s = createServices(config, db)

  await s.usage.load().catch((error: Error) => console.error('usage load failed', error.message))
  await s.jupiter.loadRoutes().catch((error: Error) => console.error('route load failed', error.message))
  await s.jobs.start(s.hub)
  s.hot.start()
  s.hub.start()

  const timers: NodeJS.Timeout[] = []
  const every = (ms: number, task: () => unknown) =>
    timers.push(
      setInterval(
        () =>
          void Promise.resolve()
            .then(task)
            .catch(() => {}),
        ms,
      ),
    )

  const checkPayments = await startPayments(s)
  every(4000, checkPayments)
  every(20000, creditSweep(s))
  every(4000, refundSweep(s))
  every(4000, tradeSweep(s))
  every(4000, basketSweep(s))
  every(4000, loanSweep(s))
  every(10000, alertSweep(s))
  every(8000, pushSweep(s))
  every(15000, liveSweep(s))
  every(5000, cardSweep(s))
  every(2_000, () => expireRequests(s).catch(() => console.error('Request expiry sweep failed')))
  // Budget: counts to Postgres and the pace every minute; `/key` every hour.
  every(60_000, () => {
    s.budget.tick()
    s.live.checkBudget()
    return s.usage.flush()
  })
  const readKey = async () => {
    try {
      s.budget.noteKey(await s.cg.get<Record<string, unknown>>('/key', '/key', {}, { priority: 'rate' }))
    } catch (error) {
      console.warn('coingecko /key read failed', (error as Error).message)
    }
  }
  void readKey()
  every(CACHE_TTL_MS.usage, readKey)
  every(10 * 60_000, () => s.auth.sweepNonces())

  // REST prices for coins with viewers that the live socket isn't streaming, every 30 s × stretch.
  let fallbackTimer: NodeJS.Timeout | null = null
  const fallback = async () => {
    const ids = s.hub.restCoins()
    if (ids.length) {
      try {
        const answer = await s.market.coinPrices(ids)
        for (const [id, price] of Object.entries(answer.value)) {
          const previous = s.restPrices.get(id)
          s.restPrices.set(id, price)
          if (previous?.at !== price.at)
            s.hub.publish(`price:${id}`, { id: `${id}@${price.at}`, version: Date.parse(price.at), at: price.at, data: price })
        }
      } catch {
        // CoinGecko down: viewers keep the last price with its time
      }
    }
    for (const id of s.restPrices.keys()) if (!ids.includes(id)) s.restPrices.delete(id)
    fallbackTimer = setTimeout(() => void fallback(), CACHE_TTL_MS.prices * s.budget.stretch)
  }
  fallbackTimer = setTimeout(() => void fallback(), 5_000)

  // Which xStocks Jupiter can route, asked one at a time behind people's quotes.
  void s.jupiter.sweep(async () => (await s.market.basketUniverse()).value.map((coin) => coin.mint))

  const app = createApp(s)
  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_MAX_MESSAGE_BYTES * 2 })
  const server = serve({ fetch: app.fetch, port: config.PORT, websocket: { server: wss } }, (info) => {
    console.log(`api listening on :${info.port}`)
  })

  let stopping = false
  // Node is PID 1 in the container, so it receives the stop signal directly on redeploy.
  async function shutdown(signal: NodeJS.Signals) {
    if (stopping) return
    stopping = true
    console.log(`${signal}: closing`)
    const force = setTimeout(() => process.exit(1), 20_000)
    force.unref()
    for (const timer of timers) clearInterval(timer)
    if (fallbackTimer) clearTimeout(fallbackTimer)
    s.hot.stop()
    s.jupiter.stop()
    try {
      await s.jobs.boss.offWork(OUTBOX) // 1. stop taking jobs
    } catch (error) {
      console.error('offWork failed', (error as Error).message)
    }
    s.hub.stop() // 2. close sockets (clients reconnect to the new container)
    s.live.close()
    wss.close()
    server.close()
    try {
      await s.jobs.stop() // 3. stop pg-boss
    } catch (error) {
      console.error('pg-boss stop failed', (error as Error).message)
    }
    await s.usage.flush() // the last minute's counts
    await pool.end() // 4. close the pool
    console.log('closed')
    process.exit(0)
  }
  process.once('SIGTERM', (signal) => void shutdown(signal))
  process.once('SIGINT', (signal) => void shutdown(signal))
}
