import { CLUSTERS, type ClusterId } from '@kanjo/domain'
import { and, eq } from 'drizzle-orm'
import { attempts, requests } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import type { Services } from '../services'
import { quoteDirect } from './cover'
import { readHoldings, type Holding } from './holdings'
import { SOL_MINT, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from './service'

export async function paymentCosts(s: Services, id: string, payer: string, cluster: ClusterId, authenticated = false) {
  const [bill] = await s.db.select().from(requests).where(eq(requests.id, id))
  if (!bill || (bill.kind === 'send' && (!authenticated || bill.ownerWallet !== payer))) throw notFound('This request could not be found.')
  if (bill.cluster !== cluster) throw new ApiError(409, 'wrong-cluster', 'Switch to the network shown on this request first.')
  let existing: typeof attempts.$inferSelect | undefined
  if (bill.status === 'paying') {
    const [active] = await s.db
      .select()
      .from(attempts)
      .where(and(eq(attempts.requestId, id), eq(attempts.payer, payer), eq(attempts.status, 'open')))
    existing = active
    if (!active) throw new ApiError(409, 'in-progress', 'A payment is in progress. Wait for the result.')
  }
  const { costs, source, cover } = await quoteDirect(s, bill, payer, cluster, existing)
  if (bill.expiresAt.getTime() <= Date.now()) throw new ApiError(409, 'request-expired', 'This request has expired.')
  return {
    ...costs,
    directSend: bill.kind === 'send',
    source,
    activeRoute: existing?.route ?? null,
    activeMint: existing?.payMint ?? null,
    cover: cover.status,
    sponsor: cover.sponsor,
    recipient: bill.recipient,
    reference: bill.reference,
    due: String(bill.usdcBase),
  }
}

type Method = 'direct' | 'raydium' | 'jupiter' | 'unsupported' | 'other-account' | 'unverified'
export async function paymentOptions(s: Services, id: string, payer: string, cluster: ClusterId) {
  const [costs, snapshot] = await Promise.all([paymentCosts(s, id, payer, cluster, true), readHoldings(s.chain, s.market, cluster, payer)])
  if (snapshot.stale || snapshot.value.owner !== payer || snapshot.value.cluster !== cluster)
    throw new ApiError(503, 'stale-balance', 'Couldn’t refresh this wallet. Check the balance again.')
  const rows = snapshot.value.holdings
  const mint = CLUSTERS[cluster].usdcMint
  const direct = rows.find((h) => h.mint === mint && (h.account === costs.source || (h.account === null && h.raw === '0')))
  const native = rows.find((h) => h.program === 'native')
  if (!native) throw new ApiError(503, 'balance-unknown', 'Couldn’t confirm the SOL balance.')
  const directUnits = direct?.raw ?? '0'
  const item = (h: Holding, method: Method) => ({
    method,
    account: h.account,
    mint: h.mint,
    raw: h.raw,
    shown: h.matchesRpc === false ? null : h.shown,
    symbol: h.symbol,
    symbolImage: h.image,
    decimals: h.decimals,
    multiplier: h.multiplier,
  })
  const available = direct
    ? { ...item(direct, 'direct'), account: costs.source, symbol: 'USDC' }
    : {
        method: 'direct' as Method,
        account: costs.source,
        mint,
        raw: '0',
        shown: '0',
        symbol: 'USDC',
        symbolImage: null,
        decimals: 6,
        multiplier: '1',
      }
  const other = await Promise.all(
    rows
      .filter((h) => h !== direct && h !== native)
      .map(async (h) => {
        if (h.mint === mint || h.mint === SOL_MINT) return item(h, 'other-account')
        if (cluster === 'devnet') return item(h, 'unsupported')
        if (h.matchesRpc === false || !h.shown || !h.multiplier) return item(h, 'unverified')
        const expected = await s.chain.associatedTokenAccount(payer, h.mint, h.program === 'token' ? TOKEN_PROGRAM : TOKEN_2022_PROGRAM)
        return item(h, expected === h.account ? 'jupiter' : 'other-account')
      }),
  )
  // A holding is a candidate, never a quote. Ask the provider only on selection.
  return {
    ...costs,
    payer,
    cluster,
    requestId: id,
    directUnits,
    lamports: native.raw,
    options: costs.directSend ? [available] : [available, item(native, cluster === 'devnet' ? 'raydium' : 'jupiter'), ...other],
    balancesAt: snapshot.fetchedAt,
    pricesAt: snapshot.value.prices.fetchedAt,
  }
}
