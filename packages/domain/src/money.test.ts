// Core test 1 (PLAN §13): fiat → USDC base units, rounded up. Expected values were computed
// independently with Python's Decimal at 80 digits, not with the code under test.
import { describe, expect, it } from 'vitest'
import { RATE_FUTURE_SKEW_MS, RATE_MAX_AGE_MS } from './constants'
import { FIAT_CURRENCIES } from './currencies'
import { fiatMinorToUsdcBase, formatUnits, parseDecimal, rateProblem } from './money'

describe('fiatMinorToUsdcBase', () => {
  it('rounds up to the next base unit, so the recipient never gets less (USD at a 0.998 depeg)', () => {
    // 1.00 USD ÷ 0.998 USD per USDC = 1.002004008… USDC → 1002005 base units
    expect(fiatMinorToUsdcBase(100n, 'USD', '0.998')).toBe(1_002_005n)
  })

  it('stops at the exact amount when the division is exact', () => {
    expect(fiatMinorToUsdcBase(750n, 'GBP', '0.75')).toBe(10_000_000n)
    expect(fiatMinorToUsdcBase(100n, 'USD', '1')).toBe(1_000_000n)
  })

  it('rounds a hair under a whole base unit up (EUR 5.00 at 0.952381)', () => {
    // 5249999.7375… → 5250000
    expect(fiatMinorToUsdcBase(500n, 'EUR', '0.952381')).toBe(5_250_000n)
  })

  it('keeps a large NGN amount exact with a high rate', () => {
    // ₦1,000,000,000.00 at 1580.23 NGN per USDC = 632819273143.78… → 632819273144
    expect(fiatMinorToUsdcBase(100_000_000_000n, 'NGN', '1580.23')).toBe(632_819_273_144n)
  })

  it('charges at least one base unit for the smallest NGN amount', () => {
    // ₦0.01 at 1580.23 = 6.328… base units → 7
    expect(fiatMinorToUsdcBase(1n, 'NGN', '1580.23')).toBe(7n)
  })

  it('handles MYR and CAD with four-digit rates', () => {
    expect(fiatMinorToUsdcBase(1234n, 'MYR', '4.4712')).toBe(2_759_886n)
    expect(fiatMinorToUsdcBase(99_999n, 'CAD', '1.3812')).toBe(724_000_869n)
  })

  it('reads a rate given as a JSON number, exponent form included', () => {
    expect(fiatMinorToUsdcBase(100n, 'USD', 0.998)).toBe(1_002_005n)
    expect(fiatMinorToUsdcBase(100n, 'USD', '9.98e-1')).toBe(1_002_005n)
  })

  it('prices every one of the eight currencies at parity as exactly the amount', () => {
    for (const currency of FIAT_CURRENCIES) {
      expect(fiatMinorToUsdcBase(12_345n, currency, '1')).toBe(123_450_000n)
    }
  })

  it('refuses a zero amount or a rate that is not above zero', () => {
    expect(() => fiatMinorToUsdcBase(0n, 'USD', '1')).toThrow(RangeError)
    expect(() => fiatMinorToUsdcBase(100n, 'USD', '0')).toThrow(RangeError)
    expect(() => fiatMinorToUsdcBase(100n, 'USD', '-1')).toThrow(RangeError)
    expect(() => fiatMinorToUsdcBase(100n, 'USD', 'abc')).toThrow(RangeError)
  })
})

describe('exact decimals', () => {
  it('normalises trailing zeros and exponents', () => {
    expect(parseDecimal('1580.2300')).toEqual({ digits: 158023n, scale: 2 })
    expect(parseDecimal('1.5e+3')).toEqual({ digits: 1500n, scale: 0 })
    expect(parseDecimal(1e-7)).toEqual({ digits: 1n, scale: 7 })
  })

  it('formats base units without losing digits', () => {
    expect(formatUnits(1_002_005n, 6)).toBe('1.002005')
    expect(formatUnits(10_000_000n, 6)).toBe('10')
    expect(formatUnits(7n, 6)).toBe('0.000007')
  })
})

describe('rateProblem', () => {
  const now = Date.parse('2026-12-12T12:00:00Z')

  it('accepts a fresh positive rate', () => {
    expect(rateProblem({ value: '0.998', sourceAt: now - 30_000 }, now)).toBeNull()
  })

  it('refuses a rate older than the maximum age', () => {
    expect(rateProblem({ value: '0.998', sourceAt: now - RATE_MAX_AGE_MS - 1 }, now)).toBe('stale')
  })

  it('refuses a rate from the future beyond the clock skew', () => {
    expect(rateProblem({ value: '0.998', sourceAt: now + RATE_FUTURE_SKEW_MS + 1 }, now)).toBe('future')
  })

  it('refuses a missing value, a missing time, and a rate not above zero', () => {
    expect(rateProblem({ value: null, sourceAt: now }, now)).toBe('missing')
    expect(rateProblem({ value: '0.998', sourceAt: null }, now)).toBe('missing')
    expect(rateProblem({ value: '0', sourceAt: now }, now)).toBe('not-positive')
  })
})
