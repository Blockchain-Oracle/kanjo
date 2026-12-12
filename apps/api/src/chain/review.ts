import { CLUSTERS, fromBase58, type ClusterId } from '@kanjo/domain'
import { readCredit, type ParsedTransaction } from '@kanjo/solana'
import { signature, type Signature } from '@solana/kit'
import { and, eq, inArray, sql, asc } from 'drizzle-orm'
import { duplicates, requests, signatures, receipts } from '../db/schema'
import type { Services } from '../services'
import { changeBill, lockBill, type Bill, type Tx } from './payment'
import { finalizedReferences } from './reference'
import { TOKEN_PROGRAM } from './service'

export type TransferEvidence = {
  amount: string
  mint: string
  account: string
  from: string
  fee: string
  feePayer: string
}

// A reference alone never assigns money. Only a single direct TransferChecked with the
// expected USDC mint, recipient account, debited signer and the request reference in
// that instruction can enter manual review. Kanjo co-signed attempts have their own worker.
async function directCredit(s: Services, bill: Bill, sig: Signature, slot: bigint) {
  const rpc = s.chain.rpc(bill.cluster)
  const tx = await rpc.getTransaction(sig, { encoding: 'json', commitment: 'finalized', maxSupportedTransactionVersion: 0 }).send()
  if (!tx?.meta || tx.slot !== slot || tx.transaction.signatures[0] !== sig) throw new Error('Missing finalized credit details')
  if (tx.meta.err !== null) return null
  const m = tx.transaction.message
  const staticKeys = m.accountKeys
  const keys = [...staticKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])]
  const signers = Number(m.header.numRequiredSignatures)
  if (staticKeys.slice(0, signers).includes(bill.reference as (typeof staticKeys)[number])) return null
  const refs = m.instructions.filter((ix) => ix.accounts.some((i) => keys[i] === bill.reference))
  const ix = refs[0]
  if (refs.length !== 1 || !ix || keys[ix.programIdIndex] !== TOKEN_PROGRAM || ix.accounts.length !== 5) return null
  const [source, mint, dest, payer, reference] = ix.accounts.map((i) => keys[i])
  if (!source || !dest || !payer || reference !== bill.reference || mint !== CLUSTERS[bill.cluster].usdcMint || bill.recipient === payer)
    return null
  if (!staticKeys.slice(0, signers).includes(payer)) return null
  const data = Buffer.from(fromBase58(ix.data))
  if (data.length !== 10 || data[0] !== 12 || data[9] !== 6) return null
  const amount = data.readBigUInt64LE(1)
  if (!amount || !tx.meta.preTokenBalances || !tx.meta.postTokenBalances) return null
  const sourceBefore = tx.meta.preTokenBalances.find((b) => keys[b.accountIndex] === source && b.mint === mint && b.owner === payer)
  const sourceAfter = tx.meta.postTokenBalances.find((b) => keys[b.accountIndex] === source && b.mint === mint && b.owner === payer)
  if (!sourceBefore || !sourceAfter || BigInt(sourceBefore.uiTokenAmount.amount) - BigInt(sourceAfter.uiTokenAmount.amount) !== amount)
    return null
  const recipient = await s.chain.associatedTokenAccount(bill.recipient, mint, TOKEN_PROGRAM)
  if (dest !== recipient) return null
  const norm: ParsedTransaction = JSON.parse(
    JSON.stringify(
      {
        slot: tx.slot,
        blockTime: tx.blockTime,
        meta: tx.meta,
        transaction: {
          signatures: tx.transaction.signatures,
          message: { accountKeys: keys.map((pubkey, i) => ({ pubkey, signer: i < signers, writable: false })) },
        },
      },
      (_, v: unknown) => (typeof v === 'bigint' ? Number(v) : v),
    ),
  )
  const credit = readCredit(norm, bill)
  if (!credit.succeeded || !credit.hasReference || credit.credited !== amount || credit.account !== recipient || credit.from !== payer)
    return null
  const evidence: TransferEvidence = {
    from: payer,
    account: recipient,
    mint,
    amount: String(amount),
    fee: String(tx.meta.fee),
    feePayer: credit.feePayer,
  }
  return { slot, signature: sig, blockTime: tx.blockTime === null ? null : new Date(Number(tx.blockTime) * 1000), evidence }
}
type Transfer = NonNullable<Awaited<ReturnType<typeof directCredit>>>
export async function credits(tx: Tx, id: string, cluster: ClusterId) {
  return tx
    .select({ item: duplicates, sig: signatures })
    .from(duplicates)
    .innerJoin(
      signatures,
      and(
        eq(duplicates.signatureId, signatures.id),
        eq(duplicates.requestId, signatures.requestId),
        eq(duplicates.cluster, signatures.cluster),
      ),
    )
    .where(and(eq(duplicates.requestId, id), eq(duplicates.cluster, cluster), eq(signatures.commitment, 'finalized')))
    .orderBy(asc(signatures.slot), asc(signatures.id))
}

