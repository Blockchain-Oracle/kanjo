import { useMarketPrice } from './market-live'
import {
  CLUSTERS,
  SOL_MINT,
  MAINNET_COINS,
  rawToShown,
  summarizeWallet,
  swapAssets,
  type SwapAsset,
  type ClusterId,
  CoinIdSchema,
  discoverAssets,
  primaryStockToken,
  stockMatch,
  usdcNetwork,
  isBase58Address,
  precisePrice,
  type Category,
  type FiatCurrency,
  type Period,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'

import { useSwapsHere } from './desk'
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
  const coins = useQuery(queries.markets())
  const watch = useQuery(queries.watch([]))
  const stocks = useQuery({
    ...queries.stocks(),
    enabled: category !== 'Crypto' || !!query,
  })
  const stockRows = (stocks.data?.value ?? []).flatMap((stock) => ('market' in stock && stock.market ? [stock] : []))
  const matches = discoverAssets([...(watch.data?.value ?? []), ...(coins.data?.value ?? [])], stockRows, category, query)
  const exactStock =
    !!query &&
    stockRows.some((stock) => {
      const { company, explicit } = stockMatch(stock, query)
      return company || !!explicit
    })
  const searching = query.length >= 2 && !exactStock
  const remote = useQuery({
    ...queries.search(term),
    enabled: searching && term === query,
  })
  const results = searching && term === query ? remote.data : undefined
  // An explicit issuer ticker has its own price. Never substitute the company's
  // aggregate, even while waiting for the selected Solana mint to resolve.
  const exactMint = exactStock && matches.length === 1 && matches[0] && isBase58Address(matches[0].id) ? matches[0].id : ''
  const specific = useQuery(queries.token(exactMint))
  const assets = matches.map((asset) => {
    if (asset.id !== exactMint || !specific.data?.value.found) return asset
    const { price, change24h } = specific.data.value
    return { ...asset, price: price ?? null, change24h: change24h ?? null }
  })
  const hits = exactStock
    ? []
    : (results?.hits.filter(
        (hit) =>
          !stockRows.some((s) => s.solana.some((t) => t.mint === hit.ref || t.id === hit.ref)) &&
          (hit.pool || !assets.some((asset) => asset.id === hit.ref)),
      ) ?? [])
  const failed = !!query
    ? (searching && remote.isError && term === query) ||
      results?.partial ||
      stocks.isError ||
      (!exactStock && coins.isError) ||
      specific.isError
    : category === 'Crypto'
      ? coins.isError || watch.isError
      : stocks.isError
  const busy = !!query
    ? (searching && (term !== query || remote.isFetching)) || stocks.isLoading || specific.isLoading
    : category === 'Crypto'
      ? watch.isLoading || coins.isLoading
      : stocks.isLoading
  const source = exactMint ? specific.data : category === 'Crypto' && !exactStock ? coins.data : stocks.data
  const stale = !!(source?.stale || results?.stale || ((query || category !== 'Crypto') && stocks.data?.stale))
  const partial = !!failed || ((!!query || category !== 'Crypto') && stocks.data?.value.some((stock) => 'error' in stock && !!stock.error))
  const retry = () => {
    if (query || category === 'Crypto') {
      void coins.refetch()
      void watch.refetch()
    }
    if (query || category !== 'Crypto') void stocks.refetch()
    if (searching && term === query) void remote.refetch()
    if (exactMint) void specific.refetch()
  }
  return {
    input,
    setInput,
    query,
    category,
    setCategory,
    assets,
    hits,
    stockRows,
    busy,
    stale,
    partial,
    retry,
    at: specific.data?.value.priceAt ?? source?.sourceAt ?? source?.fetchedAt,
    empty: !assets.length && !hits.length && !busy,
  }
}

/** The picker and Max must agree about which wallet snapshot may be shown. */
function useWalletSnapshot(queries: Queries, cluster: ClusterId, owner: string, enabled: boolean) {
  const q = useQuery({ ...queries.holdings(cluster, owner), enabled })
  const snapshot =
    enabled && !q.isError && !q.data?.stale && q.data?.value.owner === owner && q.data.value.cluster === cluster ? q.data.value : undefined
  return {
    snapshot,
    loading: enabled && q.isLoading,
    unavailable: enabled && (q.isError || (!!q.data && !snapshot)),
    retry: () => void q.refetch(),
  }
}

