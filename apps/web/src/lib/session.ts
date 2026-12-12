/**
 * The signed-in session (S02 check 23): one bearer token for every wallet linked on this browser.
 * Reading balances never needs it; owner actions (requests, alerts, from S03) do. Kept in
 * `localStorage` like the rest of the web app's state.
 */
import { stored } from './stored'

export interface Session {
  token: string
  wallets: string[]
  expiresAt: string
}

function parse(raw: unknown): Session | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Session>
  if (typeof value.token !== 'string' || !Array.isArray(value.wallets) || typeof value.expiresAt !== 'string')
    return null
  if (Date.parse(value.expiresAt) <= Date.now()) return null
  return { token: value.token, wallets: value.wallets.filter((w) => typeof w === 'string'), expiresAt: value.expiresAt }
}

// `null` is a valid stored value here (signed out), so the store holds `Session | null`.
export const session = stored<Session | null>(
  'kanjo.session',
  () => null,
  (raw) => (raw === null ? null : parse(raw)),
)
export const useSession = session.use

export const isSignedIn = (address: string | null | undefined, current = session.get()) =>
  Boolean(address && current?.wallets.includes(address))
