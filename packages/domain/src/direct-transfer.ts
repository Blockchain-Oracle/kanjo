import { CLUSTERS, type ClusterId } from './clusters'
import { fromBase58, WalletProblem } from './wallet'

/**
 * Accept only the exact direct USDC message shape the review explains. No address
 * tables, arbitrary program calls, third instruction, extra signatures or trailing bytes.
 * For this fixed-size v0 message every compact length fits in one byte.
 */
export function checkDirectTransfer(
  wire: Uint8Array,
  review: { payer: string; reference: string; recipient: string; cluster: ClusterId; usdcBase: string },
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
  check(read() === 2)
  check(take(64).every((b) => b === 0) && take(64).some((b) => b !== 0))
  check(read() === 128 && read() === 2 && read() === 1 && read() === 5 && read() === 9)
  const keys = Array.from({ length: 9 }, () => take(32))
  const at = (index: number, expected: string) => {
    const bytes = fromBase58(expected)
    return bytes.length === 32 && !!keys[index]?.every((b, k) => bytes[k] === b)
  }
  check(at(0, review.payer) && at(1, review.reference))
  take(32)
  const token = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
  const mint = CLUSTERS[review.cluster].usdcMint
  check(read() === 2 && at(read(), 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))
  check(read() === 6 && read() === 0)
  const target = read()
  check(
    (target === 2 || target === 3) &&
      at(read(), review.recipient) &&
      at(read(), mint) &&
      at(read(), '11111111111111111111111111111111') &&
      at(read(), token),
  )
  check(read() === 1 && read() === 1)
  check(at(read(), token) && read() === 5 && read() === 5 - target && at(read(), mint) && read() === target && read() === 0 && read() === 1)
  check(read() === 10 && read() === 12)
  let units = 0n
  for (let k = 0n; k < 8n; k++) units += BigInt(read()) << (8n * k)
  check(units > 0n && String(units) === review.usdcBase && read() === 6 && read() === 0 && i === wire.length)
}
