import { paymentCosts, paymentOptions } from '../chain/payment-options'
import { createHash, createHmac, randomBytes } from 'node:crypto'
import {
  AddressSchema,
  isBase58Address,
  BaseUnitsSchema,
  ClusterSchema,
  FiatCurrencySchema,
  PublicIdSchema,
  RATE_LOCK_MS,
  UNRESOLVED_ATTEMPT_STATUSES,
  fiatMinorToUsdcBase,
  sendFiatMinor,
  rateProblem,
  shortAddress,
  type ClusterId,
} from '@kanjo/domain'
import { createKeyPairSignerFromPrivateKeyBytes } from '@solana/kit'
import { and, desc, eq, inArray, lte } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { attempts, charges, receipts, requests } from '../db/schema'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { MissLimiter, clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession, currentSession } from './auth'

const createInput = z
  .object({
    recipient: AddressSchema,
    cluster: ClusterSchema,
    kind: z.enum(['request', 'charge']),
    fiatCurrency: FiatCurrencySchema,
    fiatMinor: BaseUnitsSchema.max(14),
    label: z.string().trim().max(100).optional(),
  })
  .strict()
const idParam = valid('param', z.object({ id: PublicIdSchema }))
type Bill = typeof requests.$inferSelect
type Tx = Parameters<Parameters<Services['db']['transaction']>[0]>[0]

// A reference is a required read-only signer. Only the API can authorize an attempt for this bill.
export async function referenceSigner(s: Services, cluster: ClusterId, id: string) {
  const key = s.config.REQUEST_SIGNING_SECRET
  if (!key) throw new ApiError(503, 'requests-unavailable', 'Request signing is unavailable. Your draft is saved.')
  const seed = createHmac('sha256', Buffer.from(key, 'hex'))
    .update('kanjo:request:v1:' + cluster + ':' + id)
    .digest()
  return createKeyPairSignerFromPrivateKeyBytes(seed)
}
export function publicBill(row: Bill, receiptId: string | null = null, submitted = false, privateTransfer = false) {
  return {
    id: row.id,
    cluster: row.cluster,
    kind: row.kind,
    recipient: shortAddress(row.recipient),
    ...(privateTransfer && row.kind === 'send' ? { transferTo: row.recipient, sender: row.ownerWallet } : {}),
    label: row.label,
    fiatMinor: row.fiatMinor.toString(),
    fiatCurrency: row.fiatCurrency,
    usdcBase: row.usdcBase.toString(),
    rate: row.rate,
    rateSource: row.rateSource,
    rateSourceAt: row.rateSourceAt.toISOString(),
    rounding: row.rounding,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    status: row.status,
    version: row.version,
    receiptId,
    submitted,
  }
}
async function publish(s: Services, tx: Tx, row: Bill) {
  await s.jobs.send(tx, { channel: 'request:' + row.id, version: row.version, data: publicBill(row) })
}
async function mayClose(tx: Tx, id: string) {
  const [active] = await tx
    .select({ id: attempts.id })
    .from(attempts)
    .where(and(eq(attempts.requestId, id), inArray(attempts.status, UNRESOLVED_ATTEMPT_STATUSES)))
    .limit(1)
  return !active
}
async function close(s: Services, tx: Tx, row: Bill, status: 'cancelled' | 'expired') {
  const [next] = await tx
    .update(requests)
    .set({ status, version: row.version + 1, updatedAt: new Date() })
    .where(eq(requests.id, row.id))
    .returning()
  if (!next) throw notFound('This request could not be found.')
  await publish(s, tx, next)
  return next
}

export async function expireRequests(s: Services) {
  await s.db.transaction(async (tx) => {
    const due = await tx
      .select()
      .from(requests)
      .where(and(eq(requests.status, 'open'), lte(requests.expiresAt, new Date())))
      .limit(100)
      .for('update', { skipLocked: true })
    for (const row of due) if (await mayClose(tx, row.id)) await close(s, tx, row, 'expired')
  })
}

