import { CLUSTERS, SOL_MINT, formatUnits, shortAddress, type FiatCurrency } from '@kanjo/domain'
import { and, desc, eq, gte, isNotNull, lt } from 'drizzle-orm'
import { DESK_NAME, deskAssets } from '../chain/desk'
import { deskGifts, trades } from '../db/schema'
import { address, isAddress, isSignature, signature } from '@solana/kit'
import type { Services } from '../services'
import { cacheKey } from '../lib/keys'
import { badRequest } from '../lib/errors'

const day = 86400
type Pair = [number, number]
type Observation = { usd: string | null; value: string | null; priceAt: string | null; source: string }
type Gate = () => void
type TradeAttr = {
  block_timestamp: string
  tx_hash: string
  tx_from_address: string
  kind: string
  pool_dex: string
  pool_address: string
  from_token_address: string
  to_token_address: string
  from_token_amount: string
  to_token_amount: string
  price_from_in_usd: string | null
  price_to_in_usd: string | null
  volume_in_usd: string | null
  is_anomalous?: boolean
}
type Result = { data: { id: string; attributes: TradeAttr }[]; meta?: { next_cursor?: string | null } }
const positive = (value: unknown) => value != null && Number.isFinite(Number(value)) && Number(value) > 0
const point = (points: Pair[], at: number) => {
  // A candle from after a payment must not be used to value that payment.
  const p = points.findLast(([ms, v]) => ms <= at && ms >= at - 2 * 3600000 && positive(v))
  return p ? { at: p[0], price: p[1] } : null
}
async function hourly(s: Services, currency: FiatCurrency, second: number, gate: Gate) {
  // Fixed 30-day buckets coalesce the same historical request across wallets.
  const start = Math.floor(second / (30 * day)) * 30 * day
  const end = start + 30 * day
  const now = Math.floor(Date.now() / 1000)
  const prices = await s.cache.get(cacheKey('cg', 'usdc-hourly-v1', currency, start), {
    gate,
    source: 'coingecko',
    ttlMs: end < now - 86400 ? 30 * day * 1000 : 300000,
    load: async () => {
      const result = await s.cg.get<{ prices: Pair[] }>(
        '/coins/{id}/market_chart/range',
        '/coins/usd-coin/market_chart/range',
        {
          from: String(start - 7200),
          to: String(Math.min(end, now)),
          vs_currency: currency.toLowerCase(),
          interval: 'hourly',
          precision: 'full',
        },
        { priority: 'discretionary' },
      )
      const sorted = result.prices.filter(([t, p]) => Number.isFinite(t) && positive(p)).sort((a, b) => a[0] - b[0])
      return { value: sorted, sourceAt: sorted.at(-1)?.[0] }
    },
  })
  return prices.value
}
export function valuations(s: Services, currency: FiatCurrency, gate: Gate) {
  const batches = new Map<string, Promise<Pair[]>>()
  function prices(unit: FiatCurrency, second: number) {
    const key = unit + '-' + Math.floor(second / (30 * day))
    if (!batches.has(key))
      batches.set(
        key,
        hourly(s, unit, second, gate).catch(() => []),
      )
    return batches.get(key)!
  }
  return async (at: string | null, amount: string, kind: 'usd' | 'usdc'): Promise<Observation> => {
    const instant = Date.parse(at ?? '')
    const missing = { value: null, usd: kind === 'usd' ? amount : null, priceAt: null, source: 'Historical rate unavailable' }
    if (!positive(amount) || !Number.isFinite(instant)) return missing
    if (kind === 'usd' && currency === 'USD') return { usd: amount, value: amount, priceAt: at, source: 'CoinGecko wallet trades' }
    const second = Math.floor(instant / 1000)
    const [base, local] = await Promise.all([prices('USD', second), prices(currency, second)])
    const usd = point(base, instant)
    if (!usd) return missing
    const valueUsd = kind === 'usd' ? amount : String(Number(amount) * usd.price)
    const target = currency === 'USD' ? usd.price : local.find(([t]) => t === usd.at)?.[1]
    if (!target) return { ...missing, usd: valueUsd }
    // Report an estimate at the observation's exchange rate. This never determines settlement.
    return {
      usd: valueUsd,
      value: String(kind === 'usdc' ? Number(amount) * target : (Number(amount) * target) / usd.price),
      priceAt: new Date(usd.at).toISOString(),
      source: kind === 'usd' ? 'CoinGecko wallet trades and USDC hourly FX' : 'CoinGecko USDC hourly',
    }
  }
}
async function finalized(s: Services, owner: string, hash: string) {
  const proof = await s.cache.get(cacheKey('chain', 'history-fee', owner, hash), {
    source: 'solana-rpc',
    persist: false,
    stretch: false,
    ttlMs: 7 * day * 1000,
    load: async () => {
      const sig = signature(hash)
      const tx = await s.chain
        .rpc('mainnet')
        .getTransaction(sig, { encoding: 'json', commitment: 'finalized', maxSupportedTransactionVersion: 0 })
        .send()
      if (!tx?.meta || tx.meta.err !== null || tx.transaction.signatures[0] !== sig) throw new Error('Transaction unavailable')
      const m = tx.transaction.message
      if (!m.accountKeys.slice(0, Number(m.header.numRequiredSignatures)).some((a) => a === owner)) throw new Error('Signer unavailable')
      const stamp = tx.blockTime ? Number(tx.blockTime) * 1000 : null
      return {
        value: { fee: String(tx.meta.fee), payer: String(m.accountKeys[0]), time: stamp ? new Date(stamp).toISOString() : null },
        sourceAt: stamp,
      }
    },
  })
  return proof.value
}
async function earliestKnown(s: Services, owner: string) {
  const info = await s.cache.get(cacheKey('chain', 'earliest-tx', owner), {
    source: 'solana-rpc',
    persist: false,
    stretch: false,
    ttlMs: 5 * 60 * 1000,
    load: async () => {
      const page = await s.chain.rpc('mainnet').getSignaturesForAddress(address(owner), { limit: 1000, commitment: 'finalized' }).send()
      if (page.length === 1000 || page.some((row) => !row.blockTime)) return { value: null as number | null }
      return { value: page.length ? Math.min(...page.map((row) => Number(row.blockTime))) : Math.floor(Date.now() / 1000) }
    },
  })
  return info.value
}
export async function walletTrades(
  s: Services,
  owner: string,
  currency: FiatCurrency,
  from: number,
  to: number,
  cursor: string | undefined,
  gate: Gate,
) {
  if (
    !Number.isInteger(from) ||
    !Number.isInteger(to) ||
    to <= from ||
    to - from > 30 * day ||
    to > Date.now() / 1000 + 120 ||
    from < 1577836800
  )
    throw badRequest('Choose up to 30 days of trade history.')
  const data = await s.cache.get(cacheKey('cg', 'swap-page-v1', owner, from, to, cursor ?? ''), {
    source: 'coingecko-onchain',
    gate,
    persist: false,
    ttlMs: to < Date.now() / 1000 - day ? 86400000 : 120000,
    load: async () => {
      const result = await s.cg.get<Result>(
        '/networks/solana/wallets/{address}/trades',
        '/networks/solana/wallets/' + owner + '/trades',
        { from: String(from), to: String(to), per_page: '30', ...(cursor ? { cursor } : {}) },
        { onchain: true, priority: 'discretionary' },
      )
      if (!Array.isArray(result.data)) throw new Error('Invalid wallet activity response')
      return { value: result }
    },
  })
  const latest = data.value.data
  const rows = latest.filter(
    ({ attributes: a }) =>
      a.tx_from_address === owner &&
      isSignature(a.tx_hash) &&
      isAddress(a.from_token_address) &&
      isAddress(a.to_token_address) &&
      !a.is_anomalous &&
      Number.isFinite(Date.parse(a.block_timestamp)) &&
      positive(a.from_token_amount) &&
      positive(a.to_token_amount),
  )
  const mints = [...new Set(rows.flatMap(({ attributes: a }) => [a.from_token_address, a.to_token_address]))]
  const prices = valuations(s, currency, gate)
  const txs = new Map<string, Awaited<ReturnType<typeof finalized>> | null>()
  const hashes = [...new Set(rows.map(({ attributes: a }) => a.tx_hash))]
  const first = earliestKnown(s, owner).catch(() => null)
  const tokenData = Promise.all(
    [mints.slice(0, 50), mints.slice(50)].filter((part) => part.length).map((part) => s.market.tokenMeta(part).catch(() => new Map())),
  ).then((parts) => new Map(parts.flatMap((part) => [...part])))
  // Resolve the fee once per transaction. A routed swap can have many pool fills.
  for (let i = 0; i < hashes.length; i += 3)
    await Promise.all(hashes.slice(i, i + 3).map(async (hash) => txs.set(hash, await finalized(s, owner, hash).catch(() => null))))
  const meta = await tokenData
  const asset = (mint: string, amount: string, usd: string | null) => {
    const details = meta?.get(mint)
    const name = mint === SOL_MINT ? 'SOL' : mint === CLUSTERS.mainnet.usdcMint ? 'USDC' : details?.symbol
    const symbol = name?.toUpperCase() === 'USDC' && mint !== CLUSTERS.mainnet.usdcMint ? 'Unverified USDC' : name || shortAddress(mint)
    return { mint, amount, usd: positive(usd) ? usd : null, symbol, image: details?.image ?? null }
  }
  const items = await Promise.all(
    rows.map(async ({ id, attributes: a }) => {
      const fact = txs.get(a.tx_hash)
      const at = new Date(a.block_timestamp).toISOString()
      const observed = positive(a.volume_in_usd)
        ? await prices(at, a.volume_in_usd!, 'usd')
        : { usd: null, value: null, priceAt: null, source: 'Trade value unavailable' }
      return {
        id,
        at,
        signature: a.tx_hash,
        dex: a.pool_dex,
        pool: a.pool_address,
        kind: a.kind,
        input: asset(a.from_token_address, a.from_token_amount, a.price_from_in_usd),
        output: asset(a.to_token_address, a.to_token_amount, a.price_to_in_usd),
        fee: fact ? formatUnits(BigInt(fact.fee), 9) : null,
        feePayer: fact?.payer ?? null,
        chainAt: fact?.time ?? null,
        observed,
      }
    }),
  )
  return {
    items,
    earliest: await first,
    next: data.value.meta?.next_cursor ?? null,
    stale: data.stale,
    fetchedAt: data.fetchedAt,
    partial: rows.length !== latest.length,
    currency,
    from,
    to,
  }
}

