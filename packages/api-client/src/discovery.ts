import { useMarketPrice } from './market-live'
import {
  CLUSTERS,
  SOL_MINT,
  rawToShown,
  summarizeWallet,
  type ClusterId,
  CoinIdSchema,
  discoverAssets,
  isBase58Address,
  precisePrice,
  type Category,
  type FiatCurrency,
  type Period,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import type { Queries } from './queries'

/** Browse cached public data immediately. Only the remote search waits for typing to settle. */
export function useDiscovery(queries: Queries, initial: Category = 'Crypto') {
  const [category, setCategory] = useState<Category>(initial)
  const [input, setInput] = useState('')
  const query = input.trim()
  const [term, setTerm] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query), 350)
    return () => clearTimeout(timer)
  }, [query])
  const remote = useQuery({ ...queries.search(term), enabled: term === query && term.length >= 2 })
  const coins = useQuery(queries.markets())
  const watch = useQuery(queries.watch([]))
  const stocks = useQuery({ ...queries.stocks(), enabled: category !== 'Crypto' || !!query })
  const stockRows = (stocks.data?.value ?? []).flatMap((stock) => ('market' in stock && stock.market ? [stock] : []))
  const assets = discoverAssets([...(watch.data?.value ?? []), ...(coins.data?.value ?? [])], stockRows, category, query)
  const searching = query.length >= 2
  const results = searching && term === query ? remote.data : undefined
  const hits = results?.hits.filter((hit) => hit.pool || !assets.some((asset) => asset.id === hit.ref)) ?? []
  const failed = !!query
    ? (searching && remote.isError && term === query) || results?.partial || stocks.isError || coins.isError
    : category === 'Crypto'
      ? coins.isError || watch.isError
      : stocks.isError
  const busy = !!query
    ? (searching && (term !== query || remote.isFetching)) || stocks.isLoading
    : category === 'Crypto'
      ? watch.isLoading || coins.isLoading
      : stocks.isLoading
  const source = category === 'Crypto' ? coins.data : stocks.data
  const stale = !!(source?.stale || results?.stale || ((query || category !== 'Crypto') && stocks.data?.stale))
  const partial = !!failed || ((!!query || category !== 'Crypto') && stocks.data?.value.some((stock) => 'error' in stock && !!stock.error))
  const retry = () => {
    if (query || category === 'Crypto') {
      void coins.refetch()
      void watch.refetch()
    }
    if (query || category !== 'Crypto') void stocks.refetch()
    if (searching && term === query) void remote.refetch()
  }
  return {
    input,
    setInput,
    query,
    category,
    setCategory,
    assets,
    hits,
    busy,
    stale,
    partial,
    retry,
    at: source?.sourceAt ?? source?.fetchedAt,
    empty: !assets.length && !hits.length && !busy,
  }
}

