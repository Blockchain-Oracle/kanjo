/**
 * A wallet's holdings as screens show them (S01 check 8): exact amounts from our RPC, the Token-2022
 * multiplier applied now from the mint's cached raw config and checked against RPC's own
 * `uiAmountString`, then names, logos and USD prices from CoinGecko. Market data is Mainnet data on
 * both clusters (PLAN §2.1); on Devnet USDC and SOL map to coins, the test desk's twins carry the
 * stock or coin they stand for (chain/desk.ts), and any other mint is a Devnet token with no price. An RPC failure fails the answer (502); a CoinGecko failure only leaves
 * prices out.
 */
import { CLUSTERS, type ClusterId, type Fresh } from '@kanjo/domain'
import { multiplierChangesAt, rawToShown } from '@kanjo/solana'

import { MAINNET_COINS, type TokenMeta } from '../market/service'
import type { Services } from '../services'
import { deskAssets, type DeskAsset } from './desk'
import { INTEREST_BEARING, SOL_MINT, TOKEN_PROGRAM, TOKEN_2022_PROGRAM, uiMultiplier, type MintConfig } from './service'

export interface Holding {
  mint: string
  /** On Devnet: the token that holds this asset, when `mint` is the Mainnet stock or coin it stands for. */
  twin?: string
  /** Whether this balance is in the account debited by a trade. */
  tradeSource?: boolean
  program: 'native' | 'token' | 'token-2022'
  /** The token account (null for SOL, and for Devnet USDC before the wallet has its account). */
  account: string | null
  /** Base units, exact. */
  raw: string
  decimals: number
  /** The amount wallets show: raw × the multiplier in force now; null when the mint's config is unknown. */
  shown: string | null
  /**
   * How `shown` was worked out: `raw` (SOL and classic tokens), `multiplier` (Token-2022, the scaled
   * multiplier applied by us), `rpc` (an interest-bearing mint: interest accrues every second, so the
   * chain's own figure at this slot is the exact one), or null when unknown.
   */
  shownFrom: 'raw' | 'multiplier' | 'rpc' | null
  /** RPC's `uiAmountString` for the same account and slot. */
  rpcShown: string | null
  /** Whether our `shown` equals `rpcShown` (null when either is missing, or `shown` is RPC's). */
  matchesRpc: boolean | null
  multiplier: string | null
  multiplierChangesAt: string | null
  symbol: string | null
  name: string | null
  image: string | null
  coinId: string | null
  priceUsd: number | null
  priceSource: 'coingecko' | 'coingecko-onchain' | null
  priceAt: string | null
  valueUsd: number | null
  /** CoinGecko's price change over 24 hours, in percent. */
  change24h?: number | null
  /** On Devnet: a test token with no market value of its own. */
  devnetToken: boolean
}

export interface Holdings {
  owner: string
  cluster: ClusterId
  tradeReserveLamports?: string
  tradeWrapLamports?: string
  tradeAccountBudget?: string
  slot: string
  holdings: Holding[]
  /** Where the names and prices came from, with their own age. */
  prices: { source: 'coingecko'; fetchedAt: string | null; stale: boolean; available: boolean }
}

