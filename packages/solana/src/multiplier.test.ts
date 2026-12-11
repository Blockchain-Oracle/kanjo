// Core test 6 (PLAN §13): Token-2022 scaled UI amounts. The fixtures are three NVDAx token
// accounts read from Mainnet RPC on 12 Dec (slot 480,379,279): raw amount, decimals 8, multiplier
// 1.0028200945446666, and the uiAmountString RPC returned.
import { describe, expect, it } from 'vitest'
import {
  effectiveMultiplier,
  multiplierChangesAt,
  pricePerShownToken,
  rawToShown,
  shownToRaw,
  shownToRawAtLeast,
  type ScaledUiAmountConfig,
} from './multiplier'

const NVDAX_MULTIPLIER = '1.0028200945446666'
const NVDAX_DECIMALS = 8

describe('rawToShown matches RPC uiAmountString', () => {
  it.each([
    [8_091_068_561_854n, '81138.86140165'],
    [7_370_668_484_394n, '73914.54466377'],
    [6_388_927_748_229n, '64069.45128518'],
  ])('NVDAx raw %s shows %s', (raw, shown) => {
    expect(rawToShown(raw, NVDAX_DECIMALS, NVDAX_MULTIPLIER)).toBe(shown)
  })

  it('shows the raw amount when there is no multiplier', () => {
    expect(rawToShown(1_500_000n, 6)).toBe('1.5')
    expect(rawToShown(0n, 6)).toBe('0')
  })

  it('stays exact at the largest u64 amount', () => {
    // floor((2^64 − 1) × 1.0028200945446666) = 18498765636038680854, computed with Python's Decimal
    expect(rawToShown(18_446_744_073_709_551_615n, 0, NVDAX_MULTIPLIER)).toBe('18498765636038680854')
  })
})

describe('the multiplier schedule', () => {
  const config: ScaledUiAmountConfig = {
    multiplier: '1.001701196801074',
    newMultiplier: NVDAX_MULTIPLIER,
    newMultiplierEffectiveTimestamp: 1_796_175_000n,
  }
  const effectiveMs = 1_796_175_000 * 1000

  it('uses the old multiplier before the effective time and the new one from it', () => {
    expect(effectiveMultiplier(config, effectiveMs - 1)).toBe('1.001701196801074')
    expect(effectiveMultiplier(config, effectiveMs)).toBe(NVDAX_MULTIPLIER)
  })

  it('reports a pending change only while it is pending', () => {
    expect(multiplierChangesAt(config, effectiveMs - 1)).toBe(new Date(effectiveMs).toISOString())
    expect(multiplierChangesAt(config, effectiveMs)).toBeNull()
  })

  it('reads the timestamp as a bigint, a number or a string', () => {
    for (const ts of [1_796_175_000n, 1_796_175_000, '1796175000']) {
      expect(effectiveMultiplier({ ...config, newMultiplierEffectiveTimestamp: ts }, effectiveMs)).toBe(NVDAX_MULTIPLIER)
    }
  })

  it('treats a mint without the extension as 1', () => {
    expect(effectiveMultiplier(null)).toBe('1')
  })

  it('refuses a multiplier that is not above zero', () => {
    expect(() => rawToShown(1n, 0, '0')).toThrow(RangeError)
  })
})

describe('shown amount → raw', () => {
  it('rounds down for "send everything shown", never more than the account holds', () => {
    const raw = 8_091_068_561_854n
    const shown = rawToShown(raw, NVDAX_DECIMALS, NVDAX_MULTIPLIER)
    expect(shownToRaw(shown, NVDAX_DECIMALS, NVDAX_MULTIPLIER)).toBeLessThanOrEqual(raw)
  })

  it('rounds up for "at least this many shown"', () => {
    const raw = shownToRawAtLeast('1', NVDAX_DECIMALS, NVDAX_MULTIPLIER)
    expect(BigInt(rawToShown(raw, NVDAX_DECIMALS, NVDAX_MULTIPLIER).replace('.', '').padEnd(9, '0'))).toBeGreaterThanOrEqual(100_000_000n)
    expect(rawToShown(raw - 1n, NVDAX_DECIMALS, NVDAX_MULTIPLIER)).not.toBe('1')
  })
})

describe('pricePerShownToken', () => {
  it('divides the on-chain price by the multiplier (TQQQx, 11 Dec)', () => {
    expect(pricePerShownToken(88.65, '2.009')).toBeCloseTo(44.1264, 4)
  })

  it('is unknown when either side is unknown', () => {
    expect(pricePerShownToken(null, '2')).toBeNull()
    expect(pricePerShownToken(1, null)).toBeNull()
  })
})
