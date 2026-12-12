import { usdcNetwork } from '@kanjo/domain'
import { and, asc, eq, inArray, lt } from 'drizzle-orm'
import { z } from 'zod'
import { alertDeliveries as deliveries, alertEvents, alerts, pushTokens } from '../db/schema'
import type { Services } from '../services'

const ticket = z.object({
  status: z.enum(['ok', 'error']),
  id: z.string().optional(),
  details: z.object({ error: z.string().optional() }).optional(),
})
const sendResult = z.object({ data: z.array(ticket) })
const receiptResult = z.object({ data: z.record(z.string(), ticket) })
const post = async (method: 'send' | 'getReceipts', payload: object) => {
  const response = await fetch('https://exp.host/--/api/v2/push/' + method, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!response.ok) throw new Error('Expo unavailable')
  return response.json()
}
type Delivery = typeof deliveries.$inferSelect
async function deliver(s: Services, d: Delivery) {
  const [data] = await s.db
    .select({ wallet: alerts.ownerWallet, event: alertEvents.sample, removed: alerts.removedAt })
    .from(alertEvents)
    .innerJoin(alerts, eq(alerts.id, alertEvents.alertId))
    .where(eq(alertEvents.id, d.eventId))
  const save = async (state: Delivery['state'], delay = 0, ticket = d.ticket) => {
    await s.db
      .update(deliveries)
      .set({ state, nextAt: new Date(Date.now() + delay), ticket, updatedAt: new Date() })
      .where(and(eq(deliveries.id, d.id), eq(deliveries.state, d.state)))
  }
  if (!data || data.removed) return save('cancelled')
  const where = and(eq(pushTokens.token, d.device), eq(pushTokens.wallet, data.wallet))
  const [known] = await s.db.select({ platform: pushTokens.platform }).from(pushTokens).where(where)
  if (!known) return save('cancelled')
  const invalid = async () => {
    await s.db.delete(pushTokens).where(where)
    await save('unavailable')
  }
  const backoff = () => Math.min(30 * 60000, 60000 * 2 ** d.attempts)
  if (d.state === 'accepted' && d.ticket) {
    const later = () => (Date.now() - d.createdAt.getTime() > 23 * 3600000 ? save('uncertain') : save('accepted', backoff()))
    const response = await post('getReceipts', { ids: [d.ticket] })
      .then((v) => receiptResult.parse(v))
      .catch(() => null)
    const receipt = response?.data[d.ticket]
    if (!receipt) return later()
    if (receipt.status === 'ok') return save('delivered')
    if (receipt.details?.error === 'DeviceNotRegistered') return invalid()
    return save('failed')
  }
  // A lost response may have been accepted. Do not submit a second notification.
  const isLoan = data.event.rule.kind === 'loan-health'
  const payload = {
    to: d.device,
    title: 'Kanjo alert',
    body: isLoan
      ? 'Your loan reached its alert threshold. Open Kanjo to check it.'
      : 'A market crossed your threshold. Open Kanjo for the details.',
    channelId: 'alerts',
    categoryId: !isLoan && data.event.sample.mint && !usdcNetwork(data.event.sample.mint) ? 'swap' : 'view',
    data: { eventId: d.eventId },
    sound: 'default',
    ttl: 3600,
  }
  const result = await post('send', [payload])
    .then((v) => sendResult.parse(v).data[0])
    .catch(() => null)
  if (!result) return save('uncertain')
  if (result.status === 'ok' && result.id) {
    await save('accepted', 900000, result.id)
    await s.db.update(alertEvents).set({ pushedAt: new Date() }).where(eq(alertEvents.id, d.eventId))
  } else if (result.details?.error === 'DeviceNotRegistered') await invalid()
  else if (result.details?.error === 'MessageRateExceeded' && d.attempts < 4) await save('queued', backoff())
  else await save('failed')
}
export function pushSweep(s: Services) {
  let busy = false
  return async () => {
    if (busy) return
    busy = true
    try {
      await s.db
        .update(deliveries)
        .set({ state: 'uncertain', updatedAt: new Date() })
        .where(and(eq(deliveries.state, 'sending'), lt(deliveries.updatedAt, new Date(Date.now() - 120000))))
      const due = await s.db
        .select()
        .from(deliveries)
        .where(and(inArray(deliveries.state, ['queued', 'accepted']), lt(deliveries.nextAt, new Date())))
        .orderBy(asc(deliveries.nextAt))
        .limit(50)
      for (const row of due) {
        const [job] = await s.db
          .update(deliveries)
          .set({
            state: row.state === 'queued' ? 'sending' : 'accepted',
            nextAt: new Date(Date.now() + 60000),
            attempts: row.attempts + 1,
            updatedAt: new Date(),
          })
          .where(and(eq(deliveries.id, row.id), eq(deliveries.state, row.state), eq(deliveries.attempts, row.attempts)))
          .returning()
        if (job) await deliver(s, job)
      }
    } finally {
      busy = false
    }
  }
}
