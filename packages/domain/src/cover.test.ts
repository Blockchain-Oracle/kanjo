import { describe, expect, it } from 'vitest'
import { coverDecision } from './cover'
const eligible = {
  seeker: false,
  balance: 0n,
  directCost: 10000n,
  reserve: 15000n,
  uses: 0,
  committed: 0n,
  budget: 30000n,
  available: 30000n,
}
describe('Direct USDC fee cover', () => {
  it('uses the payer’s balance if sufficient', () => {
    expect(coverDecision({ ...eligible, balance: eligible.directCost })).toBe('self')
    expect(coverDecision({ ...eligible, balance: eligible.directCost - 1n })).toBe('low-sol')
  })
  it('covers a verified Seeker wallet even when funded', () => {
    expect(coverDecision({ ...eligible, seeker: true, balance: 999999n })).toBe('seeker')
  })
  it('permits the twentieth and refuses the twenty-first including on Seeker', () => {
    expect(coverDecision({ ...eligible, uses: 19 })).toBe('low-sol')
    expect(coverDecision({ ...eligible, uses: 20, seeker: true })).toBe('limit')
  })
  it('accounts for reserved and spent funds down to the lamport', () => {
    expect(coverDecision({ ...eligible, committed: 15000n })).toBe('low-sol')
    expect(coverDecision({ ...eligible, committed: 15001n })).toBe('budget')
    expect(coverDecision({ ...eligible, available: 14999n })).toBe('unavailable')
    expect(coverDecision({ ...eligible, reserve: 0n })).toBe('unavailable')
  })
})
