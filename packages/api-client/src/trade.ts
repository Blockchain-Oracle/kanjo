import {
  money,
  type FiatCurrency,
  CLUSTERS,
  billKey,
  formatUnits,
  fromBase64,
  percent,
  PublicIdSchema,
  shortAddress,
  toBase64,
  WalletProblem,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useRef, useState } from 'react'
import { useAssetBalance } from './discovery'
import { apiProblem } from './queries'
import type { ApiClient, Queries } from './index'
import { sayProblem, Unreachable } from './problems'
import type { SignPayment } from './payments'

export type Side = 'buy' | 'sell'
type Draft = { target?: boolean; amount: string; side: Side; intent: string; last?: string }
type Store = { get: () => Draft; use: () => Draft; set: (draft: Draft) => void }
const amountPattern = /^\d{0,20}(?:\.\d{0,18})?$/
export const newTrade = (side: Side): Draft => ({ amount: '', side, intent: billKey() })
export const parseTrade = (v: unknown): Draft | null => {
  const d = v as Draft
  return d &&
    ['buy', 'sell'].includes(d.side) &&
    typeof d.amount === 'string' &&
    amountPattern.test(d.amount) &&
    (d.target == null || typeof d.target === 'boolean') &&
    PublicIdSchema.safeParse(d.intent).success &&
    (!d.last || /^[a-f0-9-]{36}$/.test(d.last))
    ? d
    : null
}
const sol = (v: string) => formatUnits(BigInt(v), 9) + ' SOL'
const prepare = (api: ApiClient, wallet: string, mint: string, d: Draft, payment: string, counter?: string) =>
  parseResponse(
    api.v1.trades.prepare.$post({
      json: {
        cluster: 'mainnet',
        wallet,
        mint,
        counter,
        side: d.side,
        amount: payment,
        minimumReceive: d.target ? d.amount : undefined,
        intent: d.intent,
      },
    }),
  )
