/**
 * What Test funds may say about each token (S02 check 27, plan §11.1), from reads alone:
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

const FUND_DECIMALS: Record<TestFund, number> = { sol: 9, usdc: 6 }
const NBSP_DEVNET = 'Solana Devnet'

/** What one token's step says, the same on every platform. `notYet`: a faucet was opened and a later read still found nothing. */
export function fundSub(which: TestFund, line: FundLine, locale: string, notYet: boolean, need: bigint | null): string {
  const symbol = which === 'sol' ? 'SOL' : 'USDC'
  const say = (raw: bigint) => `${tokenAmount(formatUnits(raw, FUND_DECIMALS[which]), locale, { max: FUND_DECIMALS[which] })} ${symbol}`
  switch (line.state) {
    case 'arrived':
      return `${say(line.arrived)} arrived`
    case 'available':
      return `${say(line.held)} available`
    case 'unknown-cost':
      return 'Could not check account setup costs. Refresh to try again.'
    case 'short':
      return need == null ? 'Fee estimate unavailable' : `Allow ${say(need)} for fees and a new account. Existing accounts cost less.`
    case 'none':
      if (which === 'sol') return notYet ? 'Not here yet' : 'Free from the Solana faucet'
      return notYet ? `Not here yet. Pick ${NBSP_DEVNET} on the faucet` : `From Circle's faucet. Pick ${NBSP_DEVNET}`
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

/** Keep unavailable reads distinct from a successful read of zero. */
export function fundingGuide(lines: Record<TestFund, FundLine>, current: boolean, loading: boolean) {
  const usdc = lines.usdc.state !== 'none'
  const sol = lines.sol.state === 'available' || lines.sol.state === 'arrived'
  const done = current && sol && usdc
  if (current && usdc && lines.sol.state === 'unknown-cost')
    return {
      done: false,
      sol,
      usdc,
      next: 'sol' as const,
      title: 'Check fees again',
      help: 'Your tokens are here. We couldn’t check the latest account setup cost.',
    }
  const next: TestFund = usdc ? 'sol' : 'usdc'
  const title = !current
    ? loading
      ? 'Checking balances…'
      : 'Balances unavailable'
    : done
      ? 'Test funds available'
      : usdc
        ? 'Get SOL for fees'
        : 'Get test USDC'
  const help = !current
    ? 'We need a current Solana Devnet balance to check your funds.'
    : done
      ? 'You have both test tokens. Check the amount and fees before paying.'
      : usdc
        ? 'Devnet SOL covers network fees and can open the recipient’s USDC account.'
        : 'You can request money with an empty wallet. Add test USDC to pay someone.'
  return { title, help, done, next, sol, usdc }
}
