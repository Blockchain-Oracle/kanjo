import { getTransactionDecoder, signature, type Base64EncodedWireTransaction } from '@solana/kit'
import { and, eq, asc, inArray } from 'drizzle-orm'
import { readCredit, type ParsedTransaction } from '@kanjo/solana'
import type { Services } from '../services'
import { changeBill, lockBill } from '../chain/payment'
import { finalizedReferences } from '../chain/reference'
import { refunds, duplicates, requests, receipts } from '../db/schema'

type Refund = typeof refunds.$inferSelect
async function resolve(s: Services, r: Refund, receipt: Refund['receipt']) {
  await s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, r.requestId)
    const [current] = await tx.select().from(refunds).where(eq(refunds.id, r.id)).for('update')
    if (!current || !r.duplicateId || current.status !== r.status || bill.cluster !== r.cluster || current.messageHash !== r.messageHash)
      return
    const now = new Date()
    await tx
      .update(refunds)
      .set({ status: receipt ? 'confirmed' : 'failed', receipt, refundSignature: receipt?.signature ?? r.refundSignature, updatedAt: now })
      .where(eq(refunds.id, r.id))
    if (!receipt) return
    const [credit] = await tx
      .update(duplicates)
      .set({ status: 'refunded', updatedAt: now })
      .where(
        and(
          eq(duplicates.requestId, bill.id),
          eq(duplicates.id, r.duplicateId),
          eq(duplicates.status, 'held'),
          eq(duplicates.creditedBase, r.amountBase),
        ),
      )
      .returning()
    if (!credit) throw new Error('Refund credit changed')
    const [other] = await tx
      .select({ id: duplicates.id })
      .from(duplicates)
      .where(and(eq(duplicates.requestId, bill.id), eq(duplicates.status, 'held')))
    const [original] = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.requestId, bill.id))
    if (!['checking', 'paying'].includes(bill.status))
      await changeBill(s, tx, bill, !other && bill.status === 'underpaid' ? 'cancelled' : bill.status, original?.id)
  })
}
async function check(s: Services, r: Refund, payer: string) {
  if (!r.reference || !r.message || !r.lastValidBlockHeight) return
  const rpc = s.chain.rpc(r.cluster)
  const tip = await rpc.getLatestBlockhash({ commitment: 'finalized' }).send()
  const height = await rpc.getBlockHeight({ commitment: 'finalized', minContextSlot: tip.context.slot }).send()
  const past = height > r.lastValidBlockHeight
  let sig = r.refundSignature ? signature(r.refundSignature) : null
  if (!sig && !past) return
  let tx = sig
    ? await rpc.getTransaction(sig, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 }).send()
    : null
  if (!tx && past) {
    let matched = false
    for await (const row of finalizedReferences(rpc, r.reference, tip.context.slot)) {
      const raw = await rpc
        .getTransaction(row.signature, { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 0 })
        .send()
      if (!raw) return
      const decoded = getTransactionDecoder().decode(Buffer.from(raw.transaction[0], 'base64'))
      if (Buffer.from(decoded.messageBytes).toString('base64') !== r.message) continue
      if (sig && sig !== row.signature) throw new Error('Refund signature mismatch')
      matched = true
      sig = row.signature
      tx = await rpc.getTransaction(sig, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 }).send()
      break
    }
    if (!matched) {
      if (sig) {
        const answer = await rpc.getSignatureStatuses([sig], { searchTransactionHistory: true }).send()
        if (answer.context.slot < tip.context.slot || answer.value[0]) return
      }
      await resolve(s, r, null)
      return
    }
  }
  if (!tx) {
    if (!past && r.status === 'sent' && r.signedTransaction && sig) {
      const sent = await rpc
        .sendTransaction(r.signedTransaction as Base64EncodedWireTransaction, {
          encoding: 'base64',
          preflightCommitment: 'confirmed',
          maxRetries: 0n,
        })
        .send()
      if (sent !== sig) throw new Error('Unexpected refund signature')
    }
    return
  }
  if (!tx.meta || !sig) return
  const parsed = JSON.parse(JSON.stringify(tx, (_, v: unknown) => (typeof v === 'bigint' ? Number(v) : v))) as ParsedTransaction
  const credit = readCredit(parsed, { cluster: r.cluster, recipient: r.recipient, reference: r.reference })
  if (credit.signature !== sig || credit.feePayer !== payer || !credit.signers.includes(r.reference))
    throw new Error('Unexpected refund signers')
  if (!credit.succeeded) {
    await resolve(s, r, null)
    return
  }
  if (!tx.meta.preTokenBalances || !tx.meta.postTokenBalances || credit.from !== payer || credit.credited !== r.amountBase) return
  await resolve(s, r, {
    signature: sig,
    originalSignature: r.originalSignature,
    payer,
    recipient: r.recipient,
    cluster: r.cluster,
    slot: String(tx.slot),
    creditedBase: String(credit.credited),
    feeLamports: String(credit.feeLamports),
    blockTime: credit.blockTime ? new Date(credit.blockTime * 1000).toISOString() : null,
    finalizedAt: new Date().toISOString(),
  })
}
export function refundSweep(s: Services) {
  let busy = false
  return async () => {
    if (busy) return
    busy = true
    try {
      const rows = await s.db
        .select({ r: refunds, payer: requests.recipient })
        .from(refunds)
        .innerJoin(requests, and(eq(refunds.requestId, requests.id), eq(refunds.cluster, requests.cluster)))
        .where(inArray(refunds.status, ['pending', 'sent']))
        .orderBy(asc(refunds.updatedAt))
      for (const { r, payer } of rows) {
        // Unsigned quotes cannot be broadcast by this worker.
        if (r.status === 'pending' && Date.now() - r.createdAt.getTime() < 45000) continue
        try {
          await check(s, r, payer)
        } catch {
          console.warn('Refund verification deferred', r.id)
        }
      }
    } finally {
      busy = false
    }
  }
}
