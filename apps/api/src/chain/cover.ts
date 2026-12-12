import { createHmac } from 'node:crypto'
import { coverDecision, COVER_PER_WALLET_PER_DAY, isBase58Address, type ClusterId, type CoverReason, type CoverStatus } from '@kanjo/domain'
import {
  address,
  getTransactionDecoder,
  getBase64EncodedWireTransaction,
  getPublicKeyFromAddress,
  verifySignature,
  type Transaction,
} from '@solana/kit'
import { and, eq, sql } from 'drizzle-orm'
import { coverCounters, coverUses } from '../db/schema'
import type { Services } from '../services'
import { ApiError } from '../lib/errors'
import type { Tx, Attempt, Bill } from './payment'
import { buildRequestMessage } from './request-message'

const changed = () => new ApiError(409, 'cover-changed', 'Fee cover changed. Review the new costs before paying.')
const unavailable = () => new ApiError(503, 'cover-offline', 'Fee cover is unavailable. Check the payment again.')
function node(s: Services, cluster: ClusterId) {
  const prefix = cluster === 'mainnet' ? 'KORA_MAINNET' : 'KORA_DEVNET'
  const url = s.config[`${prefix}_URL`]
  const payer = s.config[`${prefix}_PAYER`]
  const apiKey = s.config[`${prefix}_API_KEY`]
  const secret = s.config[`${prefix}_HMAC_SECRET`]
  const daily = s.config[`${prefix}_DAILY_LAMPORTS`]
  if (!url || !payer || !isBase58Address(payer) || !apiKey || !secret || !daily || BigInt(daily) === 0n) return null
  const budget = BigInt(daily)
  const call = async (
    method: 'getPayerSigner' | 'signTransaction',
    params?: { transaction: string; signer_key: string; sig_verify: boolean },
  ) => {
    const body = JSON.stringify({ id: 1, jsonrpc: '2.0', method, params })
    const t = String(Math.floor(Date.now() / 1000))
    try {
      const result = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        body,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'x-timestamp': t,
          'x-hmac-signature': createHmac('sha256', secret)
            .update(t + body)
            .digest('hex'),
        },
      })
      if (!result.ok) throw unavailable()
      const response = (await result.json()) as {
        id: number
        result?: { signer_address?: string; signer_pubkey?: string; signed_transaction?: string }
      }
      if (response.id !== 1 || !response.result) throw unavailable()
      return response.result
    } catch {
      throw unavailable()
    }
  }
  return { payer, budget, call }
}
const today = () => new Date().toISOString().slice(0, 10)
type Plan = { status: CoverStatus; sponsor: string | null }
const plan = (status: CoverStatus, sponsor: string | null = null): Plan => ({ status, sponsor })
// The review is read-only. The approval path repeats these checks and reserves capacity
// atomically. Always budget for the ATA being closed between the quote and execution.
export async function quoteDirect(
  s: Services,
  bill: Bill,
  payer: string,
  cluster: ClusterId,
  existing?: Attempt,
  read: Tx | Services['db'] = s.db,
) {
  const request = { ...bill, status: bill.status === 'paying' ? 'open' : bill.status }
  // A direct Send (including a cash-out deposit) always pays its own fees.
  // Both review and approval use this boundary, including retries.
  const eligible = bill.kind === 'request' || bill.kind === 'charge'
  if (!eligible && existing?.sponsor) throw changed()
  const previous = existing?.sponsor
  const direct = await buildRequestMessage(s, request, payer, cluster, previous?.address)
  if (!eligible) return { ...direct, cover: plan('self') }
  if (previous) {
    if (previous.feeLamports !== direct.costs.feeLamports || previous.rentLamports !== direct.costs.rentLamports) throw changed()
    return { ...direct, cover: plan(previous.reason, previous.address) }
  }
  const kora = node(s, cluster)
  if (existing || !kora || [payer, bill.recipient, bill.reference].includes(kora.payer)) return { ...direct, cover: plan('self') }
  try {
    const rpc = s.chain.rpc(cluster)
    const [balance, member] = await Promise.all([
      rpc.getBalance(address(payer), { commitment: 'confirmed' }).send(),
      s.chain.seeker(payer).catch(() => null),
    ])
    const seeker = !!member && !member.stale && member.value.holds
    if (!seeker && balance.value >= BigInt(direct.costs.totalLamports)) return { ...direct, cover: plan('self') }
    const day = today()
    const [message, signer, treasury, floor, counters] = await Promise.all([
      buildRequestMessage(s, request, payer, cluster, kora.payer),
      kora.call('getPayerSigner'),
      rpc.getBalance(address(kora.payer), { commitment: 'confirmed' }).send(),
      rpc.getMinimumBalanceForRentExemption(0n, { commitment: 'confirmed' }).send(),
      read
        .select()
        .from(coverCounters)
        .where(and(eq(coverCounters.cluster, cluster), eq(coverCounters.day, day), sql`${coverCounters.scope} in (${payer}, 'cluster')`)),
    ])
    if (signer.signer_address !== kora.payer) throw unavailable()
    const status = coverDecision({
      seeker,
      balance: balance.value,
      directCost: BigInt(direct.costs.totalLamports),
      reserve: message.maximumLamports,
      uses: counters.find((row) => row.scope === payer)?.uses ?? 0,
      committed: counters.find((row) => row.scope === 'cluster')?.lamports ?? 0n,
      budget: kora.budget,
      available: treasury.value - floor,
    })
    if (status === 'seeker' || status === 'low-sol') return { ...message, cover: plan(status, kora.payer) }
    return { ...direct, cover: plan(status) }
  } catch {
    return { ...direct, cover: plan('unavailable') }
  }
}

