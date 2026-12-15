import { AddressSchema, ClusterSchema, FIAT_CURRENCIES, formatUnits, PublicIdSchema, UNRESOLVED_ATTEMPT_STATUSES } from '@kanjo/domain'
import { and, eq, or, sql, desc, exists, inArray, gte, lt } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { attempts, requests, receipts, duplicates } from '../db/schema'
import { ApiError } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import type { Receipt } from '../jobs/payments'
import { requireSession } from './auth'
import { deskTrades, valuations, walletTrades } from '../market/history'
import { publicBill } from './requests'

const query = z.object({
  address: AddressSchema,
  cluster: ClusterSchema,
  filter: z.enum(['All', 'Bills', 'Requests', 'Received', 'Sent', 'Pending', 'Shop', 'Settled']).default('All'),
  currency: z.enum(FIAT_CURRENCIES).optional(),
  q: z.string().trim().max(100).optional(),
  before: z.string().datetime().optional(),
  after: z.string().datetime().optional(),
  cursor: PublicIdSchema.optional(),
})
const PAGE = 40
export function activityRoutes(s: Services) {
  const reads = new MissLimiter(180, 3000)
  return new Hono()
    .get(
      '/activity/swaps',
      requireSession(s),
      valid(
        'query',
        z.object({
          address: AddressSchema,
          cluster: ClusterSchema,
          currency: z.enum(FIAT_CURRENCIES),
          from: z.coerce.number().int(),
          to: z.coerce.number().int(),
          cursor: z.string().max(2048).optional(),
        }),
      ),
      async (c) => {
        const { address, cluster, currency, from, to, cursor } = c.req.valid('query')
        if (!c.var.session.wallets.includes(address))
          throw new ApiError(403, 'wallet-required', 'Sign in with this wallet to read its trades.')
        reads.take(clientIp(c))
        c.header('Cache-Control', 'private, no-store')
        const gate = () => reads.take(clientIp(c))
        return c.json(
          await (cluster === 'devnet'
            ? deskTrades(s, address, currency, from, to, gate)
            : walletTrades(s, address, currency, from, to, cursor, gate)),
        )
      },
    )
    .get('/activity', requireSession(s), valid('query', query), async (c) => {
      const { address, cluster, filter, q, before, cursor, after, currency } = c.req.valid('query')
      if (!c.var.session.wallets.includes(address))
        throw new ApiError(403, 'wallet-required', 'Sign in with this wallet to read its activity.')
      reads.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      const owner = eq(requests.ownerWallet, address)
      const paid = eq(requests.status, 'paid')
      const sender = sql`${receipts.body}->>'payer' = ${address}`
      const active = exists(
        s.db
          .select({ id: attempts.id })
          .from(attempts)
          .where(
            and(eq(attempts.requestId, requests.id), eq(attempts.payer, address), inArray(attempts.status, UNRESOLVED_ATTEMPT_STATUSES)),
          ),
      )
      const directRecipient = and(eq(requests.kind, 'send'), eq(requests.recipient, address), paid)
      const visible = or(owner, and(paid, sender), active, directRecipient)
      const needsReview = and(
        owner,
        exists(
          s.db
            .select({ id: duplicates.id })
            .from(duplicates)
            .where(and(eq(duplicates.requestId, requests.id), eq(duplicates.status, 'held'))),
        ),
      )
      const filtering = {
        All: undefined,
        /** Between people, asked or paid. A shop’s charges have their own filter. */
        Bills: eq(requests.kind, 'request'),
        Requests: and(owner, inArray(requests.kind, ['charge', 'request'])),
        Received: and(eq(requests.recipient, address), paid),
        Sent: and(sender, paid),
        Pending: or(needsReview, inArray(requests.status, ['open', 'paying', 'checking', 'underpaid'])),
        Shop: and(owner, eq(requests.kind, 'charge')),
        Settled: paid,
      }
      // Milliseconds match the precision of serialized dates. Use id as a stable tiebreaker.
      // Older inserts paired JS creation time with Postgres transaction start. Use
      // one effective timestamp for sorting, filtering and the returned cursor.
      const at = sql<Date>`date_trunc('milliseconds',greatest(${requests.updatedAt},${requests.createdAt}))`
      const date = before ? new Date(before) : null
      const search = q
        ? sql`position(lower(${q}) in lower(concat_ws(' ',${requests.id},${requests.label},${requests.recipient},${requests.fiatCurrency},${requests.kind},${requests.status},'USDC',case when ${receipts.body}->>'paidSol' is not null then 'SOL Raydium' end,${receipts.body}->'jupiter'->>'symbol',${receipts.body}->'jupiter'->>'mint',${receipts.body}->>'payer',${receipts.body}->>'signature',${requests.usdcBase}::numeric / 1000000,${requests.fiatMinor}::numeric / 100)))>0`
        : undefined
      const rows = await s.db
        .select({
          bill: requests,
          receipt: receipts,
          needsReview: sql<boolean>`(${needsReview})`,
          reviewBase: sql<string | null>`case when ${owner} then
          (select sum(${duplicates.creditedBase})::text from ${duplicates} where ${duplicates.requestId} = ${requests.id} and ${duplicates.status} = 'held')
          else null end`,
        })
        .from(requests)
        .leftJoin(receipts, and(eq(requests.id, receipts.requestId), eq(requests.cluster, receipts.cluster)))
        .where(
          and(
            eq(requests.cluster, cluster),
            visible,
            filtering[filter],
            search,
            after ? gte(at, new Date(after)) : undefined,
            date ? or(lt(at, date), cursor ? and(eq(at, date), lt(requests.id, cursor)) : undefined) : undefined,
          ),
        )
        .orderBy(desc(at), desc(requests.id))
        .limit(PAGE + 1)
      const price = cluster === 'mainnet' && currency ? valuations(s, currency, () => reads.take(clientIp(c))) : null
      const items = await Promise.all(
        rows.slice(0, PAGE).map(async ({ bill, receipt, needsReview, reviewBase }) => {
          const body = receipt?.body as Receipt | undefined
          return {
            ...publicBill(bill, receipt?.id ?? null),
            at: new Date(Math.max(bill.updatedAt.getTime(), bill.createdAt.getTime())).toISOString(),
            incoming: bill.recipient === address,
            needsReview,
            reviewBase,
            receipt: body ?? null,
            observed:
              price && body ? await price(body.blockTime ?? body.finalizedAt, formatUnits(BigInt(body.creditedBase), 6), 'usdc') : null,
          }
        }),
      )
      const last = items.at(-1)
      return c.json({ items, next: last && rows.length > PAGE ? { before: last.at, cursor: last.id } : null })
    })
    .get('/activity/week', requireSession(s), valid('query', z.object({ address: AddressSchema, cluster: ClusterSchema })), async (c) => {
      const { address, cluster } = c.req.valid('query')
      if (!c.var.session.wallets.includes(address))
        throw new ApiError(403, 'wallet-required', 'Sign in with this wallet to read its activity.')
      reads.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      const since = new Date(Date.now() - 7 * 86400000)
      const [sums] = await s.db
        .select({
          received: sql<string>`coalesce(sum((${receipts.body}->>'creditedBase')::numeric) filter (where ${receipts.body}->>'recipient' = ${address}),0)::text`,
          sent: sql<string>`coalesce(sum((${receipts.body}->>'creditedBase')::numeric) filter (where ${receipts.body}->>'payer' = ${address} and ${receipts.body}->>'paidSol' is null and ${receipts.body}->'jupiter' is null),0)::text`,
          sentSol: sql<string>`coalesce(sum((${receipts.body}->>'paidSol')::numeric) filter (where ${receipts.body}->>'payer' = ${address}),0)::text`,
        })
        .from(receipts)
        .where(
          and(
            eq(receipts.cluster, cluster),
            gte(receipts.createdAt, since),
            sql`(${receipts.body}->>'recipient' = ${address} or ${receipts.body}->>'payer' = ${address})`,
          ),
        )
      const assets = await s.db
        .select({
          mint: sql<string>`${receipts.body}->'jupiter'->>'mint'`,
          symbol: sql<string>`max(${receipts.body}->'jupiter'->>'symbol')`,
          amount: sql<string>`sum((${receipts.body}->'jupiter'->>'shown')::numeric)::text`,
        })
        .from(receipts)
        .where(
          and(
            eq(receipts.cluster, cluster),
            gte(receipts.createdAt, since),
            sql`${receipts.body}->>'payer' = ${address} and ${receipts.body}->'jupiter'->>'mint' is not null and ${receipts.body}->>'paidSol' is null`,
          ),
        )
        .groupBy(sql`${receipts.body}->'jupiter'->>'mint'`)
      return c.json({
        assets,
        since: since.toISOString(),
        received: sums?.received ?? '0',
        sent: sums?.sent ?? '0',
        sentSol: sums?.sentSol ?? '0',
      })
    })
}
