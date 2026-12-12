import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm'
import { loanMovement, type LoanProof } from '../chain/loan-operate'
import { loanOrders as orders } from '../db/schema'
import { MAINNET_USDC } from '../market/service'
import type { Services } from '../services'
import { verifySwap } from './trades'
type Order = typeof orders.$inferSelect
async function reconcile(s: Services, r: Order) {
  const finish = async (
    status: 'failed' | 'expired' | 'confirmed' | 'checking',
    signature: string | null,
    receipt: LoanProof | null = null,
  ) => {
    await s.db
      .update(orders)
      .set({ status, signature, receipt, signedTransaction: null, updatedAt: new Date() })
      .where(and(eq(orders.id, r.id), eq(orders.status, r.status)))
  }
  const proof = await verifySwap(s, r)
  if (!proof) return
  if ('outcome' in proof) return finish(proof.outcome, proof.sig)
  const { result, meta, delta, sig, pos, lamports, keys } = proof
  const q = r.review
  const stock = delta(pos(q.stock), q.mint, true),
    usdc = delta(pos(q.usdc), MAINNET_USDC, true)
  const nft = delta(pos(q.positionToken), q.positionMint, r.positionId === 0)
  const setup = -lamports(0) - meta.fee
  if (
    stock === null ||
    usdc === null ||
    nft !== (r.positionId === 0 ? 1n : 0n) ||
    !keys[pos(q.position)]?.writable ||
    pos(q.vault.config) < 0 ||
    !loanMovement(q, stock, usdc) ||
    setup < 0n ||
    setup > BigInt(q.setup) ||
    meta.fee !== BigInt(q.fee)
  )
    return finish('checking', sig)
  await finish('confirmed', sig, {
    signature: sig,
    slot: String(result.slot),
    time: result.blockTime == null ? null : new Date(Number(result.blockTime) * 1000).toISOString(),
    stockDelta: String(stock),
    usdcDelta: String(usdc),
    fee: String(meta.fee),
    setup: String(setup),
  })
}
export function loanSweep(s: Services) {
  let active = false
  return async () => {
    if (active) return
    active = true
    try {
      await s.db
        .update(orders)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(and(eq(orders.status, 'quoted'), sql`(${orders.review}->>'expiresAt')::timestamptz < now()`))
      const rows = await s.db
        .select()
        .from(orders)
        .where(and(inArray(orders.status, ['approving', 'sent', 'checking']), lt(orders.updatedAt, new Date(Date.now() - 1000))))
        .orderBy(asc(orders.updatedAt))
        .limit(20)
      for (const r of rows)
        try {
          await reconcile(s, r)
        } catch {
          console.warn('Loan verification will retry')
        }
    } finally {
      active = false
    }
  }
}
