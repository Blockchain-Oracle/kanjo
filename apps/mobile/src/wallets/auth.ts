/**
 * Sign In With Solana against Kanjo's API (S02 check 23), as on web: the server issues the input,
 * the wallet signs it, the server verifies and starts a session or links the wallet to the one this
 * phone holds. Disconnecting is in ./disconnect.
 */
import { apiProblem, parseResponse } from '@kanjo/api-client'
import type { ClusterId, SignInInput, SignInOutput } from '@kanjo/domain'

import { api } from '@/lib/api'
import { session } from '@/lib/session'

export interface IssuedSignIn {
  input: SignInInput
  purpose: 'sign-in' | 'link'
}

export async function issueSignIn(cluster: ClusterId): Promise<IssuedSignIn> {
  return parseResponse(api.v1.auth['sign-in-input'].$post({ json: { cluster } }))
}

/** Sends the signed output; starts a session, or adds the wallet to this phone's session. */
export async function completeSignIn(issued: IssuedSignIn, output: SignInOutput) {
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
