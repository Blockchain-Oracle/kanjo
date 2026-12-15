/**
 * What every screen reads to draw a figure: the cluster, display currency, locale, hidden balances
 * and CoinGecko's exchange rate for the currency. One hook, so a change in You redraws everything.
 */
import type { ClusterId, FiatCurrency } from '@kanjo/domain'
import { onlineManager, useQuery } from '@tanstack/react-query'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useWindowDimensions } from 'react-native'

import { queries } from './api'
import { LOCALE, usePrefs } from './prefs'

export interface View {
  cluster: ClusterId
  currency: FiatCurrency
  locale: string
  hidden: boolean
  /** Display-currency units per USD; 1 for USD; null while unknown or when the currency has no rate. */
  fxRate: number | null
  /** The age of the exchange rate, for credits. */
  fxAt: string | number | null
}

export function useView(): View {
  const { cluster, currency, hidden } = usePrefs()
  const fx = useQuery({ ...queries.fx(), enabled: currency !== 'USD' })
  const rate = currency === 'USD' ? 1 : (fx.data?.value[currency] ?? null)
  return { cluster, currency, locale: LOCALE, hidden, fxRate: rate, fxAt: fx.data?.fetchedAt ?? null }
}

/** The page's side margin. */
export const useGutter = () => (useWindowDimensions().width < 360 ? 14 : 20)

/** The current time, ticking so "2 minutes ago" stays true while a screen is open. */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every)
    return () => clearInterval(id)
  }, [every])
  return now
}

/** False while nothing can be reached (S02 check 29: the offline banner over the last data). */
export const useOnline = () =>
  useSyncExternalStore(
    (changed) => onlineManager.subscribe(changed),
    () => onlineManager.isOnline(),
  )
