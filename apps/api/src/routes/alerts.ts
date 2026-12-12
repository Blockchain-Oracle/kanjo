import { available } from '../alerts/live'
import { livePayments as live, requests } from '../db/schema'
import { ClusterSchema, AddressSchema, alertError, alertRule, alertTarget, PublicIdSchema } from '@kanjo/domain'
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { initial, observe, type RuleRow } from '../alerts/engine'
import { receipts, alertEvents, alertDeliveries, alerts, pushTokens } from '../db/schema'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'

const scope = z.object({ wallet: AddressSchema })
const activity = scope.extend({ instance: z.uuid(), id: PublicIdSchema, cluster: ClusterSchema })
const version = z.object({ id: z.uuid(), version: z.number().int().positive() })
const manage = scope.extend(version.shape)
const token = z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,224}\]$/)
const registration = scope.extend({
  token,
  platform: z.enum(['ios', 'android']),
  network: ClusterSchema.default('mainnet'),
  markets: z.boolean().default(true),
  payments: z.boolean().default(false),
  digest: z.boolean().default(false),
  utcOffset: z.number().int().min(-840).max(840).default(0),
})
const miss = () => notFound('Alert not found for this wallet.')
const changed = () => new ApiError(409, 'alert-changed', 'This alert changed. Refresh your list.')
const verify = (wallet: string, known: readonly string[]) => {
  if (!known.includes(wallet)) throw miss()
}
const owned = (wallet: string) => and(eq(alerts.ownerWallet, wallet), isNull(alerts.removedAt), isNotNull(alerts.rule))
function present(row: RuleRow) {
  return {
    id: row.id,
    version: row.version,
    rule: row.rule!,
    active: row.active,
    sample: row.lastSample,
    series: row.series,
    checkedAt: row.lastEvaluatedAt?.toISOString() ?? null,
    error: row.lastError,
    createdAt: row.createdAt.toISOString(),
  }
}
const status = (states: string[]) => {
  if (states.includes('delivered')) return 'Handed to notification service'
  if (states.includes('accepted')) return 'Accepted by Expo'
  if (states.some((x) => x === 'sending' || x === 'queued')) return 'Notification queued'
  if (states.includes('uncertain')) return 'Delivery unconfirmed'
  return states.length ? 'Push unavailable' : 'In app only'
}
export function alertRoutes(s: Services) {
  const auth = requireSession(s),
    limit = new MissLimiter(30, 150)
  return new Hono()
    .use('/alerts/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .post('/alerts/live', auth, valid('json', activity.extend({ token: z.string().regex(/^[a-fA-F0-9]{32,512}$/) })), async (c) => {
      const { wallet, instance, id, cluster, token } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      const [bill] = await s.db
        .select({ status: requests.status, kind: requests.kind })
        .from(requests)
        .where(and(eq(requests.id, id), eq(requests.cluster, cluster), eq(requests.ownerWallet, wallet)))
      if (!bill || bill.kind === 'send') throw notFound('This request is unavailable for your wallet.')
      if (!available(s) || !['open', 'paying'].includes(bill.status)) return c.json({ registered: false })
      const [saved] = await s.db
        .insert(live)
        .values({ instance, requestId: id, wallet, cluster, token })
        .onConflictDoUpdate({
          target: live.instance,
          set: { token, tries: 0, nextTry: new Date() },
          setWhere: and(eq(live.requestId, id), eq(live.cluster, cluster), eq(live.wallet, wallet)),
        })
        .returning({ instance: live.instance })
      return c.json({ registered: !!saved })
    })
    .post('/alerts/untrack', auth, valid('json', activity), async (c) => {
      const { wallet, instance, id, cluster } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      await s.db
        .delete(live)
        .where(and(eq(live.instance, instance), eq(live.requestId, id), eq(live.cluster, cluster), eq(live.wallet, wallet)))
      return c.json({ removed: true })
    })
    .get('/alerts/list', auth, valid('query', scope.extend({ event: z.uuid().optional() })), async (c) => {
      const { wallet, event } = c.req.valid('query')
      verify(wallet, c.var.session.wallets)
      const all = await s.db.select().from(alerts).where(owned(wallet)).orderBy(desc(alerts.createdAt))
      const events = await s.db
        .select({ id: alertEvents.id, alertId: alertEvents.alertId, at: alertEvents.firedAt, snapshot: alertEvents.sample })
        .from(alertEvents)
        .innerJoin(alerts, eq(alerts.id, alertEvents.alertId))
        .where(and(eq(alerts.ownerWallet, wallet), event ? eq(alertEvents.id, event) : undefined))
        .orderBy(desc(alertEvents.firedAt))
        .limit(100)
      const delivery = events.length
        ? await s.db
            .select({ id: alertDeliveries.eventId, status: alertDeliveries.state })
            .from(alertDeliveries)
            .where(
              inArray(
                alertDeliveries.eventId,
                events.map((e) => e.id),
              ),
            )
        : []
      return c.json({
        items: all.map(present),
        events: events.map((e) => ({
          ...e,
          at: e.at.toISOString(),
          delivery: status(delivery.filter((x) => x.id === e.id).map((x) => x.status)),
        })),
      })
    })
    .post('/alerts/reading', auth, valid('json', scope.extend({ target: alertTarget })), async (c) => {
      const { wallet, target } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      return c.json(await observe(s, wallet, target))
    })
    .post(
      '/alerts/save',
      auth,
      valid('json', scope.extend({ rule: alertRule, intent: PublicIdSchema, edit: version.optional() })),
      async (c) => {
        const { wallet, rule, intent, edit } = c.req.valid('json')
        verify(wallet, c.var.session.wallets)
        limit.take(clientIp(c))
        const saved = and(eq(alerts.ownerWallet, wallet), eq(alerts.intent, intent))
        const replay = (row: RuleRow) => {
          if (
            row.removedAt ||
            !row.rule ||
            JSON.stringify(alertRule.parse(row.rule)) !== JSON.stringify(rule) ||
            (edit && edit.id !== row.id)
          )
            throw changed()
          return present(row)
        }
        const [prior] = await s.db.select().from(alerts).where(saved)
        if (prior) return c.json(replay(prior))
        const reading = await observe(s, wallet, rule)
        const problem = alertError(rule, reading)
        if (problem) throw badRequest(problem)
        return c.json(
          await s.db.transaction(async (tx) => {
            await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'alerts:' + wallet},0))`)
            const [again] = await tx.select().from(alerts).where(saved)
            if (again) return replay(again)
            const data = { ...initial(rule, reading), intent, ownerWallet: wallet, updatedAt: new Date() }
            if (edit) {
              const [r] = await tx
                .update(alerts)
                .set({ ...data, version: edit.version + 1, active: true })
                .where(and(owned(wallet), eq(alerts.id, edit.id), eq(alerts.version, edit.version)))
                .returning()
              if (!r) throw changed()
              return present(r)
            }
            const [r] = await tx.insert(alerts).values(data).returning()
            return present(r!)
          }),
        )
      },
    )
    .post('/alerts/change', auth, valid('json', manage.extend({ action: z.enum(['pause', 'resume', 'remove']) })), async (c) => {
      const { wallet, id, version, action } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      const where = and(owned(wallet), eq(alerts.id, id))
      const [row] = await s.db.select().from(alerts).where(where)
      if (!row?.rule) throw miss()
      if (row.version !== version) throw changed()
      const fresh = action === 'resume' ? initial(row.rule, await observe(s, wallet, row.rule)) : null
      const [updated] = await s.db
        .update(alerts)
        .set({
          ...fresh,
          active: action === 'resume',
          removedAt: action === 'remove' ? new Date() : null,
          updatedAt: new Date(),
          version: version + 1,
        })
        .where(and(where, eq(alerts.version, version)))
        .returning()
      if (!updated) throw changed()
      return c.json({ id: updated.id, active: updated.active })
    })
    .post('/alerts/register', auth, valid('json', registration), async (c) => {
      const data = c.req.valid('json')
      verify(data.wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      const { payments, ...info } = data
      const paymentSince = payments ? new Date() : null
      await s.db
        .insert(pushTokens)
        .values({ ...info, paymentSince })
        .onConflictDoUpdate({
          target: pushTokens.token,
          set: {
            ...info,
            lastSeenAt: new Date(),
            paymentSince: payments
              ? sql`case when ${pushTokens.wallet} = excluded.wallet and ${pushTokens.network} = excluded.network then coalesce(${pushTokens.paymentSince},now()) else now() end`
              : null,
          },
        })
      return c.json({ ok: true })
    })
    .get('/alerts/notice', auth, valid('query', scope.extend({ id: z.uuid() })), async (c) => {
      const { wallet, id } = c.req.valid('query')
      verify(wallet, c.var.session.wallets)
      const [found] = await s.db
        .select({ network: alertDeliveries.noticeCluster, request: receipts.requestId })
        .from(alertDeliveries)
        .leftJoin(receipts, eq(receipts.id, alertDeliveries.receiptId))
        .where(and(eq(alertDeliveries.id, id), eq(alertDeliveries.noticeWallet, wallet)))
      if (!found?.network) throw miss()
      return c.json(found)
    })
    .post('/alerts/unregister', auth, valid('json', scope.extend({ token })), async (c) => {
      const { wallet, token } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      await s.db.delete(pushTokens).where(and(eq(pushTokens.wallet, wallet), eq(pushTokens.token, token)))
      return c.json({ ok: true })
    })
}
