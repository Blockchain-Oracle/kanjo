import { createHash, randomBytes } from 'node:crypto'
import { AddressSchema, BaseUnitsSchema, ClusterSchema, FiatCurrencySchema, PublicIdSchema, shortAddress } from '@kanjo/domain'
import { and, desc, eq, gt, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { charges, counters, duplicates, receipts, requests } from '../db/schema'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
import { priceRequest, publicBill } from './requests'
type Counter = typeof counters.$inferSelect
type Tx = Parameters<Parameters<Services['db']['transaction']>[0]>[0]
const scope = z.object({ address: AddressSchema, cluster: ClusterSchema })
const param = valid('param', z.object({ id: PublicIdSchema }))
const amount = BaseUnitsSchema.max(14)
const name = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[^\p{Cc}\p{Cf}]+$/u)
const input = z.object({ cluster: ClusterSchema, fiatMinor: amount })
const unavailable = () => notFound('Counter not found. Check the link or your selected wallet.')
const changed = () => new ApiError(409, 'counter-changed', 'The counter changed. Check the amount and order again.')
const paused = () => new ApiError(409, 'paused', 'This counter is paused. Ask the seller before paying.')
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
function key(c: Context) {
  const parsed = PublicIdSchema.safeParse(c.req.header('Idempotency-Key'))
  if (!parsed.success) throw badRequest('A checkout identifier is required.')
  return parsed.data
}
function owned(address: string, wallets: readonly string[]) {
  if (!wallets.includes(address)) throw new ApiError(403, 'seller', 'Sign in with the receiving wallet.')
}
function show(c: Counter) {
  return {
    id: c.id,
    cluster: c.cluster,
    name: c.name,
    recipient: shortAddress(c.recipient),
    currency: FiatCurrencySchema.parse(c.fiatCurrency),
    fixedMinor: c.fixedMinor?.toString() ?? null,
    paused: c.paused,
  }
}
function orders(db: Services['db'] | Tx, id: string) {
  return db
    .select({
      id: charges.requestId,
      ticket: charges.ticketNumber,
      order: charges.orderName,
      minor: requests.fiatMinor,
      expires: requests.expiresAt,
      status: requests.status,
    })
    .from(charges)
    .innerJoin(requests, eq(requests.id, charges.requestId))
    .where(
      and(
        eq(charges.counterId, id),
        isNotNull(charges.orderName),
        or(and(eq(requests.status, 'open'), gt(requests.expiresAt, new Date())), inArray(requests.status, ['paying', 'checking'])),
      ),
    )
    .orderBy(desc(charges.ticketNumber))
}
async function issueTicket(
  s: Services,
  id: string,
  operation: z.infer<typeof input>,
  actionKey: string,
  ring?: { address: string; order: string },
) {
  const [row] = await s.db
    .select()
    .from(counters)
    .where(and(eq(counters.id, id), eq(counters.cluster, operation.cluster)))
  if (!row || (ring && ring.address !== row.ownerWallet)) throw unavailable()
  const idempotencyKey = hash(['counter', id, ring ? 'seller' : 'customer', actionKey])
  const payloadHash = hash([id, operation.cluster, operation.fiatMinor, ring?.order ?? null])
  const match = and(
    eq(requests.ownerWallet, row.ownerWallet),
    eq(requests.cluster, row.cluster),
    eq(requests.idempotencyKey, idempotencyKey),
  )
  const prior = async (db: Services['db'] | Tx) => {
    const [r] = await db.select().from(requests).where(match)
    if (!r) return null
    if (r.payloadHash !== payloadHash) throw changed()
    return publicBill(r)
  }
  const previous = await prior(s.db)
  if (previous) return previous
  if (row.paused) throw paused()
  if (!ring && row.fixedMinor != null && String(row.fixedMinor) !== operation.fiatMinor) throw changed()
  const create = await priceRequest(s, row.cluster, FiatCurrencySchema.parse(row.fiatCurrency), operation.fiatMinor)
  return s.db.transaction(async (tx) => {
    const [current] = await tx.select().from(counters).where(eq(counters.id, id)).for('update')
    const replay = await prior(tx)
    if (replay) return replay
    if (
      !current ||
      current.cluster !== row.cluster ||
      current.recipient !== row.recipient ||
      current.fiatCurrency !== row.fiatCurrency ||
      current.fixedMinor !== row.fixedMinor
    )
      throw changed()
    if (current.paused) throw paused()
    const waiting = await orders(tx, id)
    if (!ring && waiting.length) throw changed()
    if (ring && waiting.some((o) => o.order?.toLowerCase() === ring.order.toLowerCase()))
      throw new ApiError(409, 'order-exists', 'That order is already open. Use a different name.')
    const ticket = current.nextTicket
    const label = [current.name, ring?.order, 'No. ' + ticket].filter(Boolean).join(' · ')
    const bill = await create(tx, { kind: 'charge', recipient: current.recipient, label, idempotencyKey, payloadHash })
    if (!bill) throw changed()
    await tx
      .insert(charges)
      .values({ counterId: id, cluster: row.cluster, ticketNumber: ticket, requestId: bill.id, orderName: ring?.order ?? null })
    await tx
      .update(counters)
      .set({ nextTicket: ticket + 1, updatedAt: new Date() })
      .where(eq(counters.id, id))
    return publicBill(bill)
  })
}

