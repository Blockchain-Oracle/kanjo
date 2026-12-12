import { CLUSTERS, type ClusterId } from './clusters'
import { fromBase58, WalletProblem } from './wallet'

/**
 * Accept only the exact direct USDC message shape the review explains. No address
 * tables, arbitrary program calls, third instruction, extra signatures or trailing bytes.
 * For this fixed-size v0 message every compact length fits in one byte.
 */
export function checkDirectTransfer(
  wire: Uint8Array,
  review: { sponsor?: string | null; payer: string; reference: string; recipient: string; cluster: ClusterId; usdcBase: string },
) {
  const check = (ok: boolean) => {
    if (!ok) throw new WalletProblem('The transaction differs from your review. Reopen this request before paying.')
  }
  let i = 0
  const read = () => wire[i++] ?? -1
  const take = (n: number) => {
    const bytes = wire.slice(i, i + n)
    i += n
    check(bytes.length === n)
    return bytes
  }
  const count = review.sponsor ? 3 : 2
  check(read() === count)
  const signatures = Array.from({ length: count }, () => take(64))
  check(read() === 128 && read() === count && read() === count - 1 && read() === 5 && read() === count + 7)
  const keys = Array.from({ length: count + 7 }, () => take(32))
  const at = (index: number, expected: string) => {
    const bytes = fromBase58(expected)
    return bytes.length === 32 && !!keys[index]?.every((b, k) => bytes[k] === b)
  }
  const payer = review.sponsor ? (at(1, review.payer) ? 1 : 2) : 0
  const reference = review.sponsor ? 3 - payer : 1
  if (review.sponsor) check(at(0, review.sponsor) && review.sponsor !== review.payer && review.sponsor !== review.recipient)
  check(at(payer, review.payer) && at(reference, review.reference) && review.reference !== review.payer)
  check(signatures.every((sig, index) => sig.some((b) => b !== 0) === (index !== payer)))
  take(32)
  const token = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
  const mint = CLUSTERS[review.cluster].usdcMint
  check(read() === 2 && at(read(), 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))
  check(read() === 6 && read() === 0)
  const target = read()
  check(
    (target === count || target === count + 1) &&
      at(read(), review.recipient) &&
      at(read(), mint) &&
      at(read(), '11111111111111111111111111111111') &&
      at(read(), token),
  )
  check(read() === 1 && read() === 1)
  check(
    at(read(), token) &&
      read() === 5 &&
      read() === 2 * count + 1 - target &&
      at(read(), mint) &&
      read() === target &&
      read() === payer &&
      read() === reference,
  )
  check(read() === 10 && read() === 12)
  let units = 0n
  for (let k = 0n; k < 8n; k++) units += BigInt(read()) << (8n * k)
  check(units > 0n && String(units) === review.usdcBase && read() === 6 && read() === 0 && i === wire.length)
}
