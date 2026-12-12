import { z } from 'zod'
import { formatDecimal, parseDecimal } from './money'
import { FIAT_CURRENCIES } from './currencies'
import { AddressSchema, CoinIdSchema } from './schemas'
import { LOAN_ALERT_BUFFERS_PCT, SOL_MINT } from './constants'

export const alertKinds = ['price', 'liquidity', 'top10', 'loan-health'] as const
export const alertLabels = { price: 'Price', liquidity: 'Liquidity', top10: 'Top 10 holders', 'loan-health': 'Loan health' }
export const alertTarget = z.object({
  subject: z.union([AddressSchema, CoinIdSchema]),
  kind: z.enum(alertKinds),
  currency: z.enum(FIAT_CURRENCIES),
  vaultId: z.number().int().positive().max(65535).optional(),
  positionId: z.number().int().positive().max(0xffffffff).optional(),
})
export type AlertTarget = z.infer<typeof alertTarget>
export const alertRule = alertTarget.extend({
  comparator: z.enum(['above', 'below']),
  threshold: z.string().regex(/^\d{1,18}(?:\.\d{1,18})?$/),
  frequency: z.enum(['once', 'repeat']),
})
export type AlertRule = z.infer<typeof alertRule>
export type AlertSample = {
  value: string
  at: string
  source: 'CoinGecko' | 'GeckoTerminal' | 'Jupiter Lend'
  symbol: string
  mint: string | null
  coinId: string | null
  image: string | null
  liquidation?: string
  fxAt?: string
}
export type AlertPoint = { value: string; at: string; target: string }
export type Crossing = { rule: AlertRule; from: AlertPoint; to: AlertPoint; sample: AlertSample; series: AlertPoint[] }
export const alertCompare = (left: string, right: string) => {
  const a = parseDecimal(left),
    b = parseDecimal(right)
  const diff = a.digits * 10n ** BigInt(b.scale) - b.digits * 10n ** BigInt(a.scale)
  return diff === 0n ? 0 : diff > 0n ? 1 : -1
}
export function alertProduct(a: string | number, b: string | number, scale = 0) {
  const x = parseDecimal(a),
    y = parseDecimal(b)
  return formatDecimal({ digits: x.digits * y.digits, scale: x.scale + y.scale + scale })
}
export function alertBoundary(rule: AlertRule, sample: AlertSample) {
  return rule.kind === 'loan-health' && sample.liquidation
    ? alertProduct(sample.liquidation, 100 + Number(rule.threshold), 2)
    : rule.threshold
}
export function alertError(rule: AlertRule, sample: AlertSample) {
  if (!alertRule.safeParse(rule).success || alertCompare(rule.threshold, '0') <= 0) return 'Enter a positive threshold.'
  if (rule.kind === 'top10' && alertCompare(rule.threshold, '100') >= 0 && rule.comparator === 'above')
    return 'The top ten cannot hold over 100%.'
  if (rule.kind === 'top10' && alertCompare(rule.threshold, '100') > 0) return 'Enter a percentage up to 100.'
  if (rule.kind === 'loan-health') {
    if (!sample.liquidation || rule.comparator !== 'below' || !LOAN_ALERT_BUFFERS_PCT.some((n) => String(n) === rule.threshold))
      return 'Choose an available loan buffer.'
  } else if (rule.kind !== 'price' && (!sample.mint || sample.mint === SOL_MINT)) return 'Select a token with a Solana mint.'
  const relation = alertCompare(sample.value, alertBoundary(rule, sample))
  if (rule.comparator === 'above' ? relation >= 0 : relation <= 0)
    return 'That threshold has already been reached. Choose a value on the other side of the latest observation.'
  return ''
}
export function alertPoint(rule: AlertRule, sample: AlertSample): AlertPoint {
  return { value: sample.value, at: sample.at, target: alertBoundary(rule, sample) }
}
export function alertSide(rule: AlertRule, point: AlertPoint) {
  const cmp = alertCompare(point.value, point.target)
  return cmp === 0 ? rule.comparator : cmp > 0 ? ('above' as const) : ('below' as const)
}
export function crossed(rule: AlertRule, from: AlertPoint, to: AlertPoint) {
  return Date.parse(to.at) > Date.parse(from.at) && alertSide(rule, from) !== rule.comparator && alertSide(rule, to) === rule.comparator
}