async function record(s: Services, bill: Bill, found: Transfer[], cursor: string | null) {
  await s.db.transaction(async (tx) => {
    const current = await lockBill(tx, bill.id)
    if (current.cluster !== bill.cluster || current.reviewCursor !== bill.reviewCursor) return
    let added = false
    let status = current.status
    for (const transfer of found) {
      const [row] = await tx
        .insert(signatures)
        .values({ ...transfer, cluster: bill.cluster, requestId: bill.id, foundBy: 'reference', commitment: 'finalized' })
        .onConflictDoNothing()
        .returning()
      if (!row) continue
      const amount = BigInt(transfer.evidence.amount)
      const late = ['expired', 'cancelled'].includes(status) || (transfer.blockTime && transfer.blockTime > bill.expiresAt)
      const kind =
        status === 'paid' ? 'paid-twice' : late ? 'late' : amount < bill.usdcBase ? 'short' : amount > bill.usdcBase ? 'over' : 'unmatched'
      await tx.insert(duplicates).values({ requestId: bill.id, signatureId: row.id, cluster: bill.cluster, kind, creditedBase: amount })
      // While an attempt is unresolved, its state belongs exclusively to the normal verifier.
      if (status === 'open' && kind === 'short') status = 'underpaid'
      added = true
    }
    await tx.update(requests).set({ reviewCursor: cursor, reviewedAt: new Date() }).where(eq(requests.id, bill.id))
    if (added) {
      const [receipt] = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.requestId, bill.id))
      if (!['paying', 'checking'].includes(status)) await changeBill(s, tx, current, status, receipt?.id)
    }
  })
}

export async function scanCredits(s: Services, bill: Bill) {
  const rpc = s.chain.rpc(bill.cluster)
  const tip = await rpc.getSlot({ commitment: 'finalized' }).send()
  let cursor: string | null = null
  const found: Transfer[] = []
  for await (const row of finalizedReferences(rpc, bill.reference, tip, bill.reviewCursor ? signature(bill.reviewCursor) : undefined)) {
    cursor ??= row.signature
    if (row.err !== null) continue
    const [known] = await s.db
      .select({ id: signatures.id })
      .from(signatures)
      .where(and(eq(signatures.cluster, bill.cluster), eq(signatures.signature, row.signature)))
    if (known) continue
    const proof = await directCredit(s, bill, row.signature, row.slot)
    if (proof) found.push(proof)
  }
  await record(s, bill, found.reverse(), cursor ?? bill.reviewCursor)
}

// Scan newly exposed references promptly, then rotate old ones at a lower rate.
// A signed-in recipient can force a refresh for an individual request at any age.
export function creditSweep(s: Services) {
  let busy = false
  return async () => {
    if (busy) return
    busy = true
    try {
      const candidates = await s.db
        .select()
        .from(requests)
        .where(
          and(
            inArray(requests.status, ['open', 'paid', 'expired', 'cancelled', 'underpaid']),
            sql`(${requests.reviewedAt} is null or ${requests.reviewedAt} < now() - case
 when ${requests.createdAt} > now()-interval '30 minutes' then interval '2 minutes'
 when ${requests.createdAt} > now()-interval '1 day' then interval '30 minutes' else interval '1 day' end)`,
          ),
        )
        .orderBy(sql`${requests.reviewedAt} asc nulls first`)
        .limit(4)
      for (const bill of candidates) {
        try {
          await scanCredits(s, bill)
        } catch {
          // On failure leave the cursor untouched. The next pass will still include all missed transfers.
          console.warn('Payment review unavailable', bill.id)
        }
      }
    } finally {
      busy = false
    }
  }
}
