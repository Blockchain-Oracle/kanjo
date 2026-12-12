import { getBase64EncodedWireTransaction } from '@solana/kit'
import { AddressSchema, PublicIdSchema } from '@kanjo/domain'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { basketPositions, buildBasket, checkPart, partIntent } from '../chain/basket'
import { checkedTransaction, partial, type Tx } from '../chain/payment'
import { changed } from '../chain/trade'
import { basketOrders as orders, trades } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
import { getBasket } from './baskets'

type Order = typeof orders.$inferSelect
const scope = z.object({ wallet: AddressSchema, basketId: PublicIdSchema, cluster: z.literal('mainnet') })
type Scope = z.infer<typeof scope>
const byId = scope.extend({ id: z.uuid() })
const hidden = () => notFound('Order unavailable for this basket and wallet.')
const check = (wallet: string, known: string[]) => {
  if (!known.includes(wallet)) throw hidden()
}
const owned = (x: Scope) => and(eq(orders.cluster, 'mainnet'), eq(orders.basketId, x.basketId), eq(orders.wallet, x.wallet))
const waiting = (wallet: string) =>
  and(eq(orders.cluster, 'mainnet'), eq(orders.wallet, wallet), inArray(orders.status, ['approving', 'sent', 'checking']))
function present(o: Order) {
  return {
    id: o.id,
    retryOf: o.retryOf,
    cluster: o.cluster,
    wallet: o.wallet,
    basketId: o.basketId,
    action: o.action,
    amount: o.amount,
    status: o.status,
    expiresAt: o.expiresAt.toISOString(),
    createdAt: o.createdAt.toISOString(),
    groups: o.groups.map((g) => ({
      hash: g.messageHash,
      fee: g.fee,
      rent: g.rent,
      legs: g.legs,
      state: g.state,
      signature: g.signature,
      receipt: g.receipt,
      accounts: g.accounts,
      bytes: g.bytes,
    })),
  }
}
async function lock(tx: Tx, wallet: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'trade:' + wallet},0))`)
  const [pending] = await tx.select({ id: orders.id }).from(orders).where(waiting(wallet))
  const [trade] = await tx
    .select({ id: trades.id })
    .from(trades)
    .where(and(eq(trades.wallet, wallet), inArray(trades.status, ['approving', 'sent', 'checking'])))
  if (pending || trade)
    throw new ApiError(409, 'pending-trade', 'This wallet has an unfinished trade. Check it before placing another order.')
}
async function remaining(db: Pick<Tx, 'select'>, scope: Scope, retryOf: string, action: Order['action'], amount: string) {
  const [last] = await db
    .select()
    .from(orders)
    .where(and(owned(scope), inArray(orders.status, ['partial', 'confirmed'])))
    .orderBy(desc(orders.createdAt))
    .limit(1)
  if (!last || last.id !== retryOf || last.status !== 'partial' || last.action !== action || last.amount !== amount)
    throw new ApiError(409, 'basket-retry', 'This order has changed. Check the latest holdings before continuing.')
  return last.groups
}
export function basketOrders(s: Services) {
  const auth = requireSession(s),
    limit = new MissLimiter(10, 60)
  return new Hono()
    .use('/basket-orders/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .get('/basket-orders/positions', auth, valid('query', scope), async (c) => {
      const { wallet, basketId } = c.req.valid('query')
      check(wallet, c.var.session.wallets)
      s.rpcMisses.take(clientIp(c))
      return c.json(await basketPositions(s, wallet, await getBasket(s, wallet, basketId)))
    })
    .get('/basket-orders/history', auth, valid('query', scope), async (c) => {
      const input = c.req.valid('query')
      check(input.wallet, c.var.session.wallets)
      await getBasket(s, input.wallet, input.basketId)
      const rows = await s.db.select().from(orders).where(owned(input)).orderBy(desc(orders.createdAt)).limit(30)
      const [open] = await s.db.select({ id: orders.id, basketId: orders.basketId }).from(orders).where(waiting(input.wallet))
      return c.json({ items: rows.map(present), open: open ?? null })
    })
    .post(
      '/basket-orders/prepare',
      auth,
      valid(
        'json',
        scope.extend({
          intent: PublicIdSchema,
          retryOf: z.uuid().optional(),
          amount: z.string().max(22),
          action: z.enum(['buy', 'sell', 'rebalance']),
        }),
      ),
      async (c) => {
        const input = c.req.valid('json'),
          { action, amount, wallet, basketId, intent } = input
        check(wallet, c.var.session.wallets)
        limit.take(clientIp(c))
        const recipe = await getBasket(s, wallet, basketId)
        const existing = and(eq(orders.wallet, wallet), eq(orders.intent, intent))
        const replay = (r: Order) => {
          if (r.retryOf !== (input.retryOf ?? null) || r.basketId !== basketId || r.action !== action || r.amount !== amount)
            throw changed()
          return present(r)
        }
        const [same] = await s.db.select().from(orders).where(existing)
        if (same) return c.json(replay(same))
        const previous = input.retryOf ? await remaining(s.db, input, input.retryOf, action, amount) : undefined
        const built = await buildBasket(s, wallet, recipe, action, amount, previous)
        return c.json(
          await s.db.transaction(async (tx) => {
            await lock(tx, wallet)
            const [again] = await tx.select().from(orders).where(existing)
            if (again) return replay(again)
            await tx
              .update(orders)
              .set({ status: 'expired', updatedAt: new Date() })
              .where(and(eq(orders.wallet, wallet), eq(orders.status, 'quoted')))
            const [r] = await tx
              .insert(orders)
              .values({ ...input, ...built, status: 'quoted' })
              .returning()
            return present(r!)
          }),
        )
      },
    )
    .post(
      '/basket-orders/approve',
      auth,
      valid(
        'json',
        byId.extend({
          hashes: z
            .array(z.string().regex(/^[a-f0-9]{64}$/))
            .min(1)
            .max(5),
        }),
      ),
      async (c) => {
        const input = c.req.valid('json'),
          { wallet, id, hashes } = input
        check(wallet, c.var.session.wallets)
        limit.take(clientIp(c))
        const recipe = await getBasket(s, wallet, input.basketId)
        return c.json(
          await s.db.transaction(async (tx) => {
            await lock(tx, wallet)
            const [r] = await tx
              .select()
              .from(orders)
              .where(and(owned(input), eq(orders.id, id)))
              .for('update')
            if (!r) throw hidden()
            if (
              r.status !== 'quoted' ||
              r.expiresAt.getTime() <= Date.now() ||
              r.groups.length !== hashes.length ||
              r.groups.some((g, i) => g.messageHash !== hashes[i])
            )
              throw changed()
            if (r.retryOf) await remaining(tx, input, r.retryOf, r.action, r.amount)
            const [height, snapshot] = await Promise.all([
              s.chain.rpc('mainnet').getBlockHeight({ commitment: 'confirmed' }).send(),
              basketPositions(s, wallet, recipe),
            ])
            if (BigInt(snapshot.sol) < r.groups.reduce((sum, g) => sum + BigInt(g.rent) + BigInt(g.fee), 0n)) throw changed()
            const transactions = await Promise.all(
              r.groups.map(async (g) => {
                if (
                  BigInt(g.height) - height < 32n ||
                  g.legs.some(
                    (l) =>
                      !snapshot.positions.some(
                        (p) => p.mint === l.mint && p.program === l.program && p.decimals === l.decimals && p.multiplier === l.multiplier,
                      ),
                  )
                )
                  throw changed()
                const signed = await partial(s, partIntent(g), { ...g, payer: wallet })
                const costs = await checkPart(s, wallet, g.usdc, g.legs, signed)
                if (costs.fee !== g.fee || costs.rent !== g.rent) throw changed()
                return getBase64EncodedWireTransaction(signed) as string
              }),
            )
            if (r.expiresAt.getTime() <= Date.now()) throw changed()
            await tx
              .update(orders)
              .set({ status: 'approving', groups: r.groups.map((g) => ({ ...g, state: 'approving' as const })), updatedAt: new Date() })
              .where(eq(orders.id, id))
            return { review: present(r), transactions }
          }),
        )
      },
    )
    .post(
      '/basket-orders/signed',
      auth,
      valid('json', byId.extend({ transactions: z.array(z.string().min(174).max(1644)).min(1).max(5) })),
      async (c) => {
        const input = c.req.valid('json'),
          { wallet, id, transactions } = input
        check(wallet, c.var.session.wallets)
        return c.json(
          await s.db.transaction(async (tx) => {
            const [r] = await tx
              .select()
              .from(orders)
              .where(and(owned(input), eq(orders.id, id)))
              .for('update')
            if (!r) throw hidden()
            if (r.status === 'quoted' || r.groups.length !== transactions.length) throw changed()
            const signed = await Promise.all(
              r.groups.map((g, i) => checkedTransaction(s, partIntent(g), { ...g, payer: wallet }, transactions[i]!)),
            )
            if (signed.every((item, i) => item.signature === r.groups[i]?.signature)) return present(r)
            const height = await s.chain.rpc('mainnet').getBlockHeight({ commitment: 'confirmed' }).send()
            if (r.status !== 'approving' || r.groups.some((g) => g.state !== 'approving' || BigInt(g.height) < height)) throw changed()
            const groups = r.groups.map((g, i) => ({
              ...g,
              signature: signed[i]!.signature,
              signedTransaction: signed[i]!.wire,
              state: 'sent' as const,
            }))
            const [updated] = await tx
              .update(orders)
              .set({ status: 'sent', groups, updatedAt: new Date() })
              .where(eq(orders.id, id))
              .returning()
            return present(updated!)
          }),
        )
      },
    )
}