export function counterRoutes(s: Services) {
  const signed = requireSession(s)
  const reads = new MissLimiter(180, 12000)
  const writes = new MissLimiter(30, 900)
  return new Hono()
    .use('/counters/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .use('/charges/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .get('/counters', signed, valid('query', scope), async (c) => {
      const { address, cluster } = c.req.valid('query')
      owned(address, c.var.session.wallets)
      reads.take(clientIp(c))
      const rows = await s.db
        .select()
        .from(counters)
        .where(and(eq(counters.cluster, cluster), eq(counters.ownerWallet, address)))
        .orderBy(desc(counters.createdAt))
      return c.json({ counters: rows.map((row) => ({ ...show(row), next: row.nextTicket })) })
    })
    .post(
      '/counters',
      signed,
      valid('json', scope.extend({ name, fiatCurrency: FiatCurrencySchema, fixedMinor: amount.nullable() }).strict()),
      async (c) => {
        const { address, cluster, fiatCurrency, name, fixedMinor } = c.req.valid('json')
        owned(address, c.var.session.wallets)
        writes.take(address)
        const creationKey = key(c)
        const [added] = await s.db
          .insert(counters)
          .values({
            id: randomBytes(18).toString('base64url'),
            cluster,
            name,
            ownerWallet: address,
            recipient: address,
            fiatCurrency,
            fixedMinor: fixedMinor ? BigInt(fixedMinor) : null,
            creationKey,
          })
          .onConflictDoNothing()
          .returning()
        const row =
          added ??
          (
            await s.db
              .select()
              .from(counters)
              .where(and(eq(counters.ownerWallet, address), eq(counters.cluster, cluster), eq(counters.creationKey, creationKey)))
          )[0]
        if (!row || name !== row.name || fiatCurrency !== row.fiatCurrency || fixedMinor !== (row.fixedMinor?.toString() ?? null))
          throw changed()
        return c.json({ ...show(row), next: row.nextTicket })
      },
    )
    .get('/counters/:id', param, async (c) => {
      reads.take(clientIp(c))
      const { id } = c.req.valid('param')
      const [row] = await s.db.select().from(counters).where(eq(counters.id, id))
      if (!row) throw unavailable()
      const open = row.paused ? [] : await orders(s.db, id)
      return c.json({ ...show(row), orders: open.map((o) => ({ ...o, minor: String(o.minor), expires: o.expires.toISOString() })) })
    })
    .post('/counters/:id/pause', signed, param, valid('json', scope.extend({ paused: z.boolean() }).strict()), async (c) => {
      const { address, cluster, paused } = c.req.valid('json')
      owned(address, c.var.session.wallets)
      writes.take(address)
      const [updated] = await s.db
        .update(counters)
        .set({ paused, updatedAt: new Date() })
        .where(and(eq(counters.id, c.req.valid('param').id), eq(counters.cluster, cluster), eq(counters.ownerWallet, address)))
        .returning()
      if (!updated) throw unavailable()
      return c.json(show(updated))
    })
    .post('/counters/:id/ring', signed, param, valid('json', input.extend({ order: name, address: AddressSchema }).strict()), async (c) => {
      const data = c.req.valid('json')
      owned(data.address, c.var.session.wallets)
      writes.take(data.address)
      return c.json(await issueTicket(s, c.req.valid('param').id, data, key(c), data))
    })
    .post('/counters/:id/checkout', param, valid('json', input.strict()), async (c) => {
      writes.take(clientIp(c))
      return c.json(await issueTicket(s, c.req.valid('param').id, c.req.valid('json'), key(c)))
    })
    .get(
      '/charges',
      signed,
      valid(
        'query',
        scope.extend({
          counter: PublicIdSchema.optional(),
          filter: z.enum(['all', 'waiting', 'handover', 'done']).default('all'),
          q: z.string().trim().max(80).optional(),
          cursor: PublicIdSchema.optional(),
        }),
      ),
      async (c) => {
        const { address, cluster, filter, q, counter, cursor } = c.req.valid('query')
        owned(address, c.var.session.wallets)
        reads.take(clientIp(c))
        const mine = and(eq(requests.ownerWallet, address), eq(requests.cluster, cluster), eq(requests.kind, 'charge'))
        const [last] = cursor
          ? await s.db
              .select({ at: requests.createdAt })
              .from(requests)
              .where(and(mine, eq(requests.id, cursor)))
          : []
        if (cursor && !last) throw badRequest('Refresh your charge history.')
        const state =
          filter === 'waiting'
            ? inArray(requests.status, ['open', 'paying', 'checking', 'underpaid'])
            : filter === 'handover'
              ? and(eq(requests.status, 'paid'), isNotNull(receipts.id), eq(charges.handOver, 'waiting'))
              : filter === 'done'
                ? eq(charges.handOver, 'handed-over')
                : undefined
        const rows = await s.db
          .select({
            bill: requests,
            receipt: receipts.id,
            ticket: charges.ticketNumber,
            order: charges.orderName,
            counter: charges.counterId,
            name: counters.name,
            handed: charges.handedOverAt,
            review: sql<boolean>`exists(select 1 from ${duplicates} where ${duplicates.requestId}=${requests.id} and ${duplicates.status}='held')`,
          })
          .from(requests)
          .innerJoin(charges, eq(charges.requestId, requests.id))
          .leftJoin(counters, eq(counters.id, charges.counterId))
          .leftJoin(receipts, eq(receipts.requestId, requests.id))
          .where(
            and(
              mine,
              state,
              counter ? eq(charges.counterId, counter) : undefined,
              q
                ? sql`position(lower(${q}) in lower(concat_ws(' ',${requests.label},${counters.name},${charges.ticketNumber}::text,${requests.id})))>0`
                : undefined,
              cursor && last
                ? or(lt(requests.createdAt, last.at), and(eq(requests.createdAt, last.at), lt(requests.id, cursor)))
                : undefined,
            ),
          )
          .orderBy(desc(requests.createdAt), desc(requests.id))
          .limit(41)
        return c.json({
          items: rows.slice(0, 40).map((r) => ({
            ...publicBill(r.bill, r.receipt),
            number: r.ticket,
            order: r.order,
            counter: r.counter,
            counterName: r.name,
            handedAt: r.handed?.toISOString() ?? null,
            needsReview: r.review,
          })),
          next: rows.length > 40 ? rows[39]!.bill.id : null,
        })
      },
    )
    .post('/charges/:id/handover', signed, param, valid('json', scope.extend({ receipt: PublicIdSchema }).strict()), async (c) => {
      const { address, cluster, receipt } = c.req.valid('json')
      owned(address, c.var.session.wallets)
      writes.take(address)
      const { id } = c.req.valid('param')
      const marked = await s.db.transaction(async (tx) => {
        const [found] = await tx
          .select({ charge: charges.id, handed: charges.handedOverAt })
          .from(charges)
          .innerJoin(requests, eq(requests.id, charges.requestId))
          .innerJoin(receipts, eq(receipts.requestId, requests.id))
          .where(
            and(
              eq(requests.id, id),
              eq(requests.cluster, cluster),
              eq(receipts.id, receipt),
              eq(receipts.cluster, cluster),
              eq(requests.ownerWallet, address),
              eq(requests.status, 'paid'),
              eq(requests.kind, 'charge'),
            ),
          )
          .for('update')
        if (!found) throw new ApiError(409, 'not-paid', 'Open the paid charge and confirm the ticket before handing it over.')
        if (found.handed) return found.handed
        const [held] = await tx
          .select({ id: duplicates.id })
          .from(duplicates)
          .where(and(eq(duplicates.requestId, id), eq(duplicates.cluster, cluster), eq(duplicates.status, 'held')))
          .limit(1)
        if (held) throw new ApiError(409, 'review', 'Check the extra transfers before handing over this order.')
        const now = new Date()
        await tx.update(charges).set({ handOver: 'handed-over', handedOverAt: now }).where(eq(charges.id, found.charge))
        return now
      })
      return c.json({ id, handedAt: marked.toISOString() })
    })
}
