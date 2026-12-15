/**
 * What Home, Portfolio and the wallets sheet show for a wallet, worked out once for every platform
 * (S02 checks 29–31). Amounts are the API's `shown` strings, never recomputed from raw here, so a
 * Token-2022 multiplier is applied exactly once, on the server. Values are the API's `valueUsd` times
 * CoinGecko's USD exchange rate for the display currency. A value that can't be known is null, never 0.
 */

/** The fields of the API's holding these screens read (structural, so the domain doesn't import the API). */
export interface HoldingView {
  mint: string
  raw: string
  decimals: number
  shown: string | null
  matchesRpc: boolean | null
  symbol: string | null
  name: string | null
  image: string | null
  coinId: string | null
  priceUsd: number | null
  priceSource: 'coingecko' | 'coingecko-onchain' | null
  priceAt: string | null
  valueUsd: number | null
  change24h?: number | null
  devnetToken: boolean
}

export interface HoldingLine {
  mint: string
  symbol: string
  name: string
  image: string | null
  coinId: string | null
  /** CoinGecko's price change over 24 hours, in percent; null without one. */
  change24h: number | null
  /** The amount as the wallet shows it, summed over every account of this mint. Null when RPC can't say. */
  shown: string | null
  /** In the display currency; null when the token has no price or the currency has no rate. */
  value: number | null
  priceUsd: number | null
  priceAt: string | null
  priceSource: HoldingView['priceSource']
  /** Our multiplier maths disagreed with RPC's own figure for at least one account. */
  rpcDisagrees: boolean
  /** Share of the priced total, 0–100; null without a value. */
  share: number | null
  accounts: number
}

export interface WalletSummary {
  /** Named tokens with a balance, priced first (largest value first), then unpriced ones by name. */
  lines: HoldingLine[]
  /** The sum of priced lines in the display currency; null when the currency has no rate. */
  total: number | null
  /** Named tokens with a balance and no price: listed, left out of the total, counted in the note. */
  unpriced: number
  /** Tokens with no name and no price: folded into one line. */
  unnamed: number
  /** Nothing with a balance at all. */
  empty: boolean
  /** The oldest price time among priced lines (for the credit's age). */
  oldestPriceAt: string | null
  /** Any line priced by GeckoTerminal (CoinGecko's on-chain data), which needs its own credit. */
  usesOnchainPrices: boolean
  rpcDisagrees: number
}

const isZero = (decimal: string | null) => decimal != null && /^0*(\.0*)?$/.test(decimal)

/** Adds two non-negative decimal strings exactly. */
export function addDecimal(a: string, b: string): string {
  const [ai = '0', af = ''] = a.split('.')
  const [bi = '0', bf = ''] = b.split('.')
  const places = Math.max(af.length, bf.length)
  const sum = BigInt(ai + af.padEnd(places, '0')) + BigInt(bi + bf.padEnd(places, '0'))
  if (places === 0) return sum.toString()
  const digits = sum.toString().padStart(places + 1, '0')
  const fraction = digits.slice(-places).replace(/0+$/, '')
  return fraction ? `${digits.slice(0, -places)}.${fraction}` : digits.slice(0, -places)
}

/**
 * @param fxRate display-currency units per USD (CoinGecko's exchange rate); 1 for USD; null if unknown.
 * @param keep mints listed even at zero (USDC on Devnet, so the test-funds path shows what's missing).
 */
