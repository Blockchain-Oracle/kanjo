import { randomUUID } from 'node:crypto'
import { CLUSTERS, type ClusterId } from '@kanjo/domain'
import { address, getBase64EncodedWireTransaction } from '@solana/kit'
import { and, eq, inArray } from 'drizzle-orm'
import { attempts, duplicates, refunds, signatures } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import { referenceSigner } from '../routes/requests'
import type { Services } from '../services'
import { checkedTransaction, hash, live, lockBill, partial, type Approval, type Bill, type Tx } from './payment'
import { buildRequestMessage } from './request-message'
import type { TransferEvidence } from './review'

type Refund = typeof refunds.$inferSelect
export type RefundTarget = { address: string; cluster: ClusterId; creditId: string }
type ApprovalWithNote = Approval & { key: string; note: string; recipient: string }
const conflict = (message: string) => new ApiError(409, 'refund-conflict', message)
export const inFlight = (credit: string) => and(eq(refunds.duplicateId, credit), inArray(refunds.status, ['pending', 'sent', 'confirmed']))
export function matchOwner(bill: Bill, target: RefundTarget, wallets: readonly string[]) {
  if (bill.kind === 'send' || bill.cluster !== target.cluster || bill.ownerWallet !== target.address || !wallets.includes(target.address))
    throw notFound('This transfer is unavailable for the current wallet and network.')
}
export function refundIntent(r: Refund, bill: Bill) {
  if (!r.reference) throw conflict('The refund has no reference.')
  return {
    intent: { id: 'refund.' + r.id, cluster: r.cluster, reference: r.reference },
    message: { message: r.message, messageHash: r.messageHash, payer: bill.recipient },
  }
}
async function wire(s: Services, bill: Bill, r: Refund) {
  const { intent, message } = refundIntent(r, bill)
  return getBase64EncodedWireTransaction(await partial(s, intent, message)) as string
}

async function evidence(tx: Tx, bill: Bill, target: RefundTarget) {
  const [credit] = await tx
    .select({ item: duplicates, original: signatures })
    .from(duplicates)
    .innerJoin(
      signatures,
      and(eq(signatures.id, duplicates.signatureId), eq(signatures.requestId, bill.id), eq(signatures.cluster, bill.cluster)),
    )
    .where(and(eq(duplicates.id, target.creditId), eq(duplicates.cluster, bill.cluster), eq(duplicates.requestId, bill.id)))
  if (!credit || credit.original.commitment !== 'finalized') throw notFound('No verified transfer to refund.')
  const data = credit.original.evidence as TransferEvidence
  if (
    !data?.from ||
    data.amount !== String(credit.item.creditedBase) ||
    data.mint !== CLUSTERS[bill.cluster].usdcMint ||
    data.from === bill.recipient
  )
    throw conflict('Check the original transfer first.')
  return { ...credit, recipient: data.from }
}

