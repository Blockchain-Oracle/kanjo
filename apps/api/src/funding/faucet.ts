/**
 * Test money in one tap, from Coinbase Developer Platform's free Devnet faucet: 1 USDC or
 * 0.00125 SOL a claim, at most ten claims of each a day for the whole project, not per person, so
 * the test desk (reserve.ts) answers first. Devnet only by design (the faucet serves no other network). When it
 * says no, the person still has Circle's and Solana's own faucets on the same screen.
 */
import type { Config } from '../config'
import { ApiError } from '../lib/errors'
import { cdpAuth } from './signing'

const HOST = 'api.cdp.coinbase.com'
const PATH = '/platform/v2/solana/faucet'

export type FaucetToken = 'usdc' | 'sol'

export async function requestTestMoney(cfg: Config, address: string, token: FaucetToken) {
  let response: Response
  try {
    response = await fetch('https://' + HOST + PATH, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: cdpAuth(cfg, 'POST', HOST, PATH),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ address, token }),
    })
  } catch {
    throw new ApiError(503, 'faucet-unavailable', "Coinbase's test faucet didn't answer. Use Circle's faucet below.")
  }
  if (response.status === 429) throw new ApiError(429, 'faucet-limit', "Today's test money has run out here. Use Circle's faucet below.")
  if (!response.ok) {
    await response.body?.cancel()
    throw new ApiError(503, 'faucet-unavailable', "Coinbase's test faucet didn't send it. Use Circle's faucet below.")
  }
  const body = (await response.json()) as { transactionSignature?: unknown }
  return {
    signature: typeof body.transactionSignature === 'string' ? body.transactionSignature : null,
  }
}
