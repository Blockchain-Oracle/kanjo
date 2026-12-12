import { syncSale } from './sell'
import { CLUSTERS } from '@kanjo/domain'
import { signature, isSignature } from '@solana/kit'
import { and, eq, lte, asc, sql } from 'drizzle-orm'
import { z } from 'zod'
import type { Services } from '../services'
import { cardOrders } from '../db/schema'
import { remote, units, fundingError } from './providers'
import { TOKEN_PROGRAM } from '../chain/service'

export type Order = typeof cardOrders.$inferSelect
const paid = z.union([z.string(), z.number()]).transform(String)
const moon = z.array(
  z.object({
    id: z.string(),
    externalTransactionId: z.string(),
    status: z.string(),
    walletAddress: z.string().nullish(),
    cryptoTransactionId: z.string().nullish(),
    quoteCurrency: z.object({ code: z.string() }).nullish(),
    quoteCurrencyCode: z.string().nullish(),
    quoteCurrencyAmount: paid.nullish(),
    baseCurrency: z.object({ code: z.string() }).nullish(),
    baseCurrencyCode: z.string().nullish(),
    totalAmount: paid.nullish(),
  }),
)
const coin = z.object({ currency: z.string(), value: paid })
const cdp = z.object({
  transactions: z.array(
    z.object({
      transaction_id: z.string(),
      status: z.string(),
      wallet_address: z.string().nullish(),
      tx_hash: z.string().nullish(),
      purchase_amount: coin.nullish(),
      payment_total: coin.nullish(),
      network: z.string().nullish(),
      partner_user_ref: z.string().nullish(),
    }),
  ),
})
export function describe(row: Order) {
  return {
    id: row.id,
    cluster: row.cluster,
    wallet: row.wallet,
    provider: row.provider,
    status: row.status,
    currency: row.fiatCurrency,
    minor: String(row.fiatMinor),
    requestId: row.requestId,
    delivery: row.assetBase?.toString() ?? null,
    signature: row.deliverySignature,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  }
}
type Report = { providerId: string; stage: 'check' | 'sending' | 'failed' | 'verifying' | 'review'; sig?: string; expected?: bigint }
async function status(s: Services, row: Order): Promise<Report | null> {
  if (row.cluster === 'devnet') {
    const results = await remote(
      s.config,
      'api.moonpay.com',
      '/v1/transactions?externalTransactionId=' + encodeURIComponent(row.id),
      moon,
      undefined,
      true,
    )
    const list = results.filter((r) => r.externalTransactionId === row.id)
    const o = list[0]
    if (!o) return null
    const providerId = o.id
    if (list.length !== 1 || (o.walletAddress && o.walletAddress !== row.wallet)) return { providerId, stage: 'review' }
    if (o.status === 'failed') return { providerId, stage: 'failed' }
    if (o.status !== 'completed') return { providerId, stage: o.status === 'pending' ? 'sending' : 'check' }
    if (
      o.walletAddress !== row.wallet ||
      (o.quoteCurrency?.code ?? o.quoteCurrencyCode)?.toLowerCase() !== 'sol' ||
      (o.baseCurrency?.code ?? o.baseCurrencyCode)?.toUpperCase() !== row.fiatCurrency ||
      !o.quoteCurrencyAmount ||
      (o.totalAmount && units(o.totalAmount, 2) !== row.fiatMinor)
    )
      return { providerId, stage: 'review' }
    return { providerId, stage: 'verifying', sig: o.cryptoTransactionId ?? undefined, expected: units(o.quoteCurrencyAmount, 9) }
  }
  const result = await remote(
    s.config,
    'api.developer.coinbase.com',
    '/onramp/v1/buy/user/' + encodeURIComponent(row.id) + '/transactions?pageSize=2',
    cdp,
  )
  const o = result.transactions[0]
  if (!o) return null
  const providerId = o.transaction_id
  if (
    result.transactions.length !== 1 ||
    (o.partner_user_ref && o.partner_user_ref !== row.id) ||
    (o.wallet_address && o.wallet_address !== row.wallet)
  )
    return { providerId, stage: 'review' }
  const stage = o.status.replace(/^ONRAMP_TRANSACTION_STATUS_/, '')
  if (stage === 'FAILED') return { providerId, stage: 'failed' }
  if (stage !== 'SUCCESS') return { providerId, stage: stage === 'IN_PROGRESS' ? 'sending' : 'check' }
  if (
    o.wallet_address !== row.wallet ||
    (o.network && o.network.toLowerCase() !== 'solana') ||
    o.purchase_amount?.currency !== 'USDC' ||
    !o.payment_total ||
    o.payment_total.currency !== row.fiatCurrency ||
    units(o.payment_total.value, 2) !== row.fiatMinor
  )
    return { providerId, stage: 'review' }
  return { providerId, stage: 'verifying', sig: o.tx_hash ?? undefined, expected: units(o.purchase_amount.value, 6) }
}