/**
 * Devnet's swaps in the same shape: the ones the test desk settled for this wallet, and the stocks it
 * gave when the wallet first came. CoinGecko follows Mainnet only, so these come from our own records.
 */
export async function deskTrades(s: Services, owner: string, currency: FiatCurrency, from: number, to: number, gate: Gate) {
  const within = [new Date(from * 1000), new Date(to * 1000)] as const
  const [rows, gifts, assets] = await Promise.all([
    s.db
      .select()
      .from(trades)
      .where(
        and(
          eq(trades.cluster, 'devnet'),
          eq(trades.wallet, owner),
          eq(trades.status, 'confirmed'),
          gte(trades.createdAt, within[0]),
          lt(trades.createdAt, within[1]),
        ),
      )
      .orderBy(desc(trades.createdAt))
      .limit(100),
    s.db
      .select()
      .from(deskGifts)
      .where(
        and(
          eq(deskGifts.wallet, owner),
          isNotNull(deskGifts.signature),
          gte(deskGifts.createdAt, within[0]),
          lt(deskGifts.createdAt, within[1]),
        ),
      ),
    deskAssets(s).catch(() => null),
  ])
  const prices = valuations(s, currency, gate)
  const common = { dex: DESK_NAME, pool: '', fee: '0', feePayer: null }
  const asset = (mint: string, amount: string, symbol: string) => ({
    mint,
    amount,
    usd: null as string | null,
    symbol,
    image: assets?.get(mint)?.image ?? null,
  })
  const swaps = rows.flatMap((r) => {
    const q = r.review,
      fact = r.receipt
    if (!fact) return []
    const other = q.other?.symbol ?? 'USDC'
    const [pay, receive] = q.side === 'buy' ? [other, q.symbol] : [q.symbol, other]
    return [
      {
        ...common,
        id: r.id,
        at: fact.time ?? r.createdAt.toISOString(),
        signature: fact.signature,
        kind: q.side as string,
        input: asset(q.input, q.pay, pay),
        output: asset(q.output, fact.received, receive),
        chainAt: fact.time,
        usd: q.desk?.usd ?? null,
      },
    ]
  })
  const given = gifts.flatMap((gift) =>
    gift.items.map((item) => ({
      ...common,
      id: gift.signature! + item.mint,
      at: gift.createdAt.toISOString(),
      signature: gift.signature!,
      kind: 'gift',
      input: asset('', '', DESK_NAME),
      output: asset(item.mint, item.amount, item.symbol),
      chainAt: gift.createdAt.toISOString() as string | null,
      usd: String(item.usd) as string | null,
    })),
  )
  const items = await Promise.all(
    [...swaps, ...given].map(async ({ usd, ...item }) => ({
      ...item,
      observed: usd ? await prices(item.at, usd, 'usd') : { usd: null, value: null, priceAt: null, source: 'Trade value unavailable' },
    })),
  )
  return {
    items,
    earliest: from as number | null,
    next: null as string | null,
    stale: false,
    fetchedAt: new Date().toISOString(),
    partial: false,
    currency,
    from,
    to,
  }
}
