import type { ClusterId } from '@kanjo/domain'
import { getTransactionDecoder, signature, type Base64EncodedWireTransaction } from '@solana/kit'
import { and, asc, eq, inArray, lt, sql } from 'drizzle-orm'
import { deskSigner } from '../chain/desk'
import { outputText, type TradeReceipt } from '../chain/trade'
import { finalizedReferences } from '../chain/reference'
import { SOL_MINT } from '../chain/service'
import { trades } from '../db/schema'
import type { Services } from '../services'

type Trade = typeof trades.$inferSelect
async function reconcile(s: Services, r: Trade) {
  // Devnet swaps are paid for by the test desk; with the desk switched off they wait for it.
  const desk = r.cluster === 'devnet' ? await deskSigner(s) : null
  if (r.cluster === 'devnet' && !desk) return
  const finish = async (
    status: 'failed' | 'expired' | 'confirmed' | 'checking',
    id: string | null,
    receipt: TradeReceipt | null = null,
  ) => {
    await s.db
      .update(trades)
      .set({ status, receipt, signature: id, signedTransaction: null, updatedAt: new Date() })
      .where(and(eq(trades.id, r.id), eq(trades.status, r.status)))
  }
  const proof = await verifySwap(s, r, desk?.address ?? r.wallet)
  if (!proof) return
  if ('outcome' in proof) return finish(proof.outcome, proof.sig)
  const { result, meta, sig, keys, pos, lamports, delta } = proof
  const q = r.review
  if (desk) {
    // The desk pays the fees, so the wallet's SOL moves by the swap alone.
    const own = pos(r.wallet)
    const moved = (mint: string, twin: string, account: string, opens: boolean) =>
      mint === SOL_MINT ? (own < 0 ? null : lamports(own)) : delta(pos(account), twin, opens)
    const debit = q.desk ? moved(q.input, q.desk.input, q.source, false) : null
    const credit = q.desk ? moved(q.output, q.desk.output, q.target, true) : null
    if (debit !== -BigInt(q.raw) || credit !== BigInt(q.minRaw)) return finish('checking', sig)
    return finish('confirmed', sig, {
      signature: sig,
      slot: String(result.slot),
      time: result.blockTime != null ? new Date(Number(result.blockTime) * 1000).toISOString() : null,
      input: String(-debit),
      output: String(credit),
      received: outputText(q, credit),
      fee: '0',
      rent: '0',
    })
  }
  const source = pos(q.source),
    target = pos(q.target)
  if (
    keys[0]?.pubkey !== r.wallet ||
    !keys[0].signer ||
    !keys.some((k) => k.pubkey === r.reference && k.signer) ||
    source < 0 ||
    (q.bridge && (pos(q.bridge) < 0 || lamports(pos(q.bridge)) !== 0n)) ||
    target < 0
  )
    return finish('checking', sig)
  const rent = lamports(target)
  const walletChange = lamports(0) + meta.fee + rent
  const debit = q.input === SOL_MINT ? walletChange : delta(source, q.input, false)
  const credit = q.output === SOL_MINT ? walletChange : delta(target, q.output, true)
  if (
    debit === null ||
    credit === null ||
    debit !== -BigInt(q.raw) ||
    credit < BigInt(q.minRaw) ||
    rent < 0n ||
    rent > BigInt(q.rent) ||
    meta.fee !== BigInt(q.fee) ||
    lamports(source) !== 0n ||
    (q.input !== SOL_MINT && q.output !== SOL_MINT && walletChange !== 0n)
  )
    return finish('checking', sig)
  await finish('confirmed', sig, {
    signature: sig,
    slot: String(result.slot),
    time: result.blockTime != null ? new Date(Number(result.blockTime) * 1000).toISOString() : null,
    input: String(-debit),
    output: String(credit),
    received: outputText(q, credit),
    fee: String(meta.fee),
    rent: String(rent),
  })
}