export async function reserve(s: Services, tx: Tx, a: Attempt, reason: CoverReason, amount: bigint) {
  const { cluster, payer } = a
  const kora = node(s, cluster)
  if (!kora || amount > kora.budget || amount <= 0n) throw changed()
  const day = today()
  for (const scope of ['cluster', payer]) {
    const c = coverCounters
    const [held] = await tx
      .insert(c)
      .values({ cluster, scope, day, uses: 1, lamports: amount })
      .onConflictDoUpdate({
        target: [c.cluster, c.day, c.scope],
        set: { uses: sql`${c.uses}+1`, lamports: sql`${c.lamports}+${amount}` },
        setWhere: scope === 'cluster' ? sql`${c.lamports}+${amount}<=${kora.budget}` : sql`${c.uses}<${COVER_PER_WALLET_PER_DAY}`,
      })
      .returning()
    if (!held) throw changed()
  }
  await tx.insert(coverUses).values({ attemptId: a.id, wallet: payer, day, cluster, reason, lamportsReserved: amount })
}

export async function sponsorTransaction(s: Services, cluster: ClusterId, sponsor: string, tx: Transaction) {
  const kora = node(s, cluster)
  if (!kora || kora.payer !== sponsor) throw changed()
  const r = await kora.call('signTransaction', { transaction: getBase64EncodedWireTransaction(tx), signer_key: sponsor, sig_verify: false })
  if (!r.signed_transaction || r.signer_pubkey !== sponsor) throw unavailable()
  const returned = getTransactionDecoder().decode(Buffer.from(r.signed_transaction, 'base64'))
  const payer = address(sponsor)
  const sig = returned.signatures[payer]
  if (
    !Buffer.from(tx.messageBytes).equals(Buffer.from(returned.messageBytes)) ||
    !sig ||
    !(await verifySignature(await getPublicKeyFromAddress(payer), sig, tx.messageBytes))
  )
    throw unavailable()
  return Buffer.from(sig).toString('base64')
}

export async function reconcileCover(tx: Tx, a: Attempt, cost?: bigint) {
  if (!a.sponsor) return
  if (cost !== undefined && cost <= 0n) throw new Error('Unverified cover cost')
  const [use] = await tx
    .update(coverUses)
    .set({ status: cost === undefined ? 'released' : 'spent', lamportsSpent: cost ?? 0n, updatedAt: new Date() })
    .where(and(eq(coverUses.attemptId, a.id), eq(coverUses.status, 'reserved'), eq(coverUses.cluster, a.cluster)))
    .returning()
  if (!use) throw new Error('Missing cover reservation')
  const c = coverCounters
  for (const scope of ['cluster', a.payer]) {
    const [updated] = await tx
      .update(c)
      .set({
        uses: sql`${c.uses}-${cost === undefined ? 1 : 0}`,
        lamports: sql`${c.lamports}-${use.lamportsReserved}+${cost ?? 0n}`,
      })
      .where(and(eq(c.cluster, a.cluster), eq(c.day, use.day), eq(c.scope, scope)))
      .returning()
    if (!updated || updated.uses < 0 || updated.lamports < 0n) throw new Error('Invalid cover accounting')
  }
}
