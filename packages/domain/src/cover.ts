import { COVER_PER_WALLET_PER_DAY } from './constants'
export type CoverReason = 'seeker' | 'low-sol'
export type CoverStatus = CoverReason | 'self' | 'unavailable' | 'limit' | 'budget'

export function coverDecision(input: {
  seeker: boolean
  balance: bigint
  directCost: bigint
  reserve: bigint
  uses: number
  committed: bigint
  budget: bigint
  available: bigint
}): CoverStatus {
  const reason = input.seeker ? 'seeker' : input.balance < input.directCost ? 'low-sol' : 'self'
  if (reason === 'self') return reason
  if (input.uses >= COVER_PER_WALLET_PER_DAY) return 'limit'
  if (input.reserve <= 0n || input.reserve > input.available) return 'unavailable'
  if (input.committed + input.reserve > input.budget) return 'budget'
  return reason
}
