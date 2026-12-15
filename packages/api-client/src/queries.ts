/**
 * Query keys and fetchers, once, for the web and native apps (S02 check 7). Each factory returns a
 * plain `{ queryKey, queryFn, staleTime }` that `useQuery` takes as is, so both apps cache the same
 * data under the same keys. Every chain read carries the cluster and the owner in its key, so an
 * answer for another wallet or cluster never lands on screen; `staleTime` follows the server's own
 * refresh time for that data (`CACHE_TTL_MS`), so a client never asks sooner than the server could
 * have something new. The one exception: an answer the server marks stale (served from its saved
 * copy just after a restart, or while a provider is down) is asked for again every 15 s until fresh.
 */
import { CACHE_TTL_MS, type ClusterId, type Period } from '@kanjo/domain'
import { DetailedError, parseResponse } from 'hono/client'

import { deskQuery } from './desk'
import type { ApiClient } from './index'

/** How soon to ask again while the server answers from an old copy. */
export const STALE_RECHECK_MS = 15_000

/**
 * `refetchInterval` for every public read: a stale answer (`stale`, or a holdings answer whose prices
 * are stale) is asked for again shortly, so a first launch after an API restart never keeps an
 * hour-old price on screen for the whole TTL. Fresh answers poll on nothing; `staleTime` governs them.
 */
export function recheckWhileStale(query: { state: { data: unknown } }): number | false {
  const data = query.state.data as { stale?: boolean; value?: { prices?: { stale?: boolean } } } | undefined
  return data?.stale || data?.value?.prices?.stale ? STALE_RECHECK_MS : false
}

/** Every key starts with one of these, so a whole class can be invalidated at once. */
export const QUERY_ROOTS = ['rates', 'fx', 'markets', 'watch', 'holdings', 'pnl', 'seeker', 'session', 'account'] as const

