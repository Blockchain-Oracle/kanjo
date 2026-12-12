/**
 * "Create one with Google" and, on iOS, "Create one with Apple" (S02 check 21), as on web: Privy
 * signs the person in, Kanjo creates their Solana wallet when they have none (or recovers it on a
 * new phone), shows the address to confirm, then signs the SIWS message with it. The same sign-in
 * recovers the same address on any device.
 */
import { sayProblem } from '@kanjo/api-client'
import { fromBase58, signInOutput, toBase64, type ClusterId } from '@kanjo/domain'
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

export type SignInProvider = 'google' | 'apple'

const PROVIDER_NAME: Record<SignInProvider, string> = { google: 'Google', apple: 'Apple' }

/** Privy's refusals, said for a person. */
export function signInProblem(provider: SignInProvider, error: unknown) {
  const name = PROVIDER_NAME[provider]
  const text = String((error as { message?: string })?.message ?? error)
  if (/disallowed_login_method|not allowed|not enabled/i.test(text))
    return `${name} sign-in isn't turned on for Kanjo yet. Connect a wallet you already have instead.`
  if (isRejection(error)) return `${name} sign-in was closed before it finished.`
  return `${name} sign-in didn't finish. ${sayProblem(error, 'Try again.')}`
}

export type CreateState =
  | { step: 'signing-in' }
  | { step: 'creating' }
  | { step: 'confirm'; address: string }
  | { step: 'failed'; problem: string }

/**
 * Runs the sign-in and wallet creation as soon as the screen opens, and gives back the address to
 * confirm. `confirm` signs Kanjo's sign-in message with the new wallet.
 */
export function usePrivyCreate(provider: SignInProvider, cluster: ClusterId) {
  const { isReady, user } = usePrivy()
  const { login } = useLoginWithOAuth()
  const solana = useEmbeddedSolanaWallet()
  const [problem, setProblem] = useState<string | null>(null)
  const started = useRef(false)
  const creating = useRef(false)
  const wallet = solana.wallets?.[0] ?? null

  useEffect(() => {
    if (!isReady || started.current) return
    started.current = true
    if (user) return
    login({ provider }).catch((error: unknown) => setProblem(signInProblem(provider, error)))
  }, [isReady, user, login, provider])

  useEffect(() => {
    if (!user || wallet || creating.current) return
    if (solana.status === 'not-created' && solana.create) {
      creating.current = true
      solana
        .create()
        .catch((error: unknown) => setProblem(`Your wallet wasn't created. ${sayProblem(error, 'Try again.')}`))
    } else if (solana.status === 'needs-recovery' && solana.recover) {
      creating.current = true
      solana
        .recover()
        .catch((error: unknown) => setProblem(`Your wallet wasn't restored. ${sayProblem(error, 'Try again.')}`))
    }
  }, [user, wallet, solana])

  // Where the person is, read from Privy itself: signed in, then a wallet, then the address to confirm.
  const state: CreateState = problem
    ? { step: 'failed', problem }
    : wallet
      ? { step: 'confirm', address: wallet.address }
      : user
        ? { step: 'creating' }
        : { step: 'signing-in' }

  /** Adds the wallet; a declined sign-in still keeps it (check 24b). */
  const confirm = async (): Promise<{ address: string; signedIn: boolean }> => {
    if (!wallet) throw new Error('No wallet yet')
    const address = wallet.address
    addWallet({ address, via: 'privy', name: PROVIDER_NAME[provider], cluster })
    try {
      const issued = await issueSignIn(cluster)
      const message = new TextEncoder().encode(createSignInMessageText({ ...issued.input, address }))
      const signer = await wallet.getProvider()
      const { signature } = await signer.request({ method: 'signMessage', params: { message: toBase64(message) } })
      await completeSignIn(
        issued,
        signInOutput({ address, publicKey: fromBase58(address), signedMessage: message, signature }),
      )
      return { address, signedIn: true }
    } catch (error) {
      if (isRejection(error)) return { address, signedIn: false }
      throw error
    }
  }

  return { state, confirm }
}
