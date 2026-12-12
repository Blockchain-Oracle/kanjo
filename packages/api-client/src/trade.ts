import { billKey, formatUnits, fromBase64, percent, PublicIdSchema, shortAddress, toBase64, WalletProblem } from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useRef, useState } from 'react'
import type { ApiClient, Queries } from './index'
import { sayProblem, Unreachable } from './problems'
import type { SignPayment } from './payments'

export type Side = 'buy' | 'sell'
type Draft = { amount: string; side: Side; intent: string; last?: string }
type Store = { get: () => Draft; use: () => Draft; set: (draft: Draft) => void }
const amountPattern = /^\d{0,20}(?:\.\d{0,18})?$/
export const newTrade = (side: Side): Draft => ({ amount: '', side, intent: billKey() })
export const parseTrade = (v: unknown): Draft | null => {
  const d = v as Draft
  return d &&
    ['buy', 'sell'].includes(d.side) &&
    typeof d.amount === 'string' &&
    amountPattern.test(d.amount) &&
    PublicIdSchema.safeParse(d.intent).success &&
    (!d.last || /^[a-f0-9-]{36}$/.test(d.last))
    ? d
    : null
}
const sol = (v: string) => formatUnits(BigInt(v), 9) + ' SOL'
const prepare = (api: ApiClient, wallet: string, mint: string, d: Draft) =>
  parseResponse(
    api.v1.trades.prepare.$post({ json: { cluster: 'mainnet', wallet, mint, side: d.side, amount: d.amount, intent: d.intent } }),
  )
