/**
 * What the Devnet faucet may say about each token (S02 check 27, plan §11.1), from reads alone:
 * - an amount already in the wallet is **available**, never "arrived";
 * - **arrived** needs a later read that holds more than the first read this screen made;
 * - SOL below one payment's fee and the payee's new token account is **short**: a payer owes both
 *   until S04's fee cover, while a recipient can request with nothing at all.
 * Amounts are base units. SOL and Circle's Devnet USDC carry no Token-2022 extension, so `raw` is
 * exactly what the wallet holds.
 */
import { CLUSTERS } from './clusters'
import { SOL_MINT } from './constants'
import { tokenAmount } from './format'
import { formatUnits } from './money'

/** Solana's base fee for one signature. */
export const SIGNATURE_FEE_LAMPORTS = 5_000n
// Payment review reads the compiled message fee. Before a bill is selected, allow for
// the payer, the reference signature and a new associated account at Devnet's current rent.
export const estimatedPaymentCost = (rent: string | undefined) => (rent == null ? null : 2n * SIGNATURE_FEE_LAMPORTS + BigInt(rent))

/** The two tokens Test funds watches, both on Solana Devnet. */
export const TEST_FUND_MINTS = {
  sol: SOL_MINT,
  usdc: CLUSTERS.devnet.usdcMint,
} as const
export type TestFund = keyof typeof TEST_FUND_MINTS

export type FundState = 'unknown-cost' | 'none' | 'short' | 'available' | 'arrived'

export interface FundLine {
  state: FundState
  /** What the wallet holds now, in base units. */
  held: bigint
  /** How much more than the screen's first read: what landed while it watched. */
  arrived: bigint
}

/** The sum of a mint's accounts in base units, or null before the first read. */
export function heldRaw(holdings: readonly { mint: string; raw: string }[] | undefined, mint: string): bigint | null {
  if (!holdings) return null
  return holdings.filter((h) => h.mint === mint).reduce((sum, h) => sum + BigInt(h.raw), 0n)
}

/**
 * One token's line. `first` is the screen's first read for this wallet (null until it lands);
 * `need` is the least that counts as enough (one base unit for USDC, a payment's SOL for SOL).
 */
export function fundLine(held: bigint | null, first: bigint | null, need: bigint | null = 1n): FundLine {
  const now = held ?? 0n
  const base = first ?? now
  const arrived = now > base ? now - base : 0n
  const state: FundState =
    now === 0n ? 'none' : need == null ? 'unknown-cost' : now < need ? 'short' : arrived > 0n ? 'arrived' : 'available'
  return { state, held: now, arrived }
}

/**
 * A path inside this app to return to (`then=`), never another origin or scheme (S02 check 26). It
 * may carry one encoded query, so a screen that sends the person on keeps its own task:
 * `/test-funds?then=%2Fr%2F…` comes back to Test funds, which then returns to the request.
 */
export function isInternalPath(value: unknown): value is string {
  return typeof value === 'string' && /^\/(?!\/)[\w\-/]*(\?[\w\-.%=&]*)?$/.test(value)
}

/** `path`, returning to `then` afterwards when there is one. */
export const withThen = (path: string, then: string | undefined) => (then ? `${path}?then=${encodeURIComponent(then)}` : path)

export const FUND_DECIMALS: Record<TestFund, number> = { usdc: 6, sol: 9 }

/** What one token's line says in the faucet, the same on every platform. */
export function fundSub(which: TestFund, line: FundLine, locale: string, need: bigint | null): string {
  const say = (raw: bigint) =>
    `${tokenAmount(formatUnits(raw, FUND_DECIMALS[which]), locale, { max: FUND_DECIMALS[which] })} ${which === 'sol' ? 'SOL' : 'USDC'}`
  switch (line.state) {
    case 'arrived':
      return `${say(line.arrived)} arrived`
    case 'short':
      return need == null ? 'Pays network fees' : `Keep ${say(need)} for fees`
    default:
      return which === 'sol' ? 'Pays network fees' : 'For bills, sends and swaps'
  }
}

/** The faucet steps are complete. Only a payment quote can say whether a specific bill is covered. */
export const fundsReady = (sol: FundLine, usdc: FundLine) =>
  (sol.state === 'available' || sol.state === 'arrived') && (usdc.state === 'available' || usdc.state === 'arrived')

type Read = readonly { mint: string; raw: string }[] | undefined

/** Both lines from the latest read and the screen's first read of the same wallet. */
export function testFundLines(latest: Read, first: Read, need: bigint | null): Record<TestFund, FundLine> {
  return {
    sol: fundLine(heldRaw(latest, TEST_FUND_MINTS.sol), heldRaw(first, TEST_FUND_MINTS.sol), need),
    usdc: fundLine(heldRaw(latest, TEST_FUND_MINTS.usdc), heldRaw(first, TEST_FUND_MINTS.usdc)),
  }
}
