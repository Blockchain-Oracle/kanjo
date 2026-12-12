/**
 * iOS's wallets (plan D2): Mobile Wallet Adapter doesn't exist here, so "Wallet app" opens Phantom,
 * Solflare or Backpack by deeplink, connects, then asks for the Sign In With Solana message. A
 * declined sign-in still connects (check 24b).
 */
import { fromBase58, signInOutput, type ClusterId } from '@kanjo/domain'
import { createSignInMessageText } from '@solana/wallet-standard-util'

import { addWallet } from '@/lib/prefs'

import { completeSignIn, issueSignIn } from './auth'
import { WALLET_APPS, WalletReplyError, connectApp, forgetSession, signMessageWith } from './deeplink'
import { isRejection } from './errors'
import { Declined, type Connected, type Method, type MethodId, type PlatformWallets, type WalletAppId } from './types'

/**
 * Apple sign-in needs a Services ID and key from Kanjo's Apple account in Privy's dashboard; until
 * they're there, Privy refuses it, so the row stays hidden (S02 check 21) rather than leading to an error.
 */
const APPLE_SIGN_IN = false

const METHODS: readonly Method[] = [
  { id: 'wallet-app', glyph: 'device-mobile', title: 'Wallet app', sub: 'Opens your wallet and comes back here' },
  ...(APPLE_SIGN_IN
    ? [{ id: 'apple', glyph: 'apple-logo', title: 'Create one with Apple', sub: 'A new wallet you own, recovered by signing in' } as const]
    : []),
  { id: 'google', glyph: 'google-logo', title: 'Create one with Google', sub: 'A new wallet you own, recovered by signing in' },
]

async function connectWalletApp(app: WalletAppId, cluster: ClusterId): Promise<Connected> {
  let session
  try {
    session = await connectApp(app, cluster)
  } catch (error) {
    if (error instanceof WalletReplyError || isRejection(error)) throw new Declined()
    throw error
  }
  const address = session.address
  let signedIn = false
  try {
    const issued = await issueSignIn(cluster)
    const message = new TextEncoder().encode(createSignInMessageText({ ...issued.input, address }))
    const signature = await signMessageWith(cluster, address, message)
    await completeSignIn(
      issued,
      signInOutput({ address, publicKey: fromBase58(address), signedMessage: message, signature }),
    )
    signedIn = true
  } catch (error) {
    if (!(error instanceof WalletReplyError) && !isRejection(error)) throw error
  }
  addWallet({ address, via: 'deeplink', name: WALLET_APPS[app].name, cluster })
  return { address, signedIn }
}

export const platformWallets: PlatformWallets = {
  methods: METHODS,
  available: () => Promise.resolve(METHODS),
  connect(id: MethodId, cluster: ClusterId, app?: WalletAppId) {
    if (id === 'wallet-app' && app) return connectWalletApp(app, cluster)
    return Promise.reject(new Error(`${id} isn't a wallet app`))
  },
  async forget(wallet) {
    if (wallet.via === 'deeplink') await forgetSession(wallet.cluster, wallet.address)
  },
}
