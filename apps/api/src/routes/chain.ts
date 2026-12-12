/** Chain reads through our RPC, per cluster. Clients never call a keyed RPC. */
import { AddressSchema, ClusterSchema } from '@kanjo/domain'
import { Hono, type Context } from 'hono'
import { z } from 'zod'

import { readHoldings } from '../chain/holdings'
import { badRequest, notFound } from '../lib/errors'
import { clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'

const Cluster = z.object({ cluster: ClusterSchema })
const MainnetDefault = z.object({ cluster: ClusterSchema.default('mainnet') })

export function chainRoutes(s: Services) {
  const spend = (c: Context) => s.rpcMisses.take(clientIp(c))

  return new Hono()
    .get('/devnet/funding', async (c) => {
      spend(c)
      const rentLamports = await s.chain.rentForTokenAccount('devnet')
      return c.json({ cluster: 'devnet' as const, rentLamports })
    })
    .get('/wallets/:owner/holdings', valid('param', z.object({ owner: AddressSchema })), valid('query', Cluster), async (c) => {
      spend(c)
      return c.json(await readHoldings(s.chain, s.market, c.req.valid('query').cluster, c.req.valid('param').owner))
    })
    .get('/accounts/:address', valid('param', z.object({ address: AddressSchema })), valid('query', Cluster), async (c) => {
      spend(c)
      return c.json(await s.chain.account(c.req.valid('query').cluster, c.req.valid('param').address))
    })
    .get('/send-check', valid('query', z.object({ to: AddressSchema, cluster: ClusterSchema })), async (c) => {
      spend(c)
      const { to, cluster } = c.req.valid('query')
      return c.json(await s.chain.sendCheck(cluster, to))
    })
    .get(
      '/mints',
      valid(
        'query',
        MainnetDefault.extend({
          ids: z
            .string()
            .transform((text) => text.split(',').filter(Boolean))
            .pipe(z.array(AddressSchema).min(1).max(10)),
        }),
      ),
      async (c) => {
        spend(c)
        const { ids, cluster } = c.req.valid('query')
        return c.json({ cluster, fetchedAt: new Date().toISOString(), source: 'solana-rpc', mints: await s.chain.mints(cluster, ids) })
      },
    )
    .get('/mints/:mint/facts', valid('param', z.object({ mint: AddressSchema })), valid('query', MainnetDefault), async (c) => {
      spend(c)
      const facts = await s.chain.mintFacts(c.req.valid('query').cluster, c.req.valid('param').mint)
      if (!facts) throw notFound('Mint facts are unavailable right now', 'unknown')
      if ('notAMint' in facts) throw badRequest('That address is not a token mint', 'not-a-mint')
      return c.json({ ...facts, fetchedAt: new Date().toISOString(), source: 'solana-rpc' })
    })
    .get('/seeker/:owner', valid('param', z.object({ owner: AddressSchema })), async (c) => {
      spend(c)
      return c.json(await s.chain.seeker(c.req.valid('param').owner))
    })
}
