import { CLUSTERS, ClusterSchema, PublicIdSchema, AddressSchema, BaseUnitsSchema } from '@kanjo/domain'
import { and, eq, inArray } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { changeBill, live, lockBill, type Bill, type Tx } from '../chain/payment'
import { credits, scanCredits, type TransferEvidence } from '../chain/review'
import { attempts, duplicates, receipts, requests, refunds, signatures } from '../db/schema'
import { issueReceipt } from '../jobs/payments'
import { quoteRefund, submitRefund } from '../chain/refunds'
import { ApiError, notFound, badRequest } from '../lib/errors'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'

const idParam = valid('param', z.object({ id: PublicIdSchema }))
const owner = z.object({ cluster: ClusterSchema, address: AddressSchema })
const target = owner.extend({ creditId: z.string().uuid() })
const money = z.string().regex(/^\d{1,20}$/)
const refundApproval = target.extend({
  feeLamports: money,
  rentLamports: money,
  recipient: AddressSchema,
  usdcBase: BaseUnitsSchema,
  note: z.string().trim().max(120),
})
const deliver = target.extend({ refundId: z.string().uuid(), transaction: z.string().min(174).max(1644) })
const decision = owner.extend({
  ids: z.array(z.string().uuid()).min(1).max(64),
  amount: BaseUnitsSchema,
  choice: z.enum(['accept', 'keep']),
})
function verifyOwner(bill: Bill | undefined, scope: z.infer<typeof owner>, wallets: readonly string[]): asserts bill is Bill {
  if (
    !bill ||
    bill.kind === 'send' ||
    bill.cluster !== scope.cluster ||
    bill.ownerWallet !== scope.address ||
    !wallets.includes(scope.address)
  )
    throw notFound('This request is unavailable for the selected wallet and network.')
}
const conflict = () => new ApiError(409, 'check-transfers', 'The payment changed. Review the transfers again.')
async function list(tx: Tx, bill: Bill) {
  const rows = await credits(tx, bill.id, bill.cluster)
  const actions = rows.length
    ? await tx
        .select({
          credit: refunds.duplicateId,
          id: refunds.id,
          status: refunds.status,
          receipt: refunds.receipt,
          note: refunds.privateNote,
        })
        .from(refunds)
        .where(
          and(eq(refunds.requestId, bill.id), eq(refunds.cluster, bill.cluster), inArray(refunds.status, ['pending', 'sent', 'confirmed'])),
        )
    : []
  return rows.map(({ item, sig }) => {
    const data = sig.evidence as TransferEvidence
    if (!sig.slot || data.amount !== String(item.creditedBase) || data.mint !== CLUSTERS[bill.cluster].usdcMint || sig.attemptId)
      throw conflict()
    return {
      id: item.id,
      refund: actions.find((r) => r.credit === item.id) ?? null,
      kind: item.kind,
      status: item.status,
      signatureId: sig.id,
      signature: sig.signature,
      slot: String(sig.slot),
      blockTime: sig.blockTime?.toISOString() ?? null,
      creditedBase: data.amount,
      feeLamports: data.fee,
      payer: data.from,
      feePayer: data.feePayer,
    }
  })
}

