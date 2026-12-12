/**
 * Receipt verification (PLAN §2.2 step 6, core tests 3 and 4).
 *
 * `readCredit` reads what a finalized transaction did to one wallet's USDC, from RPC's
 * `getTransaction(…, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 })`. It looks at
 * token balances, not instructions, so a direct transfer, a swap and a wallet's own Solana Pay
 * transaction are all read the same way. `classifyCredit` then decides what that credit means for
 * a request, given what the database already knows.
 */
import { CLUSTERS, type ClusterId } from '@kanjo/domain'

/** The parts of a jsonParsed transaction the checks read. */
export interface ParsedTransaction {
  slot: number
  blockTime: number | null
  meta: {
    err: unknown
    fee: number
    preTokenBalances?: TokenBalance[] | null
    postTokenBalances?: TokenBalance[] | null
  } | null
  transaction: {
    signatures: string[]
    message: {
      accountKeys: { pubkey: string; signer: boolean; writable: boolean }[]
    }
  }
}

export interface TokenBalance {
  accountIndex: number
  mint: string
  owner?: string
  uiTokenAmount: { amount: string; decimals: number }
}

export interface Credit {
  signature: string
  slot: number
  /** Seconds since the epoch, as the block recorded it. */
  blockTime: number | null
  /** False when the chain recorded a failure; nothing moved then. */
  succeeded: boolean
  /** Net base units the recipient's accounts of the cluster's USDC gained (0 when none). */
  credited: bigint
  /** The recipient's token account that rose, for the receipt. */
  account: string | null
  /** The wallet whose USDC fell the most: who paid. Null when no USDC left anyone. */
  from: string | null
  /** Every signer, the fee payer first. */
  signers: string[]
  feePayer: string
  feeLamports: bigint
  /** Whether the request's reference key is in the transaction's accounts. */
  hasReference: boolean
}

export interface CreditQuery {
  cluster: ClusterId
  /** The wallet that should be paid (owner of the token account). */
  recipient: string
  /** The request's reference key, when there is one. */
  reference?: string
}

/** What one transaction did to `recipient`'s USDC on `cluster`. */
export function readCredit(tx: ParsedTransaction, query: CreditQuery): Credit {
  const mint = CLUSTERS[query.cluster].usdcMint
  const keys = tx.transaction.message.accountKeys
  const meta = tx.meta
  const succeeded = meta != null && meta.err == null

  // Net change per token account of this mint. An account missing from the pre-balances was
  // created in this transaction, so it started at zero.
  const change = new Map<number, { owner?: string; delta: bigint }>()
  for (const balance of meta?.postTokenBalances ?? []) {
    if (balance.mint !== mint) continue
    change.set(balance.accountIndex, {
      owner: balance.owner,
      delta: BigInt(balance.uiTokenAmount.amount),
    })
  }
  for (const balance of meta?.preTokenBalances ?? []) {
    if (balance.mint !== mint) continue
    const entry = change.get(balance.accountIndex) ?? {
      owner: balance.owner,
      delta: 0n,
    }
    entry.delta -= BigInt(balance.uiTokenAmount.amount)
    change.set(balance.accountIndex, entry)
  }

  let credited = 0n
  let account: string | null = null
  let best = 0n
  let from: string | null = null
  for (const [index, { owner, delta }] of change) {
    if (owner === query.recipient) {
      credited += delta
      if (delta > 0n && account == null) account = keys[index]?.pubkey ?? null
    } else if (delta < best && owner) {
      best = delta
      from = owner
    }
  }

  const signers = keys.filter((key) => key.signer).map((key) => key.pubkey)
  return {
    signature: tx.transaction.signatures[0] ?? '',
    slot: tx.slot,
    blockTime: tx.blockTime,
    succeeded,
    // A failed transaction moves nothing, whatever its balances say.
    credited: succeeded ? credited : 0n,
    account: succeeded ? account : null,
    from: succeeded ? from : null,
    signers,
    feePayer: signers[0] ?? '',
    feeLamports: BigInt(meta?.fee ?? 0),
    hasReference: query.reference != null && keys.some((key) => key.pubkey === query.reference),
  }
}

/**
 * What a credit means for a request.
 * - `paid`: it settles the request (at least the amount due; `extra` is anything above it).
 * - `paid-twice`: the request was already fulfilled, so this whole credit is extra.
 * - `short`: less than the amount due arrived; the request is held as underpaid.
 * - `none`: nothing reached the recipient (a failed transaction, another mint, another wallet).
 */
export type CreditKind = 'paid' | 'paid-twice' | 'short' | 'none'

export interface Classified {
  kind: CreditKind
  /** Base units above the amount due (`paid`), or the whole credit (`paid-twice`). */
  extra: bigint
  /** Base units still missing (`short`). */
  missing: bigint
}

export function classifyCredit(credited: bigint, due: bigint, alreadyFulfilled: boolean): Classified {
  if (due <= 0n) throw new RangeError('The amount due must be positive')
  if (credited <= 0n) return { kind: 'none', extra: 0n, missing: 0n }
  if (alreadyFulfilled) return { kind: 'paid-twice', extra: credited, missing: 0n }
  if (credited < due) return { kind: 'short', extra: 0n, missing: due - credited }
  return { kind: 'paid', extra: credited - due, missing: 0n }
}
