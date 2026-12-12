/**
 * Resolves once Kanjo is in front again. Android 15 and later cut an app's network a few seconds after
 * it leaves the screen (its sockets are destroyed and DNS answers "network access blocked"), and a
 * wallet session ends while the wallet is still in front. Await this after any wallet session and
 * before the next request, or that request fails whenever the person took more than a moment to approve.
 */
import { AppState } from 'react-native'

export function whenForeground(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve()
  return new Promise((resolve) => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return
      subscription.remove()
      resolve()
    })
  })
}
