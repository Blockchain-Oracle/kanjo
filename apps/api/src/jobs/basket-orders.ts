import { rawToShown } from '@kanjo/solana'
import { and, asc, eq, inArray, lt } from 'drizzle-orm'
import { netFloor, type BasketFill, type BatchPart } from '../chain/basket'
import { basketOrders as orders } from '../db/schema'
import { MAINNET_USDC } from '../market/service'
import type { Services } from '../services'
import { verifySwap } from './trades'

type Order = typeof orders.$inferSelect
async function settle(s: Services, wallet: string, g: BatchPart, maySend: boolean): Promise<BatchPart> {
  const proof = await verifySwap(s, {
    wallet,
    message: g.message,
    reference: g.reference,
    signature: g.signature,
    status: g.state,
    signedTransaction: maySend ? g.signedTransaction : null,
    lastValidBlockHeight: BigInt(g.height),
  })
  if (!proof) return g
  const resolved = { ...g, signature: proof.sig, signedTransaction: null }
  if ('outcome' in proof) return { ...resolved, state: proof.outcome }
  const hold: BatchPart = { ...resolved, state: 'checking' }
  const { result, meta, delta, lamports, pos } = proof
  const i = pos(g.usdc)
  if (i < 0 || lamports(i) < 0n) return hold
  const change = delta(i, MAINNET_USDC, true),
    floor = netFloor(g.legs)
  if (change === null || change < floor || (!g.legs.some((l) => l.side === 'sell') && change !== floor)) return hold
  let rent = lamports(i)
  const received: BasketFill[] = []
  for (const l of g.legs) {
    const idx = pos(l.account)
    if (idx < 0 || lamports(idx) < 0n) return hold
    const units = delta(idx, l.mint, l.side === 'buy')
    if (units === null || (l.side === 'buy' ? units < BigInt(l.minimum) : units !== -BigInt(l.raw))) return hold
    rent += lamports(idx)
    received.push({
      symbol: l.symbol,
      mint: l.mint,
      side: l.side,
      units: rawToShown(units < 0n ? -units : units, l.decimals, l.multiplier),
    })
  }
  if (rent > BigInt(g.rent) || meta.fee !== BigInt(g.fee) || lamports(0) + meta.fee + rent !== 0n) return hold
  return {
    ...resolved,
    state: 'confirmed',
    receipt: {
      received,
      netUsdc: String(change),
      fee: String(meta.fee),
      rent: String(rent),
      slot: String(result.slot),
      time: result.blockTime == null ? null : new Date(Number(result.blockTime) * 1000).toISOString(),
    },
  }
}
function summarize(groups: BatchPart[]): Order['status'] {
  const has = (state: BatchPart['state']) => groups.some((g) => g.state === state)
  if (has('checking')) return 'checking'
  if (has('sent')) return 'sent'
  if (has('approving')) return 'approving'
  if (groups.every((g) => g.state === 'confirmed')) return 'confirmed'
  if (has('confirmed')) return 'partial'
  return has('failed') ? 'failed' : 'expired'
}
async function reconcile(s: Services, row: Order) {
  const groups = row.groups.slice()
  let maySend = true
  for (const [index, part] of groups.entries()) {
    if (part.state === 'confirmed') continue
    if (part.state === 'expired' || part.state === 'failed') {
      maySend = false
      continue
    }
    const next = await settle(s, row.wallet, part, maySend)
    groups[index] = next
    // Only release a following transaction once its predecessors finalized.
    // An interrupted wallet can still have sent it independently, so check every reference.
    if (next.state === 'sent' || next.state === 'approving') break
    if (next.state !== 'confirmed') maySend = false
  }
  await s.db
    .update(orders)
    .set({ groups, status: summarize(groups), updatedAt: new Date() })
    .where(and(eq(orders.id, row.id), eq(orders.status, row.status), eq(orders.groups, row.groups)))
}
export function basketSweep(s: Services) {
  let active = false
  return async () => {
    if (active) return
    active = true
    try {
      await s.db
        .update(orders)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(and(eq(orders.status, 'quoted'), lt(orders.expiresAt, new Date())))
      const pending = await s.db
        .select()
        .from(orders)
        .where(inArray(orders.status, ['approving', 'sent', 'checking']))
        .orderBy(asc(orders.updatedAt))
        .limit(20)
      for (const row of pending)
        try {
          await reconcile(s, row)
        } catch {
          console.warn('Basket verification will retry')
        }
    } finally {
      active = false
    }
  }
}
