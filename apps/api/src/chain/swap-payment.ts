import { buildJupiter, simulateJupiter } from './jupiter-payment'
import { CLUSTERS, type ClusterId } from '@kanjo/domain'
import { getBase64EncodedWireTransaction, type Blockhash } from '@solana/kit'
import { and, eq, lte } from 'drizzle-orm'
import { attempts, paymentQuotes, requests } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import type { Services } from '../services'
import { checkCounter, checkSigningWindow, changeBill, hash, live, lockBill, partial, queue } from './payment'
import { buildDevnetSwap, simulateRoute } from './raydium'
import { SOL_MINT, TOKEN_PROGRAM } from './service'
const stale = () => new ApiError(409, 'quote-expired', 'This swap quote changed or expired. Check a new quote before approving.')
const conflict = () => new ApiError(409, 'busy', 'A payment is in progress. Check its status before paying again.')
export async function swapQuote(s: Services, id: string, payer: string, cluster: ClusterId = 'devnet', mint: string = SOL_MINT) {
  const [bill] = await s.db.select().from(requests).where(eq(requests.id, id))
  if (!bill || bill.kind === 'send' || bill.cluster !== cluster || bill.recipient === payer)
    throw notFound('No checkout for this wallet and network.')
  if (bill.expiresAt.getTime() <= Date.now() || !['open', 'paying'].includes(bill.status)) throw stale()
  const [active] = await s.db.select().from(attempts).where(live(id))
  if (active) {
    if (!active.swap || active.status !== 'open' || active.payer !== payer || active.payMint !== mint || !active.message) throw conflict()
    await checkSigningWindow(s, active)
    return { ...active.swap, requestId: id, cluster: bill.cluster, message: active.message, resuming: true }
  }
  if (bill.status !== 'open') throw conflict()
  if (cluster === 'devnet' && mint !== SOL_MINT) throw stale()
  const candidate = cluster === 'mainnet' ? await buildJupiter(s, bill, payer, mint) : await buildDevnetSwap(s, bill, payer)
  if (candidate.expiresAt.getTime() <= Date.now()) throw stale()
  await s.db.delete(paymentQuotes).where(lte(paymentQuotes.expiresAt, new Date()))
  const [created] = await s.db
    .insert(paymentQuotes)
    .values({ ...candidate, requestId: id, cluster: bill.cluster })
    .returning({ id: paymentQuotes.id })
  if (!created) throw stale()
  return { ...candidate.review, quoteId: created.id, requestId: id, cluster: bill.cluster, message: candidate.message, resuming: false }
}

export async function approveSwap(
  s: Services,
  id: string,
  payer: string,
  quoteId: string,
  cluster: ClusterId = 'devnet',
  mint: string = SOL_MINT,
) {
  return s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, id)
    await checkCounter(tx, bill)
    if (bill.kind === 'send' || bill.cluster !== cluster || bill.recipient === payer || bill.expiresAt.getTime() <= Date.now())
      throw stale()
    const [active] = await tx.select().from(attempts).where(live(id))
    if (active && (active.status !== 'open' || active.payer !== payer || active.swap?.quoteId !== quoteId || bill.status !== 'paying'))
      throw conflict()
    let a = active
    if (!a) {
      if (bill.status !== 'open') throw conflict()
      const [q] = await tx
        .select()
        .from(paymentQuotes)
        .where(and(eq(paymentQuotes.requestId, id), eq(paymentQuotes.id, quoteId), eq(paymentQuotes.cluster, bill.cluster)))
      if (!q || q.review.payer !== payer || q.expiresAt.getTime() <= Date.now()) throw stale()
      const [created] = await tx
        .insert(attempts)
        .values({
          requestId: id,
          cluster: bill.cluster,
          payer,
          route: 'swap',
          payMint: q.review.source === 'jupiter' ? q.review.input : SOL_MINT,
          payMaxBase: BigInt(q.review.maximum),
          expectedCreditBase: bill.usdcBase,
          swap: { ...q.review, quoteId },
          message: q.message,
          messageHash: hash(Buffer.from(q.message, 'base64')),
          blockhash: q.blockhash,
          lastValidBlockHeight: q.lastValidBlockHeight,
        })
        .returning()
      if (!created) throw conflict()
      a = created
    }
    if (
      !a.swap ||
      a.payMint !== mint ||
      a.cluster !== cluster ||
      (a.swap.source === 'jupiter') !== (cluster === 'mainnet') ||
      a.swap.recipient !== bill.recipient ||
      a.swap.reference !== bill.reference ||
      a.swap.usdcBase !== String(bill.usdcBase) ||
      a.swap.payer !== payer ||
      a.swap.target !== (await s.chain.associatedTokenAccount(bill.recipient, CLUSTERS[cluster].usdcMint, TOKEN_PROGRAM))
    )
      throw stale()
    const valid = await s.chain
      .rpc(cluster)
      .isBlockhashValid(a.blockhash as Blockhash, { commitment: 'confirmed' })
      .send()
    if (!valid.value) throw stale()
    const transaction = await partial(s, bill, a)
    if (a.swap.source === 'jupiter') await simulateJupiter(s, transaction, a.swap, true)
    else await simulateRoute(s, transaction, a.swap, true)
    if (bill.expiresAt.getTime() <= Date.now() || (!active && Date.parse(a.swap.expiresAt) <= Date.now())) throw stale()
    if (active) await checkSigningWindow(s, a)
    if (!active) {
      await changeBill(s, tx, bill, 'paying')
      await queue(s, tx, a.id)
    }
    return {
      id: a.id,
      quoteId,
      requestId: id,
      payer,
      cluster: bill.cluster,
      transaction: getBase64EncodedWireTransaction(transaction) as string,
    }
  })
}
