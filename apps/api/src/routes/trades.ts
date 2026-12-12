import { getBase64EncodedWireTransaction } from '@solana/kit'
import { AddressSchema, PublicIdSchema } from '@kanjo/domain'
import { and, eq, inArray, desc, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { checkedTransaction, partial, type Tx } from '../chain/payment'
import { assetUnits, buildTrade, changed, marketEstimate, previewDeltas, tradeIntent, type TradeInput } from '../chain/trade'
import { basketOrders, trades } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
const scope = z.object({ cluster: z.literal('mainnet'), wallet: AddressSchema })
const request = z.object({
  cluster: z.literal('mainnet'),
  mint: AddressSchema,
  amount: z.string().regex(/^\d{1,20}(?:\.\d{1,18})?$/),
  side: z.enum(['buy', 'sell']),
})
const order = scope.extend({ id: z.uuid() })
type Trade = typeof trades.$inferSelect
const unavailable = () => notFound('This trade is unavailable for the current wallet.')
const busy = () =>
  new ApiError(409, 'trade-in-progress', 'A previous trade is still open. Check it in your trade history before starting another.')
function verify(wallet: string, known: readonly string[]) {
  if (!known.includes(wallet)) throw unavailable()
}
function present(r: Trade) {
  return {
    id: r.id,
    wallet: r.wallet,
    cluster: r.cluster,
    mint: r.mint,
    status: r.status,
    review: r.review,
    receipt: r.receipt,
    signature: r.signature,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }
}
const lock = async (tx: Tx, wallet: string) => {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'trade:' + wallet},0))`)
  const [current] = await tx
    .select({ id: basketOrders.id })
    .from(basketOrders)
    .where(and(eq(basketOrders.wallet, wallet), inArray(basketOrders.status, ['approving', 'sent', 'checking'])))
  if (current) throw new ApiError(409, 'basket-open', 'Check your open basket order before trading again.')
}
const active = (wallet: string) =>
  and(eq(trades.cluster, 'mainnet'), eq(trades.wallet, wallet), inArray(trades.status, ['approving', 'sent', 'checking']))
const row = (wallet: string, id: string) => and(eq(trades.id, id), eq(trades.wallet, wallet), eq(trades.cluster, 'mainnet'))
function replay(r: Trade, input: TradeInput) {
  if (r.mint !== input.mint || r.review.amount !== input.amount || r.review.side !== input.side) throw changed()
  return present(r)
}
export function tradeRoutes(s: Services) {
  const auth = requireSession(s),
    limits = new MissLimiter(12, 160)
  return new Hono()
    .use('/trades/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .post('/trades/estimate', valid('json', request), async (c) => {
      limits.take(clientIp(c))
      return c.json(await marketEstimate(s, c.req.valid('json')))
    })
    .post('/trades/prepare', auth, valid('json', request.extend({ wallet: AddressSchema, intent: PublicIdSchema })), async (c) => {
      const { mint, side, amount, wallet, intent } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      limits.take(clientIp(c))
      const input = { mint, side, amount }
      const key = and(eq(trades.wallet, wallet), eq(trades.cluster, 'mainnet'), eq(trades.intent, intent))
      const [old] = await s.db.select().from(trades).where(key)
      if (old) return c.json(replay(old, input))
      const [live] = await s.db.select({ id: trades.id }).from(trades).where(active(wallet))
      if (live) throw busy()
      const ticket = await buildTrade(s, wallet, input)
      return c.json(
        await s.db.transaction(async (tx) => {
          await lock(tx, wallet)
          const [previous] = await tx.select().from(trades).where(key)
          if (previous) return replay(previous, input)
          const [pending] = await tx.select({ id: trades.id }).from(trades).where(active(wallet))
          if (pending) throw busy()
          await tx
            .update(trades)
            .set({ status: 'expired', updatedAt: new Date() })
            .where(and(eq(trades.wallet, wallet), eq(trades.status, 'quoted')))
          const [item] = await tx
            .insert(trades)
            .values({ ...ticket, status: 'quoted', intent })
            .returning()
          if (!item) throw changed()
          return present(item)
        }),
      )
    })
    .post(
      '/trades/approve',
      auth,
      valid('json', order.extend({ mint: AddressSchema, raw: z.string(), minRaw: z.string(), fee: z.string(), rent: z.string() })),
      async (c) => {
        const approval = c.req.valid('json'),
          { wallet, id } = approval
        verify(wallet, c.var.session.wallets)
        limits.take(clientIp(c))
        return c.json(
          await s.db.transaction(async (tx) => {
            await lock(tx, wallet)
            const [r] = await tx.select().from(trades).where(row(wallet, id)).for('update')
            if (!r) throw unavailable()
            const q = r.review
            if (
              r.status !== 'quoted' ||
              q.mint !== approval.mint ||
              q.raw !== approval.raw ||
              q.minRaw !== approval.minRaw ||
              q.fee !== approval.fee ||
              q.rent !== approval.rent ||
              Date.parse(q.expiresAt) <= Date.now()
            )
              throw changed()
            const [live] = await tx.select({ id: trades.id }).from(trades).where(active(wallet))
            if (live) throw busy()
            const facts = await assetUnits(s, q)
            if (
              facts.multiplier !== q.multiplier ||
              facts.decimals !== q.decimals ||
              String(facts.qty) !== q.raw ||
              facts.program !== q.program
            )
              throw changed()
            const signed = await partial(s, tradeIntent(r), { ...r, payer: wallet })
            const [costs, height] = await Promise.all([
              previewDeltas(s, signed, q),
              s.chain.rpc('mainnet').getBlockHeight({ commitment: 'confirmed' }).send(),
            ])
            if (
              costs.fee !== q.fee ||
              costs.rent !== q.rent ||
              r.lastValidBlockHeight - height < 32n ||
              Date.parse(q.expiresAt) <= Date.now()
            )
              throw changed()
            await tx.update(trades).set({ status: 'approving', updatedAt: new Date() }).where(row(wallet, id))
            return { id, wallet, review: q, transaction: getBase64EncodedWireTransaction(signed) as string }
          }),
        )
      },
    )
    .post('/trades/signed', auth, valid('json', order.extend({ transaction: z.string().min(174).max(1644) })), async (c) => {
      const { wallet, id, transaction } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      return c.json(
        await s.db.transaction(async (tx) => {
          const [r] = await tx.select().from(trades).where(row(wallet, id)).for('update')
          if (!r) throw unavailable()
          if (!['sent', 'approving', 'confirmed'].includes(r.status)) throw changed()
          const signed = await checkedTransaction(s, tradeIntent(r), { ...r, payer: wallet }, transaction)
          if (r.signature === signed.signature) return present(r)
          if (r.status !== 'approving') throw changed()
          const height = await s.chain.rpc('mainnet').getBlockHeight({ commitment: 'confirmed' }).send()
          if (height > r.lastValidBlockHeight) throw changed()
          const [sent] = await tx
            .update(trades)
            .set({ status: 'sent', signedTransaction: signed.wire, signature: signed.signature, updatedAt: new Date() })
            .where(row(wallet, id))
            .returning()
          return present(sent!)
        }),
      )
    })
    .get('/trades/history', auth, valid('query', scope.extend({ id: z.uuid().optional() })), async (c) => {
      const { wallet, id } = c.req.valid('query')
      verify(wallet, c.var.session.wallets)
      const rows = await s.db
        .select()
        .from(trades)
        .where(
          id
            ? row(wallet, id)
            : and(
                eq(trades.cluster, 'mainnet'),
                eq(trades.wallet, wallet),
                inArray(trades.status, ['approving', 'sent', 'confirmed', 'checking', 'failed']),
              ),
        )
        .orderBy(desc(trades.updatedAt))
        .limit(50)
      if (id && !rows.length) throw unavailable()
      return c.json({ items: rows.map(present) })
    })
}
