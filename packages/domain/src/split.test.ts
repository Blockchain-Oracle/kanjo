import { describe, expect, it } from 'vitest'

import { splitShares } from './split'

describe('splitShares', () => {
  it('shares equally and loses no cents', () => {
    expect(splitShares(1000n, [null, null, null])).toEqual({ minor: [334n, 333n, 333n], left: 0n })
  })
  it('keeps typed amounts and shares the rest', () => {
    expect(splitShares(1000n, [null, 500n, null])).toEqual({ minor: [250n, 500n, 250n], left: 0n })
  })
  it('says how much is missing once every amount is typed', () => {
    expect(splitShares(1000n, [300n, 500n])).toEqual({ minor: [300n, 500n], left: 200n })
  })
  it('says how far typed amounts pass the bill', () => {
    expect(splitShares(1000n, [null, 1200n])).toEqual({ minor: [0n, 1200n], left: -200n })
  })
})
