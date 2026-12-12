/**
 * CoinGecko market data for every screen, ported from the board (`preview/app/providers.mjs`) with
 * its hard-won fixes kept:
 * - on-chain prices count raw units, so each is divided by its mint's multiplier, applied when the
 *   answer is read, not when it was cached;
 * - 50 addresses per `tokens/multi` call (the Analyst plan; 30 before February 2025);
 * - xStocks spelled the issuer's way (NVDAx, not NVDAX);
 * - PnL counts only the part both bought and sold, and says when it is incomplete;
 * - DEX logos matched by id, then name, then brand.
 *
 * Every answer is `Fresh<T>`: the value with the source's time, our fetch time, the source and
 * whether it is stale.
 */
import {
  CACHE_TTL_MS,
  isBase58Address,
  CoinIdSchema,
  type SearchHit,
  CG_MULTI_MAX_ADDRESSES,
  CG_ONCHAIN_PRICE_MAX_MINTS,
  CG_SIMPLE_PRICE_MAX_IDS,
  FIAT_CURRENCIES,
  type FiatCurrency,
  type Fresh,
  type LivePrice,
} from '@kanjo/domain'
import { pricePerShownToken } from '@kanjo/solana'

import { SOL_MINT, uiMultiplier, type Chain, type MintConfig } from '../chain/service'
import { ProviderError, badRequest } from '../lib/errors'
import { cacheKey } from '../lib/keys'
import type { GetOptions, SnapshotCache } from './cache'
import type { CoinGecko, Priority } from './coingecko'
import { AHEAD, type HotSet } from './hot-set'

export const MAINNET_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
/** Coins the rates feed prices in all eight currencies. `usd-coin` prices every request. */
export const RATE_COINS = ['usd-coin', 'solana', 'jupiter-exchange-solana', 'bonk', 'seeker'] as const
/** The starting watchlist. */
export const WATCH_IDS = ['solana', 'seeker', 'jupiter-exchange-solana', 'bonk'] as const
/** Stocks, funds and treasuries in Explore (CoinGecko RWA ids). */
export const RWA_IDS = [
  'nvidia',
  'apple',
  'tesla',
  'microsoft',
  'alphabet-class-a',
  'invesco-nasdaq-100-etf',
  'spdr-bloomberg-1-3-month-t-bill-etf',
] as const
/** Mainnet mints that are coins in the rates feed. */
export const MAINNET_COINS: Readonly<Record<string, string>> = {
  [MAINNET_USDC]: 'usd-coin',
  [SOL_MINT]: 'solana',
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: 'jupiter-exchange-solana',
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: 'bonk',
  SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: 'seeker',
}
/** Coin ids for mints CoinGecko's platform list maps to more than one coin. */
const PRICE_IDS: Readonly<Record<string, string>> = {
  [SOL_MINT]: 'solana',
  [MAINNET_USDC]: 'usd-coin',
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'tether',
}

