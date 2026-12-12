/**
 * The ways to connect a wallet on this phone, as the board lists them per platform (start.js):
 * - Android: Wallet on this phone (Mobile Wallet Adapter), Seed Vault (Seeker Connect), Create one
 *   with Google (Privy).
 * - iOS: Wallet app (Phantom, Solflare or Backpack deeplinks), Create one with Apple, Create one
 *   with Google (Privy).
 */
import type { ClusterId } from '@kanjo/domain'

import type { DeviceWallet } from '@/lib/prefs'
import type { IconName } from '@/ui/marks'

export type MethodId = 'phone' | 'seed-vault' | 'wallet-app' | 'apple' | 'google'

export interface Method {
  id: MethodId
  glyph: IconName
  title: string
  sub: string
  chip?: string
}

/** A wallet app iOS reaches by deeplink. */
export type WalletAppId = 'phantom' | 'solflare' | 'backpack'

export interface Connected {
  address: string
  /** False when the person connected but declined the sign-in (check 24b): balances still read. */
  signedIn: boolean
}

/** The person said no in their wallet before anything connected (the board's "rejected"). */
export class Declined extends Error {
  constructor() {
    super('Declined in the wallet')
    this.name = 'Declined'
  }
}

export interface PlatformWallets {
  methods: readonly Method[]
  /**
   * The ways this phone can use: on Android, Seed Vault only where Seeker Connect reaches the
   * Seeker's own wallet (check 19). Asked once per launch.
   */
  available(): Promise<readonly Method[]>
  /** Connects an installed wallet and signs in with Sign In With Solana in the same approval where it can. */
  connect(id: MethodId, cluster: ClusterId, app?: WalletAppId): Promise<Connected>
  signTransactions(wallet: DeviceWallet, transactions: Uint8Array[]): Promise<Uint8Array[]>
  signTransaction(wallet: DeviceWallet, transaction: Uint8Array): Promise<Uint8Array>
  /** Forgets what this phone keeps for the wallet (its authorization or deeplink session). */
  forget(wallet: DeviceWallet): Promise<void>
}
