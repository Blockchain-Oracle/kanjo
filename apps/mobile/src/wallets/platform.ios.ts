/**
 * iOS's wallets (plan D2): Mobile Wallet Adapter doesn't exist here, so "Wallet app" opens Phantom,
 * Solflare or Backpack by deeplink, connects, then asks for the Sign In With Solana message. A
 * declined sign-in still connects (check 24b).
 */
import { WalletProblem, fromBase58, signInOutput, type ClusterId } from '@kanjo/domain'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import { isAvailableAsync } from 'expo-apple-authentication'

import { addWallet } from '@/lib/prefs'

import { completeSignIn, issueSignIn } from './auth'
import {
  WALLET_APPS,
  WalletReplyError,
  connectApp,
  forgetSession,
  signTransactionsWith,
  signMessageWith,
} from './deeplink'
import { isRejection } from './errors'
import { Declined, type Connected, type Method, type MethodId, type PlatformWallets, type WalletAppId } from './types'

const METHODS: readonly Method[] = [
  { id: 'wallet-app', glyph: 'device-mobile', title: 'Choose a wallet app', sub: 'Phantom, Solflare or Backpack' },
  { id: 'apple', glyph: 'apple-logo', title: 'Continue with Apple', sub: 'Create or recover a wallet' },
  { id: 'google', glyph: 'google-logo', title: 'Continue with Google', sub: 'Create or recover a wallet' },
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
  async signTransaction(device, transaction) {
    const [signed] = await platformWallets.signTransactions(device, [transaction])
    if (!signed) throw new WalletProblem('The wallet returned no transaction.')
    return signed
  },
  async signTransactions(device, transactions) {
    if (device.via !== 'deeplink') throw new WalletProblem('Reconnect this wallet on your iPhone.')
    try {
      return await signTransactionsWith(device.cluster, device.address, transactions)
    } catch (error) {
      if (isRejection(error)) throw new WalletProblem('Payment declined. Nothing was submitted.')
      throw error
    }
  },
  async available() {
    // Device support and the app's provider configuration are independent.
    const apple = await isAvailableAsync().catch(() => false)
    return apple ? METHODS : METHODS.filter(({ id }) => id !== 'apple')
  },
  connect(id: MethodId, cluster: ClusterId, app?: WalletAppId) {
    if (id === 'wallet-app' && app) return connectWalletApp(app, cluster)
    return Promise.reject(new Error(`${id} isn't a wallet app`))
  },
  async forget(wallet) {
    if (wallet.via === 'deeplink') await forgetSession(wallet.cluster, wallet.address)
  },
}
