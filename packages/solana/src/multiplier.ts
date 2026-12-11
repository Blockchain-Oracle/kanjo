/**
 * Token-2022's scaled UI amount (xStocks and other stock tokens). A mint carries a multiplier, and
 * wallets show `raw × multiplier`: NVDAx's account with 80,910.69 base tokens shows 81,138.86.
 * The issuer schedules changes (a split, a dividend) with `newMultiplier` at a Unix time.
 *
 * Rules (Codex pre-mortem S01 #9):
 * - cache the mint's raw config, never a derived multiplier, and apply the schedule at every read;
 * - a config that can't be read is unknown, never treated as 1;
 * - everything is exact: the multiplier is a decimal string from RPC, amounts are bigints.
 */
import { divCeil, formatDecimal, parseDecimal, type Decimal } from '@kanjo/domain'

/** The `scaledUiAmountConfig` extension state, as RPC's jsonParsed returns it. */
export interface ScaledUiAmountConfig {
  /** Decimal string, e.g. "1.001701196801074". */
  multiplier: string
  newMultiplier: string
  /** Unix seconds; kit returns a bigint, plain JSON a number. */
  newMultiplierEffectiveTimestamp: bigint | number | string
}

/** The multiplier in force at `nowMs`, as an exact decimal string. A mint without the extension is "1". */
export function effectiveMultiplier(config: ScaledUiAmountConfig | null, nowMs: number = Date.now()): string {
  if (!config) return '1'
  const effectiveAtMs = Number(config.newMultiplierEffectiveTimestamp) * 1000
  const chosen = nowMs >= effectiveAtMs ? config.newMultiplier : config.multiplier
  return formatDecimal(positive(parseDecimal(chosen)))
}

/** When the scheduled multiplier takes effect, or null if it already has (or none is scheduled). */
export function multiplierChangesAt(config: ScaledUiAmountConfig | null, nowMs: number = Date.now()): string | null {
  if (!config) return null
  const effectiveAtMs = Number(config.newMultiplierEffectiveTimestamp) * 1000
  if (nowMs >= effectiveAtMs || config.newMultiplier === config.multiplier) return null
  return new Date(effectiveAtMs).toISOString()
}

function positive(value: Decimal): Decimal {
  if (value.digits <= 0n) throw new RangeError('A multiplier must be above zero')
  return value
}

/**
 * Base units → the amount a wallet shows, exactly as Solana's RPC computes `uiAmountString`:
 * the scaled amount is truncated to a whole base unit, then shifted by the decimals.
 * Checked on 12 Dec against three NVDAx accounts at slot 480,379,279 (core test).
 */
export function rawToShown(raw: bigint, decimals: number, multiplier: string = '1'): string {
  if (raw < 0n) throw new RangeError('Negative amount')
  const m = positive(parseDecimal(multiplier))
  const scaledUnits = (raw * m.digits) / 10n ** BigInt(m.scale) // floor: truncate to a whole base unit
  return formatDecimal({ digits: scaledUnits, scale: decimals })
}

/**
 * A shown amount → the base units to move. For a sell of "everything shown" this must never ask
 * for more than the account holds, so it rounds down.
 */
export function shownToRaw(shown: string, decimals: number, multiplier: string = '1'): bigint {
  const amount = parseDecimal(shown)
  if (amount.digits < 0n) throw new RangeError('Negative amount')
  const m = positive(parseDecimal(multiplier))
  // raw = shown × 10^decimals / multiplier = amount.digits × 10^(decimals + m.scale) / (10^amount.scale × m.digits)
  const numerator = amount.digits * 10n ** BigInt(decimals + m.scale)
  const denominator = 10n ** BigInt(amount.scale) * m.digits
  return numerator / denominator
}

/** The smallest raw amount that shows at least `shown` (for "pay exactly this many tokens"). */
export function shownToRawAtLeast(shown: string, decimals: number, multiplier: string = '1'): bigint {
  const amount = parseDecimal(shown)
  const m = positive(parseDecimal(multiplier))
  const numerator = amount.digits * 10n ** BigInt(decimals + m.scale)
  const denominator = 10n ** BigInt(amount.scale) * m.digits
  return divCeil(numerator, denominator)
}

/**
 * CoinGecko's on-chain prices count raw tokens, while wallets (and CoinGecko's coin prices) count
 * shown tokens. Price per shown token = on-chain price ÷ multiplier. Checked 11 Dec on TQQQx
 * (multiplier 2.009): coin price $44.75, on-chain $88.65. Returns null when either side is unknown.
 */
export function pricePerShownToken(onchainPriceUsd: number | null, multiplier: string | null): number | null {
  if (onchainPriceUsd == null || !Number.isFinite(onchainPriceUsd) || multiplier == null) return null
  const m = Number(multiplier)
  if (!Number.isFinite(m) || m <= 0) return null
  return onchainPriceUsd / m
}
