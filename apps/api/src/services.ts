import { Funding } from './funding/providers'
/**
 * Builds every server part once and wires them together. Routes receive this container; nothing
 * reaches for a global.
 */
import { CLUSTER_IDS, type ClusterId, type LivePrice } from '@kanjo/domain'
import { and, eq, inArray } from 'drizzle-orm'

import { Auth } from './auth/siws'
import { createRpc, type SolanaRpc } from './chain/rpc'
import { Chain } from './chain/service'
import type { Config } from './config'
import type { Db } from './db/client'
import { cardOrders } from './db/schema'
import { Jobs } from './jobs/outbox'
import { MissLimiter } from './lib/limits'
import { Usage } from './lib/usage'
import { Budget } from './market/budget'
import { SnapshotCache } from './market/cache'
import { CoinGecko } from './market/coingecko'
import { HotSet } from './market/hot-set'
import { Jupiter } from './market/jupiter'
import { LivePrices } from './market/live'
import { Market } from './market/service'
import { Hub } from './realtime/hub'

export function createServices(config: Config, db: Db) {
  const usage = new Usage(db)
  const budget = new Budget(usage)
  const cache = new SnapshotCache(db, () => budget.stretch)
  const hot = new HotSet(() => budget.stretch)
  const cg = new CoinGecko(config.COINGECKO_PRO_API_KEY, usage, budget)
  const rpcs = Object.fromEntries(CLUSTER_IDS.map((cluster) => [cluster, createRpc(cluster, config.HELIUS_API_KEY, usage, cluster === 'devnet' ? config.DEVNET_RPC_URL : undefined)])) as Record<
    ClusterId,
    SolanaRpc
  >
  const chain = new Chain(rpcs, cache)
  const market = new Market(cg, cache, hot, chain)
  const jupiter = new Jupiter(config.JUPITER_API_KEY, usage, db)
  const auth = new Auth(db, config.APP_ORIGIN)
  /** The REST fallback for coins the live socket isn't streaming. */
  const restPrices = new Map<string, LivePrice>()
  const hub = new Hub({
    auth,
    ownsOrder: async (wallets, orderId) => {
      const rows = await db
        .select({ id: cardOrders.id })
        .from(cardOrders)
        .where(and(eq(cardOrders.id, orderId), inArray(cardOrders.wallet, wallets)))
        .limit(1)
      return rows.length > 0
    },
    restPrice: (id) => restPrices.get(id) ?? null,
  })
  const live = new LivePrices(config.COINGECKO_PRO_API_KEY, usage, budget, hub)
  hub.attachLive(live)
  const jobs = new Jobs(config.DATABASE_URL)

  return {
    config,
    funding: new Funding(config),
    db,
    usage,
    budget,
    cache,
    hot,
    cg,
    rpcs,
    chain,
    market,
    jupiter,
    auth,
    hub,
    live,
    jobs,
    restPrices,
    /** Cache misses that would call CoinGecko or Jupiter, per client IP and overall. */
    marketMisses: new MissLimiter(20, 100),
    /** Cache misses that would call our RPC (Helius free plan: 10 requests a second). */
    rpcMisses: new MissLimiter(60, 400),
    /** New SIWS inputs per IP. */
    signInIssues: new MissLimiter(20, 300),
    startedAt: Date.now(),
  }
}

export type Services = ReturnType<typeof createServices>
