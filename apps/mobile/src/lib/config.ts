/**
 * Public settings the app reads from `app.json` `extra` (no secrets: every provider key stays on
 * the API). The app's identity for wallets is the web app's origin, because Kanjo's server issues
 * Sign In With Solana for that domain, and Seeker Connect and MWA show it to the person.
 */
import Constants from 'expo-constants'

interface Extra {
  apiUrl?: string
  appOrigin?: string
  privyAppId?: string
  privyClientId?: string
}

const extra = (Constants.expoConfig?.extra ?? {}) as Extra

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? extra.apiUrl ?? 'https://api.kanjo.84.46.247.92.sslip.io').replace(/\/$/, '')
export const APP_ORIGIN = (extra.appOrigin ?? 'https://app.kanjo.84.46.247.92.sslip.io').replace(/\/$/, '')
const siteUrl = process.env.EXPO_PUBLIC_KANJO_SITE_URL?.trim() || 'https://kanjo.84.46.247.92.sslip.io'
export const HELP_CENTER_URL = `${siteUrl.replace(/\/+$/, '')}/docs`
export const PRIVY_APP_ID = extra.privyAppId ?? ''
export const PRIVY_CLIENT_ID = extra.privyClientId ?? ''

/** How Kanjo introduces itself to a wallet (MWA, Seeker Connect, deeplinks). */
export const IDENTITY = { name: 'Kanjo', uri: APP_ORIGIN, icon: 'icon-192.png' } as const
