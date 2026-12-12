import { sign } from 'node:crypto'
import { connect, type ClientHttp2Session } from 'node:http2'
import { and, eq, lt, sql } from 'drizzle-orm'
import { CLUSTERS } from '@kanjo/domain'
import { livePayments as live, requests, receipts } from '../db/schema'
import type { Services } from '../services'

export const available = (s: Services) => Boolean(s.config.APNS_PRIVATE_KEY && s.config.APNS_KEY_ID)
const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url')
function provider(s: Services) {
  let cached = '',
    issued = 0
  return () => {
    const now = Math.floor(Date.now() / 1000)
    if (cached && now - issued < 2700) return cached
    const payload = encode({ alg: 'ES256', kid: s.config.APNS_KEY_ID }) + '.' + encode({ iss: '86C6ZFJ6V6', iat: now })
    const signature = sign('sha256', Buffer.from(payload), {
      key: s.config.APNS_PRIVATE_KEY!.replaceAll('\\n', '\n'),
      dsaEncoding: 'ieee-p1363',
    })
    issued = now
    cached = payload + '.' + signature.toString('base64url')
    return cached
  }
}
function send(session: ClientHttp2Session, jwt: string, token: string, network: string, status: string) {
  const at = Math.floor(Date.now() / 1000),
    settled = status === 'paid'
  // Public status only. Never push the value, counterparty, request URL or address to the Lock Screen.
  const props = JSON.stringify({
    network,
    amount: '',
    status: settled ? 'Payment received' : status === 'expired' ? 'Request expired' : 'Request cancelled',
    detail: settled ? 'Open to view receipt' : 'Open Kanjo for details',
    settled,
  })
  const body = JSON.stringify({
    aps: { timestamp: at, event: 'end', 'content-state': { name: 'KanjoWaiting', props }, 'dismissal-date': at + 150 },
  })
  return new Promise<boolean>((resolve) => {
    const stream = session.request({
      ':method': 'POST',
      ':path': '/3/device/' + token,
      'apns-topic': 'xyz.kanjo.app.push-type.liveactivity',
      'apns-push-type': 'liveactivity',
      'apns-priority': '10',
      'apns-expiration': String(at + 120),
      authorization: 'bearer ' + jwt,
    })
    let code = 0,
      reason = ''
    stream.on('response', (headers) => {
      code = headers[':status'] ?? 0
    })
    stream.on('data', (chunk) => {
      reason += chunk.toString()
    })
    stream.setTimeout(8000, () => stream.destroy())
    stream.on('error', () => resolve(false))
    stream.on('end', () => resolve(code === 200 || code === 410 || (code === 400 && /BadDeviceToken|DeviceTokenNotForTopic/.test(reason))))
    stream.on('close', () => resolve(false))
    stream.end(body)
  })
}
export function liveSweep(s: Services) {
  let busy = false
  const jwt = provider(s)
  return async () => {
    if (busy) return
    busy = true
    let session: ClientHttp2Session | undefined
    try {
      await s.db.delete(live).where(lt(live.createdAt, new Date(Date.now() - 8 * 3600000)))
      if (!available(s)) return
      const rows = await s.db
        .select({ activity: live, status: requests.status, receipt: receipts.id })
        .from(live)
        .innerJoin(
          requests,
          and(eq(requests.id, live.requestId), eq(requests.cluster, live.cluster), eq(requests.ownerWallet, live.wallet)),
        )
        .leftJoin(receipts, and(eq(receipts.requestId, live.requestId), eq(receipts.cluster, live.cluster)))
        .where(
          and(
            lt(live.nextTry, new Date()),
            sql`(${requests.status} in ('expired','cancelled') or (${requests.status}='paid' and ${receipts.id} is not null))`,
          ),
        )
        .limit(30)
      if (!rows.length) return
      const auth = jwt()
      const connection = connect(
        s.config.APNS_ENVIRONMENT === 'production' ? 'https://api.push.apple.com' : 'https://api.sandbox.push.apple.com',
      )
      session = connection
      connection.on('error', () => connection.destroy())
      connection.setTimeout(12000, () => connection.destroy())
      for (const { activity: a, status } of rows) {
        if (connection.destroyed || connection.closed) break
        const match = and(eq(live.instance, a.instance), eq(live.token, a.token))
        const [claimed] = await s.db
          .update(live)
          .set({ tries: a.tries + 1, nextTry: new Date(Date.now() + Math.min(900, 30 * 2 ** Math.min(a.tries, 5)) * 1000) })
          .where(and(match, eq(live.tries, a.tries)))
          .returning({ instance: live.instance })
        if (!claimed) continue
        if (await send(connection, auth, a.token, CLUSTERS[a.cluster].label, status)) await s.db.delete(live).where(match)
      }
    } finally {
      session?.close()
      busy = false
    }
  }
}
