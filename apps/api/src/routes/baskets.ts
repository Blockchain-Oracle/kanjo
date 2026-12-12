import { randomBytes } from 'node:crypto'
import { AddressSchema, PublicIdSchema, Recipe } from '@kanjo/domain'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { baskets } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'

const scope = z.object({ wallet: AddressSchema, cluster: z.literal('mainnet') })
const manage = scope.extend({ id: PublicIdSchema })
const hidden = () => notFound('Basket unavailable. Check the wallet or request a new link.')
const changed = () => new ApiError(409, 'basket-changed', 'The basket or an issuer changed. Review each mint before saving.')
const key = () => randomBytes(18).toString('base64url')
type Row = typeof baskets.$inferSelect
function recipe(r: Row) {
  return { name: r.name, legs: r.items.map((t) => ({ mint: t.mint, weight: t.weightBps / 100, id: t.coinId ?? '' })) }
}
const summary = (r: Row) => ({ ...recipe(r), id: r.id, share: r.shareId, createdAt: r.createdAt.toISOString() })
const owned = (wallet: string) => and(eq(baskets.cluster, 'mainnet'), eq(baskets.ownerWallet, wallet))
export async function getBasket(s: Services, wallet: string, id: string) {
  const [r] = await s.db
    .select()
    .from(baskets)
    .where(and(owned(wallet), eq(baskets.id, id)))
  if (!r) throw hidden()
  return summary(r)
}
function owner(wallet: string, list: readonly string[]) {
  if (!list.includes(wallet)) throw hidden()
}

export function basketRoutes(s: Services) {
  const auth = requireSession(s),
    changes = new MissLimiter(20, 240)
  return new Hono()
    .get('/baskets/shared/:id', valid('param', z.object({ id: PublicIdSchema })), async (c) => {
      c.header('Cache-Control', 'no-store')
      const [r] = await s.db
        .select()
        .from(baskets)
        .where(and(eq(baskets.shareId, c.req.valid('param').id), eq(baskets.cluster, 'mainnet')))
      if (!r) throw hidden()
      return c.json(recipe(r))
    })
    .get('/baskets/saved', auth, valid('query', scope), async (c) => {
      c.header('Cache-Control', 'private, no-store')
      const { wallet } = c.req.valid('query')
      owner(wallet, c.var.session.wallets)
      const rows = await s.db.select().from(baskets).where(owned(wallet)).orderBy(desc(baskets.createdAt))
      return c.json({ items: rows.map(summary) })
    })
    .post('/baskets/save', auth, valid('json', scope.extend({ recipe: Recipe, intent: PublicIdSchema })), async (c) => {
      const { wallet, recipe: requested, intent } = c.req.valid('json')
      owner(wallet, c.var.session.wallets)
      changes.take(clientIp(c))
      const universe = await s.market.basketUniverse()
      if (universe.directoryStale || !requested.legs.every((item) => universe.value.some((u) => u.id === item.id && u.mint === item.mint)))
        throw changed()
      const items = requested.legs.map((leg) => ({ coinId: leg.id, mint: leg.mint, weightBps: leg.weight * 100 }))
      await s.db
        .insert(baskets)
        .values({ id: key(), ownerWallet: wallet, cluster: 'mainnet', intent, name: requested.name, items })
        .onConflictDoNothing()
      const [row] = await s.db
        .select()
        .from(baskets)
        .where(and(owned(wallet), eq(baskets.intent, intent)))
      if (
        !row ||
        JSON.stringify(recipe(row)) !==
          JSON.stringify({ name: requested.name, legs: requested.legs.map((l) => ({ mint: l.mint, weight: l.weight, id: l.id })) })
      )
        throw changed()
      return c.json(summary(row))
    })
    .post('/baskets/share', auth, valid('json', manage.extend({ enabled: z.boolean() })), async (c) => {
      const { wallet, id, enabled } = c.req.valid('json')
      owner(wallet, c.var.session.wallets)
      changes.take(clientIp(c))
      return c.json(
        await s.db.transaction(async (tx) => {
          const where = and(owned(wallet), eq(baskets.id, id))
          const [before] = await tx.select().from(baskets).where(where).for('update')
          if (!before) throw hidden()
          const [updated] = await tx
            .update(baskets)
            .set({ shareId: enabled ? (before.shareId ?? key()) : null, updatedAt: new Date() })
            .where(where)
            .returning()
          return summary(updated!)
        }),
      )
    })
}
