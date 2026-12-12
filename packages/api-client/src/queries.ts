/**
 * Query keys and fetchers, once, for the web and native apps (S02 check 7). Each factory returns a
 * plain `{ queryKey, queryFn, staleTime }` that `useQuery` takes as is, so both apps cache the same
 * data under the same keys. Every chain read carries the cluster and the owner in its key, so an
 * answer for another wallet or cluster never lands on screen; `staleTime` follows the server's own
 * refresh time for that data (`CACHE_TTL_MS`), so a client never asks sooner than the server could
 * have something new.
 */
import { CACHE_TTL_MS, type ClusterId } from '@kanjo/domain'
import { DetailedError, parseResponse } from 'hono/client'

import type { ApiClient } from './index'

/** Every key starts with one of these, so a whole class can be invalidated at once. */
export const QUERY_ROOTS = ['rates', 'fx', 'markets', 'watch', 'holdings', 'pnl', 'seeker', 'session', 'account'] as const

export function createQueries(api: ApiClient) {
  const v1 = api.v1
  return {
    rates: () => ({
      queryKey: ['rates'] as const,
      queryFn: () => parseResponse(v1.rates.$get()),
      staleTime: CACHE_TTL_MS.prices,
    }),
    fx: () => ({
      queryKey: ['fx'] as const,
      queryFn: () => parseResponse(v1.fx.$get()),
      staleTime: CACHE_TTL_MS.fx,
    }),
    markets: () => ({
      queryKey: ['markets'] as const,
      queryFn: () => parseResponse(v1.markets.$get()),
      staleTime: CACHE_TTL_MS.markets,
    }),
    watch: (ids: readonly string[]) => {
      const sorted = [...new Set(ids)].sort()
      return {
        queryKey: ['watch', sorted.join(',')] as const,
        queryFn: () => parseResponse(v1.markets.watch.$get({ query: sorted.length ? { ids: sorted.join(',') } : {} })),
        staleTime: CACHE_TTL_MS.markets,
      }
    },
    holdings: (cluster: ClusterId, owner: string) => ({
      queryKey: ['holdings', cluster, owner] as const,
      queryFn: () => parseResponse(v1.wallets[':owner'].holdings.$get({ param: { owner }, query: { cluster } })),
      staleTime: CACHE_TTL_MS.holdings,
    }),
    pnl: (owner: string) => ({
      queryKey: ['pnl', 'mainnet', owner] as const,
      queryFn: () => parseResponse(v1.wallets[':owner'].pnl.$get({ param: { owner } })),
      staleTime: CACHE_TTL_MS.pnl,
    }),
    seeker: (owner: string) => ({
      queryKey: ['seeker', 'mainnet', owner] as const,
      queryFn: () => parseResponse(v1.seeker[':owner'].$get({ param: { owner } })),
      staleTime: CACHE_TTL_MS.seeker,
    }),
    account: (cluster: ClusterId, address: string) => ({
      queryKey: ['account', cluster, address] as const,
      queryFn: () => parseResponse(v1.accounts[':address'].$get({ param: { address }, query: { cluster } })),
      staleTime: CACHE_TTL_MS.account,
    }),
    /** Which sign-ins create a wallet now (Privy's dashboard), so Connect offers only those. */
    signInMethods: () => ({
      queryKey: ['sign-in-methods'] as const,
      queryFn: () => parseResponse(v1.auth.methods.$get()),
      staleTime: 60_000,
    }),
    /** The signed-in session for `tokenId` (a short fingerprint of the token, never the token). */
    session: (tokenId: string) => ({
      queryKey: ['session', tokenId] as const,
      queryFn: () => parseResponse(v1.auth.session.$get()),
      staleTime: 5 * 60_000,
    }),
  }
}

export type Queries = ReturnType<typeof createQueries>

/** What a screen needs from a failed call: the HTTP status, our error code and our plain message. */
export interface ApiProblem {
  status: number | null
  code: string
  message: string
  /** Which provider failed, for a 502 (CoinGecko, Jupiter or Solana's RPC). */
  provider?: string
  retryAfterSeconds?: number
}

export function apiProblem(error: unknown): ApiProblem {
  if (error instanceof DetailedError) {
    const detail = (error.detail ?? {}) as { data?: { error?: string; message?: string; provider?: string } }
    const body = detail.data ?? {}
    return {
      status: error.statusCode ?? null,
      code: body.error ?? 'error',
      message: body.message ?? 'Something went wrong',
      ...(body.provider ? { provider: body.provider } : {}),
    }
  }
  // fetch() itself failed: offline, DNS, or the server didn't answer.
  return { status: null, code: 'network', message: "Couldn't reach Kanjo. Check your connection." }
}

/** Retry policy both apps use: never retry a 4xx (it won't change), retry network and 5xx twice. */
export function shouldRetry(failureCount: number, error: unknown) {
  const { status } = apiProblem(error)
  if (status != null && status >= 400 && status < 500 && status !== 429) return false
  return failureCount < 2
}