// Price before the write lock. Recheck the rate in the transaction that owns
// the ticket number. Issuing and publishing either both commit or both roll back.
export async function priceRequest(
  s: Services,
  cluster: ClusterId,
  fiatCurrency: z.infer<typeof FiatCurrencySchema>,
  fiatMinor: string | { exactBase: bigint; sender: string },
) {
  const unavailable = () => new ApiError(503, 'rate-unavailable', 'A fresh USDC rate is unavailable. Try again shortly.')
  const rates = await s.market.rates().catch(() => {
    throw unavailable()
  })
  const rate = rates.value.usdc[fiatCurrency]
  const at = rates.value.usdcUpdatedAt
  if (!rate || !at || rates.stale || rateProblem({ value: rate, sourceAt: at })) throw unavailable()
  const direct = typeof fiatMinor === 'string' ? null : fiatMinor
  const minor = typeof fiatMinor === 'string' ? BigInt(fiatMinor) : sendFiatMinor(fiatMinor.exactBase, fiatCurrency, rate)
  const due = direct?.exactBase ?? fiatMinorToUsdcBase(minor, fiatCurrency, rate)
  if (minor > 9223372036854775807n) throw badRequest('Amount outside the supported range.')
  if (due > 18446744073709551615n) throw badRequest('This amount is too large for a USDC payment.')
  const id = randomBytes(18).toString('base64url')
  const reference = (await referenceSigner(s, cluster, id)).address

  return async (
    tx: Tx,
    {
      kind,
      recipient,
      label,
      idempotencyKey,
      payloadHash,
    }: { kind: 'request' | 'charge' | 'send'; recipient: string; label?: string; idempotencyKey: string; payloadHash: string },
  ) => {
    if ((kind === 'send') !== !!direct) throw badRequest('Check the payment type.')
    const now = new Date()
    if (rateProblem({ value: rate, sourceAt: at }, now.getTime())) throw unavailable()
    const [created] = await tx
      .insert(requests)
      .values({
        id,
        kind,
        cluster,
        reference,
        recipient,
        ownerWallet: direct?.sender ?? recipient,
        rounding: direct ? 'exact-usdc' : 'up-to-base-unit',
        label: label || null,
        fiatCurrency,
        fiatMinor: minor,
        usdcBase: due,
        rate,
        rateSource: 'CoinGecko',
        rateSourceAt: new Date(at),
        createdAt: now,
        updatedAt: now,
        expiresAt: new Date(now.getTime() + RATE_LOCK_MS),
        idempotencyKey,
        payloadHash,
      })
      .onConflictDoNothing({ target: [requests.ownerWallet, requests.cluster, requests.idempotencyKey] })
      .returning()

    if (created) await publish(s, tx, created)
    return created
  }
}

