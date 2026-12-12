import { alertRoutes } from './routes/alerts'
import { loanRoutes } from './routes/loans'
import { basketOrders } from './routes/basket-orders'
import { basketRoutes } from './routes/baskets'
import { tradeRoutes } from './routes/trades'
import { cashOutRoutes } from './routes/cash-out'
import { fundingRoutes } from './routes/funding'
import { counterRoutes } from './routes/counters'
import { reviewRoutes } from './routes/review'
import { activityRoutes } from './routes/activity'
import { paymentRoutes } from './routes/payments'
/**
 * The HTTP surface: `/health`, `/v1/*` for the apps, `/v1/ws` for realtime, `/internal/*` for us.
 * `AppType` is what `@kanjo/api-client` types its calls from.
 */
import { CLUSTER_IDS } from '@kanjo/domain'
import { upgradeWebSocket } from '@hono/node-server'
import { sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'

import { ApiError, ProviderError } from './lib/errors'
import { clientIp } from './lib/limits'
import { requestRoutes } from './routes/requests'
import { authRoutes } from './routes/auth'
import { chainRoutes } from './routes/chain'
import { imageRoutes } from './routes/img'
import { internalRoutes } from './routes/internal'
import { marketRoutes } from './routes/market'
import type { Services } from './services'

const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

export function createApp(s: Services) {
  const appOrigin = new URL(s.config.APP_ORIGIN).origin
  const allowed = (origin: string) => origin === appOrigin || (s.config.NODE_ENV !== 'production' && LOCAL_ORIGIN.test(origin))
  // Wallets fetch the public Solana Pay instruction without cookies or a Kanjo session.
  const walletCors = cors({ origin: '*', allowHeaders: ['Content-Type'], allowMethods: ['GET', 'POST', 'OPTIONS'], maxAge: 600 })
  const corsForV1 = cors({
    origin: (origin) => (allowed(origin) ? origin : null),
    allowHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  })

  const v1 = new Hono()
    .route('/', fundingRoutes(s))
    .route('/', cashOutRoutes(s))
    .route('/', requestRoutes(s))
    .route('/', counterRoutes(s))
    .route('/', paymentRoutes(s))
    .route('/', reviewRoutes(s))
    .route('/', activityRoutes(s))
    .route('/', tradeRoutes(s))
    .route('/', basketRoutes(s))
    .route('/', basketOrders(s))
    .route('/', loanRoutes(s))
    .route('/', alertRoutes(s))
    .route('/', marketRoutes(s))
    .route('/', chainRoutes(s))
    .route('/', imageRoutes())
    .route('/auth', authRoutes(s))

  const app = new Hono()
    .get('/health', async (c) => {
      try {
        await s.db.execute(sql`select 1`)
        return c.json({ ok: true as const, database: 'up' as const, clusters: CLUSTER_IDS }, 200)
      } catch {
        return c.json({ ok: false as const, database: 'down' as const }, 503)
      }
    })
    // CORS for the web app's calls; the WebSocket upgrade has its own Origin check below.
    .use('/v1/*', async (c, next) => {
      if (c.req.path === '/v1/ws') return next()
      if (/^\/v1\/requests\/[^/]+\/solana-pay$/.test(c.req.path)) return walletCors(c, next)
      return corsForV1(c, next)
    })
    .get(
      '/v1/ws',
      async (c, next) => {
        // Browsers send Origin on a WebSocket; refuse any page but ours. Native apps send none.
        const origin = c.req.header('origin')
        if (origin && !allowed(origin)) return c.json({ error: 'forbidden', message: 'Origin not allowed' }, 403)
        if (!s.hub.canConnect(clientIp(c))) return c.json({ error: 'rate-limited', message: 'Too many connections from this address' }, 429)
        await next()
      },
      upgradeWebSocket((c) => {
        const ip = clientIp(c)
        let client: ReturnType<typeof s.hub.open> | null = null
        return {
          onOpen: (_event, ws) => {
            client = s.hub.open(ws, ip)
          },
          onMessage: (event, _ws) => {
            if (client) void s.hub.message(client, event.data)
          },
          onClose: () => {
            if (client) s.hub.close(client)
          },
        }
      }),
    )
    .route('/v1', v1)
    .route('/internal', internalRoutes(s))

  app.onError((error, c) => {
    if (error instanceof ApiError) {
      if (error.retryAfterSeconds) c.header('Retry-After', String(error.retryAfterSeconds))
      return c.json({ error: error.code, message: error.message }, error.status)
    }
    if (error instanceof ProviderError) {
      // A provider failure is never an empty answer (pre-mortem #11).
      return c.json(
        {
          error: 'provider-unavailable',
          provider: error.provider,
          message: `${providerName(error.provider)} isn't answering right now. Try again shortly.`,
        },
        502,
      )
    }
    if (error instanceof HTTPException) return error.getResponse()
    console.error('unhandled', c.req.method, c.req.path, error instanceof Error ? error.message : String(error))
    return c.json({ error: 'internal', message: 'Something went wrong on our side' }, 500)
  })
  app.notFound((c) => c.json({ error: 'not-found', message: 'No such route' }, 404))

  return app
}

function providerName(provider: string) {
  return provider === 'coingecko' ? 'CoinGecko' : provider === 'jupiter' ? 'Jupiter' : provider === 'solana-rpc' ? 'Solana’s RPC' : provider
}

export type AppType = ReturnType<typeof createApp>
