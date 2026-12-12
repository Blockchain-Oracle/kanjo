import { guardDeposit } from '../funding/sell'
import { createHash } from 'node:crypto'
import { CLUSTERS, type ClusterId, UNRESOLVED_ATTEMPT_STATUSES } from '@kanjo/domain'
import {
  address,
  getBase64EncodedWireTransaction,
  getTransactionDecoder,
  partiallySignTransaction,
  assertIsFullySignedTransaction,
  getSignatureFromTransaction,
  getPublicKeyFromAddress,
  verifySignature,
  type Transaction,
} from '@solana/kit'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { fromDrizzle } from 'pg-boss'
import type { Services } from '../services'
import { attempts, requests, signatures, charges, counters } from '../db/schema'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { referenceSigner, publicBill } from '../routes/requests'
import { quoteDirect, reserve, sponsorTransaction } from './cover'

export const VERIFY_PAYMENT = 'verify-payment'
export type Bill = typeof requests.$inferSelect
export type Attempt = typeof attempts.$inferSelect
export type Tx = Parameters<Parameters<Services['db']['transaction']>[0]>[0]
export const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
export const live = (id: string) => and(eq(attempts.requestId, id), inArray(attempts.status, UNRESOLVED_ATTEMPT_STATUSES))
export async function lockBill(tx: Tx, id: string) {
  const [row] = await tx.select().from(requests).where(eq(requests.id, id)).for('update')
  if (!row) throw notFound('This request could not be found.')
  return row
}
export async function checkCounter(tx: Tx, bill: Bill) {
  if (bill.kind !== 'charge') return
  const [tag] = await tx
    .select({ paused: counters.paused })
    .from(charges)
    .innerJoin(counters, eq(counters.id, charges.counterId))
    .where(eq(charges.requestId, bill.id))
    .for('share', { of: counters })
  if (tag?.paused) throw new ApiError(409, 'paused', 'This counter is paused. Ask the seller before paying.')
}
export async function changeBill(
  s: Services,
  tx: Tx,
  bill: Bill,
  status: string,
  receiptId: string | null = null,
  submitted = status === 'checking',
) {
  const [row] = await tx
    .update(requests)
    .set({ status, version: bill.version + 1, updatedAt: new Date() })
    .where(eq(requests.id, bill.id))
    .returning()
  if (!row) throw notFound('This request could not be found.')
  await s.jobs.send(tx, { channel: 'request:' + row.id, version: row.version, data: publicBill(row, receiptId, submitted) })
}
const conflict = (message: string) => new ApiError(409, 'payment-conflict', message)
export async function queue(s: Services, tx: Tx, id: string) {
  await s.jobs.boss.send(VERIFY_PAYMENT, { id }, { db: fromDrizzle(tx, sql) })
}
// The server compiles every transfer. A covered one has a third signer, pinned at approval.
// Recreate an unsigned transaction from its stored message, never from client instructions.
type Intent = Pick<Bill, 'id' | 'cluster' | 'reference'>
type Message = Pick<Attempt, 'message' | 'messageHash' | 'payer'> & Partial<Pick<Attempt, 'sponsor'>>
export async function partial(s: Services, bill: Intent, attempt: Message) {
  const signer = await referenceSigner(s, bill.cluster, bill.id)
  const bytes = Buffer.from(attempt.message ?? '', 'base64')
  if (signer.address !== bill.reference || hash(bytes) !== attempt.messageHash)
    throw conflict('This request cannot be signed. Ask for a new request.')
  const cover = attempt.sponsor
  const first = cover?.signature ? Buffer.from(cover.signature, 'base64') : Buffer.alloc(64)
  const wire = Buffer.concat([Buffer.of(cover ? 3 : 2), first, Buffer.alloc(cover ? 128 : 64), bytes])
  const raw = getTransactionDecoder().decode(wire)
  const keys = Object.keys(raw.signatures)
  if (keys[0] !== (cover?.address ?? attempt.payer) || !keys.includes(attempt.payer) || !keys.includes(bill.reference))
    throw conflict('The signing wallets have changed.')
  return partiallySignTransaction([signer.keyPair], raw)
}
// Leave time for the wallet handoff. An old signed message can still land
// until expiry, so only the verification worker can release the attempt.
export async function checkSigningWindow(s: Services, attempt: Attempt) {
  const height = await s.chain.rpc(attempt.cluster).getBlockHeight({ commitment: 'confirmed' }).send()
  if (!attempt.lastValidBlockHeight || attempt.lastValidBlockHeight - height < 32n)
    throw new ApiError(409, 'closing-window', 'This approval is closing. Checking for a transfer before you can try again.')
}
export type Approval = { sponsor?: string | null; feeLamports: string; rentLamports: string; usdcBase: string }
export async function prepare(s: Services, id: string, payer: string, cluster: ClusterId, approval: Approval | 'solana-pay') {
  return s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, id)
    if (bill.kind === 'send') {
      if (approval === 'solana-pay' || payer !== bill.ownerWallet)
        throw conflict('Only the selected sending wallet can approve this transfer.')
      await guardDeposit(s, tx, bill)
      const destination = await s.chain.sendCheck(cluster, bill.recipient)
      if (bill.cluster !== cluster || destination.stale || !destination.value.destinationIsWallet)
        throw conflict('Check the recipient wallet and network again.')
    }
    await checkCounter(tx, bill)
    if (bill.cluster !== cluster || !['open', 'paying'].includes(bill.status) || bill.expiresAt.getTime() <= Date.now())
      throw conflict('Check the network and request status before paying.')
    if (approval !== 'solana-pay' && approval.usdcBase !== String(bill.usdcBase)) throw conflict('Review the requested amount again.')
    const [existing] = await tx.select().from(attempts).where(live(id))
    const rpc = s.chain.rpc(cluster)
    if (existing && (existing.route !== 'usdc' || existing.payer !== payer || existing.status !== 'open'))
      throw conflict('A payment is already in progress. Wait for the result.')
    if (
      existing &&
      !(await rpc.isBlockhashValid(existing.blockhash as import('@solana/kit').Blockhash, { commitment: 'confirmed' }).send()).value
    )
      throw conflict('The previous approval window has closed. Checking for a payment before retrying.')
    const { costs, block, transaction, source, cover, maximumLamports } = await quoteDirect(s, bill, payer, cluster, existing, tx)
    if (approval !== 'solana-pay' && (approval.sponsor ?? null) !== cover.sponsor)
      throw conflict('Fee cover changed. Review the new costs before signing.')
    if (approval !== 'solana-pay' && (costs.feeLamports !== approval.feeLamports || costs.rentLamports !== approval.rentLamports))
      throw conflict('The fee or account setup cost changed. Review the new total first.')
    const [sol, account] = await Promise.all([
      rpc.getBalance(address(payer), { commitment: 'confirmed' }).send(),
      rpc.getAccountInfo(address(source), { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    ])
    if (!cover.sponsor && sol.value < BigInt(costs.totalLamports))
      throw conflict('You need more SOL for the network fee and account setup.')
    const info = (
      account.value?.data as { parsed?: { info?: { owner?: string; mint?: string; tokenAmount?: { amount: string } } } } | undefined
    )?.parsed?.info
    if (info?.owner !== payer || info.mint !== CLUSTERS[cluster].usdcMint || BigInt(info.tokenAmount?.amount ?? '0') < bill.usdcBase)
      throw conflict('This wallet needs more USDC. Add funds or choose another wallet.')
    const message = Buffer.from(transaction.messageBytes)
    const attempt =
      existing ??
      (
        await tx
          .insert(attempts)
          .values({
            requestId: id,
            cluster,
            payer,
            route: 'usdc',
            payMint: CLUSTERS[cluster].usdcMint,
            payMaxBase: bill.usdcBase,
            expectedCreditBase: bill.usdcBase,
            message: message.toString('base64'),
            messageHash: hash(message),
            blockhash: block.blockhash,
            lastValidBlockHeight: block.lastValidBlockHeight,
          })
          .returning()
      )[0]
    if (!attempt) throw conflict('Could not start this payment.')
    if (!existing && cover.sponsor && (cover.status === 'low-sol' || cover.status === 'seeker')) {
      await reserve(s, tx, attempt, cover.status, maximumLamports)
      const sponsor = {
        address: cover.sponsor,
        reason: cover.status,
        signature: '',
        feeLamports: costs.feeLamports,
        rentLamports: costs.rentLamports,
      } as const
      const referenced = await partial(s, bill, { ...attempt, sponsor })
      const signature = await sponsorTransaction(s, cluster, cover.sponsor, referenced)
      attempt.sponsor = { ...sponsor, signature }
      await tx.update(attempts).set({ sponsor: attempt.sponsor }).where(eq(attempts.id, attempt.id))
    }
    const signed = await partial(s, bill, attempt)
    const wire = getBase64EncodedWireTransaction(signed)
    const simulation = await rpc.simulateTransaction(wire, { encoding: 'base64', sigVerify: false, commitment: 'confirmed' }).send()
    if (simulation.value.err !== null) throw conflict('Solana could not simulate this payment. Check your balances and try again.')
    if (bill.expiresAt.getTime() <= Date.now()) throw conflict('This request expired. Ask for a new one.')
    if (existing) await checkSigningWindow(s, attempt)
    if (!existing) {
      await changeBill(s, tx, bill, 'paying')
      await queue(s, tx, attempt.id)
    }
    return {
      id: attempt.id,
      requestId: id,
      payer,
      recipient: bill.recipient,
      cluster,
      sponsor: cover.sponsor,
      transaction: wire as string,
      usdcBase: bill.usdcBase.toString(),
      costs,
    }
  })
}