/** Match balances by network and mint, including scaled token units. Never turn an incomplete read into zero. */
export function useAssetBalance(queries: Queries, cluster: ClusterId, owner: string, mint: string, output?: string) {
  const { snapshot, unavailable, retry } = useWalletSnapshot(queries, cluster, owner, !!owner && !!mint)
  const lines = snapshot ? summarizeWallet(snapshot.holdings, 1, [mint]).lines : []
  const find = (key: string) => {
    const line = lines.find((item) => item.mint === key)
    return line && !line.rpcDisagrees ? line.shown : null
  }
  const source = snapshot?.holdings.find(
    (h) => h.mint === mint && h.tradeSource && h.matchesRpc !== false && h.multiplier && h.shown !== null,
  )
  const opened = snapshot?.holdings.some((h) => h.tradeSource && h.mint === output)
  const swapReserve =
    snapshot?.tradeWrapLamports && snapshot.tradeAccountBudget
      ? String(BigInt(snapshot.tradeWrapLamports) + (opened ? 0n : BigInt(snapshot.tradeAccountBudget)))
      : undefined
  // On Devnet the test desk pays the fees, so nothing is set aside.
  const reserve =
    mint !== SOL_MINT
      ? '0'
      : cluster === 'mainnet' && output && output !== CLUSTERS.mainnet.usdcMint
        ? swapReserve
        : snapshot?.tradeReserveLamports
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
    unavailable,
    retry,
  }
}
/** Resolve the pair by its Solana mints. Two issuers may use the same ticker. */
export function useSwapAssets(
  queries: Queries,
  cluster: ClusterId,
  picked: string,
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void,
  choosingPay = false,
  currentMint?: string,
  owner = '',
  locale = 'en-US',
) {
  const cash = CLUSTERS[cluster].usdcMint
  const source = usdcNetwork(picked) ? cash : picked
  const here = useSwapsHere(queries.desk(), cluster)
  const buy = source === cash
  const client = useQueryClient()
  const anchor = useQuery(queries.token(MAINNET_COINS[source] ? '' : source))
  const current = useQuery(queries.token(currentMint && !MAINNET_COINS[currentMint] ? currentMint : ''))
  const [text, filter] = useState('')
  const [count, show] = useState(12)
  const [busy, pending] = useState(false)
  const [error, say] = useState('')
  const rates = useQuery(queries.rates())
  const markets = useQuery(queries.markets())
  const stocks = useQuery(queries.stocks())
  const wallet = useWalletSnapshot(queries, cluster, owner, !!owner)
  const coins: SwapAsset[] = [
    {
      id: 'usd-coin',
      symbol: 'USDC',
      mint: cash,
      name: 'USD Coin',
      image: rates.data?.value.coins['usd-coin']?.image,
    },
  ]
  for (const coin of Object.values(rates.data?.value.coins ?? {})) {
    if (coin.id !== 'usd-coin' && coin.symbol && coin.name)
      coins.push({
        id: coin.id,
        symbol: coin.symbol,
        name: coin.name,
        image: coin.image,
      })
  }
  const assets = swapAssets({
    source,
    currentMint,
    currentId: current.data?.value.coingeckoId,
    sourceId: anchor.data?.value.coingeckoId,
    coins,
    query: text,
    locale,
    paying: choosingPay,
    markets: markets.data?.value ?? [],
    stocks: (stocks.data?.value ?? []).flatMap((s) => ('solana' in s && s.solana ? [s] : [])),
    holdings: wallet.snapshot?.holdings,
    pricesStale: wallet.snapshot?.prices.stale ?? true,
    cash,
    only: here.mints,
  })
  const choose = async (item: SwapAsset) => {
    if (busy) return
    pending(true)
    say('')
    try {
      const mint = item.mint ?? (await client.fetchQuery(queries.coin(item.id))).value.mint
      if (!mint || !isBase58Address(mint) || mint === source || mint === currentMint) {
        say('This asset has no matching Solana market.')
        return
      }
      // The fixed leg can be either the pay asset or the receive asset. USDC
      // is the implicit counter on the trade API and is never passed as mint.
      const side = buy !== choosingPay ? 'buy' : 'sell'
      select(buy ? mint : source, side, buy || mint === cash ? undefined : mint)
    } catch {
      say('Couldn’t load this market. Try again.')
    } finally {
      pending(false)
    }
  }
  return {
    /** False on Devnet when the test desk is closed. */
    open: here.checking || here.open,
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
    balanceError: wallet.unavailable,
    retryBalances: wallet.retry,
    loading: markets.isLoading || stocks.isLoading || wallet.loading || here.checking,
    partial: markets.isError || stocks.isError,
  }
}