type Order = Awaited<ReturnType<typeof prepare>>
export type OrderView = ReturnType<typeof tradeDetails>
export function tradeDetails(order: Order, locale: string) {
  const q = order.review,
    r = order.receipt
  const pay = q.side === 'buy' ? 'USDC' : q.symbol,
    receive = q.side === 'buy' ? q.symbol : 'USDC'
  const closed = ['expired', 'failed', 'confirmed'].includes(order.status)
  const rows: [string, string][] = [
    ['You pay', q.pay + ' ' + pay],
    [r ? 'Received' : 'Estimated', (r?.received ?? q.receive) + ' ' + receive],
    ['Minimum received', q.minimum + ' ' + receive],
    ['Network fee', sol(r?.fee ?? q.fee)],
    ['Account rent', sol(r?.rent ?? q.rent)],
    ['Slippage limit', percent(q.slippageBps / 100, locale)],
    ['Price impact', q.priceImpactPct == null ? 'Unavailable' : percent(q.priceImpactPct * 100, locale, { digits: 4 })],
    ['Route', q.venues.join(' → ')],
    ['Wallet', shortAddress(order.wallet)],
  ]
  if (q.issuer) rows.push(['Issuer', q.issuer])
  if (q.multiplier !== '1') rows.push(['Wallet multiplier', '× ' + q.multiplier])
  if (q.controls.length) rows.push(['Issuer controls', q.controls.join(', ')])
  if (r) rows.push(['Finalized slot', r.slot])
  const title = {
    confirmed: 'Trade confirmed',
    quoted: 'Review trade',
    approving: 'Checking wallet approval',
    sent: 'Waiting for finality',
    failed: 'Trade failed',
    expired: 'Trade expired',
    checking: 'Reviewing balance changes',
  }[order.status]
  const note = {
    confirmed: 'The final amounts match the wallet changes on Solana Mainnet.',
    quoted: 'Your wallet must approve this trade. A new quote can change how much you receive.',
    approving: 'If you closed the wallet, wait until the approval window closes. Kanjo checks for a transfer before another trade.',
    sent: 'No need to approve again. You can leave and come back here.',
    failed: 'The transaction failed. Solana may still have charged a network fee.',
    expired: 'This order closed without a confirmed trade. Request a new quote to try again.',
    checking: 'An unexpected change needs verification. Do not repeat this trade.',
  }[order.status]
  return { closed, title, note, rows, signature: order.signature, at: r?.time ?? order.updatedAt }
}
export function useTrade(
  api: ApiClient,
  queries: Queries,
  mint: string,
  wallet: string,
  store: Store,
  now: number,
  locale: string,
  check: () => void,
) {
  const d = store.use(),
    client = useQueryClient()
  const endpoint = api.v1.trades,
    scope = { wallet, cluster: 'mainnet' as const }
  const [message, say] = useState(''),
    [busy, working] = useState(false)
  const lock = useRef(false)
  const [local, setLocal] = useState<Order>()
  const token = useQuery(queries.token(mint))
  const symbol = token.data?.value.symbol || shortAddress(mint)
  const pay = d.side === 'buy' ? 'USDC' : symbol,
    receive = d.side === 'buy' ? symbol : 'USDC'
  const amount = d.amount
  const valid = /^\d+(?:\.\d+)?$/.test(amount) && /[1-9]/.test(amount) && (d.side !== 'buy' || (amount.split('.')[1]?.length ?? 0) <= 6)
  const [debounced, delay] = useState('')
  useEffect(() => {
    const t = setTimeout(() => delay(amount), 550)
    return () => clearTimeout(t)
  }, [amount])
  const quote = useQuery({
    queryKey: ['trade-estimate', mint, d.side, amount, d.intent],
    enabled: !!mint && valid && debounced === amount && !d.last,
    queryFn: () => parseResponse(endpoint.estimate.$post({ json: { cluster: 'mainnet', side: d.side, mint, amount } })),
    staleTime: 12000,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const activeId = d.last
  const orderQuery = useQuery({
    queryKey: ['trade-order', wallet, activeId],
    enabled: !!wallet && !!activeId,
    queryFn: async () => {
      const item = (await parseResponse(endpoint.history.$get({ query: { ...scope, id: activeId! } }))).items[0]
      if (!item || item.cluster !== 'mainnet' || item.wallet !== wallet || item.mint !== mint || item.id !== activeId)
        throw new WalletProblem('This trade does not match this market or wallet.')
      return item
    },
    gcTime: 0,
    retry: false,
    refetchInterval: (q) => (['sent', 'approving', 'checking'].includes(q.state.data?.status ?? '') ? 4000 : false),
  })
  const history = useQuery({
    queryKey: ['trade-history', wallet],
    enabled: !!wallet && !activeId,
    queryFn: async () => (await parseResponse(endpoint.history.$get({ query: scope }))).items,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: (q) => (q.state.data?.some((o) => ['approving', 'sent', 'checking'].includes(o.status)) ? 5000 : false),
  })
  const open = history.data?.find((o) => ['approving', 'sent', 'checking'].includes(o.status))
  const order = orderQuery.data ?? (local && activeId === local.id && wallet === local.wallet && local.mint === mint ? local : undefined)
  const status = order?.status
  useEffect(() => {
    if (status !== 'confirmed') return
    void client.invalidateQueries({ queryKey: ['holdings', 'mainnet', wallet] })
    void client.invalidateQueries({ queryKey: ['pnl', 'mainnet', wallet] })
    void client.invalidateQueries({ queryKey: ['trade-history', wallet] })
  }, [client, wallet, status])
  const summary = order ? tradeDetails(order, locale) : undefined
  const estimate = valid && !activeId ? quote.data : undefined
  const price = order?.review ?? estimate
  const seconds = price ? Math.max(0, Math.ceil((Date.parse(price.expiresAt) - Math.max(Date.now(), now)) / 1000)) : 0
  const approveLabel = 'Approve ' + (d.side === 'buy' ? 'buy' : 'sale') + ' in wallet'
  const commit = (next: Draft) => {
    say('')
    setLocal(undefined)
    store.set(next)
  }
  function edit(text: string) {
    const v = text.trim().replace(',', '.').replace(/^\./, '0.')
    if (!lock.current && amountPattern.test(v)) commit({ ...newTrade(d.side), amount: v })
  }
  function restart(keep = false) {
    if (!lock.current) commit({ ...newTrade(d.side), amount: keep ? d.amount : '' })
  }
  async function review() {
    if (!valid || !wallet || lock.current || open) return
    working(true)
    lock.current = true
    say('')
    try {
      check()
      const next = d.last ? { ...newTrade(d.side), amount: d.amount } : d
      if (d.last) store.set(next)
      const item = await prepare(api, wallet, mint, next)
      check()
      if (
        store.get().intent !== next.intent ||
        item.wallet !== wallet ||
        item.cluster !== 'mainnet' ||
        item.mint !== mint ||
        item.review.amount !== d.amount ||
        item.review.side !== d.side
      )
        throw new WalletProblem('Your trade changed. Request a new quote.')
      setLocal(item)
      store.set({ ...next, last: item.id })
    } catch (e) {
      say(sayProblem(e, 'The trade could not be prepared. Check the quote and wallet.'))
    } finally {
      working(false)
      lock.current = false
    }
  }
  async function approve(sign: SignPayment) {
    if (lock.current || !order || status !== 'quoted' || !seconds || !wallet || orderQuery.isError) return
    const { id, review: q } = order
    if (q.side !== d.side || q.amount !== amount || q.wallet !== wallet || q.mint !== mint) return
    working(true)
    lock.current = true
    say('')
    try {
      check()
      const response = await parseResponse(
        endpoint.approve.$post({ json: { ...scope, id, mint, raw: q.raw, minRaw: q.minRaw, fee: q.fee, rent: q.rent } }),
      )
      if (
        id !== response.id ||
        wallet !== response.wallet ||
        JSON.stringify(q) !== JSON.stringify(response.review) ||
        store.get().last !== id
      )
        throw new WalletProblem('Review the updated trade before continuing.')
      check()
      const signed = toBase64(await sign(fromBase64(response.transaction)))
      for (let pass = 0; ; pass++) {
        check()
        try {
          await parseResponse(endpoint.signed.$post({ json: { ...scope, id, transaction: signed } }))
          break
        } catch (e) {
          if (pass || !(e instanceof Unreachable)) throw e
        }
      }
    } catch (e) {
      say(sayProblem(e, 'Approval interrupted. Check this order before trying again.'))
    } finally {
      await orderQuery.refetch()
      working(false)
      lock.current = false
    }
  }
  const historyItems = (history.data ?? []).filter((o) => o.mint === mint && o.status !== 'expired')
  const estimateRows: [string, string][] = estimate
    ? [
        ['Minimum received', estimate.minimum + ' ' + receive],
        ['Slippage limit', percent(estimate.slippageBps / 100, locale)],
        ['Price impact', estimate.priceImpactPct == null ? 'Unavailable' : percent(estimate.priceImpactPct * 100, locale, { digits: 4 })],
        ['Route', estimate.venues.join(' → ')],
      ]
    : []
  const error =
    message ||
    (orderQuery.error
      ? sayProblem(orderQuery.error, 'Trade status unavailable.')
      : quote.error && !activeId
        ? sayProblem(quote.error, 'Quote unavailable.')
        : amount && !valid
          ? 'Enter a positive amount' + (d.side === 'buy' ? ' with up to six decimal places.' : '.')
          : '')
  return {
    d,
    busy,
    valid,
    estimate,
    order,
    summary,
    error,
    review,
    approve,
    approveLabel,
    restart,
    edit,
    seconds,
    symbol,
    pay,
    receive,
    open,
    history: historyItems,
    estimateRows,
    historyFailed: history.isError,
    orderMissing: activeId && !order,
    token: token.data?.value,
    at: token.data?.sourceAt ?? token.data?.fetchedAt,
    checking: quote.isFetching || (valid && debounced !== amount),
    refresh: () => (activeId ? void orderQuery.refetch() : void quote.refetch()),
    reopen: (row: Order) => {
      if (row.wallet === wallet && row.mint === mint && !lock.current)
        commit({ ...newTrade(row.review.side), amount: row.review.amount, last: row.id })
    },
  }
}