type Order = Awaited<ReturnType<typeof prepare>>
export type OrderView = ReturnType<typeof tradeDetails>
export function tradeDetails(order: Order, locale: string) {
  const q = order.review,
    r = order.receipt
  const other = q.other?.symbol ?? 'USDC'
  const pay = q.side === 'buy' ? other : q.symbol,
    receive = q.side === 'buy' ? q.symbol : other
  const closed = ['expired', 'failed', 'confirmed'].includes(order.status)
  const rows: [string, string][] = [
    ['You pay', q.pay + ' ' + pay],
    ['Minimum received', q.minimum + ' ' + receive],
    ['Network fee', sol(r?.fee ?? q.fee)],
    ['Account rent', sol(r?.rent ?? q.rent)],
    ['Price impact', q.priceImpactPct == null ? 'Unavailable' : percent(q.priceImpactPct * 100, locale, { digits: 4 })],
    ['Wallet', shortAddress(order.wallet)],
  ]
  const details: [string, string][] = [
    ['Slippage limit', percent(q.slippageBps / 100, locale)],
    ['Route', q.venues.join(' → ')],
  ]
  if (q.issuer) details.push(['Issuer', q.issuer])
  if (q.multiplier !== '1') details.push(['Wallet multiplier', '× ' + q.multiplier])
  if (q.controls.length) details.push(['Issuer controls', q.controls.join(', ')])
  if (q.other) {
    if (q.other.issuer) details.push([q.other.symbol + ' issuer', q.other.issuer])
    if (q.other.multiplier !== '1') details.push([q.other.symbol + ' multiplier', '× ' + q.other.multiplier])
    if (q.other.controls.length) details.push([q.other.symbol + ' controls', q.other.controls.join(', ')])
  }
  if (r) details.push(['Finalized slot', r.slot])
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
    quoted: 'Estimated amount received',
    approving: 'If you closed the wallet, wait until the approval window closes. Kanjo checks for a transfer before another trade.',
    sent: 'No need to approve again. You can leave and come back here.',
    failed: 'The transaction failed. Solana may still have charged a network fee.',
    expired: 'This order closed without a confirmed trade. Request a new quote to try again.',
    checking: 'An unexpected change needs verification. Do not repeat this trade.',
  }[order.status]
  return { closed, title, note, rows, details, receive, pay, signature: order.signature, at: r?.time ?? order.updatedAt }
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
  balanceOwner = wallet,
  counter?: string,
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
  const rates = useQuery(queries.rates())
  const otherToken = useQuery(queries.token(counter || ''))
  const otherImage = counter ? otherToken.data?.value.image : rates.data?.value.coins['usd-coin']?.image
  const tokenImage = token.data?.value.image
  const otherMint = counter ?? CLUSTERS.mainnet.usdcMint
  const payMint = d.side === 'buy' ? otherMint : mint
  const receiveMint = d.side === 'buy' ? mint : otherMint
  const { available, portion, reserve } = useAssetBalance(queries, 'mainnet', balanceOwner, payMint, receiveMint)
  const symbol = token.data?.value.symbol || shortAddress(mint)
  const other = counter ? otherToken.data?.value.symbol || shortAddress(counter) : 'USDC'
  const pay = d.side === 'buy' ? other : symbol,
    receive = d.side === 'buy' ? symbol : other
  const spendingCash = !counter && (d.side === 'buy') !== !!d.target
  const amount = d.amount
  const valid = /^\d+(?:\.\d+)?$/.test(amount) && /[1-9]/.test(amount) && (!spendingCash || (amount.split('.')[1]?.length ?? 0) <= 6)
  const [debounced, delay] = useState('')
  useEffect(() => {
    const t = setTimeout(() => delay(amount), 550)
    return () => clearTimeout(t)
  }, [amount])
  const quote = useQuery({
    queryKey: ['trade-estimate', mint, otherMint, d.side, amount, !!d.target, d.intent],
    enabled: !!mint && valid && debounced === amount && !d.last,
    queryFn: async () => {
      const json = { cluster: 'mainnet' as const, side: d.side, mint, counter, amount }
      const q = await (d.target ? parseResponse(endpoint.target.$post({ json })) : parseResponse(endpoint.estimate.$post({ json })))
      if (q.inputMint !== payMint || q.outputMint !== receiveMint || q.side !== d.side || q.mint !== mint)
        throw new WalletProblem('Check the selected assets and refresh your quote.')
      return q
    },
    staleTime: 12000,
    gcTime: 0,
    retry: (attempt, error) => attempt < 1 && apiProblem(error).status === 429,
    retryDelay: 5500,
    refetchOnWindowFocus: false,
  })
  const activeId = d.last
  const orderQuery = useQuery({
    queryKey: ['trade-order', wallet, activeId],
    enabled: !!wallet && !!activeId,
    queryFn: async () => {
      const item = (await parseResponse(endpoint.history.$get({ query: { ...scope, id: activeId! } }))).items[0]
      if (
        !item ||
        item.cluster !== 'mainnet' ||
        item.wallet !== wallet ||
        item.mint !== mint ||
        item.review.counter !== counter ||
        item.id !== activeId
      )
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
  const estimate = valid && !activeId && debounced === amount ? quote.data : undefined
  const price = order?.review ?? estimate
  const seconds = price ? Math.max(0, Math.ceil((Date.parse(price.expiresAt) - Math.max(Date.now(), now)) / 1000)) : 0
  const approveLabel = 'Approve ' + (counter ? 'swap' : d.side === 'buy' ? 'buy' : 'sale') + ' in wallet'
  const commit = (next: Draft) => {
    say('')
    setLocal(undefined)
    store.set(next)
  }
  function edit(text: string, target = false) {
    const v = text.trim().replace(',', '.').replace(/^\./, '0.')
    if (!lock.current && amountPattern.test(v)) commit({ ...newTrade(d.side), amount: v, target })
  }
  function restart(keep = false) {
    if (!lock.current) commit({ ...newTrade(d.side), target: keep && d.target, amount: keep ? d.amount : '' })
  }
  const quoted = estimate && seconds > 0 && !quote.isError && !quote.isFetching ? estimate : undefined
  const payValue = d.target ? (quoted?.amount ?? '') : amount
  const receiveValue = d.target ? amount : (quoted?.receive ?? '')
  const payment = order?.review.amount ?? payValue
  const refreshNeeded = !activeId && valid && debounced === amount && !quote.isFetching && !quoted
  const tokenPrice = token.data?.value.price,
    cashPrice = rates.data?.value.coins['usd-coin']?.prices.USD
  const indicative =
    !counter && refreshNeeded && d.target && d.side === 'buy' && tokenPrice && cashPrice && !token.data?.stale && !rates.data?.stale
      ? (Number(amount) * tokenPrice) / cashPrice
      : null
  const referenceValue =
    indicative && Number.isFinite(indicative)
      ? 'Market value ≈ ' + indicative.toLocaleString(locale, { maximumFractionDigits: 2 }) + ' USDC'
      : null
  const canReview = !!(valid && payment && (order || quoted))
  async function review() {
    if (!canReview || !wallet || lock.current || open) return
    working(true)
    lock.current = true
    say('')
    try {
      check()
      const next = d.last ? { ...newTrade(d.side), amount: d.amount, target: d.target } : d
      if (d.last) store.set(next)
      const item = await prepare(api, wallet, mint, next, payment, counter)
      check()
      if (
        store.get().intent !== next.intent ||
        item.wallet !== wallet ||
        item.cluster !== 'mainnet' ||
        item.mint !== mint ||
        item.review.counter !== counter ||
        item.review.input !== payMint ||
        item.review.output !== receiveMint ||
        item.review.amount !== payment ||
        item.review.minimumReceive !== (d.target ? d.amount : undefined) ||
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
    if (
      q.side !== d.side ||
      q.wallet !== wallet ||
      q.mint !== mint ||
      q.counter !== counter ||
      q.input !== payMint ||
      q.output !== receiveMint ||
      (d.target ? q.minimumReceive !== amount : q.minimumReceive != null || q.amount !== amount)
    ) {
      say('Your trade changed. Request a new quote.')
      return
    }
    working(true)
    lock.current = true
    say('')
    try {
      check()
      const response = await parseResponse(
        endpoint.approve.$post({ json: { ...scope, id, mint, counter, raw: q.raw, minRaw: q.minRaw, fee: q.fee, rent: q.rent } }),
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
  const historyItems = (history.data ?? []).filter((o) => o.mint === mint && o.review.counter === counter && o.status !== 'expired')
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
          ? 'Enter a positive amount' + (spendingCash ? ' with up to six decimal places.' : '.')
          : '')
  return {
    d,
    busy,
    valid,
    canReview,
    refreshNeeded,
    referenceValue,
    payValue,
    receiveValue,
    reserve,
    balanceValue: (rate: number | null, currency: FiatCurrency) => {
      const usd = d.side === 'sell' ? tokenPrice : counter ? otherToken.data?.value.price : cashPrice
      const stale = d.side === 'sell' ? token.data?.stale : counter ? otherToken.data?.stale : rates.data?.stale
      return available != null && rate != null && usd != null && !stale ? money(Number(available) * usd * rate, currency, locale) : null
    },
    usePortion: (pct: number) => {
      const size = portion(pct)
      if (size != null) edit(size)
    },
    estimate: quoted,
    noRoute: !activeId && !quote.isFetching && apiProblem(quote.error).code === 'trade-no-route',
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
    counter,
    pay,
    receive,
    open,
    history: historyItems,
    available,
    payImage: d.side === 'buy' ? otherImage : tokenImage,
    receiveImage: d.side === 'buy' ? tokenImage : otherImage,
    estimateRows,
    historyFailed: history.isError,
    orderMissing: activeId && !order,
    token: token.data?.value,
    at: token.data?.sourceAt ?? token.data?.fetchedAt,
    checking: quote.isFetching || (valid && debounced !== amount),
    refresh: () => (activeId ? void orderQuery.refetch() : void quote.refetch()),
    reopen: (row: Order) => {
      if (row.wallet === wallet && row.mint === mint && row.review.counter === counter && !lock.current)
        commit({
          ...newTrade(row.review.side),
          amount: row.review.minimumReceive ?? row.review.amount,
          target: !!row.review.minimumReceive,
          last: row.id,
        })
    },
  }
}
