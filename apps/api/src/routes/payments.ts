import { AddressSchema, ClusterSchema, PublicIdSchema, isBase58Address } from '@kanjo/domain'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { receipts } from '../db/schema'
import type { Receipt } from '../jobs/payments'
import { prepare, submit } from '../chain/payment'
import { ApiError, notFound } from '../lib/errors'
import { MissLimiter, clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'
const amount = z.string().regex(/^\d{1,20}$/)
const approval = z
  .object({
    cluster: ClusterSchema,
    payer: AddressSchema.refine(isBase58Address),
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
  return new Hono()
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
        .select()
        .from(receipts)
        .where(eq(receipts.id, c.req.valid('param').id))
      if (!row) throw notFound('Receipt not found. Check the link and try again.')
      const body = row.body as Receipt
      if (body.cluster !== row.cluster || body.requestId !== row.requestId) throw notFound('Receipt unavailable.')
      return c.json({ ...body, id: row.id })
    })
}
