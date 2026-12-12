import { isBase58Address } from './scan'
import { type FiatCurrency } from './currencies'
import { money, percent, shortAddress } from './format'

export const CATEGORIES = ['Crypto', 'Stocks', 'Funds'] as const
export type Category = (typeof CATEGORIES)[number]
export const PERIODS = ['1', '7', '30', '365'] as const
export type Period = (typeof PERIODS)[number]
export const PERIOD_LABELS: Record<Period, string> = { '1': '1D', '7': '7D', '30': '1M', '365': '1Y' }
export interface SearchHit {
  ref: string
  name: string
  symbol: string
  image: string | null
  kind: 'Coin' | 'Solana pool' | 'Mint'
  pool?: string
}
export interface Asset {
  id: string
  name: string
  symbol: string
  image: string | null
  price: number | null
  change24h: number | null
  sparkline: number[] | null
}
export type DiscoveryStock = {
  id: string
  name: string
  symbol: string | null
  image: string | null
  assetType: string | null
  solana: { mint: string; id?: string; issuer: string | null; symbol: string | null; name: string | null }[]
  market: { price: number | null; change24h: number | null }
}
export function matchesAsset(query: string, values: (string | null | undefined)[]) {
  const term = query.trim().toLowerCase()
  return values.some((v) => v?.toLowerCase().includes(term))
}
/** A company search has one result. Specific issuer tickers and mint addresses
 * always resolve to that token. Never silently change an explicit selection. */
export function stockMatch(stock: DiscoveryStock, query: string) {
  const text = query.trim(),
    term = text.toLowerCase()
  const same = (value?: string | null) => !!value && value.toLowerCase() === term
  const company = [stock.name, stock.symbol, stock.id].some(same)
  const exact = !company && text ? stock.solana.find((t) => t.mint === text || same(t.symbol) || same(t.id) || same(t.name)) : undefined
  const byIssuer =
    !company && text ? stock.solana.find((t) => t.issuer && (same(t.issuer) || same(stock.name + ' ' + t.issuer))) : undefined
  return { company, explicit: exact ?? byIssuer }
}
export function primaryStockToken<T extends { mint: string; issuer: string | null }>(tokens: T[]) {
  const tradable = tokens.filter((t) => isBase58Address(t.mint))
  return tradable.find((t) => t.issuer === 'xStocks') ?? tradable[0]
}
export function discoverAssets(coins: Asset[], stocks: DiscoveryStock[], category: Category, query: string) {
  const entries: Asset[] = []
  const named = query ? stocks.filter((s) => stockMatch(s, query).company) : []
  const issued = new Set(stocks.flatMap((s) => s.solana.map((t) => t.id)))
  if (!named.length && (category === 'Crypto' || query)) {
    for (const coin of coins)
      if (!issued.has(coin.id) && !entries.some((item) => item.id === coin.id) && matchesAsset(query, [coin.name, coin.symbol, coin.id]))
        entries.push(coin)
  }
  for (const stock of named.length ? named : stocks) {
    const { explicit } = stockMatch(stock, query)
    const group = stock.assetType === 'stock' ? 'Stocks' : 'Funds'
    if (
      (query || category === group) &&
      (explicit ||
        matchesAsset(query, [
          stock.name,
          stock.id,
          stock.symbol,
          ...stock.solana.flatMap((token) => [token.mint, token.issuer, token.symbol, token.name]),
        ]))
    ) {
      if (explicit) {
        entries.push({
          id: explicit.mint,
          name: stock.name,
          symbol: explicit.symbol ?? stock.symbol ?? stock.name,
          image: stock.image,
          price: null,
          change24h: null,
          sparkline: null,
        })
        continue
      }
      entries.push({
        id: 'rwa-' + stock.id,
        name: stock.name,
        symbol: stock.symbol ?? stock.name,
        image: stock.image,
        price: stock.market.price,
        change24h: stock.market.change24h,
        sparkline: null,
      })
    }
  }
  return entries
}
export const searchCaption = (hit: SearchHit) => [hit.kind, hit.symbol, hit.pool ? shortAddress(hit.pool) : ''].filter(Boolean).join(' · ')
export function precisePrice(value: number | null | undefined, fx: number | null, currency: FiatCurrency, locale: string) {
  if (value == null || fx == null) return 'Unavailable'
  const converted = value * fx
  return money(
    converted,
    currency,
    locale,
    Math.abs(converted) < 0.01 && converted !== 0
      ? { maximumSignificantDigits: 6 }
      : { maximumFractionDigits: Math.abs(converted) < 10 ? 6 : Math.abs(converted) < 100 ? 4 : 2, minimumFractionDigits: 2 },
  )
}
export function chartShape(points: [number, number][], width: number, height: number) {
  const prices = points.map(([, v]) => v)
  const lo = Math.min(...prices),
    hi = Math.max(...prices)
  const start = points[0]?.[0] ?? 0,
    span = (points.at(-1)?.[0] ?? 0) - start
  const coords = points.map(([time, price]) => ({
    time,
    price,
    x: span ? ((time - start) / span) * width : width / 2,
    y: hi === lo ? height / 2 : 6 + ((hi - price) * (height - 12)) / (hi - lo),
  }))
  return {
    lo,
    hi,
    coords,
    path: coords.map(({ x, y }, i) => (i ? 'L' : 'M') + x.toFixed(2) + ',' + y.toFixed(2)).join(' '),
    narrow: lo > 0 && hi > lo && (hi - lo) / lo < 0.01,
  }
}
export function nearestPoint(points: { x: number }[], x: number) {
  return points.reduce((best, point, index) => (Math.abs(point.x - x) < Math.abs(points[best]!.x - x) ? index : best), 0)
}
export function periodChange(first: number | undefined, last: number | undefined, locale: string) {
  return first && last != null ? percent((100 * (last - first)) / first, locale, { signed: true }) : 'Unavailable'
}