export async function checkedTransaction(s: Services, bill: Intent, a: Message, encoded: string) {
  const original = await partial(s, bill, a)
  try {
    const bytes = Buffer.from(encoded, 'base64')
    if (bytes.length > 1232 || bytes.toString('base64') !== encoded) throw new Error()
    const returned: Transaction = getTransactionDecoder().decode(bytes)
    if (!Buffer.from(returned.messageBytes).equals(Buffer.from(original.messageBytes))) throw new Error()
    const payer = address(a.payer)
    const sig = returned.signatures[payer]
    if (!sig || !(await verifySignature(await getPublicKeyFromAddress(payer), sig, original.messageBytes))) throw new Error()
    // Some adapters return only their own signature. Preserve the pinned reference signature.
    const full = { ...original, signatures: { ...original.signatures, [payer]: sig } }
    assertIsFullySignedTransaction(full)
    return { signature: getSignatureFromTransaction(full) as string, wire: getBase64EncodedWireTransaction(full) as string }
  } catch {
    throw badRequest('The wallet did not sign the reviewed transaction. No payment was submitted.')
  }
}
export async function submit(s: Services, id: string, cluster: ClusterId, requestId: string, wallets: readonly string[], encoded: string) {
  return s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, requestId)
    const [a] = await tx
      .select()
      .from(attempts)
      .where(and(eq(attempts.id, id), eq(attempts.requestId, requestId), eq(attempts.cluster, cluster)))
      .for('update')
    if (!a || !wallets.includes(a.payer)) throw notFound('This payment is unavailable for the current wallet.')
    const { signature, wire } = await checkedTransaction(s, bill, a, encoded)
    if (a.signedTransaction === wire) return { id, signature, status: a.status }
    await guardDeposit(s, tx, bill)
    if (a.status !== 'open' || bill.status !== 'paying') throw conflict('Check the payment status before trying again.')
    const height = await s.chain.rpc(cluster).getBlockHeight({ commitment: 'confirmed' }).send()
    if (!a.lastValidBlockHeight || height > a.lastValidBlockHeight)
      throw conflict('The signing window has closed. Checking the network before retrying.')
    await tx.update(attempts).set({ signedTransaction: wire, status: 'signed', updatedAt: new Date() }).where(eq(attempts.id, id))
    await tx.insert(signatures).values({ attemptId: id, requestId, cluster, signature, foundBy: 'attempt' })
    await changeBill(s, tx, bill, 'paying', null, true)
    await queue(s, tx, id)
    return { id, signature, status: 'signed' }
  })
}
