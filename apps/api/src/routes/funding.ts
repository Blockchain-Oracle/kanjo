import { randomUUID } from 'node:crypto'
import { AddressSchema, CLUSTERS, ClusterSchema, FiatCurrencySchema, isBase58Address, PublicIdSchema } from '@kanjo/domain'
import { signature } from '@solana/kit'
import { and, desc, eq, ne, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { SOL_MINT } from '../chain/service'
import { cardOrders, requests } from '../db/schema'
import { describe, reconcile } from '../funding/delivery'
import { requestTestMoney } from '../funding/faucet'
import { method, sourceIp } from '../funding/providers'
import { deskAssets, landed } from '../chain/desk'
import { sendFromDesk } from '../funding/reserve'
import { authentic } from '../funding/signing'
import { testBill, testPayer, welcome } from '../funding/welcome'
import { ApiError, badRequest, notFound, unauthorized } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
const country = z.string().regex(/^[A-Z]{2}$/)
const minor = z.string().regex(/^[1-9]\d{0,11}$/)
const scope = z.object({ wallet: AddressSchema.refine(isBase58Address), cluster: ClusterSchema })
const terms = z.object({
  cluster: ClusterSchema,
  currency: FiatCurrencySchema,
  method,
  country: country.optional(),
  minor: minor.optional(),
})
const launch = terms
  .extend({
    country,
    minor,
    wallet: scope.shape.wallet,
    theme: z.enum(['light', 'dark']),
    checkOnly: z.boolean(),
    requestId: PublicIdSchema.optional(),
  })
  .strict()
const orderId = z.string().regex(/^kanjo-[0-9a-f-]{36}$/)
function assertOwner(wallets: readonly string[], address: string) {
  if (!wallets.includes(address)) throw new ApiError(403, 'wallet-required', 'Choose the wallet you want to fund.')
}
function reference(value: unknown, depth = 0): string | null {
  if (!value || typeof value !== 'object' || depth > 4) return null
  const item = value as Record<string, unknown>
  for (const key of ['externalTransactionId', 'partnerUserRef', 'partner_user_ref']) {
    const id = orderId.safeParse(item[key])
    if (id.success) return id.data
  }
  for (const key of ['data', 'event', 'transaction', 'payload']) {
    const id = reference(item[key], depth + 1)
    if (id) return id
  }
  return null
}
export function fundingRoutes(s: Services) {
  const auth = requireSession(s)
  const reads = new MissLimiter(80, 1200),
    writes = new MissLimiter(8, 90)
  return (
    new Hono()
      .use('/funding/*', async (c, next) => {
        c.header('Cache-Control', 'private, no-store')
        await next()
      })
      .get('/funding/terms', valid('query', terms), async (c) => {
        reads.take(clientIp(c))
        return c.json(await s.funding.terms(sourceIp(c, s.config), c.req.valid('query')))
      })
      .get('/funding/orders', auth, valid('query', scope.extend({ id: orderId.optional() })), async (c) => {
        reads.take(clientIp(c))
        const { wallet, cluster, id } = c.req.valid('query')
        assertOwner(c.var.session.wallets, wallet)
        const rows = await s.db
          .select()
          .from(cardOrders)
          .where(
            and(
              eq(cardOrders.cluster, cluster),
              eq(cardOrders.side, 'buy'),
              eq(cardOrders.wallet, wallet),
              id ? eq(cardOrders.id, id) : undefined,
            ),
          )
          .orderBy(desc(cardOrders.createdAt))
          .limit(20)
        if (id && !rows.length) throw notFound('No matching top-up for this wallet and network.')
        return c.json({ items: rows.map(describe) })
      })
      .post('/funding/orders', auth, valid('json', launch), async (c) => {
        const input = c.req.valid('json'),
          { wallet, cluster, minor, currency, requestId } = input
        assertOwner(c.var.session.wallets, wallet)
        const key = PublicIdSchema.safeParse(c.req.header('Idempotency-Key'))
        if (!key.success) throw badRequest('A top-up reference is required.')
        writes.take(wallet)
        const ip = sourceIp(c, s.config)
        const existing = and(
          eq(cardOrders.side, 'buy'),
          eq(cardOrders.wallet, wallet),
          eq(cardOrders.cluster, cluster),
          eq(cardOrders.intentKey, key.data),
        )
        const prior = async () => {
          const [row] = await s.db.select().from(cardOrders).where(existing)
          if (!row) return null
          const saved = row.detail as { method?: string; country?: string }
          if (
            row.fiatMinor !== BigInt(minor) ||
            row.fiatCurrency !== currency ||
            row.requestId !== (requestId ?? null) ||
            saved.method !== input.method ||
            saved.country !== input.country
          )
            throw new ApiError(409, 'different-order', 'This top-up has different details. Check your orders first.')
          return { order: describe(row), url: null }
        }
        const replay = await prior()
        if (replay) return c.json(replay)
        const check = await s.funding.terms(ip, input)
        if (input.checkOnly ? !check.canCheck : !check.quote) throw badRequest(check.problem ?? 'Review a fresh quote before continuing.')
        const id = 'kanjo-' + randomUUID()
        const [reserved] = await s.db.transaction(async (tx) => {
          if (requestId) {
            const [bill] = await tx
              .select()
              .from(requests)
              .where(and(eq(requests.id, requestId), eq(requests.cluster, cluster)))
              .for('update')
            if (
              !bill ||
              bill.kind === 'send' ||
              bill.status !== 'open' ||
              bill.expiresAt.getTime() <= Date.now() ||
              bill.recipient === wallet
            )
              throw new ApiError(409, 'closed', 'Check the request, network and paying wallet again.')
          }
          return tx
            .insert(cardOrders)
            .values({
              id,
              cluster,
              wallet,
              requestId,
              provider: cluster === 'devnet' ? 'moonpay' : 'coinbase',
              status: 'starting',
              intentKey: key.data,
              fiatCurrency: currency,
              fiatMinor: BigInt(minor),
              assetMint: cluster === 'devnet' ? SOL_MINT : CLUSTERS.mainnet.usdcMint,
              detail: { country: input.country, method: input.method, quote: check.quote, checkOnly: input.checkOnly },
              nextCheckAt: new Date(Date.now() + 30000),
            })
            .onConflictDoNothing()
            .returning()
        })
        if (!reserved) {
          const previous = await prior()
          if (previous) return c.json(previous)
          throw new ApiError(409, 'order-exists', 'Check the current top-up before trying again.')
        }
        // A launch URL is a single-use capability. Never store it or return it on replay.
        let url: string
        try {
          url = await s.funding.start(ip, input, id, input.checkOnly)
        } catch (error) {
          await s.db
            .update(cardOrders)
            .set({ status: 'failed', nextCheckAt: null, updatedAt: new Date(), version: 2 })
            .where(and(eq(cardOrders.id, id), eq(cardOrders.version, 1)))
          throw error
        }
        const [started] = await s.db
          .update(cardOrders)
          .set({ status: 'waiting', updatedAt: new Date(), version: 2, nextCheckAt: new Date(Date.now() + 10000) })
          .where(and(eq(cardOrders.id, id), eq(cardOrders.version, 1)))
          .returning()
        return c.json({ order: describe(started ?? reserved), url })
      })
      // What the Devnet test desk swaps, by Mainnet mint, with each one's ticker and logo. Empty when there is no desk.
      .get('/funding/desk', async (c) => {
        reads.take(clientIp(c))
        const assets = await deskAssets(s).catch(() => null)
        return c.json({ assets: [...(assets ?? [])].map(([mint, { symbol, image }]) => ({ mint, symbol, image })) })
      })
      // A wallet's first visit to Devnet: test stocks, SOL and a first payment, once per wallet.
      .post('/funding/welcome', auth, valid('json', z.object({ wallet: scope.shape.wallet }).strict()), async (c) => {
        const { wallet } = c.req.valid('json')
        assertOwner(c.var.session.wallets, wallet)
        writes.take(wallet)
        return c.json(await welcome(s, wallet, clientIp(c)))
      })
      .post('/funding/test-bill', auth, valid('json', z.object({ currency: FiatCurrencySchema }).strict()), async (c) => {
        writes.take(c.var.session.wallets[0] ?? clientIp(c))
        return c.json(await testBill(s, c.req.valid('json').currency))
      })
      .post('/funding/test-payer', auth, valid('json', z.object({ id: PublicIdSchema }).strict()), async (c) => {
        writes.take(c.var.session.wallets[0] ?? clientIp(c))
        return c.json(await testPayer(s, c.req.valid('json').id, c.var.session.wallets))
      })
      // More Devnet test money for a wallet this session holds: the test desk first, then Coinbase's faucet.
      .post(
        '/funding/test-money',
        auth,
        valid('json', z.object({ wallet: scope.shape.wallet, token: z.enum(['usdc', 'sol']) }).strict()),
        async (c) => {
          const { wallet, token } = c.req.valid('json')
          assertOwner(c.var.session.wallets, wallet)
          writes.take(wallet)
          const sent = (await sendFromDesk(s, wallet, token, clientIp(c))) ?? (await requestTestMoney(s.config, wallet, token))
          // Balances are kept for a while, so the next read after it lands has to be a new one.
          if (sent.signature)
            void landed(s, signature(sent.signature)).then(
              () => s.chain.recheck('devnet', wallet),
              () => undefined,
            )
          return c.json(sent)
        },
      )
      .post('/funding/check', auth, valid('json', scope.extend({ id: orderId })), async (c) => {
        const { wallet, cluster, id } = c.req.valid('json')
        assertOwner(c.var.session.wallets, wallet)
        writes.take(wallet)
        const [row] = await s.db
          .select()
          .from(cardOrders)
          .where(and(eq(cardOrders.id, id), eq(cardOrders.cluster, cluster), eq(cardOrders.side, 'buy'), eq(cardOrders.wallet, wallet)))
        if (!row) throw notFound('No matching top-up for this wallet and network.')
        return c.json(describe(await reconcile(s, row)))
      })
      .post(
        '/funding/events/:provider',
        bodyLimit({ maxSize: 128 * 1024 }),
        valid('param', z.object({ provider: z.enum(['moonpay', 'coinbase']) })),
        async (c) => {
          const { provider } = c.req.valid('param')
          const raw = await c.req.text()
          const key = provider === 'moonpay' ? s.config.MOONPAY_WEBHOOK_SECRET : s.config.CDP_WEBHOOK_SECRET
          if (!authentic(provider, key, c.req.raw.headers, raw)) throw unauthorized('The provider signature did not match.')
          let id: string | null
          try {
            id = reference(JSON.parse(raw))
          } catch {
            throw badRequest('Invalid event.')
          }
          // Signed events only wake the worker. Fetch the current provider record even on out-of-order or duplicate delivery.
          if (id)
            await s.db
              .update(cardOrders)
              .set({ nextCheckAt: sql`now()` })
              .where(
                and(
                  eq(cardOrders.provider, provider),
                  eq(cardOrders.id, id),
                  ne(cardOrders.status, 'arrived'),
                  ne(cardOrders.status, 'failed'),
                ),
              )
          return c.json({ received: true })
        },
      )
  )
}
