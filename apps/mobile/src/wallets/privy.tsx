/**
 * Continue with Google and, on iOS, Apple (S02 check 21). Privy
 * signs the person in, Kanjo creates their Solana wallet when they have none (or recovers it on a
 * new phone), shows the address to confirm, then signs the SIWS message with it. The same sign-in
 * recovers the same address on any device.
 */
import { sayProblem } from '@kanjo/api-client'
import { fromBase58, SIGN_IN_NAMES, signInOutput, toBase64, type ClusterId, type SignInProvider } from '@kanjo/domain'
import { PrivyProvider, useEmbeddedSolanaWallet, useLoginWithOAuth, usePrivy } from '@privy-io/expo'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { PRIVY_APP_ID, PRIVY_CLIENT_ID } from '@/lib/config'
import { addWallet } from '@/lib/prefs'

import { completeSignIn, issueSignIn } from './auth'
import { isRejection } from './errors'

export function KanjoPrivy({ children }: { children: ReactNode }) {
  return (
    <PrivyProvider appId={PRIVY_APP_ID} {...(PRIVY_CLIENT_ID ? { clientId: PRIVY_CLIENT_ID } : {})}>
      {children}
    </PrivyProvider>
  )
}

/** Privy's refusals, said for a person. */
export function signInProblem(provider: SignInProvider, error: unknown) {
  const name = SIGN_IN_NAMES[provider]
  const text = String((error as { message?: string })?.message ?? error)
  if (/disallowed_login_method|not allowed|not enabled/i.test(text))
    return `${name} sign-in isn't turned on for Kanjo yet. Connect a wallet you already have instead.`
  if (isRejection(error)) return `${name} sign-in was closed before it finished.`
  return `${name} sign-in didn't finish. ${sayProblem(error, 'Try again.')}`
}

export type CreateState =
  | { step: 'signing-in' }
  | { step: 'switch' }
  | { step: 'creating' }
  | { step: 'confirm'; address: string }
  | { step: 'failed'; problem: string }

/**
 * Runs the sign-in and wallet creation as soon as the screen opens, and gives back the address to
 * confirm. `confirm` signs Kanjo's sign-in message with the new wallet.
 */
export function usePrivyCreate(provider: SignInProvider, cluster: ClusterId) {
  const { isReady, user, error: initError, logout } = usePrivy()
  const { login } = useLoginWithOAuth()
  const solana = useEmbeddedSolanaWallet()
  const [problem, setProblem] = useState<string | null>(null)
  const started = useRef(false)
  const creating = useRef(false)
  const matches = isReady && user?.linked_accounts.some((account) => account.type === `${provider}_oauth`)
  const wallet = matches && solana.status === 'connected' ? solana.wallets[0] : null

  useEffect(() => {
    if (!isReady || initError || started.current) return
    started.current = true
    if (user) return
    login({ provider })
      .then((result) => {
        if (!result) setProblem(`${SIGN_IN_NAMES[provider]} sign-in was closed before it finished.`)
      })
      .catch((error: unknown) => setProblem(signInProblem(provider, error)))
  }, [isReady, user, login, provider, initError])

  useEffect(() => {
    if (!matches || initError || problem || wallet || creating.current) return
    if (solana.status === 'not-created' && solana.create) {
      creating.current = true
      solana.create().catch((error: unknown) => setProblem(`Your wallet wasn't created. ${sayProblem(error, 'Try again.')}`))
    } else if (solana.status === 'needs-recovery' && solana.recover) {
      creating.current = true
      solana.recover().catch((error: unknown) => setProblem(`Your wallet wasn't restored. ${sayProblem(error, 'Try again.')}`))
    }
  }, [matches, initError, problem, wallet, solana])

  // Where the person is, read from Privy itself: signed in, then a wallet, then the address to confirm.
  function currentState(): CreateState {
    if (problem) return { step: 'failed', problem }
    if (initError) return { step: 'failed', problem: 'Couldn’t check your sign-in. Check your connection and try again.' }
    if (!isReady || !user) return { step: 'signing-in' }
    if (!matches) return { step: 'switch' }
    if (solana.status === 'error') return { step: 'failed', problem: 'Couldn’t open your wallet. Try signing in again.' }
    if (wallet) return { step: 'confirm', address: wallet.address }
    return { step: 'creating' }
  }

  /** Adds the wallet; a declined sign-in still keeps it (check 24b). */
  const confirm = async (): Promise<{ address: string; signedIn: boolean }> => {
    if (!wallet) throw new Error('No wallet yet')
    const address = wallet.address
    let signedIn = false
    try {
      const issued = await issueSignIn(cluster)
      const message = new TextEncoder().encode(createSignInMessageText({ ...issued.input, address }))
      const signer = await wallet.getProvider()
      const { signature } = await signer.request({ method: 'signMessage', params: { message: toBase64(message) } })
      await completeSignIn(issued, signInOutput({ address, publicKey: fromBase58(address), signedMessage: message, signature }))
      signedIn = true
    } catch (error) {
      if (!isRejection(error)) throw error
    }
    addWallet({ address, via: 'privy', name: SIGN_IN_NAMES[provider], cluster })
    return { address, signedIn }
  }

  return { state: currentState(), confirm, logout }
}
