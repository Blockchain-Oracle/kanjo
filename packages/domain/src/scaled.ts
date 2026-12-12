import { divCeil, formatDecimal, parseDecimal, type Decimal } from './money'

export function positiveMultiplier(value: Decimal): Decimal {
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
  const m = positiveMultiplier(parseDecimal(multiplier))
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
  const m = positiveMultiplier(parseDecimal(multiplier))
  // raw = shown × 10^decimals / multiplier = amount.digits × 10^(decimals + m.scale) / (10^amount.scale × m.digits)
  const numerator = amount.digits * 10n ** BigInt(decimals + m.scale)
  const denominator = 10n ** BigInt(amount.scale) * m.digits
  return numerator / denominator
}

/** The smallest raw amount that shows at least `shown` (for "pay exactly this many tokens"). */
export function shownToRawAtLeast(shown: string, decimals: number, multiplier: string = '1'): bigint {
  const amount = parseDecimal(shown)
  const m = positiveMultiplier(parseDecimal(multiplier))
  const numerator = amount.digits * 10n ** BigInt(decimals + m.scale)
  const denominator = 10n ** BigInt(amount.scale) * m.digits
  return divCeil(numerator, denominator)
}
