import { newTrade, parseTrade, useTrade, useTradeOrigin, type Side } from '@kanjo/api-client'
import type { ClusterId } from '@kanjo/domain'
import { useEffect, useMemo } from 'react'
import { api, queries, API_URL } from './api'
import { stored } from './stored'
import { LOCALE, useActiveWallet } from './prefs'
import { useSession, isSignedIn } from './session'
import { useTransferWallet } from './transfer-wallet'
import { useNow } from './view'

/** The signed-in wallet on this network. Loans and baskets stay on Mainnet; swaps work on both. */
export function useTrader(cluster: ClusterId = 'mainnet') {
  const wallet = useActiveWallet(),
    session = useSession()
  const now = useNow()
  return wallet?.cluster === cluster &&
    isSignedIn(wallet.address, session) &&
    Date.parse(session?.expiresAt ?? '') > now
    ? wallet.address
    : ''
}
export function useTradeTicket(
  cluster: ClusterId,
  mint: string,
  side: Side,
  address: string,
  resume?: string,
  alert?: string,
  counter?: string,
) {
  const origin = useTradeOrigin(api, address, mint, LOCALE, alert)
  const fromAlert = alert ? alert + '.' : ''
  const prefix = 'kanjo.trade.' + cluster + '.' + mint + '.' + (counter ? counter + '.' : '')
  const key = prefix + side + '.' + fromAlert
  const guest = useMemo(() => stored(key + 'guest', () => newTrade(side), parseTrade), [key, side])
  const draft = useMemo(
    () => (address ? stored(key + address, () => newTrade(side), parseTrade) : guest),
    [address, key, side, guest],
  )
  useEffect(() => {
    if (!address || !resume || draft.get().last) return
    const from = guest.get()
    if (from.intent !== resume || from.last) return
    draft.set(from)
    guest.set(newTrade(side))
  }, [resume, address, draft, guest, side])
  const { signTransfer, checkWallet, device } = useTransferWallet(cluster, address)
  const wallet = useActiveWallet()
  const t = useTrade(
    api,
    queries,
    cluster,
    mint,
    address,
    draft,
    useNow(1000),
    LOCALE,
    checkWallet,
    wallet?.cluster === cluster ? wallet.address : '',
    counter,
    API_URL,
  )
  const then =
    '/trade?mint=' +
    mint +
    (counter ? '&counter=' + counter : '') +
    '&side=' +
    side +
    '&resume=' +
    t.d.intent +
    (alert ? '&alert=' + alert : '')
  function flip(go: (next: Side) => void) {
    if (t.busy) return
    const next = t.d.side === 'buy' ? 'sell' : 'buy'
    const opposite = stored(prefix + next + '.' + fromAlert + (address || 'guest'), () => newTrade(next), parseTrade)
    if (!opposite.get().last)
      opposite.set({ ...newTrade(next), amount: t.receiveValue || t.payValue, target: !t.receiveValue && !!t.payValue })
    go(next)
  }
  function changeAsset(nextMint: string, nextSide: Side, nextCounter: string | undefined, changingPay: boolean) {
    if (t.busy || t.d.last) return
    const nextKey =
      'kanjo.trade.' +
      cluster +
      '.' +
      nextMint +
      '.' +
      (nextCounter ? nextCounter + '.' : '') +
      nextSide +
      '.' +
      (address || 'guest')
    const next = stored(nextKey, () => newTrade(nextSide), parseTrade)
    // A different pair needs a new quote. Carry only the fixed leg, never an old approval.
    if (!next.get().last)
      next.set({ ...newTrade(nextSide), amount: changingPay ? t.receiveValue : t.payValue, target: changingPay })
  }
  return { ...t, then, signTransfer, device, changeAsset, flip, origin }
}
