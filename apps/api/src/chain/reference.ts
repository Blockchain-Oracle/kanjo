import { address, type Slot, type Signature } from '@solana/kit'
import type { SolanaRpc } from './rpc'

/** A full page means "keep looking". Never treat a gap, repeated cursor, or failed
 * page as proof that the reference has no further transactions. */
export async function* finalizedReferences(rpc: SolanaRpc, reference: string, minContextSlot: Slot, until?: Signature) {
  const limit = 32
  let before: Signature | undefined
  const seen = new Set<Signature>()
  while (true) {
    const page = await rpc
      .getSignaturesForAddress(address(reference), {
        commitment: 'finalized',
        minContextSlot,
        limit,
        ...(before ? { before } : {}),
        ...(until ? { until } : {}),
      })
      .send()
    if (!page.length) return
    for (const row of page) {
      if (seen.has(row.signature)) throw new Error('Reference cursor repeated')
      seen.add(row.signature)
      yield row
    }
    if (page.length < limit) return
    before = page.at(-1)!.signature
  }
}
