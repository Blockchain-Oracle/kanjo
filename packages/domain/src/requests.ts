/**
 * Request and attempt states (PLAN §2.2), shared so every screen and the API read one truth.
 *
 * A request is what was asked; an attempt is one built transaction offered to one payer. A request
 * has at most one unresolved attempt at a time (the `one_live_attempt` index), and it is renewed
 * only after that attempt is resolved.
 */

export const REQUEST_STATUSES = [
  /** Priced and waiting; payable while unexpired. */
  'open',
  /** An attempt is built, signed or broadcast; the payer is approving or the network is carrying it. */
  'paying',
  /** A matching transaction reached `confirmed`; the screen says Checking. */
  'checking',
  /** Verified at `finalized`: the exact amount reached the recipient. The volt appears only here. */
  'paid',
  /** A real credit arrived but was short; held for the recipient to accept or refund. */
  'underpaid',
  /** The 15-minute lock ran out with no unresolved attempt. */
  'expired',
  /** The owner cancelled before any attempt was in flight. */
  'cancelled',
] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

export const ATTEMPT_STATUSES = [
  /** Built and offered; not signed yet. */
  'open',
  /** We hold the payer's signed bytes. */
  'signed',
  /** Broadcast (by us, or by a sign-and-send wallet whose signature we hold as a hint). */
  'submitted',
  /** Seen at `confirmed`. */
  'confirmed',
  /** Seen and verified at `finalized`. */
  'finalized',
  /** The chain recorded a failure. */
  'failed',
  /** Its blockhash passed and no signature of it exists at `finalized`. */
  'expired',
] as const
export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number]

/** Every attempt state that still might settle. All of them sit inside `one_live_attempt`. */
export const UNRESOLVED_ATTEMPT_STATUSES = ['open', 'signed', 'submitted', 'confirmed'] as const satisfies readonly AttemptStatus[]
export type UnresolvedAttemptStatus = (typeof UNRESOLVED_ATTEMPT_STATUSES)[number]

export function isUnresolvedAttempt(status: AttemptStatus): status is UnresolvedAttemptStatus {
  return (UNRESOLVED_ATTEMPT_STATUSES as readonly AttemptStatus[]).includes(status)
}

const REQUEST_MOVES: Record<RequestStatus, readonly RequestStatus[]> = {
  // A payment can also be found by its reference without our attempt (a wallet that sent it itself).
  open: ['paying', 'checking', 'paid', 'underpaid', 'expired', 'cancelled'],
  // The attempt failed or expired: back to open (or on to expired, once open), never straight to expired.
  paying: ['checking', 'paid', 'underpaid', 'open'],
  checking: ['paid', 'underpaid', 'open'],
  // Paid is final. A second real credit is a duplicate record beside it, not a new state.
  paid: [],
  // The recipient accepts the short amount, or it is refunded.
  underpaid: ['paid', 'cancelled'],
  // An expired request can't take a new attempt; a late payment for it is found and recorded.
  expired: ['checking', 'paid', 'underpaid'],
  cancelled: [],
}

const ATTEMPT_MOVES: Record<AttemptStatus, readonly AttemptStatus[]> = {
  open: ['signed', 'submitted', 'confirmed', 'finalized', 'failed', 'expired'],
  signed: ['submitted', 'confirmed', 'finalized', 'failed', 'expired'],
  submitted: ['confirmed', 'finalized', 'failed', 'expired'],
  confirmed: ['finalized', 'failed'],
  finalized: [],
  failed: [],
  expired: [],
}

export function canMoveRequest(from: RequestStatus, to: RequestStatus): boolean {
  return REQUEST_MOVES[from].includes(to)
}

export function canMoveAttempt(from: AttemptStatus, to: AttemptStatus): boolean {
  return ATTEMPT_MOVES[from].includes(to)
}
