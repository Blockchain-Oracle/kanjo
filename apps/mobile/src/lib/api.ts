/**
 * Kanjo's API from the app: the typed client and the shared query options (`packages/api-client`),
 * the query cache, and the device hooks TanStack Query needs on React Native (S02 check 7).
 * Public reads (balances, prices, rates, markets) persist in MMKV per cluster and owner, so a launch
 * offline shows the last figures with their age. No key reaches the app: every provider call goes
 * through the API.
 */
import { createApiClient, createQueries, shouldRetry } from '@kanjo/api-client'
import { DAY_MS } from '@kanjo/domain'
import NetInfo from '@react-native-community/netinfo'
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister'
import { QueryClient, focusManager, onlineManager } from '@tanstack/react-query'
import Constants from 'expo-constants'
import { AppState, Platform } from 'react-native'

import { API_URL } from './config'

import { session } from './session'
import { storage } from './stored'

export { API_URL }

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

// Refetch on return to the app, as the web app does on tab focus.
focusManager.setEventListener((setFocused) => {
  const subscription = AppState.addEventListener('change', (state) => {
    if (Platform.OS !== 'web') setFocused(state === 'active')
  })
  return () => subscription.remove()
})

/**
 * Pauses queries offline and resumes them on reconnect. The phone can keep saying "no connection" after
 * the network is back, so its "no" counts only once Kanjo can't be reached either, and is asked again
 * every few seconds until it can.
 */
onlineManager.setEventListener((setOnline) => {
  let again: ReturnType<typeof setTimeout> | undefined
  let asked = 0
  const check = async () => {
    const mine = ++asked
    const reached = await Promise.race([
      fetch(API_URL + '/health').then(
        () => true,
        () => false,
      ),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 4_000)),
    ])
    if (mine !== asked) return
    setOnline(reached)
    again = reached ? undefined : setTimeout(() => void check(), 5_000)
  }
  return NetInfo.addEventListener((state) => {
    clearTimeout(again)
    if (state.isConnected === false) return void check()
    asked += 1
    setOnline(true)
  })
})

/** Query roots whose answers persist: public reads only, never the session. */
const PERSISTED = new Set(['holdings', 'rates', 'fx', 'markets', 'watch', 'pnl', 'seeker'])

export const persistOptions = {
  persister: createSyncStoragePersister({
    storage: {
      getItem: (key: string) => storage.getString(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => {
        storage.remove(key)
      },
    },
    key: 'kanjo.queries',
    throttleTime: 2_000,
  }),
  maxAge: DAY_MS,
  // A new build's answers may have a new shape: start clean.
  buster: Constants.expoConfig?.version ?? 'dev',
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { queryKey: readonly unknown[]; state: { status: string } }) =>
      query.state.status === 'success' && PERSISTED.has(String(query.queryKey[0])),
  },
}
