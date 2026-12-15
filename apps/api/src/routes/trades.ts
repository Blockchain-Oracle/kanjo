import { lockMarket } from '../chain/market-lock'
import { getBase64EncodedWireTransaction } from '@solana/kit'
import { AddressSchema, ClusterSchema, PublicIdSchema, type ClusterId } from '@kanjo/domain'
import { and, eq, inArray, desc } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { buildDeskTrade, deskApproval, deskEstimate, deskTarget, tradeMessage } from '../chain/desk'
import { checkedTransaction, partial } from '../chain/payment'
import {
  assetUnits,
  buildTrade,
  changed,
  marketEstimate,
  targetEstimate,
  previewDeltas,
  tradeIntent,
  type TradeInput,
} from '../chain/trade'
import { trades } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
const scope = z.object({ cluster: ClusterSchema, wallet: AddressSchema })
const request = z.object({
  cluster: ClusterSchema,
  mint: AddressSchema,
  counter: AddressSchema.optional(),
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
const active = (cluster: ClusterId, wallet: string) =>
  and(eq(trades.cluster, cluster), eq(trades.wallet, wallet), inArray(trades.status, ['approving', 'sent', 'checking']))
const row = (cluster: ClusterId, wallet: string, id: string) =>
  and(eq(trades.id, id), eq(trades.wallet, wallet), eq(trades.cluster, cluster))
function replay(r: Trade, input: TradeInput) {
  if (
    r.mint !== input.mint ||
    r.review.counter !== input.counter ||
    r.review.amount !== input.amount ||
    r.review.side !== input.side ||
    r.review.minimumReceive !== input.minimumReceive
  )
    throw changed()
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
      const input = c.req.valid('json')
      return c.json(await (input.cluster === 'devnet' ? deskEstimate(s, input) : marketEstimate(s, input)))
    })
    .post('/trades/target', valid('json', request), async (c) => {
      limits.take(clientIp(c))
      const input = c.req.valid('json')
      return c.json(await (input.cluster === 'devnet' ? deskTarget(s, input) : targetEstimate(s, input)))
    })
    .post(
      '/trades/prepare',
      auth,
      valid('json', request.extend({ wallet: AddressSchema, intent: PublicIdSchema, minimumReceive: request.shape.amount.optional() })),
      async (c) => {
        const { cluster, mint, counter, side, amount, wallet, intent, minimumReceive } = c.req.valid('json')
        verify(wallet, c.var.session.wallets)
        limits.take(clientIp(c))
        const input = { mint, counter, side, amount, minimumReceive }
        const key = and(eq(trades.wallet, wallet), eq(trades.cluster, cluster), eq(trades.intent, intent))
        const [old] = await s.db.select().from(trades).where(key)
        if (old) return c.json(replay(old, input))
        const [live] = await s.db.select({ id: trades.id }).from(trades).where(active(cluster, wallet))
        if (live) throw busy()
        const ticket = await (cluster === 'devnet' ? buildDeskTrade(s, wallet, input) : buildTrade(s, wallet, input))
        return c.json(
          await s.db.transaction(async (tx) => {
            await lockMarket(tx, wallet, false)
            const [previous] = await tx.select().from(trades).where(key)
            if (previous) return replay(previous, input)
            const [pending] = await tx.select({ id: trades.id }).from(trades).where(active(cluster, wallet))
            if (pending) throw busy()
            await tx
              .update(trades)
              .set({ status: 'expired', updatedAt: new Date() })
              .where(and(eq(trades.cluster, cluster), eq(trades.wallet, wallet), eq(trades.status, 'quoted')))
            const [item] = await tx
              .insert(trades)
              .values({ ...ticket, status: 'quoted', intent })
              .returning()
            if (!item) throw changed()
            return present(item)
          }),
        )
      },
    )
    .post(
      '/trades/approve',
      auth,
      valid(
        'json',
        order.extend({
          mint: AddressSchema,
          counter: AddressSchema.optional(),
          raw: z.string(),
          minRaw: z.string(),
          fee: z.string(),
          rent: z.string(),
        }),
      ),
      async (c) => {
        const approval = c.req.valid('json'),
          { cluster, wallet, id } = approval
        verify(wallet, c.var.session.wallets)
        limits.take(clientIp(c))
        return c.json(
          await s.db.transaction(async (tx) => {
            await lockMarket(tx, wallet, false)
            const [r] = await tx.select().from(trades).where(row(cluster, wallet, id)).for('update')
            if (!r) throw unavailable()
            const q = r.review
            if (
              r.status !== 'quoted' ||
              q.mint !== approval.mint ||
              q.counter !== approval.counter ||
              q.raw !== approval.raw ||
              q.minRaw !== approval.minRaw ||
              q.fee !== approval.fee ||
              q.rent !== approval.rent ||
              Date.parse(q.expiresAt) <= Date.now()
            )
              throw changed()
            const [live] = await tx.select({ id: trades.id }).from(trades).where(active(cluster, wallet))
            if (live) throw busy()
            if (cluster === 'devnet') {
              const signed = await deskApproval(s, r)
              const height = await s.chain.rpc(cluster).getBlockHeight({ commitment: 'confirmed' }).send()
              if (r.lastValidBlockHeight - height < 32n || Date.parse(q.expiresAt) <= Date.now()) throw changed()
              await tx
                .update(trades)
                .set({ status: 'approving', updatedAt: new Date() })
                .where(row(cluster, wallet, id))
              return { id, wallet, review: q, transaction: getBase64EncodedWireTransaction(signed) as string }
            }
            const facts = await assetUnits(s, q)
            if (
              facts.from.mint !== q.input ||
              facts.to.mint !== q.output ||
              (q.counter &&
                (facts.other.multiplier !== q.other?.multiplier ||
                  facts.other.program !== q.other?.program ||
                  facts.other.decimals !== q.other?.decimals)) ||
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
            await tx.update(trades).set({ status: 'approving', updatedAt: new Date() }).where(row(cluster, wallet, id))
            return { id, wallet, review: q, transaction: getBase64EncodedWireTransaction(signed) as string }
          }),
        )
      },
    )
    .post('/trades/signed', auth, valid('json', order.extend({ transaction: z.string().min(174).max(1644) })), async (c) => {
      const { cluster, wallet, id, transaction } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      return c.json(
        await s.db.transaction(async (tx) => {
          const [r] = await tx.select().from(trades).where(row(cluster, wallet, id)).for('update')
          if (!r) throw unavailable()
          if (!['sent', 'approving', 'confirmed'].includes(r.status)) throw changed()
          const signed = await checkedTransaction(s, tradeIntent(r), await tradeMessage(s, r), transaction)
          if (r.signature === signed.signature) return present(r)
          if (r.status !== 'approving') throw changed()
          const height = await s.chain.rpc(cluster).getBlockHeight({ commitment: 'confirmed' }).send()
          if (height > r.lastValidBlockHeight) throw changed()
          const [sent] = await tx
            .update(trades)
            .set({ status: 'sent', signedTransaction: signed.wire, signature: signed.signature, updatedAt: new Date() })
            .where(row(cluster, wallet, id))
            .returning()
          return present(sent!)
        }),
      )
    })
    .get('/trades/history', auth, valid('query', scope.extend({ id: z.uuid().optional() })), async (c) => {
      const { cluster, wallet, id } = c.req.valid('query')
      verify(wallet, c.var.session.wallets)
      const rows = await s.db
        .select()
        .from(trades)
        .where(
          id
            ? row(cluster, wallet, id)
            : and(
                eq(trades.cluster, cluster),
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