/** Match balances by network and mint, including scaled token units. Never turn an incomplete read into zero. */
export function useAssetBalance(queries: Queries, cluster: ClusterId, owner: string, mint: string, output?: string) {
  const enabled = !!owner && !!mint
  const q = useQuery({ ...queries.holdings(cluster, owner), enabled })
  const current = enabled && !q.isError && q.data && !q.data.stale
  const lines = current ? summarizeWallet(q.data!.value.holdings, 1, [mint]).lines : []
  const find = (key: string) => {
    const line = lines.find((item) => item.mint === key)
    return line && !line.rpcDisagrees ? line.shown : null
  }
  const snapshot = current ? q.data?.value : undefined
  const source = snapshot?.holdings.find(
    (h) => h.mint === mint && h.tradeSource && h.matchesRpc !== false && h.multiplier && h.shown !== null,
  )
  const opened = snapshot?.holdings.some((h) => h.tradeSource && h.mint === output)
  const swapReserve =
    snapshot?.tradeWrapLamports && snapshot.tradeAccountBudget
      ? String(BigInt(snapshot.tradeWrapLamports) + (opened ? 0n : BigInt(snapshot.tradeAccountBudget)))
      : undefined
  const reserve = mint !== SOL_MINT ? '0' : output && output !== CLUSTERS.mainnet.usdcMint ? swapReserve : snapshot?.tradeReserveLamports
  const portion = (pct: number) => {
    if (!source?.multiplier || !reserve || !Number.isInteger(pct) || pct < 1 || pct > 100) return null
    const units = BigInt(source.raw) - BigInt(reserve)
    return units > 0n ? rawToShown((units * BigInt(pct)) / 100n, source.decimals, source.multiplier) : '0'
  }
  const available = portion(100)
  return {
    amount: find(mint),
    available,
    portion,
    reserve: reserve && reserve !== '0' ? rawToShown(BigInt(reserve), 9) : null,
    find,
    unavailable: enabled && (q.isError || !!q.data?.stale),
    retry: () => void q.refetch(),
  }
}
/** Resolve the pair by its Solana mints. Two issuers may use the same ticker. */
export function useSwapAssets(queries: Queries, source: string, select: (mint: string, side: 'buy' | 'sell', counter?: string) => void) {
  const cash = CLUSTERS.mainnet.usdcMint
  const buy = source === cash
  const client = useQueryClient()
  const [text, filter] = useState('')
  const [count, show] = useState(12)
  const [busy, pending] = useState(false)
  const [error, say] = useState('')
  const rates = useQuery(queries.rates())
  const markets = useQuery(queries.markets())
  const stocks = useQuery(queries.stocks())
  type Item = { id: string; mint?: string; symbol: string; name: string; image?: string | null }
  const assets: Item[] = []
  const push = (option: Item) => {
    if (
      option.mint !== source &&
      !(source === SOL_MINT && option.id === 'solana') &&
      !assets.some((t) => t.id === option.id) &&
      [option.name, option.symbol, option.mint].some((s) => s?.toLowerCase().includes(text.trim().toLowerCase()))
    )
      assets.push(option)
  }
  if (!buy) push({ id: 'usd-coin', symbol: 'USDC', mint: cash, name: 'USD Coin', image: rates.data?.value.coins['usd-coin']?.image })
  for (const coin of Object.values(rates.data?.value.coins ?? {})) {
    if (coin.id !== 'usd-coin' && coin.symbol && coin.name) push({ ...coin, symbol: coin.symbol, name: coin.name })
  }
  for (const stock of stocks.data?.value ?? []) {
    if (!('solana' in stock) || !stock.solana) continue
    for (const token of stock.solana)
      if (isBase58Address(token.mint) && token.symbol)
        push({
          id: token.mint,
          mint: token.mint,
          name: [stock.name, token.issuer || token.mint.slice(0, 5) + '…' + token.mint.slice(-4)].join(' · '),
          symbol: token.symbol,
          image: stock.image,
        })
  }
  for (const coin of markets.data?.value ?? []) if (coin.id !== 'usd-coin') push(coin)
  const choose = async (item: Item) => {
    if (busy) return
    pending(true)
    say('')
    try {
      const mint = item.mint ?? (await client.fetchQuery(queries.coin(item.id))).value.mint
      if (!mint || !isBase58Address(mint) || mint === source) {
        say('This asset has no matching Solana market.')
        return
      }
      select(buy ? mint : source, buy ? 'buy' : 'sell', buy || mint === cash ? undefined : mint)
    } catch {
      say('Couldn’t load this market. Try again.')
    } finally {
      pending(false)
    }
  }
  return {
    assets: assets.slice(0, count),
    more: assets.length > count ? () => show(count + 20) : undefined,
    text,
    setText: (value: string) => {
      filter(value)
      show(12)
    },
    choose,
    busy,
    error,
    loading: markets.isLoading || stocks.isLoading,
    partial: markets.isError || stocks.isError,
  }
}

