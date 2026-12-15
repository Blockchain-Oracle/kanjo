import { reconcileCover } from '../chain/cover'
import { randomBytes } from 'node:crypto'
import { UNRESOLVED_ATTEMPT_STATUSES, CLUSTERS, type ClusterId } from '@kanjo/domain'
import { SOL_MINT } from '../chain/service'
import { rawToShown, readCredit, type ParsedTransaction, type Credit } from '@kanjo/solana'
import { finalizedReferences } from '../chain/reference'
import { getTransactionDecoder, signature, type Base64EncodedWireTransaction } from '@solana/kit'
import { and, eq, inArray, asc } from 'drizzle-orm'
import { VERIFY_PAYMENT, changeBill, lockBill, type Attempt, type Bill, type Tx } from '../chain/payment'
import { attempts, requests, signatures, fulfillments, receipts } from '../db/schema'
import type { Services } from '../services'

export interface TransferPart {
  signature: string
  creditedBase: string
  feeLamports: string
  slot: string
  blockTime: string | null
}
export type SwapSpend = {
  mint: string
  symbol: string
  image: string | null
  raw: string
  shown: string
  change: string
  mode: 'ExactOut' | 'ExactIn'
  issuer: string | null
}
export interface Receipt {
  jupiter?: SwapSpend
  paidSol?: string
  rentLamports?: string
  covered?: boolean
  acceptedByRecipient?: boolean
  parts?: TransferPart[]
  requestId: string
  cluster: ClusterId
  payer: string
  recipient: string
  signature: string
  slot: string
  feePayer: string
  feeLamports: string
  fiatMinor: string
  fiatCurrency: string
  rate: string
  rateSource: string
  rateSourceAt: string
  rounding: string
  requestedBase: string
  creditedBase: string
  blockTime: string | null
  finalizedAt: string
  mint: string
  kind: string
}

const unresolved = (a: Attempt) => UNRESOLVED_ATTEMPT_STATUSES.some((status) => status === a.status)
// Always lock the parent first, just as cancel, approval and submission do.
async function advance(
  s: Services,
  a: Attempt,
  status: 'expired' | 'confirmed' | 'submitted' | 'finalized' | 'failed',
  credit?: Credit,
  networkDebit?: bigint,
  setupDebit?: bigint,
  jupiter?: SwapSpend,
) {
  await s.db.transaction(async (tx) => {
    const bill = await lockBill(tx, a.requestId)
    const [current] = await tx.select().from(attempts).where(eq(attempts.id, a.id)).for('update')
    if (!current || !unresolved(current) || current.cluster !== bill.cluster || current.status !== a.status) return
    const now = new Date()
    const resolved = status === 'expired' || status === 'failed' || status === 'finalized'
    await tx
      .update(attempts)
      .set({ status, updatedAt: now, resolvedAt: resolved ? now : null, failure: status === 'failed' ? 'chain-failed' : null })
      .where(eq(attempts.id, a.id))
    if (status === 'submitted') return
    for (const wallet of [a.payer, bill.recipient]) s.chain.recheck(bill.cluster, wallet)
    if (status === 'confirmed') {
      await tx.update(signatures).set({ commitment: 'confirmed', updatedAt: now }).where(eq(signatures.attemptId, a.id))
      if (bill.status === 'paying') await changeBill(s, tx, bill, 'checking')
      return
    }
    if (a.sponsor) {
      if (status !== 'expired' && networkDebit === undefined) throw new Error('Missing finalized cover debit')
      await reconcileCover(tx, a, networkDebit)
    }
    if (status === 'expired') {
      if (['paying', 'checking'].includes(bill.status)) await changeBill(s, tx, bill, 'open')
      return
    }
    if (!credit) throw new Error('Missing finalized transaction')
    const blockTime = credit.blockTime == null ? null : new Date(credit.blockTime * 1000)
    const evidence = {
      amount: String(credit.credited),
      mint: CLUSTERS[bill.cluster].usdcMint,
      account: credit.account,
      from: credit.from,
      fee: String(credit.feeLamports),
      feePayer: credit.feePayer,
    }
    const [record] = await tx
      .insert(signatures)
      .values({
        attemptId: a.id,
        requestId: a.requestId,
        cluster: a.cluster,
        signature: credit.signature,
        foundBy: 'reference',
        commitment: 'finalized',
        slot: BigInt(credit.slot),
        blockTime,
        evidence,
      })
      .onConflictDoUpdate({
        target: [signatures.cluster, signatures.signature],
        set: { commitment: 'finalized', slot: BigInt(credit.slot), blockTime, evidence, updatedAt: now },
        setWhere: and(eq(signatures.requestId, a.requestId), eq(signatures.attemptId, a.id)),
      })
      .returning()
    if (!record) throw new Error('Signature belongs to another payment')
    if (status === 'failed') {
      if (['paying', 'checking'].includes(bill.status)) await changeBill(s, tx, bill, 'open')
      return
    }
    if (
      !['paying', 'checking'].includes(bill.status) ||
      credit.credited !== bill.usdcBase ||
      (!a.swap && credit.from !== a.payer) ||
      !credit.succeeded
    )
      throw new Error('Credit does not match the direct transfer')
    if (networkDebit === undefined || networkDebit < credit.feeLamports) throw new Error('Network costs unavailable')
    const rent = setupDebit ?? networkDebit - credit.feeLamports
    const paidSol = networkDebit - credit.feeLamports - rent
    const paidAmount = jupiter ? BigInt(jupiter.raw) : paidSol
    if (a.swap && (!a.payMaxBase || paidAmount <= 0n || paidAmount > a.payMaxBase || rent < 0n || !credit.signers.includes(a.payer)))
      throw new Error('Swap debit did not match the reviewed limit')
    await issueReceipt(s, tx, bill, record.id, a.payer, credit, blockTime, now, undefined, {
      ...(jupiter ? { jupiter } : {}),
      ...(a.swap && a.payMint === SOL_MINT ? { paidSol: String(paidSol) } : {}),
      rentLamports: String(rent),
      covered: !!a.sponsor,
    })
  })
}

