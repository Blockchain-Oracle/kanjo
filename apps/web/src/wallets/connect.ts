/**
 * One connect, start to finish (S02 checks 22–24b): the server issues a SIWS input for the cluster,
 * the wallet connects and signs it (one approval where it can), the server starts or extends the
 * session, and the wallet joins this browser's list as the active one. A declined sign-in still
 * connects: reading balances needs no session.
 */
import { TEST_WALLET_NAME, type ClusterId, type WalletVia } from '@kanjo/domain'
import { SeekerConnectWalletName } from '@solana-mobile/seeker-connect-wallet-standard'
import {
  SolanaMobileWalletAdapterRemoteWalletName,
  SolanaMobileWalletAdapterWalletName,
} from '@solana-mobile/wallet-standard-mobile'
import type { Wallet } from '@wallet-standard/base'

import { addWallet } from '@/lib/prefs'

import { completeSignIn, issueSignIn } from './auth'
import { connectAndSignIn } from './standard'

export const viaOf = (wallet: Wallet): WalletVia =>
  wallet.name === TEST_WALLET_NAME
    ? 'test'
    : wallet.name === SeekerConnectWalletName
      ? 'seeker-connect'
      : wallet.name === SolanaMobileWalletAdapterWalletName || wallet.name === SolanaMobileWalletAdapterRemoteWalletName
        ? 'mwa'
        : 'wallet-standard'

export const isMobileWallet = (wallet: Wallet) => ['mwa', 'seeker-connect'].includes(viaOf(wallet))

export async function connectWallet(
  wallet: Wallet,
  cluster: ClusterId,
): Promise<{ address: string; signedIn: boolean }> {
  const issued = await issueSignIn(cluster)
  const { account, output } = await connectAndSignIn(wallet, cluster, issued.input)
  let signedIn = false
  if (output) {
    await completeSignIn(issued, output)
    signedIn = true
  }
  addWallet({ address: account.address, via: viaOf(wallet), name: wallet.name, cluster })
  return { address: account.address, signedIn }
}
