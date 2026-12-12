import { blankCard, parseCard, PublicIdSchema, type CardDraft, type ClusterId, type FiatCurrency } from '@kanjo/domain'
import { useEffect, useMemo } from 'react'
import { stored } from './stored'
export function useCardStore(cluster: ClusterId, currency: FiatCurrency, wallet?: string, request?: string, resume?: string) {
  const suffix = PublicIdSchema.safeParse(request).data ?? 'personal'
  const prefix = 'kanjo.funding.v1.' + cluster + '.' + suffix + '.'
  const guest = useMemo(() => stored<CardDraft>(prefix + 'guest', () => blankCard(currency), parseCard), [prefix, currency])
  const store = useMemo(
    () => (wallet ? stored<CardDraft>(prefix + wallet, () => blankCard(currency), parseCard) : guest),
    [prefix, currency, wallet, guest],
  )
  useEffect(() => {
    if (!wallet || !resume) return
    const from = guest.get()
    if (from.key !== resume || from.order) return
    store.set(from)
    guest.set(blankCard(currency))
  }, [guest, wallet, resume, store, currency])
  return store
}
