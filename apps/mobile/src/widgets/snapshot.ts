import {
  CLUSTERS,
  chartShape,
  toBase64,
  AddressSchema,
  CoinIdSchema,
  compactMoney,
  money,
  price,
  shortAddress,
  summarizeWallet,
  dayMove,
  signedMoney,
  percent,
  pnlState,
  timeOnly,
} from '@kanjo/domain'
import { marks, type Artwork } from './art'
import { imageUrl, queryClient, queries } from '../lib/api'
import { LOCALE, prefs, type ThemePref } from '../lib/prefs'
import { stored } from '../lib/stored'

type Settings = { pin: string; lockValue: boolean; live: boolean }
const defaults = (): Settings => ({ pin: 'solana', lockValue: false, live: false })
export const settings = stored<Settings>('kanjo.widget-settings', defaults, (raw) => {
  const v = raw as Settings
  if (
    !v ||
    typeof v.pin !== 'string' ||
    (!AddressSchema.safeParse(v.pin).success && !CoinIdSchema.safeParse(v.pin).success)
  )
    return null
  return { pin: v.pin, lockValue: v.lockValue === true, live: v.live === true }
})
export function pinMarket(pin: string) {
  if (AddressSchema.safeParse(pin).success || CoinIdSchema.safeParse(pin).success) settings.set((s) => ({ ...s, pin }))
}
type QuoteRow = { symbol: string; value: string; logo?: Artwork; direction: number }
export type Snapshot = {
  rows: QuoteRow[]
  logo?: Artwork
  trend: number
  spark: string
  pnlDirection: number
  realisedDirection: number
  theme: ThemePref
  hidden: boolean
  lockValue: boolean
  wallet: string
  network: string
  label: string
  small: string
  wide: string
  line: string
  second: string
  stamp: string
  at: number
  stale: boolean
  market: string
  asset: string
  quote: string
  change: string
  marketStamp: string
  priceLink: string
  marketAt: number
  marketStale: boolean
  heading: string
}
export const identity = (p = prefs.get(), s = settings.get()) => {
  return [p.active, p.cluster, p.currency, p.hidden, p.theme, s.pin, s.lockValue].join('.')
}
function stamp(at: number) {
  if (!at) return 'No recent data'
  const d = new Date(at)
  return d.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' }) + ' · ' + timeOnly(d, LOCALE)
}
function oldest(...values: (number | string | undefined | null)[]) {
  const times = values.flatMap((v) => (v && Number.isFinite(new Date(v).getTime()) ? [new Date(v).getTime()] : []))
  return times.length ? Math.min(...times) : 0
}
export function blank(p = prefs.get(), opts = settings.get()): Snapshot {
  const { active, cluster, theme, currency, hidden } = p
  const { pin, lockValue } = opts
  const empty = !active ? 'Set up wallet' : hidden ? '••••' : 'Unavailable'
  return {
    theme,
    hidden,
    lockValue: !!active && !hidden && lockValue,
    wallet: active && !hidden ? shortAddress(active) : '',
    network: CLUSTERS[cluster].label,
    label: (cluster === 'devnet' ? 'Test value' : 'Balance') + ' · ' + currency,
    small: empty,
    wide: empty,
    line: hidden ? 'Balances hidden' : !active ? 'Open Kanjo' : 'Open to refresh',
    second: '',
    stamp: '',
    at: 0,
    stale: true,
    market: 'Mainnet · ' + currency,
    asset: 'Pinned price',
    quote: 'Unavailable',
    change: '',
    marketStamp: '',
    priceLink: 'kanjo:///token/' + encodeURIComponent(pin),
    marketAt: 0,
    marketStale: true,
    rows: [],
    logo: Object.hasOwn(marks, pin) ? marks[pin] : undefined,
    trend: 0,
    spark: '',
    pnlDirection: 0,
    realisedDirection: 0,
    heading: cluster === 'devnet' ? 'Mainnet prices' : 'Market · 24h',
  }
}
export const cache = stored<{ scope: string; data: Snapshot } | null>(
  'kanjo.widget.private.v1',
  () => null,
  (v) => {
    const value = v as { scope: string; data: Snapshot }
    return Array.isArray(value?.data?.rows) && value.scope === identity() ? value : null
  },
)
export function cached(previous = cache.get(), p = prefs.get(), opts = settings.get(), now = Date.now()) {
  if (previous?.scope !== identity(p, opts)) return blank(p, opts)
  const snap = previous.data
  return {
    ...snap,
    stale: snap.stale || now - snap.at > 900000,
    marketStale: snap.marketStale || now - snap.marketAt > 900000,
  }
}
const read = async <T>(options: { queryKey: readonly unknown[]; queryFn: () => Promise<T>; staleTime?: number }) => {
  try {
    return await queryClient.fetchQuery({ ...options, retry: false, networkMode: 'always' })
  } catch {
    return undefined
  }
}
// Resolve art in the app. Neither a launcher nor a WidgetKit extension should fetch a URL.
async function artwork(id: string | null, src?: string | null): Promise<Artwork | undefined> {
  if (id && Object.hasOwn(marks, id)) return marks[id]
  const url = imageUrl(src)
  if (!url) return
  return read({
    queryKey: ['widget-art', url],
    staleTime: 86400000,
    queryFn: async (): Promise<Artwork> => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 3000)
      try {
        const response = await fetch(url, { signal: controller.signal })
        if (!response.ok) throw new Error('Artwork unavailable')
        const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
        if (!type || !/^image\/(png|jpeg|webp)$/.test(type) || Number(response.headers.get('content-length')) > 64000)
          throw new Error('Unsupported thumbnail')
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (!bytes.length || bytes.length > 64000) throw new Error('Unsupported thumbnail size')
        return ('data:' + type + ';base64,' + toBase64(bytes)) as Artwork
      } finally {
        clearTimeout(timer)
      }
    },
  })
}
const pending = new Map<string, Promise<Snapshot>>()
export async function update() {
  const key = identity()
  const running = pending.get(key)
  if (running) return running
  const task = refresh(key).finally(() => pending.delete(key))
  pending.set(key, task)
  return task
}
async function refresh(key: string): Promise<Snapshot> {
  const { active, cluster, currency, hidden } = prefs.get()
  const main = cluster === 'mainnet',
    pin = settings.get().pin
  const byMint = AddressSchema.safeParse(pin).success
  const stock = pin.startsWith('rwa-') && !byMint
  const [fx, balances, pnl, rates, token, coin, rwa, history] = await Promise.all([
    currency !== 'USD' ? read(queries.fx()) : undefined,
    active && !hidden ? read(queries.holdings(cluster, active)) : undefined,
    active && !hidden && main ? read(queries.pnl(active)) : undefined,
    read(queries.rates()),
    byMint ? read(queries.token(pin)) : undefined,
    !stock && !byMint ? read(queries.coin(pin)) : undefined,
    stock ? read(queries.stock(pin.slice(4))) : undefined,
    !stock && !byMint ? read(queries.chart(pin, '1')) : undefined,
  ])
  if (identity() !== key) return cached()
  const data = blank()
  const last = cached()
  const rate = currency === 'USD' ? 1 : (fx?.value[currency] ?? null)
  const fxTime = fx?.sourceAt ?? fx?.fetchedAt
  const age = (n: number) => !n || Date.now() - n > 900000
  const quote = (value?: number | null) =>
    value != null && rate ? price(value * rate, currency, LOCALE) : 'Unavailable'
  const source = coin ?? token ?? rwa
  const detail = coin?.value ?? token?.value
  const current = detail?.price ?? rwa?.value.market.price
  const delta = detail?.change24h ?? rwa?.value.market.change24h
  if (current != null && rate && source) {
    data.asset = detail?.symbol ?? rwa?.value.symbol ?? rwa?.value.name ?? shortAddress(pin)
    data.quote = quote(current)
    data.trend = Math.sign(delta ?? 0)
    data.change = [delta == null ? '' : percent(delta, LOCALE, { signed: true }) + ' · 24h', rwa ? 'Token average' : '']
      .filter(Boolean)
      .join(' · ')
    data.logo =
      (await artwork(byMint ? (token?.value.coingeckoId ?? null) : pin, detail?.image ?? rwa?.value.image)) ?? last.logo
    if (history && !history.stale && history.value.points.length > 1)
      data.spark = chartShape(history.value.points, 120, 48).path
    data.marketAt = oldest(source.sourceAt ?? source.fetchedAt, fxTime)
    data.marketStale = !!(source.stale || fx?.stale || age(data.marketAt))
    data.marketStamp = stamp(data.marketAt)
  } else if (last.marketAt) {
    data.asset = last.asset
    data.logo = last.logo
    data.trend = last.trend
    data.spark = last.spark
    data.quote = last.quote
    data.change = last.change
    data.marketStamp = last.marketStamp
    data.marketAt = last.marketAt
  }
  const watched = (id: string, symbol: string) => {
    const market = rates?.value.coins[id]
    return {
      symbol,
      logo: marks[id],
      direction: main ? Math.sign(market?.change24h ?? 0) : 0,
      value: main
        ? market?.change24h == null
          ? '—'
          : percent(market.change24h, LOCALE, { signed: true })
        : quote(market?.prices.USD),
    }
  }
  data.rows = [
    main ? watched('seeker', 'SKR') : watched('solana', 'SOL'),
    main ? watched('solana', 'SOL') : watched('jupiter-exchange-solana', 'JUP'),
    watched('usd-coin', 'USDC'),
  ]
  if (rates) {
    data.at = oldest(rates.sourceAt ?? rates.fetchedAt, fxTime)
    data.stamp = stamp(data.at)
    data.stale = !!(rates.stale || fx?.stale || age(data.at))
  } else if (last.at) {
    data.rows = last.rows
    data.at = last.at
    data.stamp = last.stamp
    data.heading = last.heading
  }
  if (!hidden && active && balances && rate) {
    const summary = summarizeWallet(balances.value.holdings, rate, main ? [] : [CLUSTERS.devnet.usdcMint])
    const partial = summary.unnamed + summary.unpriced + summary.rpcDisagrees > 0
    const total = summary.total
    const value = (threshold: number) =>
      total == null || (!summary.empty && partial && total === 0)
        ? 'Unavailable'
        : Math.abs(total) >= threshold
          ? compactMoney(total, currency, LOCALE)
          : money(total, currency, LOCALE, { currencyDisplay: 'narrowSymbol' })
    data.small = value(1000)
    data.wide = value(1000000)
    if (partial) data.label += ' · Partial'
    const state = pnl ? pnlState(pnl.value) : null
    const profit = (n: number) => signedMoney(n * rate, currency, LOCALE, 1000)
    if (!main) {
      data.line = 'No cash value'
    } else if (state?.kind === 'full' || state?.kind === 'partial') {
      const limited = state.kind === 'partial' || state.leftOut
      if (limited && !partial) data.label += ' · Partial'
      data.pnlDirection = Math.sign(state.kind === 'full' ? state.unrealizedUsd : state.unrealizedKnownUsd)
      data.realisedDirection = Math.sign(state.kind === 'full' ? state.realizedUsd : state.realizedKnownUsd)
      data.line = 'Unrealized ' + profit(state.kind === 'full' ? state.unrealizedUsd : state.unrealizedKnownUsd)
      data.second = 'Realized ' + profit(state.kind === 'full' ? state.realizedUsd : state.realizedKnownUsd)
    } else data.line = state?.kind === 'none' ? 'No trades yet' : 'P&L unavailable'
    if (main) {
      // Rank the impact on this wallet at today's quantities. Never label a market list as holdings.
      const owned = summary.lines.filter((line) => line.value !== null && line.value > 0 && !line.rpcDisagrees)
      const moves = owned
        .flatMap((line) => {
          const move = dayMove([line], (id) => {
            const v = rates?.value.coins[id]?.change24h
            return v != null && v > -100 ? v : null
          })
          return move && Number.isFinite(move.value) ? [{ line, impact: move.value }] : []
        })
        .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
      if (moves.length) {
        data.heading = moves.length === owned.length && !partial ? 'Impact · 24h' : 'Partial · 24h'
        data.rows = await Promise.all(
          moves.slice(0, 3).map(async ({ line, impact }) => ({
            logo: await artwork(line.coinId, line.image),
            symbol: line.symbol,
            value: signedMoney(impact, currency, LOCALE, 1000),
            direction: Math.sign(impact),
          })),
        )
      }
    }
    data.at = oldest(
      balances.fetchedAt,
      balances.value.prices.fetchedAt,
      summary.oldestPriceAt,
      fxTime,
      pnl?.fetchedAt,
      rates?.fetchedAt,
    )
    data.stale = !!(
      balances.stale ||
      balances.value.prices.stale ||
      fx?.stale ||
      pnl?.stale ||
      rates?.stale ||
      age(data.at)
    )
    data.stamp = stamp(data.at)
  } else if (active && !hidden && last.at) {
    data.label = last.label
    data.small = last.small
    data.wide = last.wide
    data.line = last.line
    data.second = last.second
    data.at = last.at
    data.stamp = last.stamp
    data.heading = last.heading
    data.rows = last.rows
    data.stale = true
    data.pnlDirection = last.pnlDirection
    data.realisedDirection = last.realisedDirection
  }
  if (key === identity()) cache.set({ scope: key, data })
  return data
}

// Keep subscription hooks visible to React Compiler on every render.
export const useWidgetSettings = settings.use
export const useWidgetCache = cache.use
