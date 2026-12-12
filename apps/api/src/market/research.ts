import { CACHE_TTL_MS, isBase58Address, type Period } from '@kanjo/domain'
import { pricePerShownToken } from '@kanjo/solana'
import { uiMultiplier } from '../chain/service'
import { cacheKey } from '../lib/keys'
import { ProviderError } from '../lib/errors'
import type { Services } from '../services'
import { combine } from './service'

const numeric = (n: unknown) =>
  ((typeof n === 'string' && n.trim()) || typeof n === 'number') && Number.isFinite(Number(n)) ? Number(n) : null
const source = 'coingecko-onchain'
type Gate = () => void
type Pair = [number, number]
const iso = (time: string) => (Number.isFinite(Date.parse(time)) ? new Date(time).toISOString() : null)
export async function tokenHistory(s: Services, mint: string, days: Period, gate: Gate) {
  const unit = days === '1' || days === '7' ? 'hour' : 'day'
  const aggregate = days === '7' ? 4 : 1
  const limit = days === '1' ? 24 : days === '7' ? 42 : Number(days)
  const [history, config] = await Promise.all([
    s.cache.get(cacheKey('cg', 'token-candles', mint, days), {
      gate,
      source,
      ttlMs: days === '1' ? CACHE_TTL_MS.chart1d : CACHE_TTL_MS.chart30d,
      load: async () => {
        const result = await s.cg.get<{ data: { attributes: { ohlcv_list: number[][] } } }>(
          '/networks/solana/tokens/{mint}/ohlcv/{unit}',
          '/networks/solana/tokens/' + mint + '/ohlcv/' + unit,
          { aggregate: String(aggregate), limit: String(limit), currency: 'usd' },
          { onchain: true, priority: 'discretionary' },
        )
        const points: Pair[] = []
        for (const candle of result.data.attributes.ohlcv_list) {
          const seconds = candle[0],
            close = candle[4]
          if (seconds && Number.isFinite(seconds) && close && Number.isFinite(close) && close > 0) points.push([seconds * 1000, close])
        }
        points.sort((a, b) => a[0] - b[0])
        return { value: points, sourceAt: points.at(-1)?.[0] }
      },
    }),
    s.chain
      .mintConfigs('mainnet', [mint])
      .then((m) => m.get(mint))
      .catch(() => undefined),
  ])
  const multiplier = config?.isMint ? uiMultiplier(config) : null
  const since = Date.now() - Number(days) * 86400000 - (unit === 'hour' ? 3600000 * aggregate : 86400000)
  const points = history.value.flatMap(([time, raw]) => {
    const price = pricePerShownToken(raw, multiplier)
    return price !== null && time >= since && time <= Date.now() ? [[time, price] as Pair] : []
  })
  return { ...history, value: { id: mint, days, points, multiplier } }
}
export function holderTrend(s: Services, mint: string, gate: Gate) {
  return s.cache.get(cacheKey('cg', 'holder-trend', mint), {
    gate,
    source,
    ttlMs: 3600_000,
    load: async () => {
      const result = await s.cg.get<{ data: { attributes: { token_holders_list: [string, number][] } } }>(
        '/networks/solana/tokens/{mint}/holders_chart',
        '/networks/solana/tokens/' + mint + '/holders_chart',
        { days: '30' },
        { onchain: true, priority: 'discretionary' },
      )
      const points: Pair[] = result.data.attributes.token_holders_list
        .flatMap(([date, count]) => {
          const time = Date.parse(date)
          return Number.isFinite(time) && time <= Date.now() && Number.isSafeInteger(count) && count >= 0 ? [[time, count] as Pair] : []
        })
        .sort((a, b) => a[0] - b[0])
      return { value: { mint, points }, sourceAt: points.at(-1)?.[0] }
    },
  })
}
interface Fill {
  tx_hash: string
  block_timestamp: string
  kind: string
  volume_in_usd: string
  pool_address: string
  pool_dex: string
  is_anomalous: boolean
}
export async function marketFlow(s: Services, mint: string, gate: Gate) {
  const answer = await s.cache.get(cacheKey('cg', 'large-trades', mint), {
    gate,
    source,
    ttlMs: 90000,
    load: async () => {
      const result = await s.cg.get<{ data: { attributes: Fill }[] }>(
        '/networks/solana/tokens/{mint}/trades',
        '/networks/solana/tokens/' + mint + '/trades',
        { trade_volume_in_usd_greater_than: '500' },
        { onchain: true, priority: 'discretionary' },
      )
      const fills = result.data.flatMap(({ attributes: t }) => {
        const usd = numeric(t.volume_in_usd),
          time = iso(t.block_timestamp)
        if (t.is_anomalous || !time || !usd || usd <= 500 || !['buy', 'sell'].includes(t.kind)) return []
        return [{ side: t.kind, usd, time, dex: t.pool_dex, pool: t.pool_address, signature: t.tx_hash }]
      })
      return {
        value: fills,
        sourceAt: fills
          .map((v) => v.time)
          .sort()
          .at(-1),
      }
    },
  })
  const at = Date.parse(answer.fetchedAt)
  const recent = answer.value.filter((t) => Date.parse(t.time) > at - 86400000 && Date.parse(t.time) <= at)
  const volume = (side: string) => recent.filter((t) => t.side === side).reduce((n, t) => n + t.usd, 0)
  const largest = (side: string) =>
    recent
      .filter((t) => t.side === side)
      .sort((a, b) => b.usd - a.usd)
      .slice(0, 3)
  return {
    ...answer,
    value: {
      mint,
      total: recent.length,
      buys: volume('buy'),
      sells: volume('sell'),
      largestSells: largest('sell'),
      largestBuys: largest('buy'),
    },
  }
}