export function tradeSweep(s: Services) {
  let active = false
  return async () => {
    if (active) return
    active = true
    try {
      await s.db
        .update(trades)
        .set({ status: 'expired', updatedAt: new Date() })
        .where(and(eq(trades.status, 'quoted'), sql`(${trades.review}->>'expiresAt')::timestamptz < now()`))
      const rows = await s.db
        .select()
        .from(trades)
        .where(and(inArray(trades.status, ['approving', 'sent', 'checking']), lt(trades.updatedAt, new Date(Date.now() - 1000))))
        .orderBy(asc(trades.updatedAt))
        .limit(20)
      for (const r of rows)
        try {
          await reconcile(s, r)
        } catch {
          console.warn('Trade verification will retry')
        }
    } finally {
      active = false
    }
  }
}

export async function verifySwap(
  s: Services,
  r: Pick<Trade, 'wallet' | 'message' | 'signature' | 'signedTransaction' | 'reference' | 'status' | 'lastValidBlockHeight'> & {
    cluster?: ClusterId
  },
  /** Who paid the network fee: the wallet itself, or the test desk on Devnet. */
  feePayer: string = r.wallet,
) {
  const rpc = s.chain.rpc(r.cluster ?? 'mainnet')
  const finish = (outcome: 'expired' | 'failed' | 'checking', sig: string | null) => ({ outcome, sig })
  const tip = await rpc.getLatestBlockhash({ commitment: 'finalized' }).send()
  const height = await rpc.getBlockHeight({ commitment: 'finalized', minContextSlot: tip.context.slot }).send()
  const past = height > r.lastValidBlockHeight
  let sig = r.signature ? signature(r.signature) : null
  const raw = (id: ReturnType<typeof signature>) =>
    rpc.getTransaction(id, { commitment: 'finalized', encoding: 'base64', maxSupportedTransactionVersion: 0 }).send()
  const same = (wire: string) =>
    Buffer.from(getTransactionDecoder().decode(Buffer.from(wire, 'base64')).messageBytes).toString('base64') === r.message
  let tx = sig ? await raw(sig) : null
  if (!tx && past) {
    for await (const entry of finalizedReferences(rpc, r.reference, tip.context.slot)) {
      const match = await raw(entry.signature)
      if (!match) return
      if (!same(match.transaction[0])) continue
      if (sig && entry.signature !== sig) return finish('checking', sig)
      tx = match
      sig = entry.signature
      break
    }
    if (!tx) {
      if (sig && (await rpc.getSignatureStatuses([sig], { searchTransactionHistory: true }).send()).value[0]) return
      if (r.status !== 'checking') return finish('expired', sig)
      return
    }
  }
  if (!tx || !sig) {
    if (!past && sig && r.signedTransaction && r.status === 'sent') {
      const sent = await rpc
        .sendTransaction(r.signedTransaction as Base64EncodedWireTransaction, {
          encoding: 'base64',
          preflightCommitment: 'confirmed',
          maxRetries: 0n,
        })
        .send()
      if (sent !== sig) throw new Error('Unexpected transaction identifier')
    }
    return
  }
  if (!tx.meta || !same(tx.transaction[0])) return finish('checking', sig)
  if (tx.meta.err) return finish('failed', sig)
  const result = await rpc
    .getTransaction(sig, { commitment: 'finalized', encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 })
    .send()
  const meta = result?.meta
  if (
    !meta ||
    meta.err ||
    !result ||
    result.slot !== tx.slot ||
    result.transaction.signatures[0] !== sig ||
    !meta.preTokenBalances ||
    !meta.postTokenBalances
  )
    return

  const keys = result.transaction.message.accountKeys
  const pos = (k: string) => keys.findIndex((key) => key.pubkey === k)
  if (keys[0]?.pubkey !== feePayer || !keys[0].signer || !keys.some((k) => k.pubkey === r.reference && k.signer))
    return finish('checking', sig)
  const delta = (index: number, mint: string, allowNew: boolean) => {
    const pre = meta.preTokenBalances?.find((a) => Number(a.accountIndex) === index)
    const post = meta.postTokenBalances?.find((a) => Number(a.accountIndex) === index)
    if (
      !post ||
      post.owner !== r.wallet ||
      post.mint !== mint ||
      (!pre && !allowNew) ||
      (pre && (pre.mint !== mint || pre.owner !== r.wallet))
    )
      return null
    return BigInt(post.uiTokenAmount.amount) - BigInt(pre?.uiTokenAmount.amount ?? '0')
  }
  const lamports = (i: number) => meta.postBalances[i]! - meta.preBalances[i]!

  return { result, meta, keys, pos, delta, lamports, sig }
}
