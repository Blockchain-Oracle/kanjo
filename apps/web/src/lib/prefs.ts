/**
 * What this browser remembers (S02 check 8): the cluster, display currency, theme, hidden
 * balances, whether the welcome was seen, and the wallets added here with the active one. Applied
 * before the first paint by the inline script in index.html, which reads the same key.
 */
import {
  isClusterId,
  isFiatCurrency,
  localeRegion,
  regionCurrency,
  type ClusterId,
  type FiatCurrency,
  type WalletVia,
} from '@kanjo/domain'

import { stored } from './stored'

export type ThemePref = 'system' | 'dark' | 'light'

export interface DeviceWallet {
  address: string
  via: WalletVia
  /** The wallet app's name as it registered ("Phantom"); null for Privy. */
  name: string | null
  /** The cluster it was last authorized on; it signs only there (check 24). */
  cluster: ClusterId
  addedAt: string
}

export interface Prefs {
  cluster: ClusterId
  currency: FiatCurrency
  theme: ThemePref
  hidden: boolean
  welcomed: boolean
  active: string | null
  wallets: DeviceWallet[]
  /** Notification choices from You, kept until S09's notifications read them (on by default, as on the board). */
  notifyPayments: boolean
  notifyDigest: boolean
}

export const PREFS_KEY = 'kanjo.prefs'
export const LOCALE = typeof navigator === 'undefined' ? 'en-US' : navigator.language || 'en-US'

const defaults = (): Prefs => ({
  cluster: 'devnet',
  currency: regionCurrency(localeRegion(LOCALE)),
  theme: 'system',
  hidden: false,
  welcomed: false,
  active: null,
  wallets: [],
  notifyPayments: false,
  notifyDigest: false,
})

function parse(raw: unknown): Prefs | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Partial<Prefs>
  const base = defaults()
  const wallets = Array.isArray(value.wallets)
    ? value.wallets.filter((w): w is DeviceWallet => typeof w?.address === 'string' && isClusterId(w.cluster))
    : []
  const active =
    typeof value.active === 'string' && wallets.some((w) => w.address === value.active)
      ? value.active
      : (wallets[0]?.address ?? null)
  return {
    cluster: isClusterId(value.cluster) ? value.cluster : base.cluster,
    currency: isFiatCurrency(value.currency) ? value.currency : base.currency,
    theme: value.theme === 'dark' || value.theme === 'light' || value.theme === 'system' ? value.theme : base.theme,
    hidden: value.hidden === true,
    welcomed: value.welcomed === true,
    active,
    wallets,
    notifyPayments: value.notifyPayments === true,
    notifyDigest: value.notifyDigest === true,
  }
}

export const prefs = stored<Prefs>(PREFS_KEY, defaults, parse)
export const usePrefs = prefs.use

export function setPrefs(patch: Partial<Prefs> | ((current: Prefs) => Partial<Prefs>)) {
  prefs.set((current) => ({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) }))
}

/** The wallet screens read from: the active one, or null with none added (guest). */
export function useActiveWallet(): DeviceWallet | null {
  const { active, wallets } = usePrefs()
  return wallets.find((wallet) => wallet.address === active) ?? null
}

export function addWallet(wallet: Omit<DeviceWallet, 'addedAt'>) {
  setPrefs((current) => {
    const rest = current.wallets.filter((w) => w.address !== wallet.address)
    const existing = current.wallets.find((w) => w.address === wallet.address)
    return {
      wallets: [...rest, { ...wallet, addedAt: existing?.addedAt ?? new Date().toISOString() }],
      active: wallet.address,
    }
  })
}

export function removeWallet(address: string) {
  setPrefs((current) => {
    const wallets = current.wallets.filter((w) => w.address !== address)
    return { wallets, active: current.active === address ? (wallets.at(-1)?.address ?? null) : current.active }
  })
}

// ---------- theme ----------

const THEME_COLOR = { dark: '#050505', light: '#FAFAF7' } as const
const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches

export const resolveTheme = (pref: ThemePref): 'dark' | 'light' =>
  pref === 'system' ? (systemDark() ? 'dark' : 'light') : pref

/** Puts the theme on <html> and the browser chrome; follows a live system change while on System. */
export function applyTheme(pref: ThemePref = prefs.get().theme) {
  const theme = resolveTheme(pref)
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
}

export function watchTheme() {
  const media = matchMedia('(prefers-color-scheme: dark)')
  const onSystem = () => prefs.get().theme === 'system' && applyTheme()
  media.addEventListener('change', onSystem)
  let last = prefs.get().theme
  const off = prefs.subscribe(() => {
    const next = prefs.get().theme
    if (next !== last) {
      last = next
      applyTheme(next)
    }
  })
  return () => {
    media.removeEventListener('change', onSystem)
    off()
  }
}
