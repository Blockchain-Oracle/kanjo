/**
 * Disconnect, kept apart from sign-in: it needs the platform's wallet code (to forget a wallet
 * app's session), and that code needs sign-in, so one file holding both would import itself.
 */
import { apiProblem, parseResponse } from '@kanjo/api-client'

import { stopPush } from '@/lib/notifications'
import { api } from '@/lib/api'
import { prefs, removeWallet } from '@/lib/prefs'
import { isSignedIn, session } from '@/lib/session'

import { platformWallets } from './platform'

/** Removes a wallet from this phone and from the session on the server. */
export async function disconnectWallet(address: string) {
  const wallet = prefs.get().wallets.find((w) => w.address === address)
  if (isSignedIn(address)) {
    try {
      await stopPush(address)
      const { session: info } = await parseResponse(api.v1.auth.wallets[':address'].$delete({ param: { address } }))
      session.set((current) => (info && current ? { ...current, wallets: info.wallets, expiresAt: info.expiresAt } : null))
    } catch (error) {
      // An expired session has nothing left to remove the wallet from.
      if (apiProblem(error).status !== 401) throw error
      session.set(null)
    }
  }
  if (wallet) await platformWallets.forget(wallet).catch(() => undefined)
  removeWallet(address)
}
