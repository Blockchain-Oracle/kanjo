import { randomUUID } from 'node:crypto'
import { AddressSchema, CLUSTERS, ClusterSchema, FiatCurrencySchema, PublicIdSchema, isBase58Address } from '@kanjo/domain'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { SOL_MINT, TOKEN_PROGRAM } from '../chain/service'
import { cardOrders } from '../db/schema'
import { launchSale, reviewDeposit, saleView, sellOptions, syncSale } from '../funding/sell'
import { sourceIp, units } from '../funding/providers'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { MissLimiter, clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
const country = z.string().regex(/^[A-Z]{2}$/)
const size = z.string().regex(/^[1-9]\d{0,16}$/)
const choice = z.string().regex(/^[A-Za-z_]{2,40}$/)
const conditions = z.object({
  cluster: ClusterSchema,
  country: country.optional(),
  currency: FiatCurrencySchema,
  amount: size.optional(),
  method: choice.optional(),
})
const scope = z.object({ wallet: AddressSchema.refine(isBase58Address), cluster: ClusterSchema })
const orderId = z.string().regex(/^kanjo-[0-9a-f-]{36}$/)
const launch = conditions.extend({ wallet: scope.shape.wallet, amount: size, country, method: choice, total: size }).strict()
function owner(wallets: readonly string[], input: z.infer<typeof scope>) {
  if (!wallets.includes(input.wallet)) throw new ApiError(403, 'wallet', 'Choose the wallet you want to cash out from.')
  return and(eq(cardOrders.side, 'sell'), eq(cardOrders.cluster, input.cluster), eq(cardOrders.wallet, input.wallet))
}
export function cashOutRoutes(s: Services) {
  const auth = requireSession(s)
  const read = new MissLimiter(80, 700),
    write = new MissLimiter(10, 100)
  return new Hono()
    .use('/cash-out/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .get('/cash-out/options', valid('query', conditions), async (c) => {
      read.take(clientIp(c))
      const info = await sellOptions(s, sourceIp(c, s.config), c.req.valid('query'))
      const q = info.quote
      return c.json({
        ...info,
        quote: q ? { total: q.total, fee: q.fee, extra: q.extra, minor: units(q.total, 2).toString(), method: q.method } : null,
      })
    })
    .get('/cash-out/orders', auth, valid('query', scope.extend({ id: orderId.optional() })), async (c) => {
      read.take(clientIp(c))
      const input = c.req.valid('query')
      const rows = await s.db
        .select()
        .from(cardOrders)
        .where(and(owner(c.var.session.wallets, input), input.id ? eq(cardOrders.id, input.id) : undefined))
        .orderBy(desc(cardOrders.createdAt))
        .limit(20)
      if (input.id && !rows.length) throw notFound('No cash-out matches this wallet and network.')
      return c.json({ items: rows.map(saleView) })
    })
    .post('/cash-out/orders', auth, valid('json', launch), async (c) => {
      const input = c.req.valid('json')
      const { wallet, cluster, country, currency, method, total, amount } = input
      const key = PublicIdSchema.safeParse(c.req.header('Idempotency-Key'))
      if (!key.success) throw badRequest('A cash-out reference is required.')
      const same = and(owner(c.var.session.wallets, input), eq(cardOrders.intentKey, key.data))
      write.take(wallet)
      const [existing] = await s.db.select().from(cardOrders).where(same)
      if (existing) {
        const detail = existing.detail as { method: string; country: string }
        if (
          String(existing.assetBase) !== amount ||
          existing.fiatCurrency !== currency ||
          String(existing.fiatMinor) !== total ||
          detail.method !== method ||
          detail.country !== country
        )
          throw new ApiError(409, 'changed', 'The details have changed. Check the original cash-out.')
        return c.json({ order: saleView(existing), url: null })
      }
      const ip = sourceIp(c, s.config)
      const conditions = await sellOptions(s, ip, input)
      const q = conditions.quote
      if (!q || units(q.total, 2) !== BigInt(total) || q.method !== method)
        throw new ApiError(409, 'quote-changed', 'The payout changed. Get a fresh quote.')
      const balances = await s.chain.holdings(cluster, wallet)
      if (balances.stale || balances.value.cluster !== cluster || balances.value.owner !== wallet)
        throw badRequest('Check your wallet balance before continuing.')
      const test = cluster === 'devnet',
        mint = test ? SOL_MINT : CLUSTERS.mainnet.usdcMint
      const ata = test ? null : await s.chain.associatedTokenAccount(wallet, mint, TOKEN_PROGRAM)
      const held = test ? balances.value.lamports : (balances.value.tokens.find((t) => t.account === ata && t.mint === mint)?.raw ?? '0')
      if (BigInt(held) < BigInt(amount)) throw badRequest(test ? 'Not enough Devnet SOL.' : 'Not enough USDC in the sending account.')
      const id = 'kanjo-' + randomUUID()
      const [created] = await s.db
        .insert(cardOrders)
        .values({
          id,
          cluster,
          wallet,
          provider: test ? 'moonpay' : 'coinbase',
          side: 'sell',
          status: 'waiting',
          intentKey: key.data,
          fiatCurrency: currency,
          fiatMinor: BigInt(total),
          assetMint: mint,
          assetBase: BigInt(amount),
          detail: { country, method },
          nextCheckAt: new Date(Date.now() + 20000),
        })
        .onConflictDoNothing()
        .returning()
      if (!created) throw new ApiError(409, 'order', 'Check your current cash-out before trying again.')
      try {
        const url = await launchSale(s, ip, created, q)
        return c.json({ order: saleView(created), url })
      } catch (error) {
        await s.db
          .update(cardOrders)
          .set({ status: 'failed', nextCheckAt: null, updatedAt: new Date(), version: 2 })
          .where(and(eq(cardOrders.id, id), eq(cardOrders.version, 1)))
        throw error
      }
    })
    .post('/cash-out/check', auth, valid('json', scope.extend({ id: orderId, review: z.boolean() })), async (c) => {
      const input = c.req.valid('json')
      const own = owner(c.var.session.wallets, input)
      write.take(input.wallet)
      const [row] = await s.db
        .select()
        .from(cardOrders)
        .where(and(own, eq(cardOrders.id, input.id)))
      if (!row) throw notFound('No matching cash-out for this account.')
      const sale = await syncSale(s, row)
      const review = input.review ? await reviewDeposit(s, sale) : null
      return c.json({ order: saleView(sale), review })
    })
}