export function requestRoutes(s: Services) {
  const reads = new MissLimiter(180, 12000)
  const writes = new MissLimiter(30, 1200)
  const signedIn = requireSession(s)
  return new Hono()
    .get(
      '/requests',
      signedIn,
      valid('query', z.object({ address: AddressSchema, cluster: ClusterSchema, kind: z.enum(['request', 'charge']) })),
      async (c) => {
        const { address, cluster, kind } = c.req.valid('query')
        if (!c.var.session.wallets.includes(address))
          throw new ApiError(403, 'wallet-required', 'Sign in with this wallet to see its requests.')
        reads.take(clientIp(c))
        c.header('Cache-Control', 'private, no-store')
        const recent = await s.db
          .select({ bill: requests, receiptId: receipts.id, submitted: attempts.id })
          .from(requests)
          .leftJoin(receipts, eq(receipts.requestId, requests.id))
          .leftJoin(attempts, and(eq(attempts.requestId, requests.id), inArray(attempts.status, ['signed', 'submitted', 'confirmed'])))
          .where(and(eq(requests.cluster, cluster), eq(requests.ownerWallet, address), eq(requests.kind, kind)))
          .orderBy(desc(requests.createdAt), desc(requests.id))
          .limit(20)
        return c.json({ items: recent.map((r) => publicBill(r.bill, r.receiptId, !!r.submitted)) })
      },
    )
    .post(
      '/sends',
      signedIn,
      valid(
        'json',
        z
          .object({
            sender: AddressSchema.refine(isBase58Address),
            recipient: AddressSchema.refine(isBase58Address),
            cluster: ClusterSchema,
            usdcBase: BaseUnitsSchema,
            fiatCurrency: FiatCurrencySchema,
          })
          .strict(),
      ),
      async (c) => {
        c.header('Cache-Control', 'private, no-store')
        const data = c.req.valid('json')
        const { sender, recipient, cluster, fiatCurrency, usdcBase } = data
        if (!c.var.session.wallets.includes(sender)) throw new ApiError(403, 'wallet-required', 'Choose the sending wallet again.')
        if (sender === recipient) throw badRequest('Choose a different wallet to receive USDC.')
        writes.take(sender)
        const parsed = PublicIdSchema.safeParse(c.req.header('Idempotency-Key'))
        if (!parsed.success) throw badRequest('A transfer identifier is required.')
        const idempotencyKey = createHash('sha256')
          .update('send:' + parsed.data)
          .digest('hex')
        const payloadHash = createHash('sha256').update(JSON.stringify(data)).digest('hex')
        const unique = and(eq(requests.ownerWallet, sender), eq(requests.cluster, cluster), eq(requests.idempotencyKey, idempotencyKey))
        const result = (row: Bill | undefined) => {
          if (!row || row.kind !== 'send' || row.payloadHash !== payloadHash)
            throw new ApiError(409, 'different-send', 'The transfer details changed. Review the address and amount.')
          return { ...publicBill(row), sender, transferTo: row.recipient }
        }
        const [prior] = await s.db.select().from(requests).where(unique)
        if (prior) return c.json(result(prior))
        s.rpcMisses.take(clientIp(c))
        const check = await s.chain.sendCheck(cluster, recipient)
        if (check.stale || !check.value.destinationIsWallet) throw badRequest('Check the recipient’s Solana wallet address.')
        const issue = await priceRequest(s, cluster, fiatCurrency, { sender, exactBase: BigInt(usdcBase) })
        const created = await s.db.transaction(async (tx) => {
          const row = await issue(tx, { kind: 'send', recipient, idempotencyKey, payloadHash })
          return result(row ?? (await tx.select().from(requests).where(unique))[0])
        })
        return c.json(created)
      },
    )
    .post('/requests', signedIn, valid('json', createInput), async (c) => {
      const input = c.req.valid('json')
      const { recipient, cluster, kind, fiatCurrency, fiatMinor } = input
      if (!c.var.session.wallets.includes(recipient))
        throw new ApiError(403, 'wallet-required', 'Verify this receiving wallet before creating a request.')
      writes.take(recipient)
      const parsed = PublicIdSchema.safeParse(c.req.header('Idempotency-Key'))
      if (!parsed.success) throw badRequest('Provide an idempotency key for this request.')
      const idempotencyKey = parsed.data
      const payloadHash = createHash('sha256').update(JSON.stringify(input)).digest('hex')
      const unique = and(eq(requests.ownerWallet, recipient), eq(requests.cluster, cluster), eq(requests.idempotencyKey, idempotencyKey))
      const reuse = (row: Bill | undefined) => {
        if (!row || row.payloadHash !== payloadHash)
          throw new ApiError(409, 'different-request', 'The previous request has different details. Start a new request.')
        return publicBill(row)
      }
      const [prior] = await s.db.select().from(requests).where(unique)
      if (prior) return c.json(reuse(prior))
      const issue = await priceRequest(s, cluster, fiatCurrency, fiatMinor)
      const result = await s.db.transaction(async (tx) => {
        const created = await issue(tx, { kind, recipient, label: input.label, idempotencyKey, payloadHash })
        if (created && kind === 'charge') await tx.insert(charges).values({ cluster, requestId: created.id })
        if (!created) return reuse((await tx.select().from(requests).where(unique))[0])
        return publicBill(created)
      })
      return c.json(result)
    })
    .get('/requests/:id', idParam, async (c) => {
      reads.take(clientIp(c))
      c.header('Cache-Control', 'no-store')
      const { id } = c.req.valid('param')
      const [result] = await s.db
        .select({ bill: requests, receiptId: receipts.id, submitted: attempts.id })
        .from(requests)
        .leftJoin(receipts, eq(requests.id, receipts.requestId))
        .leftJoin(attempts, and(eq(attempts.requestId, requests.id), inArray(attempts.status, ['signed', 'submitted', 'confirmed'])))
        .where(eq(requests.id, id))
      if (result?.bill.kind === 'send' && result.bill.status !== 'paid') {
        const session = await currentSession(s, c.req.header('authorization'))
        if (!session?.wallets.includes(result.bill.ownerWallet)) throw notFound('This transfer is private to the sending wallet.')
      }
      if (!result) throw notFound('This request could not be found. Check the link with the sender.')
      return c.json(publicBill(result.bill, result.receiptId, !!result.submitted, result.bill.status !== 'paid'))
    })
    .post(
      '/requests/:id/costs',
      idParam,
      valid('json', z.object({ cluster: ClusterSchema, payer: AddressSchema.refine(isBase58Address) })),
      async (c) => {
        s.rpcMisses.take(clientIp(c))
        const { id } = c.req.valid('param')
        const { payer, cluster } = c.req.valid('json')
        c.header('Cache-Control', 'no-store')
        return c.json(await paymentCosts(s, id, payer, cluster))
      },
    )
    .get(
      '/requests/:id/options',
      signedIn,
      idParam,
      valid('query', z.object({ cluster: ClusterSchema, payer: AddressSchema.refine(isBase58Address) })),
      async (c) => {
        const { payer, cluster } = c.req.valid('query')
        if (!c.var.session.wallets.includes(payer)) throw notFound('Sign in with the paying wallet.')
        s.rpcMisses.take(clientIp(c))
        c.header('Cache-Control', 'private, no-store')
        return c.json(await paymentOptions(s, c.req.valid('param').id, payer, cluster))
      },
    )
    .get('/requests/:id/owner', signedIn, idParam, async (c) => {
      reads.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      const { id } = c.req.valid('param')
      const [row] = await s.db
        .select({ owner: requests.ownerWallet })
        .from(requests)
        .where(and(eq(requests.id, id), inArray(requests.ownerWallet, c.var.session.wallets)))
      return c.json({ owner: row?.owner ?? null })
    })
    .post('/requests/:id/cancel', signedIn, idParam, async (c) => {
      const { id } = c.req.valid('param')
      writes.take(clientIp(c))
      return c.json(
        await s.db.transaction(async (tx) => {
          const [row] = await tx.select().from(requests).where(eq(requests.id, id)).for('update')
          if (!row || !c.var.session.wallets.includes(row.ownerWallet)) throw notFound('This request is unavailable for your wallet.')
          if (row.status === 'cancelled' || row.status === 'expired') return publicBill(row)
          if (row.status !== 'open' || !(await mayClose(tx, id)))
            throw new ApiError(409, 'cannot-cancel', 'This request can no longer be cancelled. Check the payment status.')
          return publicBill(await close(s, tx, row, row.expiresAt.getTime() <= Date.now() ? 'expired' : 'cancelled'))
        }),
      )
    })
}