// The provider's transaction ID selects one finalized transaction. No wallet-wide balance comparison.
export async function delivery(s: Services, row: Pick<Order, 'cluster' | 'wallet' | 'createdAt'>, sig: string, expected: bigint) {
  if (!isSignature(sig) || expected <= 0n) return 'review'
  const tx = await s.rpcs[row.cluster]
    .getTransaction(signature(sig), { encoding: 'json', commitment: 'finalized', maxSupportedTransactionVersion: 0 })
    .send()
  if (!tx?.meta) return null
  if (
    tx.meta.err !== null ||
    tx.transaction.signatures[0] !== sig ||
    !tx.blockTime ||
    Number(tx.blockTime) * 1000 < row.createdAt.getTime() - 60000
  )
    return 'review'
  const m = tx.transaction.message
  const keys: string[] = [...m.accountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])]
  if (row.cluster === 'devnet') {
    const i = keys.indexOf(row.wallet)
    if (i < 0 || i < Number(m.header.numRequiredSignatures)) return 'review'
    const post = tx.meta.postBalances[i],
      pre = tx.meta.preBalances[i]
    if (post === undefined || pre === undefined) return 'review'
    const delta = post - pre
    // Test mode sends one hundredth. Some API responses already describe the reduced amount.
    if (delta > 0n && (delta === expected || delta === expected / 100n || delta === (expected + 50n) / 100n)) return delta
    return 'review'
  }
  const mint = CLUSTERS.mainnet.usdcMint
  if (!tx.meta.preTokenBalances || !tx.meta.postTokenBalances) return 'review'
  const sum = (items: NonNullable<typeof tx.meta.postTokenBalances>) =>
    items.reduce(
      (total, b) =>
        b.owner === row.wallet && b.mint === mint && b.programId === TOKEN_PROGRAM && b.uiTokenAmount.decimals === 6
          ? total + BigInt(b.uiTokenAmount.amount)
          : total,
      0n,
    )
  const delta = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances)
  return delta === expected ? delta : 'review'
}
export async function reconcile(s: Services, row: Order) {
  if (row.status === 'arrived' || row.status === 'failed') return row
  const report = await status(s, row)
  const age = Date.now() - row.createdAt.getTime()
  let stage: string = row.status
  let sig: string | null = null,
    amount: bigint | null = null
  if (!report) {
    if (!row.providerOrderId && age > 15 * 60_000) stage = 'unpaid'
  } else {
    const next = report.stage
    if (row.providerOrderId && row.providerOrderId !== report.providerId) throw fundingError()
    const rank = ['starting', 'waiting', 'unpaid', 'check', 'sending', 'verifying', 'review', 'failed']
    if (rank.indexOf(next) >= rank.indexOf(stage)) stage = next
    if (next === 'verifying' && report.sig && report.expected) {
      const result = await delivery(s, row, report.sig, report.expected)
      if (result === 'review') stage = 'review'
      if (typeof result === 'bigint') {
        stage = 'arrived'
        amount = result
        sig = report.sig
      }
    }
  }
  const now = new Date()
  const end = stage === 'arrived' || stage === 'failed' || (stage === 'unpaid' && age > 24 * 3600_000)
  const delay = stage === 'unpaid' || stage === 'review' ? 15 * 60_000 : age > 3600_000 ? 5 * 60_000 : age > 180000 ? 30000 : 10000
  const changed = stage !== row.status || (!!report && row.providerOrderId !== report.providerId)
  return s.db.transaction(async (tx) => {
    const [fresh] = await tx
      .update(cardOrders)
      .set({
        status: stage,
        version: row.version + (changed ? 1 : 0),
        providerOrderId: report?.providerId ?? row.providerOrderId,
        assetBase: amount,
        deliverySignature: sig,
        updatedAt: now,
        nextCheckAt: end ? null : new Date(Date.now() + delay),
      })
      .where(and(eq(cardOrders.id, row.id), eq(cardOrders.version, row.version)))
      .returning()
    if (!fresh) return (await tx.select().from(cardOrders).where(eq(cardOrders.id, row.id)))[0] ?? row
    if (changed) await s.jobs.send(tx, { channel: 'order:' + row.id, version: fresh.version, data: describe(fresh) })
    return fresh
  })
}
export function cardSweep(s: Services) {
  let running = false
  return async () => {
    if (running) return
    running = true
    try {
      const due = await s.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(cardOrders)
          .where(lte(cardOrders.nextCheckAt, new Date()))
          .orderBy(asc(cardOrders.nextCheckAt))
          .limit(8)
          .for('update', { skipLocked: true })
        for (const row of rows)
          await tx
            .update(cardOrders)
            .set({ nextCheckAt: sql`now() + interval '45 seconds'` })
            .where(eq(cardOrders.id, row.id))
        return rows
      })
      await Promise.allSettled(due.map((r) => (r.side === 'sell' ? syncSale(s, r) : reconcile(s, r))))
    } finally {
      running = false
    }
  }
}
