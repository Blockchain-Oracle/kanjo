import { HEALTH_DANGER, HEALTH_WARN, LOAN_ALERT_BUFFERS_PCT } from './constants'
import { parseDecimal, divCeil, formatUnits } from './money'

export const LOAN_ALL = -(1n << 127n)
export const loanActions = ['borrow', 'more', 'repay', 'add', 'withdraw'] as const
export type LoanAction = (typeof loanActions)[number]
export type LoanTerms = {
  decimals: number
  multiplier: string
  oracle: string
  limit: number
  liquidation: number
  rate: number
  penalty: number
  minimum: string
  available: string
  withdrawable: string
  fee: number
}
export const loanNames = {
  borrow: 'Borrow USDC',
  more: 'Borrow more',
  repay: 'Repay loan',
  add: 'Add collateral',
  withdraw: 'Withdraw collateral',
} as const
const nonNegative = (n: bigint) => (n < 0n ? 0n : n)
const bps = 10000n
const threshold = (v: number) => BigInt(Math.round(v * 10000))
export function loanHealth(bufferBps: number | null) {
  if (bufferBps === null) return 'No debt'
  if (bufferBps <= 0) return 'At liquidation threshold'
  if (bufferBps < Number(threshold(HEALTH_DANGER))) return 'Close to liquidation'
  if (bufferBps < Number(threshold(HEALTH_WARN))) return 'Watch it'
  return 'Comfortable'
}
/** Reserve 15 minutes of interest for the wallet handoff. The protocol takes the live debt. */
export function repayReserve(debt: bigint, rate: number) {
  if (debt < 0n || !Number.isSafeInteger(rate) || rate < 0) throw new RangeError('Invalid loan')
  return debt + divCeil(debt * BigInt(rate) * 15n, bps * 525600n)
}
export function loanHealthAt(v: LoanTerms, supply: bigint, debt: bigint) {
  const mult = parseDecimal(v.multiplier),
    oracle = BigInt(v.oracle)
  if (
    supply < 0n ||
    debt < 0n ||
    oracle <= 0n ||
    mult.digits <= 0n ||
    !(v.limit > 0 && v.limit < v.liquidation && v.liquidation <= 1000) ||
    !Number.isInteger(v.decimals) ||
    v.decimals < 0 ||
    v.decimals > 18
  )
    throw new RangeError('Invalid loan')
  // Oracle is per unscaled stock in 10^-15 USDC. Ratios compare unrounded products.
  const unit = 10n ** BigInt(v.decimals),
    scale = unit * 1000000000n
  const value = supply * oracle
  const price = (oracle * 10n ** BigInt(mult.scale)) / (1000000000n * mult.digits)
  const max = (value * BigInt(v.limit)) / (1000n * scale)
  const borrowable = nonNegative(max - debt)
  const liq = value * BigInt(v.liquidation)
  const buffer = debt === 0n ? null : liq === 0n ? -10000 : Math.max(-10000, 10000 - Number(divCeil(debt * scale * 1000n * bps, liq)))
  const liquidationPrice =
    !debt || !supply ? null : divCeil(debt * unit * 1000n * 10n ** BigInt(mult.scale), supply * BigInt(v.liquidation) * mult.digits)
  const alerts = liquidationPrice === null ? [] : LOAN_ALERT_BUFFERS_PCT.filter((n) => liquidationPrice * BigInt(100 + n) < price * 100n)
  return {
    price: formatUnits(price, 6),
    value: formatUnits(value / scale, 6),
    debt: formatUnits(debt, 6),
    max: String(max),
    room: String(borrowable < BigInt(v.available) ? borrowable : BigInt(v.available)),
    overLimit: debt > max,
    ltvBps: value ? Number(divCeil(debt * scale * bps, value)) : debt ? null : 0,
    liquidationPrice: liquidationPrice === null ? null : formatUnits(liquidationPrice, 6),
    bufferBps: buffer,
    health: loanHealth(buffer),
    alerts,
    yearly: formatUnits(divCeil(debt * BigInt(v.rate), bps), 6),
    reserve: String(repayReserve(debt, v.rate)),
  }
}
export type LoanBalances = { supply: string; debt: string; free: string; usdc: string }
export function loanChange(v: LoanTerms, b: LoanBalances, action: LoanAction, raw: bigint, all: boolean) {
  const supply = BigInt(b.supply),
    debt = BigInt(b.debt),
    free = BigInt(b.free),
    usdc = BigInt(b.usdc)
  const initial = action === 'borrow',
    raises = initial || action === 'more',
    pays = action === 'repay',
    withdraws = action === 'withdraw'
  if (!loanActions.includes(action) || (all && !pays && !withdraws) || raw < 0n || raw > 18446744073709551615n || (all && raw !== 0n))
    throw new RangeError('Invalid loan action')
  const dc = initial ? free : action === 'add' ? raw : withdraws ? -(all ? supply : raw) : 0n
  const dd = raises ? raw : pays ? -(all ? debt : raw) : 0n
  const owing = debt + dd,
    locked = supply + dc
  const before = loanHealthAt(v, supply, debt)
  const after = loanHealthAt(v, nonNegative(locked), nonNegative(owing))
  const minimum = BigInt(v.minimum)
  const problem =
    initial && (supply || debt)
      ? 'This position already exists. Check its latest balance.'
      : initial && !free
        ? 'There is no stock available to lock in this wallet.'
        : !all && !raw
          ? 'Enter an amount.'
          : raises && v.fee !== 0
            ? 'The vault fee has changed. New borrowing is paused.'
            : dc > free
              ? 'Not enough unlocked stock in this wallet.'
              : pays && !debt
                ? 'There is no debt on this position.'
                : pays && !all && owing <= 0n
                  ? 'Choose Repay all to clear the debt and accrued interest.'
                  : pays && usdc < (all ? BigInt(before.reserve) : raw)
                    ? 'Not enough USDC. Repay all needs room for 15 minutes of interest.'
                    : withdraws && (!supply || locked < 0n)
                      ? 'This position has less stock locked.'
                      : withdraws && -dc > BigInt(v.withdrawable)
                        ? 'The vault cannot release that much collateral right now.'
                        : raises && raw > BigInt(v.available)
                          ? 'The vault has less USDC available.'
                          : (raises || pays) && owing > 0n && owing < minimum
                            ? 'Keep at least ' + formatUnits(minimum, 6) + ' USDC in debt' + (pays ? ' or repay all.' : '.')
                            : (raises || withdraws) && after.overLimit
                              ? 'This would exceed the borrowing limit. Add collateral or reduce the amount.'
                              : ''
  return {
    problem,
    before,
    after,
    collateralDelta: String(dc),
    debtDelta: String(dd),
    colAmount: String(withdraws && all ? LOAN_ALL : dc),
    debtAmount: String(pays && all ? LOAN_ALL : dd),
  }
}
