/**
 * Sign In With Solana against Kanjo's API (S02 check 23): the server issues the input, the wallet
 * signs it, the server verifies and starts a session or links the wallet to the one this browser
 * holds. Disconnecting removes the wallet from the session too, and the last one out ends it.
 */
import { apiProblem, parseResponse } from '@kanjo/api-client'
import type { ClusterId, SignInInput, SignInOutput } from '@kanjo/domain'

import { api } from '@/lib/api'
import { removeWallet, prefs } from '@/lib/prefs'
import { isSignedIn, session } from '@/lib/session'
import { whenVisible } from '@/lib/visible'

import { disconnectStandard } from './standard'

export interface IssuedSignIn {
  input: SignInInput
  purpose: 'sign-in' | 'link'
}

export async function issueSignIn(cluster: ClusterId): Promise<IssuedSignIn> {
  return parseResponse(api.v1.auth['sign-in-input'].$post({ json: { cluster } }))
}

/** Sends the signed output; starts a session, or adds the wallet to this browser's session. */
export async function completeSignIn(issued: IssuedSignIn, output: SignInOutput) {
  // A phone wallet answers while it is still in front of the browser; wait for the page to be back.
  await whenVisible()
  const body = { json: { nonce: issued.input.nonce, output } }
  if (issued.purpose === 'link' && session.get()) {
    try {
      const { session: info } = await parseResponse(api.v1.auth.link.$post(body))
      session.set((current) => (current ? { ...current, wallets: info.wallets, expiresAt: info.expiresAt } : current))
      return
    } catch (error) {
      // The session ended on the server since the input was issued: start a new one below.
      if (apiProblem(error).status !== 401) throw error
    }
  }
  const { token, session: info } = await parseResponse(api.v1.auth['sign-in'].$post(body))
  session.set({ token, wallets: info.wallets, expiresAt: info.expiresAt })
}

/** Removes a wallet from this browser and from the session on the server. */
export async function disconnectWallet(address: string) {
  const wallet = prefs.get().wallets.find((w) => w.address === address)
  if (isSignedIn(address)) {
    try {
      const { session: info } = await parseResponse(api.v1.auth.wallets[':address'].$delete({ param: { address } }))
      session.set((current) =>
        info && current ? { ...current, wallets: info.wallets, expiresAt: info.expiresAt } : null,
      )
    } catch (error) {
      // An expired session has nothing left to remove the wallet from.
      if (apiProblem(error).status !== 401) throw error
      session.set(null)
    }
  }
  if ((wallet?.via === 'wallet-standard' || wallet?.via === 'test') && wallet.name)
    await disconnectStandard(wallet.name)
  removeWallet(address)
}