// Both the automatic verifier and an explicit owner decision hold the request
// lock. One fulfillment and one immutable receipt describe the actual credit.
export async function issueReceipt(
  s: Services,
  tx: Tx,
  bill: Bill,
  signatureId: string,
  payer: string,
  credit: Pick<Credit, 'signature' | 'slot' | 'credited' | 'feePayer' | 'feeLamports'>,
  blockTime: Date | null,
  now: Date,
  parts?: TransferPart[],
  costs?: Pick<Receipt, 'rentLamports' | 'covered' | 'paidSol' | 'jupiter'>,
) {
  const [fulfilled] = await tx
    .insert(fulfillments)
    .values({ cluster: bill.cluster, requestId: bill.id, signatureId: signatureId, creditedBase: credit.credited, finalizedAt: now })
    .returning()
  if (!fulfilled) throw new Error('Could not record fulfillment')
  const id = randomBytes(18).toString('base64url')
  const body: Receipt = {
    requestId: bill.id,
    kind: bill.kind,
    cluster: bill.cluster,
    signature: credit.signature,
    payer: payer,
    recipient: bill.recipient,
    slot: String(credit.slot),
    feePayer: credit.feePayer,
    feeLamports: String(credit.feeLamports),
    fiatMinor: String(bill.fiatMinor),
    fiatCurrency: bill.fiatCurrency,
    rate: bill.rate,
    rateSource: bill.rateSource,
    rateSourceAt: bill.rateSourceAt.toISOString(),
    rounding: bill.rounding,
    requestedBase: String(bill.usdcBase),
    creditedBase: String(credit.credited),
    blockTime: blockTime?.toISOString() ?? null,
    finalizedAt: now.toISOString(),
    mint: CLUSTERS[bill.cluster].usdcMint,
    ...costs,
    ...(parts ? { acceptedByRecipient: true, parts } : {}),
  }
  await tx.insert(receipts).values({ id, requestId: bill.id, cluster: bill.cluster, fulfillmentId: fulfilled.id, body })
  await changeBill(s, tx, bill, 'paid', id)
  return id
}

