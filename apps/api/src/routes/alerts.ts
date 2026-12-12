import { AddressSchema, alertError, alertRule, alertTarget, PublicIdSchema } from '@kanjo/domain'
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { initial, observe, type RuleRow } from '../alerts/engine'
import { alertEvents, alertDeliveries, alerts, pushTokens } from '../db/schema'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'

const scope = z.object({ wallet: AddressSchema })
const version = z.object({ id: z.uuid(), version: z.number().int().positive() })
const manage = scope.extend(version.shape)
const token = z.string().regex(/^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,224}\]$/)
const registration = scope.extend({ token, platform: z.enum(['ios', 'android']) })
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
      await s.db
        .insert(pushTokens)
        .values(data)
        .onConflictDoUpdate({ target: pushTokens.token, set: { wallet: data.wallet, platform: data.platform, lastSeenAt: new Date() } })
      return c.json({ ok: true })
    })
    .post('/alerts/unregister', auth, valid('json', scope.extend({ token })), async (c) => {
      const { wallet, token } = c.req.valid('json')
      verify(wallet, c.var.session.wallets)
      await s.db.delete(pushTokens).where(and(eq(pushTokens.wallet, wallet), eq(pushTokens.token, token)))
      return c.json({ ok: true })
    })
}
