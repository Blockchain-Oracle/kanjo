import { expect, it } from 'vitest'
import { loanHealthAt, loanChange, repayReserve, LOAN_ALL, type LoanTerms } from './loan'
const terms: LoanTerms = {
  decimals: 8,
  multiplier: '1',
  oracle: '100000000000000000',
  limit: 650,
  liquidation: 750,
  rate: 429,
  penalty: 300,
  minimum: '1030880',
  available: '1000000000',
  withdrawable: '400000000',
  fee: 0,
}
const current = { supply: '100000000', debt: '50000000', free: '100000000', usdc: '50000100' }
it('preserves exact boundaries at 35%, 15%, liquidation, zero collateral and zero debt', () => {
  const at = (debt: bigint, supply = 100000000n) => loanHealthAt(terms, supply, debt)
  expect(at(48750000n).health).toBe('Comfortable')
  expect(at(48750001n).health).toBe('Watch it')
  expect(at(63750000n).health).toBe('Watch it')
  expect(at(63750001n).health).toBe('Close to liquidation')
  expect(at(75000000n).health).toBe('At liquidation threshold')
  expect(at(1n, 0n).ltvBps).toBeNull()
  expect(at(1n, 0n).health).toBe('At liquidation threshold')
  expect(at(0n).health).toBe('No debt')
  expect(at(73000000n).alerts).toEqual([])
  expect(at(50000000n).alerts).toEqual([20, 10, 5])
})
it('converts scaled share prices once and rounds debt capacity down', () => {
  const r = loanHealthAt({ ...terms, multiplier: '1.25' }, 100000000n, 30000000n)
  expect(r).toMatchObject({ price: '80', liquidationPrice: '32', value: '100', room: '35000000', ltvBps: 3000 })
  expect(loanHealthAt(terms, 100000001n, 65000001n).overLimit).toBe(true)
})
it('uses the full-debt sentinel only on explicit close and reserves interest to the next base unit', () => {
  expect(repayReserve(50000000n, 429)).toBe(50000062n)
  expect(repayReserve(1n, 1)).toBe(2n)
  expect(loanChange(terms, current, 'repay', 0n, true)).toMatchObject({ problem: '', debtAmount: String(LOAN_ALL), after: { debt: '0' } })
  expect(loanChange(terms, { ...current, usdc: '50000061' }, 'repay', 0n, true).problem).toBeTruthy()
  expect(loanChange(terms, current, 'repay', 50000000n, false).problem).toBeTruthy()
  expect(loanChange(terms, current, 'repay', 48969121n, false).problem).toBeTruthy()
  expect(loanChange(terms, current, 'repay', 48969120n, false).problem).toBe('')
  expect(loanChange(terms, { ...current, debt: '0' }, 'withdraw', 0n, true)).toMatchObject({ problem: '', colAmount: String(LOAN_ALL) })
})
it('caps borrowing and withdrawals without blocking an improvement to an unhealthy position', () => {
  const empty = { ...current, supply: '0', debt: '0' }
  expect(loanChange(terms, empty, 'borrow', 1030879n, false).problem).toBeTruthy()
  expect(loanChange(terms, empty, 'borrow', 1030880n, false)).toMatchObject({ problem: '', colAmount: empty.free })
  expect(loanChange(terms, current, 'more', 15000001n, false).problem).toBeTruthy()
  expect(loanChange(terms, current, 'withdraw', 0n, true).problem).toBeTruthy()
  expect(loanChange(terms, { ...current, supply: '0' }, 'add', 100n, false).problem).toBe('')
})
