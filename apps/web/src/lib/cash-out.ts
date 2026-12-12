import { blankCash, parseCash, type CashDraft, type ClusterId, type FiatCurrency } from '@kanjo/domain'
import { useEffect, useMemo } from 'react'
import { stored } from './stored'
export function useCashStore(cluster: ClusterId, currency: FiatCurrency, wallet?: string, resume?: string) {
  const prefix = 'kanjo.cash.v1.' + cluster + '.'
  const guest = useMemo(() => stored<CashDraft>(prefix + 'guest', () => blankCash(currency), parseCash), [prefix, currency])
  const store = useMemo(
    () => (wallet ? stored<CashDraft>(prefix + wallet, () => blankCash(currency), parseCash) : guest),
    [prefix, currency, wallet, guest],
  )
  useEffect(() => {
    if (!wallet || !resume) return
    const from = guest.get()
    if (from.key !== resume || from.order) return
    store.set(from)
    guest.set(blankCash(currency))
  }, [store, guest, wallet, resume, currency])
  return store
}