interface View {
  fxRate: number | null
  currency: FiatCurrency
  locale: string
}
export function useInstrument(queries: Queries, ref: string, view: View, origin = '', mainnetOwner = '') {
  const [period, setPeriod] = useState<Period>('1')
  const [tab, setTab] = useState({ ref, name: '' })
  const choice = tab.ref === ref ? tab.name : ''
  const select = (name: string) => setTab({ ref, name })
  const stockId = ref.startsWith('rwa-') ? ref.slice(4) : ''
  const byMint = isBase58Address(ref)
  const coinId = !stockId && !byMint && CoinIdSchema.safeParse(ref).success ? ref : ''
  const stock = useQuery({ ...queries.stock(stockId), enabled: !!stockId && CoinIdSchema.safeParse(stockId).success })
  const coin = useQuery(queries.coin(coinId))
  // A stock is a directory of Solana tokens. Keep the chart, quote, alerts and
  // trade ticket on one issuer's mint. A change in liquidity must never retarget a trade.
  const security = stock.data?.value
  const [picked, setPicked] = useState({ ref, mint: '' })
  const options = security?.solana.filter((t) => isBase58Address(t.mint)) ?? []
  const first = options[0]?.mint
  useEffect(() => {
    if (first) setPicked((current) => (current.ref === ref && current.mint ? current : { ref, mint: first }))
  }, [ref, first])
  const issuer = picked.ref === ref && picked.mint ? options.find((t) => t.mint === picked.mint) : options[0]
  const chooseIssuer = (mint: string) => {
    if (options.some((t) => t.mint === mint)) setPicked({ ref, mint })
  }
  const mint = issuer?.mint ?? (byMint ? ref : (coin.data?.value.mint ?? ''))
  const balance = useAssetBalance(queries, 'mainnet', mainnetOwner, mint)
  const held = options.filter((t) => t.mint !== mint && Number(balance.find(t.mint)) > 0)
  const token = useQuery(queries.token(mint))
  const id = coinId || issuer?.id || token.data?.value.coingeckoId || ''
  const global = useQuery(queries.chart(id, period))
  const onchain = useQuery(
    queries.mintChart(
      (!id && (issuer || token.data?.value.found)) || global.isError || (global.isSuccess && global.data.value.points.length < 2)
        ? mint
        : '',
      period,
    ),
  )
  const history = onchain.isEnabled ? onchain : global
  const feed = useMarketPrice(origin, id)
  const main = stockId ? stock : byMint ? token : coin
  const listing = coin.data?.value
  const facts = token.data?.value
  const name = security?.name ?? listing?.name ?? facts?.name
  const symbol = issuer?.symbol ?? security?.symbol ?? listing?.symbol ?? facts?.symbol ?? ''
  const image = security?.image ?? listing?.image ?? facts?.image
  const averageAt = main.data?.sourceAt ?? main.data?.fetchedAt
  const time = issuer ? (token.data?.sourceAt ?? token.data?.fetchedAt) : averageAt
  const live = feed.tick?.id === id && (!time || Date.parse(feed.tick.at) >= Date.parse(time)) ? feed.tick : null
  const price = live?.usd ?? (issuer ? facts?.price : (security?.market.price ?? listing?.price ?? facts?.price))
  // Also recognize stock tokens opened from a holding, alert or mint search.
  const catalog = useQuery({ ...queries.stocks(), enabled: !stockId && !!mint })
  const stockToken = !!stockId || !!catalog.data?.value.some((s) => 'solana' in s && s.solana?.some((t) => t.mint === mint))
  const measure = !stockToken && token.data?.value.found ? mint : ''
  const flow = useQuery(queries.flow(choice === 'Trades' ? measure : ''))
  const holders = useQuery(queries.holders(choice === 'Holders' ? measure : ''))
  const trend = useQuery(queries.trend(choice === 'Holders' ? measure : ''))
  const newsId = stockToken ? '' : id
  const news = useQuery(queries.context(choice === 'News' ? newsId : ''))
  const format = (usd?: number | null) => precisePrice(usd, view.fxRate, view.currency, view.locale)
  const points = history.data?.value.points ?? []
  const stale = !!(!live && (issuer ? token.data?.stale : main.data?.stale || token.data?.stale))
  const retry = () => {
    if (stockId || byMint || coinId) void main.refetch()
  }
  return {
    name,
    balance,
    held,
    issuer,
    options,
    chooseIssuer,
    stockToken,
    pricing: !!issuer && price == null && token.isLoading,
    choice,
    select,
    symbol,
    image,
    price,
    mint,
    format,
    security,
    listing,
    facts,
    period,
    setPeriod,
    points,
    stale,
    loading: main.isLoading,
    historyBusy: history.isLoading,
    historyError: history.isError,
    retry,
    unavailable: main.isError || !name || (facts?.found === false && byMint),
    at: live?.at ?? time,
    id,
    live: !!live && feed.live,
    latest: !!live,
    mintChart: onchain.isEnabled,
    flow,
    holders,
    trend,
    news,
    newsId,
    refreshChart: () => void history.refetch(),
    tokenFailed: token.isError,
    listingStale: coin.data?.stale ?? false,
    tokenStale: token.data?.stale ?? false,
    tokenAt: token.data?.sourceAt ?? token.data?.fetchedAt,
    chartAt: history.data?.sourceAt ?? history.data?.fetchedAt,
    chartStale: history.data?.stale ?? false,
  }
}
