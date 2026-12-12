import { z } from 'zod'
import { BASKET_MAX_LEGS, BASKET_MIN_LEG_USD, REBALANCE_DRIFT_PTS, REBALANCE_MIN_USD } from './constants'
import { AddressSchema, CoinIdSchema, PublicIdSchema } from './schemas'
import { parseDecimal, divCeil } from './money'

export const basketWeight = z.number().int().min(1).max(100)
export const BasketLeg = z.object({ id: CoinIdSchema, mint: AddressSchema, weight: basketWeight })
export type BasketLeg = z.infer<typeof BasketLeg>
export const validWeights = (legs: { weight: number }[]) =>
  legs.length >= 1 &&
  legs.length <= BASKET_MAX_LEGS &&
  legs.every((l) => basketWeight.safeParse(l.weight).success) &&
  legs.reduce((t, l) => t + l.weight, 0) === 100
export const Recipe = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(48)
      .regex(/^[^\p{Cc}\p{Cf}]+$/u),
    legs: z.array(BasketLeg).min(1).max(BASKET_MAX_LEGS),
  })
  .refine(
    ({ legs }) =>
      validWeights(legs) && new Set(legs.map((l) => l.mint)).size === legs.length && new Set(legs.map((l) => l.id)).size === legs.length,
    'Choose distinct stocks with weights totaling 100%.',
  )
export type Recipe = z.infer<typeof Recipe>
export const BasketDraft = z.object({
  name: z.string().max(48),
  legs: z.array(BasketLeg.extend({ weight: z.number().int().min(0).max(100) })).max(BASKET_MAX_LEGS),
  key: PublicIdSchema,
})
export type BasketDraft = z.infer<typeof BasketDraft>
export const equalWeights = (n: number) => {
  if (!Number.isInteger(n) || n < 1 || n > BASKET_MAX_LEGS) throw new RangeError('Invalid stock count')
  return Array.from({ length: n }, (_, i) => Math.floor(100 / n) + (i < 100 % n ? 1 : 0))
}
const unit = 1_000_000n
export function basketAllocation(total: bigint, legs: { weight: number }[]) {
  if (!validWeights(legs) || total < 0n || total > 18446744073709551615n) throw new RangeError('Invalid basket')
  const largest = legs.reduce((a, b) => (a.weight >= b.weight ? a : b))
  const parts = legs.map((l) => (total * BigInt(l.weight)) / 100n)
  const i = legs.indexOf(largest)
  parts[i] = parts[i]! + total - parts.reduce((a, b) => a + b, 0n)
  const minimum = divCeil(BigInt(BASKET_MIN_LEG_USD) * unit * 100n, BigInt(Math.min(...legs.map((l) => l.weight))))
  return { parts, minimum, valid: parts.every((n) => n >= BigInt(BASKET_MIN_LEG_USD) * unit) }
}
export function basketSell(raw: bigint, pct: number) {
  if (raw < 0n || !Number.isInteger(pct) || pct < 25 || pct > 100) throw new RangeError('Invalid sale')
  return (raw * BigInt(pct)) / 100n
}
/** Convert a multiplier-adjusted wallet amount at an observed USD price to millionths of a dollar. */
export function microUsd(shown: string, usd: number | string) {
  const a = parseDecimal(shown),
    b = parseDecimal(usd)
  if (a.digits < 0n || b.digits <= 0n) throw new RangeError('Missing price')
  return (a.digits * b.digits * unit) / 10n ** BigInt(a.scale + b.scale)
}
export function rebalance(positions: { weight: number; raw: bigint; value: bigint }[], usdcUsd: number | string) {
  const total = positions.reduce((t, p) => t + p.value, 0n)
  if (!validWeights(positions) || positions.some((p) => p.raw < 0n || p.value < 0n || (p.raw === 0n && p.value > 0n)))
    throw new RangeError('Invalid holdings')
  const price = parseDecimal(usdcUsd)
  if (price.digits <= 0n) throw new RangeError('Missing USDC rate')
  return positions.map((p) => {
    const gap = p.value * 100n - total * BigInt(p.weight)
    const off = gap < 0n ? -gap : gap
    const act = total > 0n && off >= BigInt(REBALANCE_DRIFT_PTS) * total && off >= BigInt(REBALANCE_MIN_USD) * unit * 100n
    return {
      currentBps: total ? Number((p.value * 10000n + total / 2n) / total) : 0,
      sell: act && gap > 0n ? (p.raw * gap) / (100n * p.value) : 0n,
      buy: act && gap < 0n ? (off * 10n ** BigInt(price.scale)) / (100n * price.digits) : 0n,
    }
  })
}