export function createQueries(api: ApiClient) {
  const v1 = api.v1
  return {
    issuerMarkets: (id: string) => ({
      queryKey: ['issuer-markets', id] as const,
      queryFn: () => parseResponse(v1.rwa[':id'].issuers.$get({ param: { id } })),
      enabled: !!id,
      retry: false,
      staleTime: CACHE_TTL_MS.markets,
      refetchInterval: recheckWhileStale,
    }),
    treasury: (id: string) => ({
      queryKey: ['treasury', id] as const,
      queryFn: () => parseResponse(v1.rwa[':id'].treasury.$get({ param: { id } })),
      enabled: !!id,
      retry: false,
      staleTime: 3600000,
    }),
    context: (id: string, before?: string) => ({
      queryKey: ['market-context', id, before] as const,
      queryFn: () => parseResponse(v1.coins[':id'].context.$get({ param: { id }, query: { before } })),
      enabled: !!id,
      retry: false,
      staleTime: 900000,
      refetchInterval: recheckWhileStale,
    }),
    mintChart: (mint: string, days: Period) => ({
      queryKey: ['mint-chart', mint, days] as const,
      queryFn: () => parseResponse(v1.tokens[':mint'].chart.$get({ param: { mint }, query: { days } })),
      enabled: !!mint,
      retry: false,
      staleTime: CACHE_TTL_MS.chart1d,
      refetchInterval: recheckWhileStale,
    }),
    holders: (mint: string) => ({
      queryKey: ['holders', mint] as const,
      queryFn: () => parseResponse(v1.tokens[':mint'].holders.$get({ param: { mint } })),
      enabled: !!mint,
      retry: false,
      staleTime: CACHE_TTL_MS.holders,
      refetchInterval: recheckWhileStale,
    }),
    trend: (mint: string) => ({
      queryKey: ['holder-trend', mint] as const,
      queryFn: () => parseResponse(v1.tokens[':mint'].trend.$get({ param: { mint } })),
      enabled: !!mint,
      retry: false,
      staleTime: 3600000,
      refetchInterval: recheckWhileStale,
    }),
    flow: (mint: string) => ({
      queryKey: ['trades', mint] as const,
      queryFn: () => parseResponse(v1.tokens[':mint'].flow.$get({ param: { mint } })),
      enabled: !!mint,
      retry: false,
      staleTime: 90000,
      refetchInterval: recheckWhileStale,
    }),
    stocks: () => ({
      queryKey: ['stocks'] as const,
      queryFn: () => parseResponse(v1.stocks.$get()),
      staleTime: CACHE_TTL_MS.rwa,
      refetchInterval: recheckWhileStale,
    }),
    stock: (id: string) => ({
      queryKey: ['rwa', id] as const,
      queryFn: () => parseResponse(v1.rwa[':id'].$get({ param: { id } })),
      staleTime: CACHE_TTL_MS.rwa,
      refetchInterval: recheckWhileStale,
    }),
    search: (q: string) => ({
      queryKey: ['search', q] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => parseResponse(v1.search.$get({ query: { q } }, { init: { signal } })),
      enabled: q.length >= 2 && q.length <= 80,
      staleTime: CACHE_TTL_MS.markets,
      retry: false as const,
    }),
    coin: (id: string) => ({
      queryKey: ['coin', id] as const,
      queryFn: () => parseResponse(v1.coins[':id'].summary.$get({ param: { id } })),
      enabled: !!id,
      staleTime: CACHE_TTL_MS.markets,
      refetchInterval: recheckWhileStale,
    }),
    token: (mint: string) => ({
      queryKey: ['token', mint] as const,
      queryFn: () => parseResponse(v1.tokens[':mint'].$get({ param: { mint } })),
      enabled: !!mint,
      staleTime: CACHE_TTL_MS.markets,
      refetchInterval: recheckWhileStale,
    }),
    chart: (id: string, days: Period) => ({
      queryKey: ['chart', id, days] as const,
      queryFn: () => parseResponse(v1.coins[':id'].chart.$get({ param: { id }, query: { days } })),
      enabled: !!id,
      staleTime: CACHE_TTL_MS.chart1d,
    }),
    desk: () => deskQuery(api),
    devnetFunding: () => ({
      queryKey: ['devnetFunding'] as const,
      queryFn: () => parseResponse(v1.devnet.funding.$get()),
      staleTime: 60_000,
      refetchInterval: 60_000,
    }),
    rates: () => ({
      queryKey: ['rates'] as const,
      queryFn: () => parseResponse(v1.rates.$get()),
      staleTime: CACHE_TTL_MS.prices,
      refetchInterval: recheckWhileStale,
    }),
    fx: () => ({
      queryKey: ['fx'] as const,
      queryFn: () => parseResponse(v1.fx.$get()),
      staleTime: CACHE_TTL_MS.fx,
      refetchInterval: recheckWhileStale,
    }),
    markets: () => ({
      queryKey: ['markets'] as const,
      queryFn: () => parseResponse(v1.markets.$get()),
      staleTime: CACHE_TTL_MS.markets,
      refetchInterval: recheckWhileStale,
    }),
    watch: (ids: readonly string[]) => {
      const sorted = [...new Set(ids)].sort()
      return {
        queryKey: ['watch', sorted.join(',')] as const,
        queryFn: () =>
          parseResponse(
            v1.markets.watch.$get({
              query: sorted.length ? { ids: sorted.join(',') } : {},
            }),
          ),
        staleTime: CACHE_TTL_MS.markets,
        refetchInterval: recheckWhileStale,
      }
    },
    holdings: (cluster: ClusterId, owner: string) => ({
      queryKey: ['holdings', cluster, owner] as const,
      queryFn: () =>
        parseResponse(
          v1.wallets[':owner'].holdings.$get({
            param: { owner },
            query: { cluster },
          }),
        ),
      staleTime: CACHE_TTL_MS.holdings,
      refetchInterval: recheckWhileStale,
    }),
    pnl: (owner: string) => ({
      queryKey: ['pnl', 'mainnet', owner] as const,
      queryFn: () => parseResponse(v1.wallets[':owner'].pnl.$get({ param: { owner } })),
      staleTime: CACHE_TTL_MS.pnl,
      refetchInterval: recheckWhileStale,
    }),
    seeker: (owner: string) => ({
      queryKey: ['seeker', 'mainnet', owner] as const,
      queryFn: () => parseResponse(v1.seeker[':owner'].$get({ param: { owner } })),
      staleTime: CACHE_TTL_MS.seeker,
      refetchInterval: recheckWhileStale,
    }),
    account: (cluster: ClusterId, address: string) => ({
      queryKey: ['account', cluster, address] as const,
      queryFn: () =>
        parseResponse(
          v1.accounts[':address'].$get({
            param: { address },
            query: { cluster },
          }),
        ),
      staleTime: CACHE_TTL_MS.account,
    }),
    /** Which sign-ins create a wallet now (Privy's dashboard), so Connect offers only those. */
    signInMethods: () => ({
      queryKey: ['sign-in-methods'] as const,
      queryFn: () => parseResponse(v1.auth.methods.$get()),
      staleTime: 60_000,
      refetchInterval: 60_000,
      refetchOnWindowFocus: true,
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
    const detail = (error.detail ?? {}) as {
      data?: { error?: string; message?: string; provider?: string }
    }
    const body = detail.data ?? {}
    return {
      status: error.statusCode ?? null,
      code: body.error ?? 'error',
      message: body.message ?? 'Something went wrong',
      ...(body.provider ? { provider: body.provider } : {}),
    }
  }
  // fetch() itself failed: offline, DNS, or the server didn't answer.
  return {
    status: null,
    code: 'network',
    message: "Couldn't reach Kanjo. Check your connection.",
  }
}

/** Retry policy both apps use: never retry a 4xx (it won't change), retry network and 5xx twice. */
export function shouldRetry(failureCount: number, error: unknown) {
  const { status } = apiProblem(error)
  if (status != null && status >= 400 && status < 500 && status !== 429) return false
  return failureCount < 2
}