// For an external broadcast, a reference by itself is not evidence. Match the entire
// signed message before considering it a payment for this attempt.
async function byReference(s: Services, bill: Bill, a: Attempt, minContextSlot: bigint) {
  const rpc = s.chain.rpc(a.cluster)
  for await (const row of finalizedReferences(rpc, bill.reference, minContextSlot as import('@solana/kit').Slot)) {
    const found = await rpc
      .getTransaction(row.signature, { encoding: 'base64', commitment: 'finalized', maxSupportedTransactionVersion: 0 })
      .send()
    if (!found) throw new Error('Finalized transaction not available yet')
    if (found.slot !== row.slot) throw new Error('Finalized reference slot changed')
    const tx = getTransactionDecoder().decode(Buffer.from(found.transaction[0], 'base64'))
    if (Buffer.from(tx.messageBytes).toString('base64') === a.message) return row.signature
  }
  return null
}
async function verify(s: Services, id: string) {
  const [item] = await s.db
    .select({ a: attempts, bill: requests })
    .from(attempts)
    .innerJoin(requests, eq(requests.id, attempts.requestId))
    .where(eq(attempts.id, id))
  if (!item || !unresolved(item.a)) return
  const { a, bill } = item
  if (
    (a.route !== 'usdc' &&
      !(
        a.route === 'swap' &&
        a.swap &&
        ((a.swap.source === 'raydium' && a.cluster === 'devnet') || (a.swap.source === 'jupiter' && a.cluster === 'mainnet'))
      )) ||
    a.cluster !== bill.cluster ||
    !a.lastValidBlockHeight
  )
    return
  const rpc = s.chain.rpc(a.cluster)
  const [known] = await s.db.select().from(signatures).where(eq(signatures.attemptId, id))
  // Anchor negative checks to a finalized slot. Never expire on a timeout or a stale RPC.
  const tip = await rpc.getLatestBlockhash({ commitment: 'finalized' }).send()
  const past = (await rpc.getBlockHeight({ commitment: 'finalized', minContextSlot: tip.context.slot }).send()) > a.lastValidBlockHeight
  const sig = known ? signature(known.signature) : await byReference(s, bill, a, tip.context.slot)
  if (!sig) {
    if (past && a.status !== 'confirmed') await advance(s, a, 'expired')
    return
  }
  const status = await rpc.getSignatureStatuses([sig], { searchTransactionHistory: true }).send()
  const seen = status.value[0]
  // A finalized reference lookup is stronger than an empty status cache.
  // When the status vanished, also consult the transaction before expiring.
  if (!known || seen?.confirmationStatus === 'finalized' || (!seen && past)) {
    const parsed = await rpc
      .getTransaction(sig, { encoding: 'jsonParsed', commitment: 'finalized', maxSupportedTransactionVersion: 0 })
      .send()
    if (!parsed) {
      if (
        known &&
        !seen &&
        past &&
        a.status !== 'confirmed' &&
        status.context.slot >= tip.context.slot &&
        !(await byReference(s, bill, a, tip.context.slot))
      )
        await advance(s, a, 'expired')
      return
    }
    if (!parsed.meta) return
    // Kit decodes RPC integers to bigint. Token quantities remain exact strings.
    const normalized = JSON.parse(JSON.stringify(parsed, (_, v: unknown) => (typeof v === 'bigint' ? Number(v) : v))) as ParsedTransaction
    const credit = readCredit(normalized, bill)
    if (
      credit.signature !== sig ||
      credit.feePayer !== (a.sponsor?.address ?? a.payer) ||
      !credit.signers.includes(a.payer) ||
      !credit.signers.includes(bill.reference)
    )
      throw new Error('Unexpected transaction signers')
    if (credit.succeeded && (!parsed.meta.postTokenBalances || !parsed.meta.preTokenBalances)) return
    const debit = BigInt(parsed.meta.preBalances[0]!) - BigInt(parsed.meta.postBalances[0]!)
    let setup: bigint | undefined
    let jupiter: SwapSpend | undefined
    if (a.swap && credit.succeeded) {
      const index = parsed.transaction.message.accountKeys.findIndex((key) => String(key.pubkey) === a.swap!.target)
      if (index < 0 || credit.account !== a.swap.target) throw new Error('Missing swap destination')
      const swap = a.swap
      const intermediary = swap.source === 'raydium' ? swap.via.account : swap.changeAccount
      const via = parsed.transaction.message.accountKeys.findIndex((key) => String(key.pubkey) === intermediary)
      if (via < 0 || via === index) throw new Error('Missing intermediate swap account')
      const rentAt = (i: number) => BigInt(parsed.meta!.postBalances[i]!) - BigInt(parsed.meta!.preBalances[i]!)
      if (
        rentAt(via) < 0n ||
        rentAt(index) < 0n ||
        rentAt(via) > BigInt(a.swap.routeRentLamports) ||
        rentAt(via) + rentAt(index) > BigInt(a.swap.rentLamports) ||
        credit.feeLamports !== BigInt(a.swap.feeLamports)
      )
        throw new Error('Swap costs exceeded the review')
      setup = rentAt(index) + rentAt(via)
      if (swap.source === 'jupiter') {
        const net = (idx: number, mint: string, optionalBefore = false) => {
          const lookup = (
            rows: NonNullable<NonNullable<ParsedTransaction['meta']>['postTokenBalances']> | undefined | null,
            optional: boolean,
          ) => {
            const found = rows?.find((t) => t.accountIndex === idx)
            if (optional && !found) return 0n
            if (!found || found.owner !== a.payer || found.mint !== mint) throw new Error('Unexpected swap token balance')
            return BigInt(found.uiTokenAmount.amount)
          }
          return lookup(normalized.meta?.postTokenBalances, false) - lookup(normalized.meta?.preTokenBalances, optionalBefore)
        }
        const change = net(via, CLUSTERS.mainnet.usdcMint, true)
        const inputIdx = parsed.transaction.message.accountKeys.findIndex((k) => String(k.pubkey) === swap.sourceAccount)
        const sol = debit - credit.feeLamports - setup
        const amount = swap.input === SOL_MINT ? sol : -net(inputIdx, swap.input)
        if (
          inputIdx < 0 ||
          a.payMint !== swap.input ||
          change < BigInt(swap.minimumChange) ||
          (swap.input !== SOL_MINT && sol !== 0n) ||
          (swap.mode === 'ExactIn' && amount !== BigInt(swap.maximum)) ||
          (swap.mode === 'ExactOut' && change !== 0n)
        )
          throw new Error('Finalized swap change or input disagrees with the review')
        jupiter = {
          mint: swap.input,
          symbol: swap.symbol,
          image: swap.image,
          raw: String(amount),
          shown: rawToShown(amount, swap.decimals, swap.multiplier),
          change: String(change),
          mode: swap.mode,
          issuer: swap.issuer,
        }
      }
    }
    await advance(s, a, credit.succeeded ? 'finalized' : 'failed', credit, debit, setup, jupiter)
    return
  }
  if (seen?.confirmationStatus === 'confirmed') {
    if (a.status !== 'confirmed') await advance(s, a, 'confirmed')
    return
  }
  if (!seen && !past && a.signedTransaction && a.status !== 'confirmed') {
    // Store first. Retry the same bytes only, even across process restarts.
    const sent = await rpc
      .sendTransaction(a.signedTransaction as Base64EncodedWireTransaction, {
        encoding: 'base64',
        maxRetries: 0n,
        preflightCommitment: 'confirmed',
      })
      .send()
    if (sent === sig && a.status === 'signed') await advance(s, a, 'submitted')
  }
}
export async function startPayments(s: Services) {
  const boss = s.jobs.boss
  await boss.createQueue(VERIFY_PAYMENT, { retryLimit: 2, retryDelay: 3, expireInSeconds: 60, deleteAfterSeconds: 3600 })
  const running = new Set<string>()
  async function check(id: string) {
    if (running.has(id)) return
    running.add(id)
    try {
      await verify(s, id)
    } catch {
      console.warn('Payment verification deferred', id)
    } finally {
      running.delete(id)
    }
  }
  await boss.work<{ id: string }>(VERIFY_PAYMENT, { pollingIntervalSeconds: 0.5 }, async (jobs) => {
    for (const job of jobs) await check(job.data.id)
  })
  let busy = false
  const sweep = async () => {
    if (busy) return
    busy = true
    try {
      const active = await s.db
        .select({ id: attempts.id })
        .from(attempts)
        .where(and(inArray(attempts.route, ['usdc', 'swap']), inArray(attempts.status, UNRESOLVED_ATTEMPT_STATUSES)))
        .orderBy(asc(attempts.updatedAt))
      for (const item of active) await check(item.id)
    } finally {
      busy = false
    }
  }
  void sweep().catch(() => console.warn('Payment sweep unavailable'))
  return sweep
}
