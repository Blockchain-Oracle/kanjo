import { expect, it } from 'vitest'
import { equalWeights, basketAllocation, basketSell, rebalance, microUsd, Recipe } from './basket'
const w = (...weights: number[]) => weights.map((weight) => ({ weight }))
it('allocates every base unit and sends residual units to the first largest position', () => {
  expect(equalWeights(3)).toEqual([34, 33, 33])
  expect(basketAllocation(5_000_001n, w(40, 40, 20)).parts).toEqual([2_000_001n, 2_000_000n, 1_000_000n])
  const n = 18_446_744_073_709_551_615n
  expect(basketAllocation(n, w(33, 33, 34)).parts.reduce((a, b) => a + b)).toBe(n)
  expect(basketAllocation(4_999_999n, w(80, 20)).valid).toBe(false)
  expect(() => basketAllocation(n, w(50, 49))).toThrow()
  expect(basketSell(n, 25)).toBe(n / 4n)
  expect(basketSell(n, 100)).toBe(n)
  expect(() => basketSell(n, 24)).toThrow()
})
it('rejects duplicate issuers of the same mint or stock identifier', () => {
  const mint = 'So11111111111111111111111111111111111111112'
  expect(Recipe.safeParse({ name: 'Test', legs: ['a', 'b'].map((id) => ({ id, mint, weight: 50 })) }).success).toBe(false)
})
it('requires both meaningful drift and a dollar, sizes sales down and accounts for the USDC market', () => {
  const positions = (a: string, b: string) => [a, b].map((v) => ({ raw: microUsd(v, 1), value: microUsd(v, 1), weight: 50 }))
  expect(rebalance(positions('52', '48'), 0.8)).toEqual([
    { currentBps: 5200, buy: 0n, sell: 2_000_000n },
    { currentBps: 4800, buy: 2_500_000n, sell: 0n },
  ])
  expect(rebalance(positions('5.5', '4.5'), 1).every((p) => !p.buy && !p.sell)).toBe(true)
  expect(rebalance(positions('51.99', '48.01'), 1).every((p) => !p.buy && !p.sell)).toBe(true)
  expect(rebalance(positions('0', '0'), 1).every((p) => !p.buy && !p.sell)).toBe(true)
  expect(microUsd('123.456789', 0.1)).toBe(12_345_678n)
})