export function summarizeWallet(holdings: readonly HoldingView[], fxRate: number | null, keep: readonly string[] = []): WalletSummary {
  const byMint = new Map<string, HoldingView[]>()
  for (const holding of holdings) byMint.set(holding.mint, [...(byMint.get(holding.mint) ?? []), holding])

  const lines: HoldingLine[] = []
  let unnamed = 0
  let any = false
  for (const [mint, group] of byMint) {
    const first = group[0]!
    const shown = group.some((h) => h.shown == null) ? null : group.reduce((sum, h) => addDecimal(sum, h.shown!), '0')
    const hasBalance = group.some((h) => h.raw !== '0')
    if (hasBalance) any = true
    if (!hasBalance && !keep.includes(mint)) continue
    const named = first.name != null || first.symbol != null
    const priced = group.every((h) => h.valueUsd != null)
    if (!named && !priced) {
      if (hasBalance) unnamed += 1
      continue
    }
    const valueUsd = priced ? group.reduce((sum, h) => sum + (h.valueUsd ?? 0), 0) : null
    lines.push({
      mint,
      symbol: first.symbol ?? `${mint.slice(0, 4)}…`,
      name: first.name ?? first.symbol ?? 'Unnamed token',
      image: first.image,
      coinId: first.coinId,
      change24h: first.change24h ?? null,
      shown: isZero(shown) ? '0' : shown,
      value: valueUsd == null || fxRate == null ? null : valueUsd * fxRate,
      priceUsd: first.priceUsd,
      priceAt: first.priceAt,
      priceSource: first.priceSource,
      rpcDisagrees: group.some((h) => h.matchesRpc === false),
      share: null,
      accounts: group.length,
    })
  }

  const priced = lines.filter((line) => line.value != null)
  const total = fxRate == null ? null : priced.reduce((sum, line) => sum + line.value!, 0)
  for (const line of priced) line.share = total ? (line.value! / total) * 100 : null
  lines.sort((a, b) => (b.value ?? -1) - (a.value ?? -1) || a.name.localeCompare(b.name))

  const priceTimes = lines
    .map((line) => line.priceAt)
    .filter((at): at is string => at != null)
    .sort()
  return {
    lines,
    total,
    unpriced: lines.filter((line) => line.priceUsd == null && !isZero(line.shown)).length,
    unnamed,
    empty: !any,
    oldestPriceAt: priceTimes[0] ?? null,
    usesOnchainPrices: lines.some((line) => line.priceSource === 'coingecko-onchain'),
    rpcDisagrees: lines.filter((line) => line.rpcDisagrees).length,
  }
}

/**
 * The 24-hour move in the display currency from each priced line's own 24-hour price change:
 * value now minus value a day ago at today's amounts. Null when no line has change data.
 */
export function dayMove(lines: readonly HoldingLine[]) {
  let move = 0
  let base = 0
  let counted = 0
  for (const line of lines) {
    const pct = line.change24h
    if (line.value == null || pct == null || !Number.isFinite(pct) || pct <= -100) continue
    const before = line.value / (1 + pct / 100)
    move += line.value - before
    base += before
    counted += 1
  }
  if (!counted) return null
  return { value: move, percent: base ? (move / base) * 100 : 0, counted }
}

/** The PnL strip's state, from the API's `/wallets/:owner/pnl` answer (S02 check 30). */
export type PnlState =
  | { kind: 'none' }
  | { kind: 'no-cost'; traded: number }
  | { kind: 'full'; realizedUsd: number; unrealizedUsd: number; leftOut: boolean }
  | { kind: 'partial'; realizedKnownUsd: number; unrealizedKnownUsd: number; counted: number; traded: number }

export function pnlState(p: {
  traded: number
  counted: number
  neverBought: number
  unmatched: number
  complete: boolean
  realizedUsd: number | null
  unrealizedUsd: number | null
  realizedKnownUsd: number
  unrealizedKnownUsd: number
}): PnlState {
  if (!p.traded) return { kind: 'none' }
  if (!p.counted) return { kind: 'no-cost', traded: p.traded }
  if (p.complete && p.realizedUsd != null && p.unrealizedUsd != null) {
    return { kind: 'full', realizedUsd: p.realizedUsd, unrealizedUsd: p.unrealizedUsd, leftOut: p.neverBought > 0 || p.unmatched > 0 }
  }
  return {
    kind: 'partial',
    realizedKnownUsd: p.realizedKnownUsd,
    unrealizedKnownUsd: p.unrealizedKnownUsd,
    counted: p.counted,
    traded: p.traded,
  }
}

/**
 * The cost basis of what's held: each token's amount × CoinGecko's average buy price, in the display
 * currency, for the tokens it saw bought. Null when none were bought or there's no rate.
 */
export function costBasis(
  lines: readonly Pick<HoldingLine, 'mint' | 'shown'>[],
  tokens: readonly { mint: string; averageBuyUsd: number | null }[] | undefined,
  fxRate: number | null,
): { value: number; covered: number } | null {
  if (!tokens?.length || fxRate == null) return null
  const average = new Map(tokens.map((token) => [token.mint, token.averageBuyUsd]))
  let value = 0
  let covered = 0
  for (const line of lines) {
    const price = average.get(line.mint)
    const amount = Number(line.shown)
    if (price == null || !Number.isFinite(amount) || amount <= 0) continue
    value += amount * price * fxRate
    covered += 1
  }
  return covered ? { value, covered } : null
}