export async function readHoldings(
  s: Services,
  cluster: ClusterId,
  owner: string,
): Promise<Fresh<Holdings>> {
  const { chain, market } = s
  const raw = await chain.holdings(cluster, owner)
  const desk =
    cluster === 'devnet' && raw.value.tokens.length ? await deskAssets(s).catch(() => new Map<string, DeskAsset>()) : null
  const twins = new Map([...(desk?.values() ?? [])].filter((asset) => asset.twin !== asset.mint).map((asset) => [asset.twin, asset]))
  const now = Date.now()
  const t22 = raw.value.tokens.filter((token) => token.program === 'token-2022').map((token) => token.mint)
  const configs = t22.length ? await chain.mintConfigs(cluster, t22) : new Map<string, MintConfig>()

  const coinFor = (mint: string): string | null => {
    if (mint === SOL_MINT) return 'solana'
    if (cluster === 'mainnet') return MAINNET_COINS[mint] ?? null
    return mint === CLUSTERS.devnet.usdcMint ? 'usd-coin' : null
  }

  // Coin prices and names from the rates feed; anything else on Mainnet from on-chain data.
  const rates = await market.rates().catch(() => null)
  const unknownMainnet = cluster === 'mainnet' ? raw.value.tokens.filter((token) => !coinFor(token.mint)).map((token) => token.mint) : []
  let meta = new Map<string, TokenMeta>()
  let metaOk = true
  if (unknownMainnet.length) {
    try {
      meta = await market.tokenMeta(unknownMainnet)
    } catch {
      metaOk = false
    }
  }

  // SOL sales temporarily fund a wrapped account and may open the USDC account.
  // Leave a conservative 0.0001 SOL fee cushion. The actual costs come from simulation.
  // A swap into a new Token-2022 account can require more space than a classic
  // token account. Budget for extensions here and verify actual rent in previewDeltas.
  const [reserve, accountBudget] =
    cluster === 'mainnet'
      ? await Promise.all([
          chain.rentForTokenAccount(cluster).catch(() => null),
          chain.rentForTokenAccount(cluster, 256n).catch(() => null),
        ])
      : [null, null]
  // The stocks aren't in the rates feed; CoinGecko's xStocks list has their day.
  const stocks = raw.value.tokens.some((token) => twins.has(token.mint) || token.program === 'token-2022')
    ? await market.basketUniverse().catch(() => null)
    : null
  const days = new Map(stocks?.value.map((stock) => [stock.mint, stock.change24h]))
  const holdings: Holding[] = []
  const solCoin = rates?.value.coins.solana
  holdings.push(
    priced(
      {
        mint: SOL_MINT,
        program: 'native',
        tradeSource: true,
        account: null,
        raw: raw.value.lamports,
        decimals: 9,
        shown: rawToShown(BigInt(raw.value.lamports), 9),
        shownFrom: 'raw',
        rpcShown: null,
        matchesRpc: null,
        multiplier: '1',
        multiplierChangesAt: null,
        symbol: 'SOL',
        name: 'Solana',
        image: solCoin?.image ?? null,
        coinId: 'solana',
        change24h: solCoin?.change24h ?? null,
        devnetToken: false,
      },
      solCoin ? { usd: solCoin.prices.USD, at: solCoin.updatedAt, source: 'coingecko' } : null,
    ),
  )

  for (const token of raw.value.tokens) {
    const config = configs.get(token.mint)
    let multiplier: string | null = '1'
    let changesAt: string | null = null
    let shownFrom: Holding['shownFrom'] = 'raw'
    let shown: string | null = null
    if (token.program === 'token-2022') {
      multiplier = uiMultiplier(config, now)
      changesAt = multiplier && config ? multiplierChangesAt(config.scaled, now) : null
      if (multiplier) shownFrom = 'multiplier'
      else if (config?.extensions.includes(INTEREST_BEARING) && token.rpcShown != null) {
        shownFrom = 'rpc'
        shown = token.rpcShown
      } else shownFrom = null
    }
    if (multiplier) shown = rawToShown(BigInt(token.raw), token.decimals, multiplier)
    const stands = twins.get(token.mint)
    const coinId = stands?.coinId ?? coinFor(token.mint)
    const coin = coinId ? rates?.value.coins[coinId] : undefined
    const tokenMeta = meta.get(token.mint)
    const devnetToken = cluster === 'devnet' && !coinId
    holdings.push(
      priced(
        {
          mint: stands?.mint ?? token.mint,
          twin: stands?.twin,
          program: token.program,
          account: token.account,
          tradeSource:
            token.account ===
            (await chain.associatedTokenAccount(owner, token.mint, token.program === 'token-2022' ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM)),
          raw: token.raw,
          decimals: token.decimals,
          shown,
          shownFrom,
          rpcShown: token.rpcShown,
          matchesRpc: shownFrom !== 'rpc' && shown != null && token.rpcShown != null ? shown === token.rpcShown : null,
          multiplier,
          multiplierChangesAt: changesAt,
          symbol:
            stands?.symbol ??
            coin?.symbol ??
            tokenMeta?.symbol ??
            config?.symbol ??
            (cluster === 'devnet' && token.mint === CLUSTERS.devnet.usdcMint ? 'USDC' : null),
          name: stands?.name ?? coin?.name ?? tokenMeta?.name ?? config?.name ?? (devnetToken ? 'Devnet token' : null),
          image: stands?.image ?? coin?.image ?? tokenMeta?.image ?? null,
          coinId,
          change24h: coin?.change24h ?? days.get(stands?.mint ?? token.mint) ?? null,
          devnetToken,
        },
        stands
          ? { usd: stands.usd, at: stands.at, source: 'coingecko' }
          : coin
            ? { usd: coin.prices.USD, at: coin.updatedAt, source: 'coingecko' }
            : tokenMeta?.priceUsd != null
            ? { usd: tokenMeta.priceUsd, at: null, source: 'coingecko-onchain' }
            : null,
      ),
    )
  }

  // On Devnet the USDC line stays even before the wallet has a USDC account (the board keeps it at
  // zero), so Home shows the test USDC that requests are paid in is still to come.
  const devnetUsdc = CLUSTERS.devnet.usdcMint
  if (cluster === 'devnet' && !holdings.some((holding) => holding.mint === devnetUsdc)) {
    const usdc = rates?.value.coins['usd-coin']
    holdings.push(
      priced(
        {
          mint: devnetUsdc,
          program: 'token',
          account: null,
          raw: '0',
          decimals: CLUSTERS.devnet.usdcDecimals,
          shown: '0',
          shownFrom: 'raw',
          rpcShown: null,
          matchesRpc: null,
          multiplier: '1',
          multiplierChangesAt: null,
          symbol: usdc?.symbol ?? 'USDC',
          name: usdc?.name ?? 'USDC',
          image: usdc?.image ?? null,
          coinId: 'usd-coin',
          change24h: usdc?.change24h ?? null,
          devnetToken: false,
        },
        usdc ? { usd: usdc.prices.USD, at: usdc.updatedAt, source: 'coingecko' } : null,
      ),
    )
  }

  return {
    ...raw,
    value: {
      owner,
      cluster,
      slot: raw.value.slot,
      holdings,
      // Leave room for both temporary SOL wrapping and USDC routing accounts.
      tradeWrapLamports: reserve ? String(2n * BigInt(reserve) + 100000n) : undefined,
      tradeAccountBudget: accountBudget ?? undefined,
      // The test desk pays every fee, so nothing has to stay behind for one.
      tradeReserveLamports: cluster === 'devnet' ? '0' : reserve
        ? String(BigInt(reserve) * (holdings.some((h) => h.tradeSource && h.mint === CLUSTERS.mainnet.usdcMint) ? 1n : 2n) + 100000n)
        : undefined,
      prices: { source: 'coingecko', fetchedAt: rates?.fetchedAt ?? null, stale: rates?.stale ?? true, available: rates != null && metaOk },
    },
  }
}

function priced(
  holding: Omit<Holding, 'priceUsd' | 'priceSource' | 'priceAt' | 'valueUsd'>,
  price: { usd: number | null; at: string | null; source: 'coingecko' | 'coingecko-onchain' } | null,
): Holding {
  const usd = price?.usd ?? null
  return {
    ...holding,
    priceUsd: usd,
    priceSource: usd != null ? price!.source : null,
    priceAt: usd != null ? price!.at : null,
    valueUsd: usd != null && holding.shown != null ? Number(holding.shown) * usd : null,
  }
}
