import { newTrade, parseTrade, useTrade, type Side } from '@kanjo/api-client'
import { useEffect, useMemo } from 'react'
import { api, queries } from './api'
import { stored } from './stored'
import { LOCALE, useActiveWallet } from './prefs'
import { useSession, isSignedIn } from './session'
import { useTransferWallet } from './transfer-wallet'
import { useNow } from './view'

export function useTrader() {
  const wallet = useActiveWallet(),
    session = useSession()
  const now = useNow()
  return wallet?.cluster === 'mainnet' && isSignedIn(wallet.address, session) && Date.parse(session?.expiresAt ?? '') > now
    ? wallet.address
    : ''
}
export function useTradeTicket(mint: string, side: Side, address: string, resume?: string) {
  const key = 'kanjo.trade.mainnet.' + mint + '.' + side + '.'
  const guest = useMemo(() => stored(key + 'guest', () => newTrade(side), parseTrade), [key, side])
  const draft = useMemo(() => (address ? stored(key + address, () => newTrade(side), parseTrade) : guest), [address, key, side, guest])
  useEffect(() => {
    if (!address || !resume || draft.get().last) return
    const from = guest.get()
    if (from.intent !== resume || from.last) return
    draft.set(from)
    guest.set(newTrade(side))
  }, [resume, address, draft, guest, side])
  const { signTransfer, checkWallet, device } = useTransferWallet('mainnet', address)
  const t = useTrade(api, queries, mint, address, draft, useNow(1000), LOCALE, checkWallet)
  const then = '/trade?mint=' + mint + '&side=' + side + '&resume=' + t.d.intent
  function flip(go: (next: Side) => void) {
    if (t.busy) return
    const next = t.d.side === 'buy' ? 'sell' : 'buy'
    const opposite = stored('kanjo.trade.mainnet.' + mint + '.' + next + '.' + (address || 'guest'), () => newTrade(next), parseTrade)
    if (!opposite.get().last) opposite.set({ ...newTrade(next), amount: t.estimate && t.seconds ? t.estimate.receive : '' })
    go(next)
  }
  return { ...t, then, signTransfer, device, flip }
}
