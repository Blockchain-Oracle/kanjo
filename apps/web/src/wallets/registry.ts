/**
 * The Wallet Standard registry the web app reads wallets from (S02 check 22): browser extensions
 * announce themselves; Kanjo adds Mobile Wallet Adapter and Seeker Connect.
 *
 * - MWA connects to a wallet on the same phone in Chrome on Android. Elsewhere (a desktop browser)
 *   it registers as "Remote Mobile Wallet Adapter", which shows a QR for a phone wallet and carries
 *   the session over Solana Mobile's Nostr relay (`nostrRelay`, wallet-standard-mobile 0.7.2).
 *   The QR shows in Kanjo's own connecting sheet (`phone-qr.ts`).
 * - Seeker Connect is fixed to one chain when it is built, and its stock cache has one key for every
 *   chain (s02-research.md §3). So it is registered for the current cluster with a cache of its own,
 *   and re-registered when the cluster changes; the old one leaves the registry first.
 */
import { CLUSTERS, type ClusterId } from '@kanjo/domain'
import {
  SeekerConnectWallet,
  type AuthorizationCache,
  type StoredAuthorization,
} from '@solana-mobile/seeker-connect-wallet-standard'
import { createSeekerConnectPresenter } from '@solana-mobile/seeker-connect-ui'
import { createNostrSeekerLink } from '@solana-mobile/seeker-connect-web'
import { registerMwa } from '@solana-mobile/wallet-standard-mobile'
import { getWallets } from '@wallet-standard/app'

import { definePhoneHandoff } from './phone-qr'

const RELAY = 'relay.solanamobile.com'

const identity = () => ({ name: 'Kanjo', uri: location.origin, icon: 'icon-192.png' })

export function registerMobileWallets() {
  // Our sheet shows the phone QR; the library's own modal never draws (phone-qr.ts).
  definePhoneHandoff()
  registerMwa({
    appIdentity: identity(),
    chains: [CLUSTERS.devnet.chain, CLUSTERS.mainnet.chain],
    nostrRelay: RELAY,
    // The library's default draws its own white "We can't find a wallet" modal over the page. The
    // error still reaches `connectWallet`, and the connect screen says it in our words (round 2, #1).
    onWalletNotFound: async () => {},
  })
}

function seekerCache(cluster: ClusterId): AuthorizationCache {
  const key = `kanjo.seeker.${cluster}`
  return {
    async get() {
      try {
        const raw = localStorage.getItem(key)
        return raw ? (JSON.parse(raw) as StoredAuthorization) : undefined
      } catch {
        return undefined
      }
    },
    async set(authorization) {
      try {
        localStorage.setItem(key, JSON.stringify(authorization))
      } catch {
        // Without storage, the next connection asks again.
      }
    },
    async clear() {
      try {
        localStorage.removeItem(key)
      } catch {
        // nothing stored
      }
    },
  }
}

let seeker: { cluster: ClusterId; unregister: () => void } | null = null

export function registerSeekerFor(cluster: ClusterId) {
  if (seeker?.cluster === cluster) return
  seeker?.unregister()
  const wallet = new SeekerConnectWallet({
    config: { identity: identity(), relayDomain: RELAY, chain: CLUSTERS[cluster].chain },
    link: createNostrSeekerLink(),
    authorizationCache: seekerCache(cluster),
    presenter: createSeekerConnectPresenter(),
  })
  seeker = { cluster, unregister: getWallets().register(wallet) }
}
