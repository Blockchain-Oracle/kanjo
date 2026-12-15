/**
 * Which wallet and network a device shows. Two kinds of wallet, two rules:
 * - a person's own wallet can sit on Mainnet or Devnet, and they choose which;
 * - a test wallet holds test money, so it is always on Devnet and is never offered Mainnet.
 * Every change to the stored choice passes through here, so no screen can break the second rule.
 */
import type { ClusterId } from './clusters'
import type { WalletVia } from './wallet'

interface Held {
  address: string
  via: WalletVia
  cluster: ClusterId
}
export interface Shown {
  cluster: ClusterId
  active: string | null
  wallets: readonly Held[]
}

export const TEST_WALLET_NAME = 'Test wallet'
export const isTestWallet = (wallet: { via: WalletVia } | null | undefined) => wallet?.via === 'test'
const find = (now: Shown, address: string | null) => now.wallets.find((wallet) => wallet.address === address)

/** Going to Mainnet from a test wallet leaves it for the person's own wallet, or for none until they connect one. */
export function settleWallet<T extends Shown>(next: T): T {
  if (next.cluster === 'devnet' || !isTestWallet(find(next, next.active))) return next
  return { ...next, active: next.wallets.filter((wallet) => !isTestWallet(wallet)).at(-1)?.address ?? null }
}

/** Switching wallets keeps the network, unless a test wallet is on either side of the switch. */
export function chooseWallet(now: Shown, address: string): Pick<Shown, 'active' | 'cluster'> {
  const to = find(now, address)
  const moves = isTestWallet(to) || isTestWallet(find(now, now.active))
  return { active: address, cluster: to && moves ? to.cluster : now.cluster }
}

/** Removing the wallet in use shows the last one added; with none left, Mainnet's guest view. */
export function leaveWallet(now: Shown, address: string): Pick<Shown, 'active' | 'cluster'> {
  if (now.active !== address) return { active: now.active, cluster: now.cluster }
  const next = now.wallets.filter((wallet) => wallet.address !== address).at(-1)
  if (next) return chooseWallet(now, next.address)
  return { active: null, cluster: isTestWallet(find(now, address)) ? 'mainnet' : now.cluster }
}

/** The network a wallet's balance is read on while another one is in use. */
export const clusterOf = (wallet: Held, now: Shown): ClusterId =>
  isTestWallet(wallet) ? 'devnet' : isTestWallet(find(now, now.active)) ? wallet.cluster : now.cluster
