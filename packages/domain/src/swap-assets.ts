import { CLUSTERS, usdcNetwork } from './clusters'
import { MAINNET_COINS } from './constants'
import { matchesAsset, primaryStockToken, stockMatch, type DiscoveryStock } from './discovery'
import { holdingMoney, shortAddress, tokenAmount } from './format'
import { summarizeWallet, type HoldingView } from './portfolio'
import { isBase58Address } from './scan'

export interface SwapAsset {
  id: string
  mint?: string
  symbol: string
  name: string
  image?: string | null
  issuer?: string
  balance?: string
  usd?: string
}

interface Picker {
  source: string
  currentMint?: string
  currentId?: string | null
  sourceId?: string | null
  query: string
  locale: string
  coins: SwapAsset[]
  stocks: DiscoveryStock[]
  markets: SwapAsset[]
  holdings?: readonly (HoldingView & {
    tradeSource?: boolean
    multiplier?: string | null
  })[]
  paying: boolean
  pricesStale: boolean
  /** The network's USDC: the one that counts as cash here. */
  cash?: string
  /** On Devnet: only what the test desk swaps. */
  only?: ReadonlySet<string>
}

/** Shorten passive swap figures only. Never reparse a label for a quote, Max or approval.
 * Keep up to four decimal places and extend for very small units so they never read as zero. */
export function swapAmount(exact: string): string {
  const [whole, fraction] = exact.split('.')
  if (!fraction || !whole) return exact
  const first = fraction.search(/[1-9]/)
  const places = /^0+$/.test(whole) && first > 0 ? first + 3 : 4
  const digits = fraction.slice(0, places).replace(/0+$/, '')
  return digits ? whole + '.' + digits : whole
}

const coinMints = new Map(Object.entries(MAINNET_COINS).map(([mint, id]) => [id, mint]))

/** Rank before pagination. A ticker is a search term, never an identity or a way to attach a balance. */
export function swapAssets({
  source,
  currentMint,
  currentId,
  sourceId,
  query,
  locale,
  coins,
  stocks,
  markets,
  holdings = [],
  paying,
  pricesStale,
  cash = CLUSTERS.mainnet.usdcMint,
  only,
}: Picker) {
  const blocked = new Set([source, MAINNET_COINS[source], sourceId])
  // The pay leg can only spend from the source account the trade builder uses.
  // Max separately deducts the SOL reserve for this particular pair.
  const eligible = holdings.filter(
    (h) =>
      !h.devnetToken &&
      (!usdcNetwork(h.mint) || h.mint === cash) &&
      (!only || only.has(h.mint)) &&
      !blocked.has(h.mint) &&
      (!paying || (h.tradeSource && h.multiplier)),
  )
  const held = summarizeWallet(eligible, pricesStale ? null : 1).lines.filter(
    (line) => !line.rpcDisagrees && Number(line.shown) > 0 && isBase58Address(line.mint),
  )
  const owned = new Set(held.map((line) => line.mint))
  const issued = new Set(stocks.flatMap((s) => s.solana.map((t) => t.id)))
  const byMint = new Map<string, SwapAsset>()
  const options = new Map<string, SwapAsset>()
  const add = (item: SwapAsset) => {
    if (only && !(item.mint && only.has(item.mint))) return
    if (blocked.has(item.id) || options.has(item.id) || (item.mint && (blocked.has(item.mint) || byMint.has(item.mint)))) return
    if (item.mint) byMint.set(item.mint, item)
    options.set(item.id, item)
  }
  const addCoin = (coin: SwapAsset) => {
    if (issued.has(coin.id)) return
    const mint = coin.mint ?? coinMints.get(coin.id) ?? (currentId === coin.id ? currentMint : undefined)
    if (matchesAsset(query, [coin.name, coin.symbol, mint])) add({ ...coin, mint })
  }
  coins.forEach(addCoin)
  const stockMints = new Set<string>()
  for (const listed of stocks) {
    const stock = only ? { ...listed, solana: listed.solana.filter((t) => only.has(t.mint)) } : listed
    for (const t of stock.solana) stockMints.add(t.mint)
    const { company, explicit } = stockMatch(stock, query)
    if (!explicit && stock.solana.some((t) => t.mint === source)) continue
    const relevant = stock.solana.filter((t) => owned.has(t.mint) || t.mint === currentMint)
    const tokens = explicit ? [explicit] : relevant.length ? relevant : [primaryStockToken(stock.solana)]
    for (const token of tokens) {
      if (!token?.symbol || !isBase58Address(token.mint)) continue
      if (!company && !explicit && !matchesAsset(query, [stock.name, stock.symbol, token.symbol, token.mint, token.issuer])) continue
      add({
        id: token.mint,
        mint: token.mint,
        name: stock.name,
        symbol: token.symbol,
        image: stock.image,
        issuer: token.issuer ?? undefined,
      })
    }
  }
  markets.forEach(addCoin)

  // Wallet order is USD descending, then unpriced holdings by name. Keep the
  // precise mint for holdings outside the small discovery catalog as well.
  const ranked: SwapAsset[] = []
  for (const line of held) {
    const known = byMint.get(line.mint)
    if (!known && (stockMints.has(line.mint) || !matchesAsset(query, [line.name, line.symbol, line.mint]))) continue
    const item = known ?? {
      id: line.mint,
      mint: line.mint,
      name: line.name,
      symbol: line.symbol,
      image: line.image,
      issuer: shortAddress(line.mint),
    }
    options.delete(item.id)
    ranked.push({
      ...item,
      balance: Number(line.shown) < 0.000001 ? '<' + tokenAmount(0.000001, locale) : tokenAmount(line.shown, locale),
      usd: line.value == null ? undefined : holdingMoney(line.value, 'USD', locale),
    })
  }
  return [...ranked, ...options.values()]
}
