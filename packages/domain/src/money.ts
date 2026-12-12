/**
 * Money maths, exact. Amounts are bigints of base units; rates and prices are exact decimal
 * strings. Nothing here goes through a float, because a rounding error is someone's money.
 */
import { RATE_FUTURE_SKEW_MS, RATE_MAX_AGE_MS } from './constants'
import { FIAT_MINOR_DIGITS, type FiatCurrency } from './currencies'

export const USDC_DECIMALS = 6

/** A decimal as `digits / 10^scale`, both exact. */
export interface Decimal {
  digits: bigint
  scale: number
}

const DECIMAL = /^([+-])?(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i

/**
 * Parses a decimal exactly. Accepts what JSON numbers turn into with `String(n)`, exponent form
 * included (`1e-7`, `1.5e+21`), so a rate read from CoinGecko's JSON keeps every digit it had.
 */
export function parseDecimal(input: string | number): Decimal {
  const text = typeof input === 'number' ? numberToText(input) : input.trim()
  const match = DECIMAL.exec(text)
  if (!match) throw new RangeError(`Not a decimal: ${JSON.stringify(text)}`)
  const [, sign, whole = '0', fraction = '', exponent = '0'] = match
  let digits = BigInt(whole + fraction)
  let scale = fraction.length - Number(exponent)
  if (scale < 0) {
    digits *= 10n ** BigInt(-scale)
    scale = 0
  }
  if (sign === '-') digits = -digits
  return normalise({ digits, scale })
}

function numberToText(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError(`Not a finite number: ${value}`)
  return String(value)
}

/** Drops trailing zeros from the fraction, so equal values compare equal. */
function normalise({ digits, scale }: Decimal): Decimal {
  while (scale > 0 && digits % 10n === 0n) {
    digits /= 10n
    scale -= 1
  }
  return { digits, scale }
}

/** An exact decimal string with no exponent and no trailing zeros ("1580.23", "0.000001", "12"). */
export function formatDecimal({ digits, scale }: Decimal): string {
  const negative = digits < 0n
  const text = (negative ? -digits : digits).toString().padStart(scale + 1, '0')
  const whole = scale ? text.slice(0, -scale) : text
  const fraction = scale ? text.slice(-scale).replace(/0+$/, '') : ''
  return `${negative ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

/** Base units → an exact decimal string ("1002004" with 6 decimals → "1.002004"). */
export function formatUnits(raw: bigint, decimals: number): string {
  return formatDecimal(normalise({ digits: raw, scale: decimals }))
}

/** Integer division of non-negative bigints, rounded up. */
export function divCeil(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError('Division by a non-positive number')
  if (numerator < 0n) throw new RangeError('Negative amount')
  return (numerator + denominator - 1n) / denominator
}

/**
 * What a request in a local currency costs in USDC base units.
 *
 * `fiatPerUsdc` is CoinGecko's `usd-coin` price in that currency: how much of the currency one
 * USDC buys (for EUR about "0.95"). USDC due = fiat ÷ rate, rounded **up** to the base unit, so
 * the recipient never gets less than the price they asked for. The rounding is published on the
 * receipt (PLAN §2.2).
 *
 *   base = ⌈ minor × 10^6 / (10^minorDigits × rate) ⌉
 */
export function fiatMinorToUsdcBase(minor: bigint, currency: FiatCurrency, fiatPerUsdc: string | number): bigint {
  if (minor <= 0n) throw new RangeError('A request needs an amount above zero')
  const rate = parseDecimal(fiatPerUsdc)
  if (rate.digits <= 0n) throw new RangeError('A rate must be above zero')
  const minorDigits = FIAT_MINOR_DIGITS[currency]
  // minor × 10^6 / (10^minorDigits × digits / 10^scale) = minor × 10^(6 + scale) / (10^minorDigits × digits)
  const numerator = minor * 10n ** BigInt(USDC_DECIMALS + rate.scale)
  const denominator = 10n ** BigInt(minorDigits) * rate.digits
  return divCeil(numerator, denominator)
}

export type RateProblem = 'missing' | 'not-positive' | 'future' | 'stale'

/**
 * Whether a rate may price a new request now. A request is never priced from a stale fallback,
 * a missing value or a time from the future (Codex pre-mortem S01 #2).
 */
export function rateProblem(
  rate: { value: string | number | null | undefined; sourceAt: string | number | Date | null | undefined },
  now: number = Date.now(),
): RateProblem | null {
  if (rate.value == null || rate.value === '') return 'missing'
  let parsed: Decimal
  try {
    parsed = parseDecimal(rate.value)
  } catch {
    return 'missing'
  }
  if (parsed.digits <= 0n) return 'not-positive'
  if (rate.sourceAt == null) return 'missing'
  const at = new Date(rate.sourceAt).getTime()
  if (!Number.isFinite(at)) return 'missing'
  if (at - now > RATE_FUTURE_SKEW_MS) return 'future'
  if (now - at > RATE_MAX_AGE_MS) return 'stale'
  return null
}

/** A direct transfer is exact in USDC. Only its secondary display is rounded, to the nearest fiat minor unit. */
export function sendFiatMinor(base: bigint, currency: FiatCurrency, price: string | number) {
  const rate = parseDecimal(price)
  if (base <= 0n || rate.digits <= 0n) throw new RangeError('Invalid transfer or rate')
  const denominator = 10n ** BigInt(USDC_DECIMALS + rate.scale)
  return (base * rate.digits * 10n ** BigInt(FIAT_MINOR_DIGITS[currency]) + denominator / 2n) / denominator
}
export const transferEntry = /^\d{0,14}(?:[.,]\d{0,6})?$/
export function transferBase(text: string) {
  if (!transferEntry.test(text)) return 0n
  const [units = '', fraction = ''] = text.split(/[.,]/)
  const raw = BigInt(units || '0') * 1000000n + BigInt(fraction.padEnd(6, '0'))
  return raw <= 18446744073709551615n ? raw : 0n
}
