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
export function useInstrument(queries: Queries, ref: string, view: View) {
  const [period, setPeriod] = useState<Period>('1')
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
  const history = useQuery(queries.chart(coinId || token.data?.value.coingeckoId || '', period))
  const main = stockId ? stock : byMint ? token : coin
  const security = stock.data?.value
  const listing = coin.data?.value
  const facts = token.data?.value
  const name = security?.name ?? listing?.name ?? facts?.name
  const symbol = security?.symbol ?? listing?.symbol ?? facts?.symbol ?? ''
  const image = security?.image ?? listing?.image ?? facts?.image
  const price = security?.market.price ?? listing?.price ?? facts?.price
  const format = (usd?: number | null) => precisePrice(usd, view.fxRate, view.currency, view.locale)
  const points = history.data?.value.points ?? []
  const stale = !!(main.data?.stale || history.data?.stale || token.data?.stale)
  const retry = () => {
    if (stockId || byMint || coinId) void main.refetch()
  }
  return {
    name,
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
    at: main.data?.sourceAt ?? main.data?.fetchedAt,
    tokenFailed: token.isError,
    tokenAt: token.data?.sourceAt ?? token.data?.fetchedAt,
    chartAt: history.data?.sourceAt ?? history.data?.fetchedAt,
  }
}