// The recipient and maximum are derived exclusively from a finalized credit. A
// refund is a separate transaction. It never changes the existing payment receipt.
export async function quoteRefund(s: Services, id: string, target: RefundTarget, wallets: readonly string[], approval?: ApprovalWithNote) {
  return s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, id)
    matchOwner(bill, target, wallets)
    const { cluster, creditId } = target
    const { item, original, recipient } = await evidence(tx, bill, target)
    if (item.status !== 'held' || (await tx.select({ id: attempts.id }).from(attempts).where(live(id))).length)
      throw conflict('This transfer is no longer available for a refund.')
    const [active] = await tx.select().from(refunds).where(inFlight(creditId))
    if (active && active.status !== 'pending') throw conflict('The refund has already been submitted.')
    const refundId = active?.id ?? randomUUID()
    const signer = await referenceSigner(s, cluster, 'refund.' + refundId)
    const payer = bill.recipient
    const request = {
      cluster,
      status: 'open',
      expiresAt: new Date(Date.now() + 120000),
      recipient,
      reference: signer.address,
      usdcBase: item.creditedBase,
    }
    const { costs, transaction, source, block } = await buildRequestMessage(s, request, payer, cluster)
    const rpc = s.chain.rpc(cluster)
    const [sol, account] = await Promise.all([
      rpc.getBalance(address(payer), { commitment: 'confirmed' }).send(),
      rpc.getAccountInfo(address(source), { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    ])
    const info = (account.value?.data as { parsed?: { info?: { mint: string; owner: string; tokenAmount: { amount: string } } } })?.parsed
      ?.info
    const available = !account.value
      ? '0'
      : info?.owner === payer && info.mint === CLUSTERS[cluster].usdcMint
        ? info.tokenAmount.amount
        : null
    if (available === null) throw conflict('Couldn’t verify the refunding wallet’s USDC.')
    const short =
      BigInt(available) < item.creditedBase
        ? 'Not enough USDC to return this payment.'
        : sol.value < BigInt(costs.totalLamports)
          ? BigInt(costs.rentLamports) > 0n
            ? 'Not enough SOL for the fee and account setup.'
            : 'Not enough SOL for the network fee.'
          : null
    const common = {
      payer,
      recipient,
      cluster,
      original: original.signature,
      creditId,
      usdcBase: String(item.creditedBase),
      costs,
      available,
      lamports: String(sol.value),
      short,
      privateNote: active?.privateNote ?? '',
      pending: !!active,
    }
    if (!approval) return { ...common, prepared: null }
    if (short) throw conflict(short)
    if (
      approval.recipient !== recipient ||
      approval.usdcBase !== common.usdcBase ||
      approval.feeLamports !== costs.feeLamports ||
      approval.rentLamports !== costs.rentLamports
    )
      throw conflict('Refund details changed. Check the new amount and fee before signing.')
    const [previous] = await tx
      .select({ id: refunds.id })
      .from(refunds)
      .where(and(eq(refunds.requestId, id), eq(refunds.idempotencyKey, approval.key)))
    if (previous && previous.id !== refundId) throw conflict('This refund request has already closed.')
    if (
      active &&
      (active.privateNote !== approval.note ||
        active.recipient !== recipient ||
        String(active.feeLamports) !== costs.feeLamports ||
        String(active.rentLamports) !== costs.rentLamports)
    )
      throw conflict('An earlier refund is being checked. Wait for it to finish.')
    const bytes = Buffer.from(transaction.messageBytes)
    const r =
      active ??
      (
        await tx
          .insert(refunds)
          .values({
            id: refundId,
            cluster,
            requestId: id,
            duplicateId: creditId,
            originalSignature: original.signature,
            amountBase: item.creditedBase,
            recipient,
            privateNote: approval.note,
            idempotencyKey: approval.key,
            reference: signer.address,
            message: bytes.toString('base64'),
            messageHash: hash(bytes),
            lastValidBlockHeight: block.lastValidBlockHeight,
            feeLamports: BigInt(costs.feeLamports),
            rentLamports: BigInt(costs.rentLamports),
          })
          .returning()
      )[0]
    if (!r) throw conflict('Couldn’t prepare the refund.')
    const transactionBytes = await wire(s, bill, r)
    const simulated = await rpc
      .simulateTransaction(transactionBytes as import('@solana/kit').Base64EncodedWireTransaction, {
        encoding: 'base64',
        sigVerify: false,
        commitment: 'confirmed',
      })
      .send()
    if (simulated.value.err) throw conflict('The refund could not be simulated. Check your balances and refresh.')
    return { ...common, prepared: { id: refundId, transaction: transactionBytes, reference: signer.address } }
  })
}

export async function submitRefund(
  s: Services,
  id: string,
  target: RefundTarget,
  wallets: readonly string[],
  refundId: string,
  encoded: string,
) {
  return s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, id)
    matchOwner(bill, target, wallets)
    const [r] = await tx
      .select()
      .from(refunds)
      .where(
        and(
          eq(refunds.id, refundId),
          eq(refunds.requestId, id),
          eq(refunds.cluster, target.cluster),
          eq(refunds.duplicateId, target.creditId),
        ),
      )
      .for('update')
    if (!r) throw notFound('This refund is unavailable.')
    const { intent, message } = refundIntent(r, bill)
    const signed = await checkedTransaction(s, intent, message, encoded)
    if (r.signedTransaction === signed.wire && ['sent', 'confirmed'].includes(r.status)) return { id: r.id, signature: signed.signature }
    const original = await evidence(tx, bill, target)
    if (
      r.status !== 'pending' ||
      original.item.status !== 'held' ||
      original.original.signature !== r.originalSignature ||
      original.recipient !== r.recipient ||
      r.amountBase !== original.item.creditedBase
    )
      throw conflict('Review the original transfer again.')
    const height = await s.chain.rpc(r.cluster).getBlockHeight({ commitment: 'confirmed' }).send()
    if (!r.lastValidBlockHeight || height > r.lastValidBlockHeight)
      throw conflict('The refund approval window closed. Check its status before retrying.')
    await tx
      .update(refunds)
      .set({ status: 'sent', signedTransaction: signed.wire, refundSignature: signed.signature, updatedAt: new Date() })
      .where(eq(refunds.id, r.id))
    return { id: r.id, signature: signed.signature }
  })
}
