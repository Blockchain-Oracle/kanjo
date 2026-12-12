import { AddressSchema, loanActions, PublicIdSchema } from '@kanjo/domain'
import { getBase64EncodedWireTransaction } from '@solana/kit'
import { and, desc, eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { invalidLoan, loanAccount, loanPositions, loanVaults, missingLoan, previewLoan } from '../chain/loan'
import { buildLoan, checkOperation, loanIntent } from '../chain/loan-operate'
import { lockMarket } from '../chain/market-lock'
import { checkedTransaction, partial } from '../chain/payment'
import { loanOrders as orders } from '../db/schema'
import { clientIp, MissLimiter } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'
import { requireSession } from './auth'

type Row = typeof orders.$inferSelect
const scope = z.object({ wallet: AddressSchema, cluster: z.literal('mainnet') })
const ticket = scope.extend({ vaultId: z.number().int().min(1).max(65535), positionId: z.number().int().min(0).max(0xffffffff) })
const query = scope.extend({ vaultId: z.string().regex(/^\d{1,5}$/), positionId: z.string().regex(/^\d{1,10}$/) })
const input = ticket.extend({ intent: PublicIdSchema, action: z.enum(loanActions), all: z.boolean(), amount: z.string().max(34) })
const id = scope.extend({ id: z.uuid() })
const owner = (wallet: string, known: readonly string[]) => {
  if (!known.includes(wallet)) throw missingLoan()
}
const owned = (wallet: string) => and(eq(orders.wallet, wallet), eq(orders.cluster, 'mainnet'))
const lookup = (wallet: string, id: string) => and(owned(wallet), eq(orders.id, id))
function present(r: Row) {
  return {
    id: r.id,
    wallet: r.wallet,
    cluster: r.cluster,
    status: r.status,
    review: r.review,
    hash: r.messageHash,
    signature: r.signature,
    receipt: r.receipt,
    at: r.createdAt.toISOString(),
  }
}
export function loanRoutes(s: Services) {
  const auth = requireSession(s),
    limit = new MissLimiter(18, 120)
  return new Hono()
    .use('/loans/*', async (c, next) => {
      c.header('Cache-Control', 'private, no-store')
      await next()
    })
    .get('/loans/vaults', async (c) => c.json(await loanVaults(s)))
    .get('/loans/positions', auth, valid('query', scope), async (c) => {
      const { wallet } = c.req.valid('query')
      owner(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      return c.json(await loanPositions(s, wallet))
    })
    .get('/loans/account', auth, valid('query', query), async (c) => {
      const { wallet, vaultId, positionId } = c.req.valid('query')
      owner(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      return c.json(await loanAccount(s, wallet, Number(vaultId), Number(positionId)))
    })
    .get('/loans/history', auth, valid('query', scope), async (c) => {
      const { wallet } = c.req.valid('query')
      owner(wallet, c.var.session.wallets)
      const rows = await s.db.select().from(orders).where(owned(wallet)).orderBy(desc(orders.createdAt)).limit(50)
      return c.json({ items: rows.map(present) })
    })
    .post('/loans/prepare', auth, valid('json', input), async (c) => {
      const data = c.req.valid('json'),
        { wallet, intent, action, positionId, vaultId, amount, all } = data
      owner(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      const key = and(owned(wallet), eq(orders.intent, intent))
      const replay = (r: Row) => {
        const q = r.review
        if (q.positionId !== positionId || q.vaultId !== vaultId || q.action !== action || q.amount !== amount || q.all !== all)
          throw invalidLoan()
        return present(r)
      }
      const [prior] = await s.db.select().from(orders).where(key)
      if (prior) return c.json(replay(prior))
      const order = await buildLoan(s, data)
      return c.json(
        await s.db.transaction(async (tx) => {
          await lockMarket(tx, wallet)
          const [again] = await tx.select().from(orders).where(key)
          if (again) return replay(again)
          await tx
            .update(orders)
            .set({ status: 'expired', updatedAt: new Date() })
            .where(and(owned(wallet), eq(orders.status, 'quoted')))
          const [saved] = await tx
            .insert(orders)
            .values({ ...order, wallet, intent, vaultId, positionId, status: 'quoted', cluster: 'mainnet' })
            .returning()
          return present(saved!)
        }),
      )
    })
    .post('/loans/approve', auth, valid('json', id.extend({ hash: z.string().regex(/^[0-9a-f]{64}$/) })), async (c) => {
      const { wallet, id, hash } = c.req.valid('json')
      owner(wallet, c.var.session.wallets)
      limit.take(clientIp(c))
      return c.json(
        await s.db.transaction(async (tx) => {
          await lockMarket(tx, wallet)
          const [r] = await tx.select().from(orders).where(lookup(wallet, id)).for('update')
          if (!r) throw missingLoan()
          const q = r.review
          if (r.status !== 'quoted' || r.messageHash !== hash || Date.parse(q.expiresAt) <= Date.now()) throw invalidLoan()
          const account = await loanAccount(s, wallet, r.vaultId, r.positionId, true)
          const now = previewLoan(account, q),
            v = account.vault
          if (
            v.mint !== q.mint ||
            v.config !== q.vault.config ||
            v.oracle !== q.vault.oracle ||
            account.locked !== q.locked ||
            v.terms.rate !== q.vault.terms.rate ||
            v.terms.fee !== q.vault.terms.fee ||
            v.terms.liquidation !== q.vault.terms.liquidation ||
            v.terms.limit !== q.vault.terms.limit ||
            v.terms.penalty !== q.vault.terms.penalty ||
            v.terms.multiplier !== q.vault.terms.multiplier ||
            now.colAmount !== q.change.colAmount ||
            now.debtAmount !== q.change.debtAmount ||
            now.after.health !== q.change.after.health ||
            BigInt(account.balances.debt) > BigInt(q.reserve)
          )
            throw invalidLoan()
          if (
            (q.action === 'more' || q.action === 'borrow' || q.action === 'withdraw') &&
            BigInt(v.terms.oracle) * 1000n < BigInt(q.vault.terms.oracle) * 999n
          )
            throw invalidLoan()
          const signed = await partial(s, loanIntent(r), { ...r, payer: wallet })
          const [cost, height] = await Promise.all([
            checkOperation(s, signed, q),
            s.chain.rpc('mainnet').getBlockHeight({ commitment: 'confirmed' }).send(),
          ])
          if (
            cost.fee !== q.fee ||
            cost.setup !== q.setup ||
            r.lastValidBlockHeight - height < 32n ||
            Date.parse(q.expiresAt) <= Date.now()
          )
            throw invalidLoan()
          await tx.update(orders).set({ status: 'approving', updatedAt: new Date() }).where(lookup(wallet, id))
          return { order: present(r), transaction: getBase64EncodedWireTransaction(signed) as string }
        }),
      )
    })
    .post('/loans/signed', auth, valid('json', id.extend({ transaction: z.string().min(174).max(1644) })), async (c) => {
      const { wallet, id, transaction } = c.req.valid('json')
      owner(wallet, c.var.session.wallets)
      return c.json(
        await s.db.transaction(async (tx) => {
          const [r] = await tx.select().from(orders).where(lookup(wallet, id)).for('update')
          if (!r) throw missingLoan()
          if (!['approving', 'sent', 'confirmed'].includes(r.status)) throw invalidLoan()
          const signed = await checkedTransaction(s, loanIntent(r), { ...r, payer: wallet }, transaction)
          if (r.signature === signed.signature) return present(r)
          if (
            r.status !== 'approving' ||
            (await s.chain.rpc('mainnet').getBlockHeight({ commitment: 'confirmed' }).send()) > r.lastValidBlockHeight
          )
            throw invalidLoan()
          const [updated] = await tx
            .update(orders)
            .set({ status: 'sent', signedTransaction: signed.wire, signature: signed.signature, updatedAt: new Date() })
            .where(lookup(wallet, id))
            .returning()
          return present(updated!)
        }),
      )
    })
}
