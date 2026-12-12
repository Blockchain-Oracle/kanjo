import { contextFor, holderTrend, marketFlow, tokenHistory, treasury, issuerMarkets } from '../market/research'
/** Market data and quotes: CoinGecko through our cache, Jupiter through its queue. */
import { AddressSchema, BASKET_MAX_LEGS, CoinIdSchema, validWeights } from '@kanjo/domain'
import { Hono, type Context } from 'hono'
import { z } from 'zod'

import { badRequest } from '../lib/errors'
import { clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'

const commaList = <T extends z.ZodType<string, string>>(item: T, max: number) =>
  z
    .string()
    .transform((text) =>
      text
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item).min(1).max(max))

/** A basket in a link: "id:weight,id:weight", one to five stocks, whole percents. */
const BasketSpec = z
  .string()
  .max(460)
  .regex(/^[a-z0-9._-]+:\d{1,3}(?:,[a-z0-9._-]+:\d{1,3})*$/)
  .transform((text) =>
    text
      .split(',')
      .filter(Boolean)
      .map((part) => {
        const [id, weight] = part.split(':')
        return { id: id ?? '', weight: Number(weight) }
      }),
  )
  .pipe(
    z
      .array(
        z.object({
          id: CoinIdSchema,
          weight: z.number().int().min(1).max(100),
        }),
      )
      .min(1)
      .max(BASKET_MAX_LEGS)
      .refine((legs) => validWeights(legs) && new Set(legs.map((l) => l.id)).size === legs.length),
  )

export function marketRoutes(s: Services) {
  const gate = (c: Context) => () => s.marketMisses.take(clientIp(c))

  return new Hono()
    .get('/search', valid('query', z.object({ q: z.string().trim().min(2).max(80) })), async (c) =>
      c.json(await s.market.search(c.req.valid('query').q, gate(c))),
    )
    .get('/coins/:id/summary', valid('param', z.object({ id: CoinIdSchema })), async (c) =>
      c.json(await s.market.coin(c.req.valid('param').id, gate(c))),
    )
    .get('/rates', async (c) => c.json(await s.market.rates()))
    .get('/fx', async (c) => c.json(await s.market.fx()))
    .get('/markets', async (c) => c.json(await s.market.markets()))
    .get('/markets/watch', valid('query', z.object({ ids: commaList(CoinIdSchema, 20).optional() })), async (c) => {
      const { ids } = c.req.valid('query')
      return c.json(await s.market.watch(ids, gate(c)))
    })
    .get(
      '/coins/:id/chart',
      valid('param', z.object({ id: CoinIdSchema })),
      valid('query', z.object({ days: z.enum(['1', '7', '30', '365']).default('1') })),
      async (c) => c.json(await s.market.chart(c.req.valid('param').id, c.req.valid('query').days, gate(c))),
    )
    .get('/rwa/:id', valid('param', z.object({ id: CoinIdSchema })), async (c) =>
      c.json(await s.market.rwa(c.req.valid('param').id, gate(c))),
    )
    .get('/rwa/:id/issuers', valid('param', z.object({ id: CoinIdSchema })), async (c) =>
      c.json(await issuerMarkets(s, c.req.valid('param').id, gate(c))),
    )
    .get('/rwa/:id/treasury', valid('param', z.object({ id: CoinIdSchema })), async (c) =>
      c.json({ treasury: await treasury(s, c.req.valid('param').id, gate(c)) }),
    )
    .get(
      '/coins/:id/context',
      valid('param', z.object({ id: CoinIdSchema })),
      valid('query', z.object({ before: z.string().datetime().optional() })),
      async (c) => {
        const before = c.req.valid('query').before
        return c.json(await contextFor(s, c.req.valid('param').id, gate(c), before ? Date.parse(before) : Date.now()))
      },
    )
    .get(
      '/tokens/:mint/chart',
      valid('param', z.object({ mint: AddressSchema })),
      valid('query', z.object({ days: z.enum(['1', '7', '30', '365']) })),
      async (c) => c.json(await tokenHistory(s, c.req.valid('param').mint, c.req.valid('query').days, gate(c))),
    )
    .get('/tokens/:mint/trend', valid('param', z.object({ mint: AddressSchema })), async (c) =>
      c.json(await holderTrend(s, c.req.valid('param').mint, gate(c))),
    )
    .get('/tokens/:mint/flow', valid('param', z.object({ mint: AddressSchema })), async (c) =>
      c.json(await marketFlow(s, c.req.valid('param').mint, gate(c))),
    )
    // Explore displays the age and rechecks stale lists. Trade builders keep the default wait.
    .get('/stocks', async (c) => c.json(await s.market.stocks({ waitMs: 0 })))
    .get('/tokens/:mint', valid('param', z.object({ mint: AddressSchema })), async (c) =>
      c.json(await s.market.token(c.req.valid('param').mint, gate(c))),
    )
    .get('/tokens/:mint/holders', valid('param', z.object({ mint: AddressSchema })), async (c) =>
      c.json(await s.market.holders(c.req.valid('param').mint, gate(c))),
    )
    .get('/market-prices', valid('query', z.object({ mints: commaList(AddressSchema, 100) })), async (c) =>
      c.json(await s.market.marketPrices(c.req.valid('query').mints, gate(c))),
    )
    .get('/baskets/universe', async (c) => {
      const universe = await s.market.basketUniverse()
      return c.json({
        ...universe,
        value: universe.value.map((coin) => ({
          ...coin,
          ...s.jupiter.route(coin.mint),
        })),
      })
    })
    .get('/baskets/history', valid('query', z.object({ b: BasketSpec, days: z.enum(['30', '365']).default('365') })), async (c) => {
      const { b, days } = c.req.valid('query')
      const universe = await s.market.basketUniverse()
      if (!b.every((leg) => universe.value.some((item) => item.id === leg.id)))
        throw badRequest('A stock is missing from the current list.')
      return c.json(await s.market.basketHistory(b, days, gate(c)))
    })
    .get('/wallets/:owner/pnl', valid('param', z.object({ owner: AddressSchema })), async (c) =>
      c.json(await s.market.pnl(c.req.valid('param').owner, gate(c))),
    )
    .get(
      '/trade/quote',
      valid(
        'query',
        z.object({
          mint: AddressSchema,
          amount: z.string().regex(/^[1-9]\d{0,15}$/, 'Amount in base units'),
          side: z.enum(['buy', 'sell']).default('buy'),
        }),
      ),
      async (c) => {
        const { mint, amount, side } = c.req.valid('query')
        s.marketMisses.take(clientIp(c))
        const outcome = await s.jupiter.quote(side, mint, amount)
        if (!outcome.ok)
          return c.json(
            {
              ok: false as const,
              reason: outcome.reason,
              code: outcome.code,
              cluster: 'mainnet' as const,
            },
            200,
          )
        return c.json(
          {
            ok: true as const,
            cluster: 'mainnet' as const,
            source: 'jupiter' as const,
            quote: outcome.quote,
          },
          200,
        )
      },
    )
    .get('/coins/prices', valid('query', z.object({ ids: commaList(CoinIdSchema, 50) })), async (c) => {
      const { ids } = c.req.valid('query')
      if (!ids.length) throw badRequest('No coin ids')
      return c.json(await s.market.coinPrices(ids, gate(c)))
    })
}