const vs = FIAT_CURRENCIES.map((currency) => currency.toLowerCase()).join(',')
const num = (value: unknown): number | null => {
  if (value == null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
const logo = (url: unknown): string | null => (typeof url === 'string' && url && !url.includes('missing') ? url : null)
/** CoinGecko lists xStocks in lowercase; the issuer spells them in capitals plus a lowercase x. */
const xStockSymbol = (symbol: string) => (/x$/i.test(symbol) ? `${symbol.slice(0, -1).toUpperCase()}x` : symbol.toUpperCase())

// ---------- Answer shapes ----------

export interface RateCoin {
  id: string
  symbol: string | null
  name: string | null
  image: string | null
  updatedAt: string | null
  change24h: number | null
  prices: Record<FiatCurrency, number | null>
}

export interface Rates {
  coins: Record<string, RateCoin>
  currencies: readonly FiatCurrency[]
  /** Fiat per 1 USDC, the exact decimal CoinGecko returned: what prices a request (PLAN §2.2). */
  usdc: Record<FiatCurrency, string | null>
  usdcUpdatedAt: string | null
}

export interface MarketCoin {
  id: string
  symbol: string
  name: string
  image: string | null
  price: number | null
  change24h: number | null
  marketCap: number | null
  volume: number | null
  updatedAt: string | null
  sparkline: number[]
}

export interface Pool {
  address: string | null
  name: string
  createdAt: string | null
  liquidity: number | null
  buyers24h?: number | null
  sellers24h?: number | null
  buys24h: number | null
  sells24h: number | null
  change24h: number | null
  volume24h: number | null
  base: { symbol: string | null; image: string | null } | null
  quote: { symbol: string | null; image: string | null } | null
  dex: { id: string; name: string; logo: string | null } | null
}

export interface TokenCheck {
  mint: string
  found: boolean
  name?: string
  symbol?: string
  image?: string | null
  coingeckoId?: string | null
  verified?: boolean
  score?: number | null
  holders?: number | null
  top10?: number | null
  holdersUpdatedAt?: string | null
  authoritiesChecked?: boolean
  mintAuthority?: string | null
  freezeAuthority?: string | null
  honeypot?: string | boolean | null
  developerHolding?: number | null
  /** USD per token as wallets show it (on-chain price ÷ multiplier); null when either is unknown. */
  price?: number | null
  /** The multiplier in force now; null when the mint's config couldn't be read. */
  multiplier?: string | null
  change24h?: number | null
  liquidity?: number | null
  volume24h?: number | null
  marketCap?: number | null
  fdv?: number | null
  oldestPool?: string | null
  buys24h?: number | null
  sells24h?: number | null
  pools?: Pool[]
}

interface TokenDetailRaw {
  priceRaw: number | null
  liquidity: number | null
  volume24h: number | null
  marketCap: number | null
  fdv: number | null
  pools: Pool[]
}

export interface MarketPrice {
  usd: number | null
  change24h: number | null
  id: string | null
  /** `coin`: CoinGecko's coin price. `onchain`: its on-chain price ÷ the mint's multiplier. */
  source: 'coin' | 'onchain'
  updatedAt: string | null
}

export interface TokenMeta {
  mint: string
  symbol: string | null
  name: string | null
  image: string | null
  /** USD per token as wallets show it; null when the price or the multiplier is unknown. */
  priceUsd: number | null
}

/** Combines several answers into one envelope: oldest times, stale if any part is. */
export function combine<T>(value: T, parts: Fresh<unknown>[], source = 'coingecko'): Fresh<T> {
  const oldest = (values: (string | null)[]) => values.filter((at): at is string => at != null).sort()[0] ?? null
  return {
    value,
    sourceAt: oldest(parts.map((part) => part.sourceAt)),
    fetchedAt: oldest(parts.map((part) => part.fetchedAt)) ?? new Date().toISOString(),
    source,
    stale: parts.some((part) => part.stale),
  }
}

export class Market {
  constructor(
    private readonly cg: CoinGecko,
    private readonly cache: SnapshotCache,
    private readonly hot: HotSet,
    private readonly chain: Chain,
  ) {}

  /** A cached CoinGecko read; `hot` keeps it warm while people ask for it. */
  private read<T>(key: string, options: Omit<GetOptions<T>, 'source'> & { source?: string; hot?: boolean }): Promise<Fresh<T>> {
    const full: GetOptions<T> = { source: 'coingecko', ...options }
    if (options.hot) this.hot.demand(key, options.ttlMs * AHEAD, () => this.cache.get(key, { ...full, force: true }))
    return this.cache.get(key, full)
  }

  private call<T>(endpoint: string, path: string, params: Record<string, string> = {}, priority: Priority = 'normal') {
    return this.cg.get<T>(endpoint, path, params, { priority })
  }

  private onchain<T>(endpoint: string, path: string, priority: Priority = 'normal') {
    return this.cg.get<T>(endpoint, path, {}, { onchain: true, priority })
  }

  // ---------- Rates: what prices a request ----------

  async rates(): Promise<Fresh<Rates>> {
    const ids = [...RATE_COINS].sort().join(',')
    type Answer = Record<string, Record<string, number | undefined>>
    const pricesP = this.read<Answer>(cacheKey('cg', 'rates', 'full', ids, vs), {
      ttlMs: CACHE_TTL_MS.prices,
      hot: true,
      waitMs: 4000, // A cold snapshot cannot price a request. Await the shared refresh first.
      stretch: false, // request pricing never waits on a stretched TTL; the rate guard needs it young
      load: async () => {
        const answer = await this.call<Answer>(
          '/simple/price',
          '/simple/price',
          {
            ids,
            vs_currencies: vs,
            include_24hr_change: 'true',
            include_last_updated_at: 'true',
            precision: 'full',
          },
          'rate',
        )
        const usdc = answer['usd-coin']?.last_updated_at
        return { value: answer, sourceAt: usdc ?? null }
      },
    })
    const metaP = this.read<MarketCoin[]>(cacheKey('cg', 'rate-coins', ids), {
      ttlMs: CACHE_TTL_MS.tokenInfo,
      load: async () => ({
        value: (
          await this.call<RawMarket[]>('/coins/markets', '/coins/markets', {
            vs_currency: 'usd',
            ids,
          })
        ).map(toMarketCoin),
      }),
    }).catch(() => null)
    const [prices, meta] = await Promise.all([pricesP, metaP])
    const coins: Record<string, RateCoin> = {}
    for (const id of RATE_COINS) {
      const price = prices.value[id]
      if (!price) continue
      const market = meta?.value.find((entry) => entry.id === id)
      coins[id] = {
        id,
        symbol: market?.symbol ?? null,
        name: market?.name ?? null,
        image: market?.image ?? null,
        updatedAt: price.last_updated_at ? new Date(price.last_updated_at * 1000).toISOString() : null,
        change24h: num(price.usd_24h_change),
        prices: Object.fromEntries(FIAT_CURRENCIES.map((currency) => [currency, num(price[currency.toLowerCase()])])) as Record<
          FiatCurrency,
          number | null
        >,
      }
    }
    const usdcPrices = prices.value['usd-coin'] ?? {}
    const usdc = Object.fromEntries(
      FIAT_CURRENCIES.map((currency) => {
        const value = usdcPrices[currency.toLowerCase()]
        return [currency, typeof value === 'number' && value > 0 ? String(value) : null]
      }),
    ) as Record<FiatCurrency, string | null>
    return {
      ...prices,
      value: {
        coins,
        currencies: FIAT_CURRENCIES,
        usdc,
        usdcUpdatedAt: coins['usd-coin']?.updatedAt ?? null,
      },
    }
  }

  /** Fiat per US dollar, from CoinGecko's BTC-denominated exchange rates. */
  fx(): Promise<Fresh<Record<FiatCurrency, number | null>>> {
    return this.read(cacheKey('cg', 'fx'), {
      ttlMs: CACHE_TTL_MS.fx,
      hot: true,
      load: async () => {
        const { rates } = await this.call<{
          rates: Record<string, { value: number }>
        }>('/exchange_rates', '/exchange_rates')
        const usd = rates.usd?.value
        if (!usd) throw new ProviderError('coingecko', null, 'No USD exchange rate')
        return {
          value: Object.fromEntries(
            FIAT_CURRENCIES.map((currency) => [
              currency,
              rates[currency.toLowerCase()] ? rates[currency.toLowerCase()]!.value / usd : null,
            ]),
          ) as Record<FiatCurrency, number | null>,
        }
      },
    })
  }

  // ---------- Lists and charts ----------

  /** Keep query results apart from wallet data. Solana addresses are case-sensitive. */
  async search(query: string, gate: () => void) {
    type Coin = { id: string; name: string; symbol: string; large: string }
    type Pair = {
      attributes: { address: string; name: string }
      relationships: { base_token: { data: { id: string } } }
    }
    const [coins, pools] = await Promise.allSettled([
      this.read<SearchHit[]>(cacheKey('cg', 'search', query), {
        ttlMs: CACHE_TTL_MS.markets,
        gate,
        load: async () => {
          const { coins } = await this.call<{ coins: Coin[] }>('/search', '/search', { query }, 'discretionary')
          return {
            value: coins
              .filter((c) => CoinIdSchema.safeParse(c.id).success)
              .slice(0, 12)
              .map((c) => ({
                ref: c.id,
                name: c.name,
                symbol: c.symbol.toUpperCase(),
                kind: 'Coin' as const,
                image: c.large || null,
              })),
          }
        },
      }),
      this.read<SearchHit[]>(cacheKey('cg', 'pool-search', query), {
        source: 'coingecko-onchain',
        ttlMs: CACHE_TTL_MS.markets,
        gate,
        load: async () => {
          const { data } = await this.cg.get<{ data: Pair[] }>(
            '/search/pools',
            '/search/pools',
            { query, network: 'solana' },
            { onchain: true, priority: 'discretionary' },
          )
          return {
            value: data
              .flatMap((pair) => {
                const mint = pair.relationships?.base_token?.data?.id?.replace(/^solana_/, '')
                if (!mint || !isBase58Address(mint) || !isBase58Address(pair.attributes.address)) return []
                return [
                  {
                    ref: mint,
                    name: pair.attributes.name,
                    symbol: pair.attributes.name.split(' / ')[0] ?? '',
                    image: null,
                    kind: 'Solana pool' as const,
                    pool: pair.attributes.address,
                  },
                ]
              })
              .slice(0, 8),
          }
        },
      }),
    ])
    if (coins.status === 'rejected' && pools.status === 'rejected') throw coins.reason
    const hits: SearchHit[] = isBase58Address(query)
      ? [
          {
            ref: query,
            name: 'Check this Solana mint',
            kind: 'Mint',
            symbol: query.slice(0, 6) + '…' + query.slice(-4),
            image: null,
          },
        ]
      : []
    for (const part of [coins, pools]) if (part.status === 'fulfilled') hits.push(...part.value.value)
    return {
      hits,
      partial: coins.status === 'rejected' || pools.status === 'rejected',
      stale: [coins, pools].some((r) => r.status === 'fulfilled' && r.value.stale),
    }
  }

  async coin(id: string, gate: () => void) {
    const [listed, prices] = await Promise.all([this.solanaMints().catch(() => null), this.watch([id], gate, false)])
    const value = prices.value[0]
    if (!value) throw badRequest('Coin not found')
    const mint = Object.entries(MAINNET_COINS).find(([, coin]) => coin === id)?.[0] ?? listed?.value[id] ?? null
    return { ...prices, value: { ...value, mint } }
  }

  /** The Solana ecosystem's top coins with 7-day sparklines. */
  markets(): Promise<Fresh<MarketCoin[]>> {
    return this.read(cacheKey('cg', 'markets', 'solana-ecosystem', 14), {
      ttlMs: CACHE_TTL_MS.markets,
      hot: true,
      load: async () => {
        const list = await this.call<RawMarket[]>(
          '/coins/markets',
          '/coins/markets',
          {
            vs_currency: 'usd',
            category: 'solana-ecosystem',
            order: 'market_cap_desc',
            per_page: '14',
            sparkline: 'true',
            price_change_percentage: '24h',
          },
          'discretionary',
        )
        return {
          value: list.map(toMarketCoin),
          sourceAt: latest(list.map((coin) => coin.last_updated)),
        }
      },
    })
  }

  /** A watchlist with sparklines, in the order asked. */
  async watch(ids: readonly string[] = WATCH_IDS, gate?: () => void, hot = true): Promise<Fresh<MarketCoin[]>> {
    const sorted = [...new Set(ids)].sort()
    const answer = await this.read<MarketCoin[]>(cacheKey('cg', 'watch', sorted), {
      ttlMs: CACHE_TTL_MS.markets,
      hot,
      gate,
      load: async () => {
        const list = await this.call<RawMarket[]>('/coins/markets', '/coins/markets', {
          vs_currency: 'usd',
          ids: sorted.join(','),
          sparkline: 'true',
          price_change_percentage: '24h',
        })
        return {
          value: list.map(toMarketCoin),
          sourceAt: latest(list.map((coin) => coin.last_updated)),
        }
      },
    })
    const byId = new Map(answer.value.map((coin) => [coin.id, coin]))
    return {
      ...answer,
      value: ids.map((id) => byId.get(id)).filter((coin): coin is MarketCoin => coin != null),
    }
  }

  chart(
    id: string,
    days: '1' | '7' | '30' | '365',
    gate?: () => void,
  ): Promise<Fresh<{ id: string; days: string; points: [number, number][] }>> {
    const ttlMs = days === '1' ? CACHE_TTL_MS.chart1d : days === '365' ? CACHE_TTL_MS.chart1y : CACHE_TTL_MS.chart30d
    return this.read(cacheKey('cg', 'chart', id, days), {
      ttlMs,
      gate,
      load: async () => {
        const { prices } = await this.call<{ prices: [number, number][] }>(
          '/coins/{id}/market_chart',
          `/coins/${encodeURIComponent(id)}/market_chart`,
          { vs_currency: 'usd', days },
        )
        if (!prices?.length) throw new ProviderError('coingecko', 404, 'No price history')
        const step = Math.max(1, Math.floor(prices.length / 120))
        const points = prices.filter((_, index) => index % step === 0 || index === prices.length - 1)
        return {
          value: { id, days, points },
          sourceAt: points.at(-1)?.[0] ?? null,
        }
      },
    })
  }

  // ---------- Stocks, funds and treasuries ----------

  rwa(id: string, gate?: () => void) {
    return this.read(cacheKey('cg', 'rwa', id), {
      ttlMs: CACHE_TTL_MS.rwa,
      gate,
      load: async () => {
        const data = await this.call<RawRwa>('/rwas/{id}', `/rwas/${encodeURIComponent(id)}`, {
          tokens: 'true',
          tokenized_market_data: 'true',
        })
        const market = data.tokenized_market_data ?? {}
        const solana = (data.tokens ?? []).filter((token) => token.platforms?.solana)
        // CoinGecko lists token symbols in one case; the issuer's spelling is in the mint's Token-2022 metadata.
        const configs = await this.chain
          .mintConfigs(
            'mainnet',
            solana.map((token) => token.platforms!.solana!),
          )
          .catch(() => new Map<string, MintConfig>())
        return {
          value: {
            id: data.id,
            name: data.name,
            symbol: data.symbol?.toUpperCase() ?? null,
            assetType: data.asset_type ?? null,
            image: typeof data.image === 'string' ? data.image : (data.image?.large ?? data.image?.small ?? null),
            tokenCount: data.tokens?.length ?? 0,
            solana: solana.map((token) => ({
              id: token.id,
              symbol: configs.get(token.platforms!.solana!)?.symbol ?? token.symbol?.toUpperCase() ?? null,
              name: token.name ?? null,
              issuer: token.issuer_details?.name ?? null,
              mint: token.platforms!.solana!,
            })),
            market: {
              price: num(market.current_price),
              change24h: num(market.price_change_percentage_24h),
              high24h: num(market.high_24h),
              low24h: num(market.low_24h),
              marketCap: num(market.market_cap),
              volume: num(market.total_volume),
              updatedAt: market.last_updated ?? data.last_updated ?? null,
            },
          },
          sourceAt: market.last_updated ?? data.last_updated ?? null,
        }
      },
    })
  }

  async stocks() {
    const parts = []
    for (const id of RWA_IDS) {
      try {
        parts.push({ id, answer: await this.rwa(id) })
      } catch (error) {
        parts.push({ id, error: (error as Error).message })
      }
    }
    const answered = parts.flatMap((part) => (part.answer ? [part.answer] : []))
    return combine(
      parts.map((part) =>
        part.answer
          ? {
              ...part.answer.value,
              fetchedAt: part.answer.fetchedAt,
              stale: part.answer.stale,
            }
          : { id: part.id, error: 'unavailable' as const },
      ),
      answered,
    )
  }

  // ---------- The token check before buying ----------

  async token(mint: string, gate?: () => void): Promise<Fresh<TokenCheck>> {
    type Info = Record<string, unknown> & {
      holders?: {
        count?: number
        distribution_percentage?: { top_10?: string | number }
        last_updated?: string
      }
    }
    const info = await this.read<Info | null>(cacheKey('cg', 'token-info', mint), {
      ttlMs: CACHE_TTL_MS.tokenInfo,
      gate,
      source: 'coingecko-onchain',
      load: async () => {
        try {
          return {
            value: (
              await this.onchain<{ data: { attributes: Info } }>(
                '/networks/solana/tokens/{mint}/info',
                `/networks/solana/tokens/${mint}/info`,
              )
            ).data.attributes,
          }
        } catch (error) {
          if (error instanceof ProviderError && error.status === 404) return { value: null }
          throw error
        }
      },
    })
    if (!info.value) return { ...info, value: { mint, found: false } }
    const detail = await this.read<TokenDetailRaw>(cacheKey('cg', 'token-v2', mint), {
      ttlMs: CACHE_TTL_MS.token,
      gate,
      source: 'coingecko-onchain',
      load: async () => ({ value: await this.loadTokenDetail(mint) }),
    })
    const config = (await this.chain.mintConfigs('mainnet', [mint]).catch(() => new Map<string, MintConfig>())).get(mint)
    const multiplier = uiMultiplier(config)
    const i = info.value
    const pools = detail.value.pools
    const sum = (field: 'buys24h' | 'sells24h') => pools.length && pools.every((pool) => pool[field] != null) ? pools.reduce((total, pool) => total + pool[field]!, 0) : null
    return combine<TokenCheck>(
      {
        mint,
        found: true,
        name: String(i.name ?? ''),
        symbol: String(i.symbol ?? ''),
        image: logo(i.image_url),
        coingeckoId: (i.coingecko_coin_id as string | null) ?? null,
        verified: i.gt_verified === true,
        score: num(i.gt_score),
        holders: num(i.holders?.count),
        top10: num(i.holders?.distribution_percentage?.top_10),
        holdersUpdatedAt: i.holders?.last_updated ?? null,
        authoritiesChecked: config?.isMint === true,
        mintAuthority: config?.mintAuthority ?? null,
        freezeAuthority: config?.freezeAuthority ?? null,
        honeypot: (i.is_honeypot as string | boolean | null) ?? null,
        developerHolding: num(i.developer_holding_percentage),
        price: pricePerShownToken(detail.value.priceRaw, multiplier),
        multiplier,
        change24h: pools[0]?.change24h ?? null,
        liquidity: detail.value.liquidity,
        volume24h: detail.value.volume24h,
        marketCap: detail.value.marketCap,
        fdv: detail.value.fdv,
        oldestPool:
          pools
            .map((pool) => pool.createdAt)
            .filter((at): at is string => at != null)
            .sort()[0] ?? null,
        buys24h: pools.length ? sum('buys24h') : null,
        sells24h: pools.length ? sum('sells24h') : null,
        pools,
      },
      [info, detail],
      'coingecko-onchain',
    )
  }

  private async loadTokenDetail(mint: string): Promise<TokenDetailRaw> {
    const detail = await this.onchain<RawTokenDetail>('/networks/solana/tokens/{mint}', `/networks/solana/tokens/${mint}?include=top_pools`)
    const token = detail.data.attributes
    const included = (detail.included ?? []).filter((entry) => entry.type === 'pool')
    const pools: Pool[] = included.map(({ attributes: pool }) => ({
      address: pool.address ?? null,
      name: pool.name,
      createdAt: pool.pool_created_at ?? null,
      liquidity: num(pool.reserve_in_usd),
      buyers24h: pool.transactions?.h24?.buyers ?? null,
      sellers24h: pool.transactions?.h24?.sellers ?? null,
      buys24h: pool.transactions?.h24?.buys ?? null,
      sells24h: pool.transactions?.h24?.sells ?? null,
      change24h: num(pool.price_change_percentage?.h24),
      volume24h: num(pool.volume_usd?.h24),
      base: null,
      quote: null,
      dex: null,
    }))
    try {
      const addresses = pools
        .map((pool) => pool.address)
        .filter((a): a is string => a != null)
        .slice(0, 3)
      const marks = new Map((await this.poolDetails(addresses)).map((pool) => [pool.address, pool]))
      for (const pool of pools) {
        const mark = pool.address ? marks.get(pool.address) : undefined
        if (mark)
          Object.assign(pool, {
            base: mark.base,
            quote: mark.quote,
            dex: mark.dex,
          })
      }
    } catch {
      // Marks unavailable: the rows show names only.
    }
    return {
      priceRaw: num(token.price_usd),
      liquidity: num(token.total_reserve_in_usd),
      volume24h: num(token.volume_usd?.h24),
      marketCap: num(token.market_cap_usd),
      fdv: num(token.fdv_usd),
      pools,
    }
  }

  /** Pools with both tokens' logos and the exchange's logo. */
  async poolDetails(addresses: readonly string[]): Promise<Pool[]> {
    if (!addresses.length) return []
    const answer = await this.read<Pool[]>(cacheKey('cg', 'pools', addresses), {
      ttlMs: CACHE_TTL_MS.token,
      source: 'coingecko-onchain',
      load: async () => {
        const sorted = [...new Set(addresses)].sort()
        const raw = await this.onchain<RawPools>(
          '/networks/solana/pools/multi/{addresses}',
          `/networks/solana/pools/multi/${sorted.join(',')}?include=base_token,quote_token,dex`,
        )
        const included = new Map((raw.included ?? []).map((entry) => [`${entry.type}:${entry.id}`, entry.attributes]))
        const pools: Pool[] = []
        for (const pool of raw.data) {
          const side = (key: 'base_token' | 'quote_token') => {
            const token = included.get(`token:${pool.relationships[key]?.data?.id}`)
            return {
              symbol: (token?.symbol as string | undefined) ?? null,
              image: logo(token?.image_url),
            }
          }
          const dexId = pool.relationships.dex?.data?.id ?? 'unknown'
          const dexName = (included.get(`dex:${dexId}`)?.name as string | undefined) ?? dexId
          pools.push({
            address: pool.attributes.address ?? null,
            name: pool.attributes.name,
            createdAt: pool.attributes.pool_created_at ?? null,
            liquidity: num(pool.attributes.reserve_in_usd),
            buys24h: null,
            sells24h: null,
            change24h: null,
            volume24h: null,
            base: side('base_token'),
            quote: side('quote_token'),
            dex: {
              id: dexId,
              name: dexName,
              logo: await this.exchangeLogo(dexId, dexName),
            },
          })
        }
        return { value: pools }
      },
    })
    return answer.value
  }

  /**
   * GeckoTerminal names the exchange but carries no logo; CoinGecko's exchange record does. Ids don't
   * always match (meteora-dlmm there, meteora here), so match by id, then name, then brand.
   */
  private async exchangeLogo(id: string, name: string): Promise<string | null> {
    try {
      const found = await this.read<string | null>(cacheKey('cg', 'exchange-logo', id), {
        ttlMs: CACHE_TTL_MS.logos,
        load: async () => {
          try {
            return {
              value: logo((await this.call<{ image?: string }>('/exchanges/{id}', `/exchanges/${encodeURIComponent(id)}`)).image),
            }
          } catch (error) {
            if (!(error instanceof ProviderError) || error.status !== 404) throw error
          }
          const list = await this.read<{ id: string; name: string }[]>(cacheKey('cg', 'exchanges-list'), {
            ttlMs: CACHE_TTL_MS.logos,
            load: async () => ({
              value: await this.call<{ id: string; name: string }[]>('/exchanges/list', '/exchanges/list'),
            }),
          })
          const normal = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
          const brand = normal(name.split(/[\s(]/)[0] ?? name)
          const match =
            list.value.find((entry) => normal(entry.name) === normal(name)) ??
            list.value.find((entry) => normal(entry.id) === brand || normal(entry.name) === brand)
          return {
            value: match
              ? logo((await this.call<{ image?: string }>('/exchanges/{id}', `/exchanges/${encodeURIComponent(match.id)}`)).image)
              : null,
          }
        },
      })
      return found.value
    } catch {
      return null
    }
  }

  /** The biggest holders of a mint (CoinGecko labels some: exchanges, pools). */
  holders(mint: string, gate?: () => void) {
    return this.read(cacheKey('cg', 'holders', mint), {
      ttlMs: CACHE_TTL_MS.holders,
      gate,
      source: 'coingecko-onchain',
      load: async () => {
        const answer = await this.onchain<{
          data: {
            attributes: { last_updated_at?: string; holders?: RawHolder[] }
          }
        }>('/networks/solana/tokens/{mint}/top_holders', `/networks/solana/tokens/${mint}/top_holders?holders=10`)
        const data = answer.data.attributes
        return {
          value: {
            mint,
            updatedAt: data.last_updated_at ?? null,
            holders: (data.holders ?? []).map((holder) => ({
              rank: holder.rank,
              address: holder.address,
              label: holder.label || null,
              percentage: num(holder.percentage),
              valueUsd: num(holder.value),
            })),
          },
          sourceAt: data.last_updated_at ?? null,
        }
      },
    })
  }

  /**
   * A wallet's profit and loss from CoinGecko's on-chain trade data, at average cost. CoinGecko counts
   * tokens that arrived another way (a transfer, an airdrop) as free, so realised PnL here counts only
   * what was both bought and sold: matched amount × (average sell − average buy). Tokens never bought
   * are left out and counted, unknown values stay null (never 0), and `complete` says whether every
   * page and every figure was there (pre-mortem #15).
   */
  pnl(owner: string, gate?: () => void) {
    return this.read(cacheKey('cg', 'pnl', 'v4', owner), {
      ttlMs: CACHE_TTL_MS.pnl,
      gate,
      source: 'coingecko-onchain',
      load: async () => {
        let stats: RawPnlStat[] = []
        let total = 0
        let pagesComplete = false
        for (let page = 1; page <= 5; page += 1) {
          const answer = await this.onchain<{
            data?: {
              attributes?: {
                total_tokens?: number
                token_stats?: RawPnlStat[]
              }
            }
          }>('/wallets/{owner}/pnl', `/wallets/${owner}/pnl?networks=solana&per_page=200&page=${page}`)
          const attributes = answer.data?.attributes ?? {}
          total = attributes.total_tokens ?? 0
          const batch = attributes.token_stats ?? []
          stats = stats.concat(batch)
          if (!batch.length || stats.length >= total) {
            pagesComplete = true
            break
          }
        }
        const bought = stats.filter((stat) => (stat.total_buy_count ?? 0) > 0 && (num(stat.total_buy_token_amount) ?? 0) > 0)
        const tokens = bought.map((stat) => {
          const buys = num(stat.total_buy_token_amount)
          const sells = num(stat.total_sell_token_amount) ?? 0
          const avgBuy = num(stat.average_buy_price_usd)
          const avgSell = num(stat.average_sell_price_usd)
          const matched = buys == null ? null : Math.min(sells, buys)
          return {
            mint: stat.address,
            symbol: stat.symbol ?? null,
            /** Average cost per whole token, for the cost basis of what's still held (Portfolio). */
            averageBuyUsd: avgBuy,
            realizedUsd:
              matched == null ? null : matched === 0 ? 0 : avgBuy != null && avgSell != null ? matched * (avgSell - avgBuy) : null,
            unrealizedUsd: num(stat.unrealized_pnl_usd),
            unmatchedSales: buys != null && sells > buys * 1.001,
          }
        })
        const known = (values: (number | null)[]) =>
          values.every((value) => value != null) ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null
        const realized = tokens.map((token) => token.realizedUsd)
        const unrealized = tokens.map((token) => token.unrealizedUsd)
        return {
          value: {
            owner,
            cluster: 'mainnet' as const,
            traded: Math.max(total, stats.length),
            counted: tokens.length,
            neverBought: stats.length - bought.length,
            unmatched: tokens.filter((token) => token.unmatchedSales).length,
            /** Every page read and every counted token's figures known. */
            complete: pagesComplete && realized.every((v) => v != null) && unrealized.every((v) => v != null),
            realizedUsd: known(realized),
            unrealizedUsd: known(unrealized),
            /** Sums of the figures that are known, for a partial total the screen labels as partial. */
            realizedKnownUsd: realized.reduce<number>((sum, value) => sum + (value ?? 0), 0),
            unrealizedKnownUsd: unrealized.reduce<number>((sum, value) => sum + (value ?? 0), 0),
            tokens,
          },
        }
      },
    })
  }

  /**
   * USD prices for coins with viewers that the live socket can't stream (past its 10 slots, or while
   * it reconnects): the 30 s REST fallback, marked `source: coingecko`.
   */
  coinPrices(ids: readonly string[], gate?: () => void): Promise<Fresh<Record<string, LivePrice>>> {
    const sorted = [...new Set(ids)].sort().slice(0, CG_SIMPLE_PRICE_MAX_IDS)
    return this.read(cacheKey('cg', 'coin-prices', sorted), {
      ttlMs: CACHE_TTL_MS.prices,
      persist: false,
      gate,
      load: async () => {
        const answer = await this.call<Record<string, { usd?: number; usd_24h_change?: number; last_updated_at?: number }>>(
          '/simple/price',
          '/simple/price',
          {
            ids: sorted.join(','),
            vs_currencies: 'usd',
            include_24hr_change: 'true',
            include_last_updated_at: 'true',
          },
        )
        const prices: Record<string, LivePrice> = {}
        for (const id of sorted) {
          const entry = answer[id]
          if (entry?.usd == null) continue
          prices[id] = {
            id,
            usd: entry.usd,
            change24h: num(entry.usd_24h_change),
            at: new Date((entry.last_updated_at ?? Date.now() / 1000) * 1000).toISOString(),
            source: 'coingecko',
          }
        }
        return { value: prices }
      },
    })
  }

  // ---------- Prices by mint ----------

  /** Every CoinGecko coin with a Solana mint (one call, kept a day). */
  solanaMints() {
    return this.read<Record<string, string>>(cacheKey('cg', 'coins-solana-mints'), {
      ttlMs: CACHE_TTL_MS.coinsList,
      load: async () => {
        const list = await this.call<{ id: string; platforms?: Record<string, string> }[]>('/coins/list', '/coins/list', {
          include_platform: 'true',
        })
        return {
          value: Object.fromEntries(list.filter((coin) => coin.platforms?.solana).map((coin) => [coin.id, coin.platforms!.solana!])),
        }
      },
    })
  }

  /**
   * CoinGecko's USD price per token as wallets show it. A mint CoinGecko lists as a coin takes the
   * coin price; any other takes its on-chain price ÷ the mint's multiplier (applied now).
   */
  async marketPrices(mints: readonly string[], gate?: () => void): Promise<Fresh<Record<string, MarketPrice>>> {
    const list = [...new Set(mints)].sort().slice(0, CG_ONCHAIN_PRICE_MAX_MINTS)
    if (!list.length) throw badRequest('No mints')
    interface Raw {
      coins: Record<
        string,
        {
          usd: number
          change24h: number | null
          id: string
          updatedAt: string | null
        }
      >
      onchain: Record<string, number>
      onchainAt: string
    }
    const answer = await this.read<Raw>(cacheKey('cg', 'market-prices', list), {
      ttlMs: CACHE_TTL_MS.prices,
      hot: true,
      gate,
      load: async () => {
        const { value: byId } = await this.solanaMints()
        const idFor = new Map<string, string>()
        for (const [id, mint] of Object.entries(byId)) if (!idFor.has(mint)) idFor.set(mint, id)
        for (const [mint, id] of Object.entries(PRICE_IDS)) idFor.set(mint, id)
        const listed = list.filter((mint) => idFor.has(mint))
        const unlisted = list.filter((mint) => !idFor.has(mint))
        const raw: Raw = {
          coins: {},
          onchain: {},
          onchainAt: new Date().toISOString(),
        }
        if (listed.length) {
          const ids = [...new Set(listed.map((mint) => idFor.get(mint)!))].sort()
          const prices = await this.call<
            Record<
              string,
              {
                usd?: number
                usd_24h_change?: number
                last_updated_at?: number
              }
            >
          >('/simple/price', '/simple/price', {
            ids: ids.join(','),
            vs_currencies: 'usd',
            include_24hr_change: 'true',
            include_last_updated_at: 'true',
          })
          for (const mint of listed) {
            const entry = prices[idFor.get(mint)!]
            if (entry?.usd != null)
              raw.coins[mint] = {
                usd: entry.usd,
                change24h: num(entry.usd_24h_change),
                id: idFor.get(mint)!,
                updatedAt: entry.last_updated_at ? new Date(entry.last_updated_at * 1000).toISOString() : null,
              }
          }
        }
        if (unlisted.length) {
          const prices = await this.onchain<{
            data?: {
              attributes?: { token_prices?: Record<string, string | null> }
            }
          }>('/simple/networks/solana/token_price/{mints}', `/simple/networks/solana/token_price/${unlisted.join(',')}`)
          for (const mint of unlisted) {
            const value = num(prices.data?.attributes?.token_prices?.[mint])
            if (value != null) raw.onchain[mint] = value
          }
        }
        return { value: raw }
      },
    })
    const onchainMints = Object.keys(answer.value.onchain)
    const configs = onchainMints.length
      ? await this.chain.mintConfigs('mainnet', onchainMints).catch(() => new Map<string, MintConfig>())
      : new Map<string, MintConfig>()
    const prices: Record<string, MarketPrice> = {}
    for (const [mint, coin] of Object.entries(answer.value.coins))
      prices[mint] = {
        usd: coin.usd,
        change24h: coin.change24h,
        id: coin.id,
        source: 'coin',
        updatedAt: coin.updatedAt,
      }
    for (const [mint, raw] of Object.entries(answer.value.onchain)) {
      const config = configs.get(mint)
      prices[mint] = {
        usd: pricePerShownToken(raw, uiMultiplier(config)),
        change24h: null,
        id: null,
        source: 'onchain',
        updatedAt: answer.value.onchainAt,
      }
    }
    return { ...answer, value: prices }
  }

  /** Names, logos and prices for tokens outside the rates feed, 50 addresses a call. */
  async tokenMeta(mints: readonly string[]): Promise<Map<string, TokenMeta>> {
    const sorted = [...new Set(mints)].sort()
    const found = new Map<string, TokenMeta>()
    const configs = sorted.length
      ? await this.chain.mintConfigs('mainnet', sorted).catch(() => new Map<string, MintConfig>())
      : new Map<string, MintConfig>()
    for (let start = 0; start < sorted.length; start += CG_MULTI_MAX_ADDRESSES) {
      const list = sorted.slice(start, start + CG_MULTI_MAX_ADDRESSES)
      const answer = await this.read<
        {
          mint: string
          symbol: string | null
          name: string | null
          image: string | null
          priceRaw: number | null
        }[]
      >(cacheKey('cg', 'tokens-multi', list), {
        ttlMs: CACHE_TTL_MS.token,
        source: 'coingecko-onchain',
        load: async () => {
          const raw = await this.onchain<{
            data: {
              attributes: {
                address: string
                symbol?: string
                name?: string
                image_url?: string
                price_usd?: string | null
              }
            }[]
          }>('/networks/solana/tokens/multi/{mints}', `/networks/solana/tokens/multi/${list.join(',')}`)
          return {
            value: raw.data.map(({ attributes: token }) => ({
              mint: token.address,
              symbol: token.symbol ?? null,
              name: token.name ?? null,
              image: logo(token.image_url),
              priceRaw: num(token.price_usd),
            })),
          }
        },
      })
      for (const token of answer.value) {
        const config = configs.get(token.mint)
        found.set(token.mint, {
          mint: token.mint,
          symbol: config?.symbol ?? token.symbol,
          name: token.name,
          image: token.image,
          priceUsd: pricePerShownToken(token.priceRaw, uiMultiplier(config)),
        })
      }
    }
    return found
  }

  // ---------- Stock baskets ----------

  /** What a basket can hold: CoinGecko's xStocks category with each token's Solana mint. */
  async basketUniverse() {
    const [mints, markets] = await Promise.all([
      this.solanaMints(),
      this.read<RawMarket[]>(cacheKey('cg', 'markets', 'xstocks-ecosystem', 100), {
        ttlMs: CACHE_TTL_MS.markets,
        load: async () => ({
          value: await this.call<RawMarket[]>(
            '/coins/markets',
            '/coins/markets',
            {
              vs_currency: 'usd',
              category: 'xstocks-ecosystem',
              order: 'market_cap_desc',
              per_page: '100',
              price_change_percentage: '30d,1y',
            },
            'discretionary',
          ),
        }),
      }),
    ])
    const value = markets.value
      .filter((coin) => mints.value[coin.id] && coin.current_price != null)
      .map((coin) => ({
        id: coin.id,
        name: coin.name.replace(/\s*xStocks?$/i, '').trim(),
        symbol: xStockSymbol(coin.symbol),
        image: coin.image ?? null,
        mint: mints.value[coin.id]!,
        price: num(coin.current_price),
        marketCap: num(coin.market_cap),
        change24h: num(coin.price_change_percentage_24h),
        change30d: num(coin.price_change_percentage_30d_in_currency),
        change1y: num(coin.price_change_percentage_1y_in_currency),
        updatedAt: coin.last_updated ?? null,
      }))
    // The mint directory is refreshed daily. Its age is separate from the displayed market quotes.
    return { ...combine(value, [markets]), mintDirectoryAt: mints.fetchedAt, directoryStale: mints.stale }
  }

  /**
   * How a basket would have done: $100 split at these weights on the first day every stock had a
   * price, then held. Hypothetical: no fees, slippage or dividends.
   */
  async basketHistory(legs: { id: string; weight: number }[], days: '30' | '365', gate?: () => void) {
    const charts = []
    for (const leg of legs) charts.push(await this.chart(leg.id, days, gate))
    const series = charts.map((chart) => chart.value.points)
    if (series.some((points) => points.length < 2)) throw new ProviderError('coingecko', 404, 'Not enough price history')
    const start = Math.max(...series.map((points) => points[0]![0]))
    const priceAt = (points: [number, number][], time: number) => {
      let found = points[0]![1]
      for (const [at, value] of points) {
        if (at > time) break
        found = value
      }
      return found
    }
    const commonEnd = Math.min(...series.map((points) => points.at(-1)![0]))
    const longest = series.reduce((a, b) => (b.length > a.length ? b : a))
    const grid = [...new Set([start, ...longest.map(([time]) => time).filter((time) => time > start && time < commonEnd), commonEnd])]
    if (commonEnd <= start || series.some(points => points.some(([, price]) => !Number.isFinite(price) || price <= 0)))
      throw new ProviderError('coingecko', 404, 'No overlapping price history')
    const total = legs.reduce((sum, leg) => sum + leg.weight, 0)
    const base = series.map((points) => priceAt(points, start))
    const points = grid.map(
      (time) =>
        [time, 100 * legs.reduce((sum, leg, index) => sum + (leg.weight / total) * (priceAt(series[index]!, time) / base[index]!), 0)] as [
          number,
          number,
        ],
    )
    const end = grid.at(-1) ?? start
    return combine(
      {
        days,
        start,
        end,
        points,
        // The youngest stock started trading after the span began, so the line starts later than asked.
        trimmed: start - (end - Number(days) * 86_400_000) > 3 * 86_400_000,
        legs: legs.map((leg, index) => ({
          id: leg.id,
          change: priceAt(series[index]!, end) / base[index]! - 1,
        })),
      },
      charts,
    )
  }
}

// ---------- CoinGecko's raw shapes (only the fields read) ----------

interface RawMarket {
  id: string
  symbol: string
  name: string
  image?: string
  current_price?: number | null
  price_change_percentage_24h?: number | null
  price_change_percentage_30d_in_currency?: number | null
  price_change_percentage_1y_in_currency?: number | null
  market_cap?: number | null
  total_volume?: number | null
  last_updated?: string | null
  sparkline_in_7d?: { price?: number[] }
}

interface RawRwa {
  id: string
  name: string
  symbol?: string
  asset_type?: string
  image?: { large?: string; small?: string } | string
  last_updated?: string
  tokens?: {
    id: string
    symbol?: string
    name?: string
    issuer_details?: { name?: string }
    platforms?: { solana?: string }
  }[]
  tokenized_market_data?: {
    current_price?: number
    price_change_percentage_24h?: number
    high_24h?: number
    low_24h?: number
    market_cap?: number
    total_volume?: number
    last_updated?: string
  }
}

interface RawTokenDetail {
  data: {
    attributes: {
      price_usd?: string | null
      total_reserve_in_usd?: string | null
      volume_usd?: { h24?: string }
      market_cap_usd?: string | null
      fdv_usd?: string | null
    }
  }
  included?: {
    type: string
    attributes: {
      address?: string
      name: string
      pool_created_at?: string
      reserve_in_usd?: string
      transactions?: { h24?: { buys?: number; sells?: number; buyers?: number; sellers?: number } }
      price_change_percentage?: { h24?: string }
      volume_usd?: { h24?: string }
    }
  }[]
}

interface RawPools {
  data: {
    attributes: {
      address?: string
      name: string
      pool_created_at?: string
      reserve_in_usd?: string
    }
    relationships: Record<string, { data?: { id?: string } } | undefined>
  }[]
  included?: {
    type: string
    id: string
    attributes: Record<string, unknown>
  }[]
}

interface RawHolder {
  rank: number
  address: string
  label?: string | null
  percentage?: string | null
  value?: string | null
}

interface RawPnlStat {
  address: string
  symbol?: string
  total_buy_count?: number
  total_buy_token_amount?: string | null
  total_sell_token_amount?: string | null
  average_buy_price_usd?: string | null
  average_sell_price_usd?: string | null
  unrealized_pnl_usd?: string | null
}

function toMarketCoin(coin: RawMarket): MarketCoin {
  return {
    id: coin.id,
    symbol: coin.symbol.toUpperCase(),
    name: coin.name,
    image: coin.image ?? null,
    price: num(coin.current_price),
    change24h: num(coin.price_change_percentage_24h),
    marketCap: num(coin.market_cap),
    volume: num(coin.total_volume),
    updatedAt: coin.last_updated ?? null,
    sparkline: (coin.sparkline_in_7d?.price ?? []).filter((_, index) => index % 4 === 0),
  }
}

function latest(times: (string | null | undefined)[]): string | null {
  return (
    times
      .filter((at): at is string => typeof at === 'string')
      .sort()
      .at(-1) ?? null
  )
}
