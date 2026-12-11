/**
 * Type-checks the way an app uses the client, against the compiled declarations only. If a route's
 * answer changes shape, this file stops compiling.
 */
import { createApiClient, type InferResponseType } from '@kanjo/api-client'

const api = createApiClient('https://api.example', { token: () => null })

type Rates = InferResponseType<typeof api.v1.rates.$get, 200>
export const usdcPerNaira = (rates: Rates): string | null => rates.value.usdc.NGN

// These must fail: if the types ever collapse to `any`, the unused @ts-expect-error fails the check.
// @ts-expect-error a request's rate is the exact decimal string, never a float
export const wrongRate = (rates: Rates): number => rates.value.usdc.NGN
// @ts-expect-error holdings need a cluster
void api.v1.wallets[':owner'].holdings.$get({ param: { owner: 'x' }, query: {} })
// @ts-expect-error there is no such route
void api.v1.nothing

export async function walk() {
  const rates = await api.v1.rates.$get()
  if (rates.ok) {
    const body = await rates.json()
    const at: string | null = body.sourceAt
    const stale: boolean = body.stale
    void [at, stale, body.value.coins['usd-coin']?.prices.USD]
  }

  const holdings = await api.v1.wallets[':owner'].holdings.$get({ param: { owner: 'Em87gMXGEWsaZ9kxM66cTUDW2WcbKWeBf9EN6Fz6eqAg' }, query: { cluster: 'devnet' } })
  if (holdings.ok) {
    const body = await holdings.json()
    for (const holding of body.value.holdings) {
      const shown: string | null = holding.shown
      const matches: boolean | null = holding.matchesRpc
      void [shown, matches, holding.priceUsd]
    }
  }

  const token = await api.v1.tokens[':mint'].$get({ param: { mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3' } })
  if (token.ok) {
    const body = await token.json()
    const price: number | null | undefined = body.value.price
    void price
  }

  const quote = await api.v1.trade.quote.$get({ query: { mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3', amount: '1000000', side: 'buy' } })
  if (quote.ok) {
    const body = await quote.json()
    if (body.ok) {
      const expiresAt: string = body.quote.expiresAt
      void expiresAt
    } else {
      const reason: 'no-route' = body.reason
      void reason
    }
  }

  const input = await api.v1.auth['sign-in-input'].$post({ json: { cluster: 'devnet' } })
  if (input.ok) {
    const body = await input.json()
    const nonce: string = body.input.nonce
    void nonce
  }
}