interface View {
  cluster: ClusterId
  fxRate: number | null
  currency: FiatCurrency
  locale: string
}
export function useInstrument(queries: Queries, ref: string, view: View, origin = '', owner = '') {
  const { cluster } = view
  const here = useSwapsHere(queries.desk(), cluster)
  const [period, setPeriod] = useState<Period>('1')
  const stockId = ref.startsWith('rwa-') ? ref.slice(4) : ''
  const byMint = isBase58Address(ref)
  const coinId = !stockId && !byMint && CoinIdSchema.safeParse(ref).success ? ref : ''
  const stock = useQuery({
    ...queries.stock(stockId),
    enabled: !!stockId && CoinIdSchema.safeParse(stockId).success,
  })
  const coin = useQuery(queries.coin(coinId))
  // A stock is a directory of Solana tokens. Keep the chart, quote, alerts and
  // trade ticket on one issuer's mint. A change in liquidity must never retarget a trade.
  const security = stock.data?.value
  const options = security?.solana ?? []
  const [picked, setPicked] = useState({ ref, mint: '' })
  // On Devnet the test desk has one issuer's token for each stock, so the page opens on that one.
  const listed = here.mints?.size ? options.filter((t) => here.has(t.mint)) : []
  const first = here.checking ? undefined : primaryStockToken(listed.length ? listed : options)?.mint
  useEffect(() => {
    if (first) setPicked((prev) => (prev.ref === ref && prev.mint ? prev : { ref, mint: first }))
  }, [ref, first])
  const issuer = options.find((t) => t.mint === (picked.ref === ref && picked.mint ? picked.mint : first))
  const mint = issuer?.mint ?? (byMint ? ref : (coin.data?.value.mint ?? ''))
  const balance = useAssetBalance(queries, cluster, owner, usdcNetwork(mint) ? CLUSTERS[cluster].usdcMint : mint)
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
  // Native SOL travels under Wrapped SOL's mint. People hold Solana.
  const name = mint === SOL_MINT ? 'Solana' : (security?.name ?? listing?.name ?? facts?.name)
  const symbol = issuer?.symbol ?? security?.symbol ?? listing?.symbol ?? facts?.symbol ?? ''
  const image = security?.image ?? listing?.image ?? facts?.image
  const averageAt = main.data?.sourceAt ?? main.data?.fetchedAt
  const time = issuer || byMint ? (facts?.priceAt ?? token.data?.sourceAt ?? token.data?.fetchedAt) : averageAt
  const live = feed.tick?.id === id && (!time || Date.parse(feed.tick.at) >= Date.parse(time)) ? feed.tick : null
  const price = live?.usd ?? (issuer ? facts?.price : (security?.market.price ?? listing?.price ?? facts?.price))
  // Also recognize stock tokens opened from a holding, alert or mint search.
  const catalog = useQuery({
    ...queries.stocks(),
    enabled: !stockId && !!mint,
  })
  const stockToken = !!stockId || !!catalog.data?.value.some((s) => 'solana' in s && s.solana?.some((t) => t.mint === mint))
  const canSwap =
    !!mint &&
    !main.isError &&
    !!name &&
    (usdcNetwork(mint) === 'mainnet' || !!issuer || !!facts?.found || !!listing?.mint) &&
    usdcNetwork(mint) !== 'devnet'
  const cash = mint === CLUSTERS.mainnet.usdcMint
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
    canSwap,
    /** Whether Buy and Sell work on this network, or need Mainnet first. */
    swapsHere: here.has(mint),
    cash,
    subtitle: issuer
      ? [issuer.symbol, issuer.issuer].filter(Boolean).join(' · ')
      : security
        ? 'Average token price'
        : mint
          ? 'Solana'
          : 'Global market',
    stockToken,
    pricing: !!issuer && price == null && token.isLoading,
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
    refreshChart: () => void history.refetch(),
    chartAt: history.data?.sourceAt ?? history.data?.fetchedAt,
    chartStale: history.data?.stale ?? false,
  }
}
