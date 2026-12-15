/**
 * Token-2022's scaled UI amount (xStocks and other stock tokens). A mint carries a multiplier, and
 * wallets show `raw × multiplier`: NVDAx's account with 80,910.69 base tokens shows 81,138.86.
 * The issuer schedules changes (a split, a dividend) with `newMultiplier` at a Unix time.
 *
 * Rules for reading scaled amounts:
 * - cache the mint's raw config, never a derived multiplier, and apply the schedule at every read;
 * - a config that can't be read is unknown, never treated as 1;
 * - everything is exact: the multiplier is a decimal string from RPC, amounts are bigints.
 */
import { formatDecimal, parseDecimal, positiveMultiplier as positive } from '@kanjo/domain'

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

export { rawToShown, shownToRaw, shownToRawAtLeast } from '@kanjo/domain'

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
