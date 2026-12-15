/**
 * Kanjo's API from the browser: the typed client, the shared query options (`packages/api-client`)
 * and the query cache. Public reads (balances, prices, rates, markets) persist in `localStorage`
 * per cluster and owner, so a launch offline shows the last figures with their age (check 7). No
 * key reaches the browser: every provider call goes through the API.
 */
import { createApiClient, createQueries, shouldRetry } from '@kanjo/api-client'
import { DAY_MS } from '@kanjo/domain'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { QueryClient } from '@tanstack/react-query'

import { session } from './session'

export const API_URL = (import.meta.env.VITE_API_URL ?? 'https://api.kanjo.84.46.247.92.sslip.io').replace(/\/$/, '')

export const api = createApiClient(API_URL, {
  token: () => session.get()?.token,
  // Only the token that was refused: a newer sign-in may already have replaced it.
  onSignedOut: (token) => session.set((current) => (current?.token === token ? null : current)),
})
export const queries = createQueries(api)

/** A token or coin logo, served through our image proxy (check 5); never hotlinked. */
export const imageUrl = (src: string | null | undefined) =>
  src ? `${API_URL}/v1/img?src=${encodeURIComponent(src)}` : null

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetry,
      refetchOnWindowFocus: true,
      // Kept for a day so a persisted answer can be restored and shown with its age.
      gcTime: DAY_MS,
    },
  },
})

/** Query roots whose answers persist: public reads only, never the session. */
const PERSISTED = new Set(['holdings', 'rates', 'fx', 'markets', 'watch', 'pnl', 'seeker'])

export const persistOptions = {
  persister: createSyncStoragePersister({ storage: window.localStorage, key: 'kanjo.queries', throttleTime: 2_000 }),
  maxAge: DAY_MS,
  // A new build's answers may have a new shape: start clean.
  buster: import.meta.env.VITE_BUILD_ID ?? 'dev',
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { status: string } }) =>
      query.state.status === 'success' && PERSISTED.has(String(query.queryKey[0])),
  },
}
