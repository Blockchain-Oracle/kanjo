import { useMarketPrice } from './market-live'
import { CoinIdSchema, discoverAssets, isBase58Address, precisePrice, type Category, type FiatCurrency, type Period } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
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
  const remote = useQuery({
    ...queries.search(term),
    enabled: term === query && term.length >= 2,
  })
  const coins = useQuery(queries.markets())
  const watch = useQuery(queries.watch([]))
  const stocks = useQuery({
    ...queries.stocks(),
    enabled: category !== 'Crypto' || !!query,
  })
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

interface View {
  fxRate: number | null
  currency: FiatCurrency
  locale: string
}
export function useInstrument(queries: Queries, ref: string, view: View, origin = '') {
  const [period, setPeriod] = useState<Period>('1')
  const [tab, setTab] = useState({ ref, name: '' })
  const choice = tab.ref === ref ? tab.name : ''
  const select = (name: string) => setTab({ ref, name })
  const stockId = ref.startsWith('rwa-') ? ref.slice(4) : ''
  const byMint = isBase58Address(ref)
  const coinId = !stockId && !byMint && CoinIdSchema.safeParse(ref).success ? ref : ''
  const stock = useQuery({
    ...queries.stock(stockId),
    enabled: !!stockId && CoinIdSchema.safeParse(stockId).success,
  })
  const coin = useQuery(queries.coin(coinId))
  const mint = byMint ? ref : (coin.data?.value.mint ?? '')
  const token = useQuery(queries.token(mint))
  const id = coinId || token.data?.value.coingeckoId || ''
  const global = useQuery(queries.chart(id, period))
  const onchain = useQuery(
    queries.mintChart(
      (!id && token.data?.value.found) || global.isError || (global.isSuccess && global.data.value.points.length < 2) ? mint : '',
      period,
    ),
  )
  const history = onchain.isEnabled ? onchain : global
  const feed = useMarketPrice(origin, id)
  const main = stockId ? stock : byMint ? token : coin
  const security = stock.data?.value
  const listing = coin.data?.value
  const facts = token.data?.value
  const name = security?.name ?? listing?.name ?? facts?.name
  const symbol = security?.symbol ?? listing?.symbol ?? facts?.symbol ?? ''
  const image = security?.image ?? listing?.image ?? facts?.image
  const time = main.data?.sourceAt ?? main.data?.fetchedAt
  const live = feed.tick && (!time || Date.parse(feed.tick.at) >= Date.parse(time)) ? feed.tick : null
  const price = live?.usd ?? security?.market.price ?? listing?.price ?? facts?.price
  const measure = token.data?.value.found ? mint : ''
  const flow = useQuery(queries.flow(choice === 'Trades' ? measure : ''))
  const holders = useQuery(queries.holders(choice === 'Holders' ? measure : ''))
  const trend = useQuery(queries.trend(choice === 'Holders' ? measure : ''))
  const issuers = useQuery(queries.issuerMarkets(security?.id ?? ''))
  const treasury = useQuery(queries.treasury(choice === 'Treasury' && security?.assetType === 'stock' ? security.id : ''))
  const newsId = security?.solana[0]?.id ?? id
  const news = useQuery(queries.context(choice === 'News' ? newsId : ''))
  const format = (usd?: number | null) => precisePrice(usd, view.fxRate, view.currency, view.locale)
  const points = history.data?.value.points ?? []
  const stale = !!(!live && (main.data?.stale || token.data?.stale))
  const retry = () => {
    if (stockId || byMint || coinId) void main.refetch()
  }
  return {
    name,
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
    issuers,
    treasury,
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