type Story = { title: string; posted_at: string; source_name?: string; url?: string; related_coin_ids?: string[] }
export async function contextFor(s: Services, id: string, gate: Gate, before = Date.now()) {
  const end = Math.min(before, Date.now())
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10)
  const params = { coin_id: id, per_page: '10', from: day(end - 30 * 86400000), to: day(end) }
  const fetchFeed = (type: 'insights' | 'news') =>
    s.cache.get(cacheKey('cg', 'context', type, id, params.to), {
      gate,
      source: 'coingecko',
      ttlMs: 15 * 60_000,
      load: async () => {
        const result = await s.cg.get<Story[] | { data: Story[] }>(
          '/' + type,
          '/' + type,
          type === 'news' ? { ...params, type: 'news' } : params,
          { priority: 'discretionary' },
        )
        const rows = Array.isArray(result) ? result : result.data
        return {
          value: rows.flatMap((r) => {
            const posted = iso(r.posted_at)
            if (!r.title || !posted || (r.related_coin_ids?.length && !r.related_coin_ids.includes(id))) return []
            let url: string | null = null
            if (type === 'news') {
              try {
                const link = new URL(r.url ?? '')
                if (link.protocol !== 'https:' || link.username || link.password) return []
                link.hash = ''
                url = link.href
              } catch {
                return []
              }
            }
            return [
              { id, title: r.title.slice(0, 280), posted, source: type === 'news' ? (r.source_name ?? 'News') : 'CoinGecko Insights', url },
            ]
          }),
        }
      },
    })
  const results = await Promise.allSettled([fetchFeed('insights'), fetchFeed('news')])
  const parts = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (!parts.length) throw new ProviderError('coingecko', 503, 'Market context unavailable')
  const seen = new Set<string>()
  const items = parts
    .flatMap((p) => p.value)
    .filter((r) => Date.parse(r.posted) <= end && Date.parse(r.posted) > end - 30 * 86400000)
    .sort((a, b) => b.posted.localeCompare(a.posted))
    .filter((r) => {
      const key = r.url ?? r.title
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, 3)
  return combine({ items, partial: parts.length !== 2 }, parts)
}
export async function issuerMarkets(s: Services, id: string, gate: Gate) {
  const asset = await s.market.rwa(id, gate)
  const issuers = asset.value.solana.filter((t) => isBase58Address(t.mint))
  if (!issuers.length) return combine({ issuers: [], partial: false }, [asset])
  const mints = issuers.map((t) => t.mint)
  const [prices, tokens, configs] = await Promise.all([
    s.market.marketPrices(mints, gate).catch(() => null),
    s.cache
      .get(cacheKey('cg', 'issuers', mints), {
        gate,
        source,
        ttlMs: CACHE_TTL_MS.token,
        load: async () => {
          const data = await s.cg.get<{
            data: { attributes: { address: string; total_reserve_in_usd?: string; volume_usd?: { h24?: string } } }[]
          }>(
            '/networks/solana/tokens/multi/{mints}',
            '/networks/solana/tokens/multi/' + mints.join(','),
            {},
            { onchain: true, priority: 'discretionary' },
          )
          return {
            value: data.data.map(({ attributes: t }) => ({
              mint: t.address,
              liquidity: numeric(t.total_reserve_in_usd),
              volume: numeric(t.volume_usd?.h24),
            })),
          }
        },
      })
      .catch(() => null),
    s.chain.mintConfigs('mainnet', mints).catch(() => null),
  ])
  const rows = issuers.map((t) => {
    const cfg = configs?.get(t.mint),
      record = tokens?.value.find((m) => m.mint === t.mint),
      p = prices?.value[t.mint]
    const price = p?.usd ?? null,
      average = asset.value.market.price
    return {
      ...t,
      price,
      priceAt: p?.updatedAt ?? null,
      liquidity: record?.liquidity ?? null,
      volume: record?.volume ?? null,
      multiplier: cfg?.isMint ? uiMultiplier(cfg) : null,
      vsAverage:
        price && average && cfg?.isMint && uiMultiplier(cfg) && !asset.stale && prices && !prices.stale
          ? (price / average - 1) * 100
          : null,
      controls: cfg?.isMint ? cfg.controls : null,
    }
  })
  return combine({ issuers: rows, partial: rows.some((r) => r.price === null || r.multiplier === null || r.liquidity === null) }, [
    asset,
    ...(prices ? [prices] : []),
    ...(tokens ? [tokens] : []),
  ])
}
export async function treasury(s: Services, id: string, gate: Gate) {
  const asset = await s.market.rwa(id, gate)
  if (asset.value.assetType !== 'stock' || !asset.value.symbol) return null
  type Company = { id: string; name: string; symbol: string }
  const companies = await s.cache.get(cacheKey('cg', 'companies'), {
    gate,
    source: 'coingecko',
    ttlMs: 24 * 3600_000,
    load: async () => {
      const result = await s.cg.get<Company[] | { data: Company[] }>(
        '/entities/list',
        '/entities/list',
        { entity_type: 'company', per_page: '250' },
        { priority: 'discretionary' },
      )
      return { value: Array.isArray(result) ? result : result.data }
    },
  })
  const list = companies.value.filter((c) => c.symbol === asset.value.symbol + '.US')
  const entity = list[0]
  if (list.length !== 1 || !entity) return null
  type Treasury = {
    id: string
    symbol: string
    total_treasury_value_usd: number
    holdings: { coin_id: string; amount: number; current_value_usd: number; holding_amount_change?: { '30d'?: number } }[]
  }
  return s.cache.get(cacheKey('cg', 'treasury', entity.id), {
    gate,
    source: 'coingecko',
    ttlMs: 6 * 3600_000,
    load: async () => {
      const result = await s.cg.get<Treasury>(
        '/public_treasury/{id}',
        '/public_treasury/' + encodeURIComponent(entity.id),
        { holding_amount_change: '30d' },
        { priority: 'discretionary' },
      )
      if (result.id !== entity.id || result.symbol !== entity.symbol) throw new ProviderError('coingecko', 502, 'Company mismatch')
      return {
        value: {
          company: entity.name,
          symbol: entity.symbol,
          total: numeric(result.total_treasury_value_usd),
          holdings: result.holdings.map((h) => ({
            coin: h.coin_id,
            amount: numeric(h.amount),
            usd: numeric(h.current_value_usd),
            change: numeric(h.holding_amount_change?.['30d']),
          })),
        },
      }
    },
  })
}