export function reviewRoutes(s: Services) {
  const auth = requireSession(s)
  const checks = new MissLimiter(12, 150)
  const reads = new MissLimiter(90, 900)
  return new Hono()
    .post('/requests/:id/refunds/quote', auth, idParam, valid('json', target), async (c) => {
      checks.take(clientIp(c))
      s.rpcMisses.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      return c.json(await quoteRefund(s, c.req.valid('param').id, c.req.valid('json'), c.var.session.wallets))
    })
    .post('/requests/:id/refunds', auth, idParam, valid('json', refundApproval), async (c) => {
      checks.take(clientIp(c))
      s.rpcMisses.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      const input = c.req.valid('json')
      const key = PublicIdSchema.safeParse(c.req.header('Idempotency-Key'))
      if (!key.success) throw badRequest('A refund needs an idempotency key.')
      return c.json(await quoteRefund(s, c.req.valid('param').id, input, c.var.session.wallets, { ...input, key: key.data }))
    })
    .post('/requests/:id/refunds/signed', auth, idParam, valid('json', deliver), async (c) => {
      checks.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      const input = c.req.valid('json')
      return c.json(await submitRefund(s, c.req.valid('param').id, input, c.var.session.wallets, input.refundId, input.transaction))
    })
    .get('/refunds/:refundId', valid('param', z.object({ refundId: z.string().uuid() })), async (c) => {
      reads.take(clientIp(c))
      const [result] = await s.db
        .select({
          id: refunds.id,
          receipt: refunds.receipt,
          cluster: refunds.cluster,
          signature: refunds.refundSignature,
          original: refunds.originalSignature,
          payer: requests.recipient,
          recipient: refunds.recipient,
          amount: refunds.amountBase,
          requestId: refunds.requestId,
        })
        .from(refunds)
        .innerJoin(requests, and(eq(requests.id, refunds.requestId), eq(requests.cluster, refunds.cluster)))
        .innerJoin(
          duplicates,
          and(
            eq(duplicates.id, refunds.duplicateId),
            eq(duplicates.requestId, requests.id),
            eq(duplicates.cluster, requests.cluster),
            eq(duplicates.status, 'refunded'),
            eq(duplicates.creditedBase, refunds.amountBase),
          ),
        )
        .innerJoin(
          signatures,
          and(
            eq(signatures.id, duplicates.signatureId),
            eq(signatures.signature, refunds.originalSignature),
            eq(signatures.requestId, requests.id),
            eq(signatures.cluster, requests.cluster),
            eq(signatures.commitment, 'finalized'),
          ),
        )
        .where(and(eq(refunds.id, c.req.valid('param').refundId), eq(refunds.status, 'confirmed')))
      if (
        !result?.receipt ||
        result.receipt.cluster !== result.cluster ||
        result.receipt.signature !== result.signature ||
        result.payer !== result.receipt.payer ||
        result.recipient !== result.receipt.recipient ||
        String(result.amount) !== result.receipt.creditedBase ||
        result.original !== result.receipt.originalSignature
      )
        throw notFound('No finalized refund found.')
      return c.json({ id: result.id, requestId: result.requestId, ...result.receipt })
    })
    .get('/requests/:id/review', auth, idParam, valid('query', owner), async (c) => {
      reads.take(clientIp(c))
      c.header('Cache-Control', 'private, no-store')
      const id = c.req.valid('param').id
      return c.json(
        await s.db.transaction(async (tx) => {
          const [bill] = await tx.select().from(requests).where(eq(requests.id, id))
          verifyOwner(bill, c.req.valid('query'), c.var.session.wallets)
          return { id: bill.id, network: bill.cluster, checkedAt: bill.reviewedAt?.toISOString() ?? null, items: await list(tx, bill) }
        }),
      )
    })
    .post('/requests/:id/review/refresh', auth, idParam, valid('json', owner), async (c) => {
      checks.take(clientIp(c))
      const [bill] = await s.db
        .select()
        .from(requests)
        .where(eq(requests.id, c.req.valid('param').id))
      verifyOwner(bill, c.req.valid('json'), c.var.session.wallets)
      s.rpcMisses.take(clientIp(c))
      await scanCredits(s, bill)
      return c.json({ ok: true })
    })
    .post('/requests/:id/review/resolve', auth, idParam, valid('json', decision), async (c) => {
      checks.take(clientIp(c))
      const input = c.req.valid('json')
      const result = await s.db.transaction(async (tx) => {
        const bill = await lockBill(tx, c.req.valid('param').id)
        verifyOwner(bill, input, c.var.session.wallets)
        if ((await tx.select({ id: attempts.id }).from(attempts).where(live(bill.id))).length) throw conflict()
        const all = await list(tx, bill)
        const held = all.filter((item) => item.status === 'held' && input.ids.includes(item.id))
        const amount = held.reduce((sum, item) => sum + BigInt(item.creditedBase), 0n)
        if (held.length !== input.ids.length || String(amount) !== input.amount || amount > 18446744073709551615n) throw conflict()
        const last = held.at(-1)
        if (!last || held.some((item) => item.refund)) throw conflict()
        const now = new Date()
        const [receipt] = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.requestId, bill.id))
        const closed = ['expired', 'cancelled', 'paid'].includes(bill.status)
        if (input.choice === 'keep') {
          if (!closed && held.some((item) => item.kind !== 'late')) throw conflict()
        } else {
          if (
            closed ||
            receipt ||
            held.some((item) => item.kind === 'late' || item.payer !== last.payer || item.feePayer !== last.feePayer)
          )
            throw conflict()
          const group = all.filter(
            (item) => item.status === 'held' && item.payer === last.payer && item.feePayer === last.feePayer && item.kind !== 'late',
          )
          if (group.length !== held.length) throw conflict()
        }
        const kept = await tx
          .update(duplicates)
          .set({ status: 'kept', updatedAt: now })
          .where(and(eq(duplicates.requestId, bill.id), eq(duplicates.status, 'held'), inArray(duplicates.id, input.ids)))
          .returning({ id: duplicates.id })
        if (kept.length !== held.length) throw conflict()
        if (input.choice === 'keep') {
          await changeBill(s, tx, bill, bill.status, receipt?.id ?? null)
          return { receiptId: receipt?.id ?? null }
        }
        const parts = held.map(({ signature, slot, creditedBase, blockTime, feeLamports }) => ({
          signature,
          slot,
          creditedBase,
          blockTime,
          feeLamports,
        }))
        const receiptId = await issueReceipt(
          s,
          tx,
          bill,
          last.signatureId,
          last.payer,
          {
            credited: amount,
            signature: last.signature,
            slot: Number(last.slot),
            feePayer: last.feePayer,
            feeLamports: held.reduce((total, entry) => total + BigInt(entry.feeLamports), 0n),
          },
          last.blockTime ? new Date(last.blockTime) : null,
          now,
          parts,
        )
        return { receiptId }
      })
      return c.json(result)
    })
}
