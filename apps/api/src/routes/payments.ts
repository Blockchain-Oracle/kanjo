import { swapQuote, approveSwap } from '../chain/swap-payment'
import {
  CLUSTERS,
  usdcAmount,
  formatUnits,
  shortAddress,
  AddressSchema,
  ClusterSchema,
  PublicIdSchema,
  isBase58Address,
} from '@kanjo/domain'
import { and, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { coverUses, signatures, receipts, requests } from '../db/schema'
import type { Receipt } from '../jobs/payments'
import { prepare, submit } from '../chain/payment'
import { ApiError, notFound } from '../lib/errors'
import { MissLimiter, clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
const amount = z.string().regex(/^\d{1,20}$/)
const mainnetSwap = z.object({
  cluster: z.literal('mainnet'),
  payer: AddressSchema.refine(isBase58Address),
  mint: AddressSchema.refine(isBase58Address),
})
const devnetSwap = z.object({ cluster: z.literal('devnet'), payer: AddressSchema.refine(isBase58Address) })
const approval = z
  .object({
    cluster: ClusterSchema,
    payer: AddressSchema.refine(isBase58Address),
    sponsor: AddressSchema.nullable().optional(),
    feeLamports: amount,
    rentLamports: amount,
    usdcBase: amount,
  })
  .strict()
const signed = z.object({ requestId: PublicIdSchema, cluster: ClusterSchema, transaction: z.string().min(174).max(1644) }).strict()
const idParam = valid('param', z.object({ id: PublicIdSchema }))
export function paymentRoutes(s: Services) {
  const auth = requireSession(s)
  const perPayer = new MissLimiter(12, 240)
  const reads = new MissLimiter(120, 3600)
  // The wallet receives a partially signed transaction and broadcasts it itself. Its
  // account field is a proposed fee payer, never proof of identity or of payment.
  async function payable(id: string) {
    const [row] = await s.db
      .select({ kind: requests.kind, cluster: requests.cluster, status: requests.status, expiresAt: requests.expiresAt })
      .from(requests)
      .where(eq(requests.id, id))
    if (!row || row.kind === 'send') throw notFound('This request could not be found.')
    if (row.status === 'paid') throw new ApiError(409, 'already-paid', 'This request has already been paid.')
    if (!['open', 'paying'].includes(row.status) || row.expiresAt.getTime() <= Date.now())
      throw new ApiError(409, 'request-closed', 'This request is no longer open.')
    return row.cluster
  }
  return new Hono()
    .post('/requests/:id/swap-quote', auth, idParam, valid('json', mainnetSwap.strict()), async (c) => {
      const { payer, cluster, mint } = c.req.valid('json')
      if (!c.var.session.wallets.includes(payer)) throw notFound('Sign in with the paying wallet.')
      perPayer.take(payer)
      s.rpcMisses.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      return c.json(await swapQuote(s, c.req.valid('param').id, payer, cluster, mint))
    })
    .post(
      '/requests/:id/swap-approval',
      auth,
      idParam,
      valid('json', mainnetSwap.extend({ quoteId: z.string().uuid() }).strict()),
      async (c) => {
        const { payer, quoteId, cluster, mint } = c.req.valid('json')
        if (!c.var.session.wallets.includes(payer)) throw notFound('Sign in with the paying wallet.')
        perPayer.take(payer)
        s.rpcMisses.take(clientIp(c))
        c.header('Cache-Control', 'private, no-store')
        return c.json(await approveSwap(s, c.req.valid('param').id, payer, quoteId, cluster, mint))
      },
    )
    .post('/requests/:id/sol-quote', auth, idParam, valid('json', devnetSwap.strict()), async (c) => {
      const { payer } = c.req.valid('json')
      if (!c.var.session.wallets.includes(payer)) throw notFound('Sign in with the paying wallet.')
      perPayer.take(payer)
      s.rpcMisses.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      return c.json(await swapQuote(s, c.req.valid('param').id, payer))
    })
    .post(
      '/requests/:id/sol-approval',
      auth,
      idParam,
      valid('json', devnetSwap.extend({ quoteId: z.string().uuid() }).strict()),
      async (c) => {
        const { payer, quoteId } = c.req.valid('json')
        if (!c.var.session.wallets.includes(payer)) throw notFound('Sign in with the paying wallet.')
        perPayer.take(payer)
        s.rpcMisses.take(clientIp(c))
        c.header('Cache-Control', 'private, no-store')
        return c.json(await approveSwap(s, c.req.valid('param').id, payer, quoteId))
      },
    )
    .get('/requests/:id/solana-pay', idParam, async (c) => {
      c.header('Cache-Control', 'no-store')
      reads.take(clientIp(c))
      const cluster = await payable(c.req.valid('param').id)
      return c.json({ label: 'Kanjo · ' + CLUSTERS[cluster].label, icon: new URL('/icon-192.png', s.config.APP_ORIGIN).href })
    })
    .post('/requests/:id/solana-pay', idParam, valid('json', z.object({ account: AddressSchema.refine(isBase58Address) })), async (c) => {
      c.header('Cache-Control', 'no-store')
      const { account } = c.req.valid('json')
      const { id } = c.req.valid('param')
      perPayer.take(account)
      s.rpcMisses.take(clientIp(c))
      const cluster = await payable(id)
      const order = await prepare(s, id, account, cluster, 'solana-pay')
      const sol = (value: string) => formatUnits(BigInt(value), 9) + ' SOL'
      const rent = order.costs.rentLamports === '0' ? '' : ' · Account setup ' + sol(order.costs.rentLamports)
      const message =
        CLUSTERS[cluster].label +
        ' · Pay ' +
        usdcAmount(order.usdcBase) +
        ' to ' +
        shortAddress(order.recipient) +
        ' · Fee ' +
        sol(order.costs.feeLamports) +
        rent +
        (order.sponsor ? ' · Covered by Kanjo' : '')
      return c.json({ transaction: order.transaction, message })
    })
    .post('/requests/:id/attempts', auth, idParam, valid('json', approval), async (c) => {
      const input = c.req.valid('json')
      if (!c.var.session.wallets.includes(input.payer)) throw new ApiError(403, 'wallet-required', 'Verify this wallet before paying.')
      perPayer.take(input.payer)
      s.rpcMisses.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      return c.json(await prepare(s, c.req.valid('param').id, input.payer, input.cluster, input))
    })
    .post('/attempts/:id/signed', auth, valid('param', z.object({ id: z.string().uuid() })), valid('json', signed), async (c) => {
      const { requestId, transaction, cluster } = c.req.valid('json')
      s.rpcMisses.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      return c.json(await submit(s, c.req.valid('param').id, cluster, requestId, c.var.session.wallets, transaction))
    })
    .get('/receipts/:id', idParam, async (c) => {
      reads.take(clientIp(c))
      const [row] = await s.db
        .select({
          receipt: receipts,
          reference: requests.reference,
          recipient: requests.recipient,
          due: requests.usdcBase,
          network: requests.cluster,
        })
        .from(receipts)
        .innerJoin(requests, eq(requests.id, receipts.requestId))
        .where(eq(receipts.id, c.req.valid('param').id))
      if (!row) throw notFound('Receipt not found. Check the link and try again.')
      const body = row.receipt.body as Receipt
      if (
        body.cluster !== row.receipt.cluster ||
        body.cluster !== row.network ||
        body.requestId !== row.receipt.requestId ||
        body.mint !== CLUSTERS[row.network].usdcMint ||
        body.recipient !== row.recipient ||
        body.requestedBase !== String(row.due)
      )
        throw notFound('Receipt unavailable.')
      // Older sponsored receipts still have a verified sponsor debit in the ledger.
      if (body.covered === undefined && body.feePayer !== body.payer && !body.parts) {
        const [use] = await s.db
          .select({ spent: coverUses.lamportsSpent })
          .from(coverUses)
          .innerJoin(signatures, and(eq(signatures.attemptId, coverUses.attemptId), eq(signatures.cluster, coverUses.cluster)))
          .where(
            and(
              eq(signatures.requestId, body.requestId),
              eq(signatures.cluster, body.cluster),
              eq(signatures.signature, body.signature),
              eq(coverUses.wallet, body.payer),
              eq(coverUses.status, 'spent'),
            ),
          )
        if (use?.spent && use.spent >= BigInt(body.feeLamports)) {
          body.covered = true
          body.rentLamports = String(use.spent - BigInt(body.feeLamports))
        }
      }
      return c.json({ ...body, id: row.receipt.id, reference: row.reference })
    })
}
