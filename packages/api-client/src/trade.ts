import {
  money,
  holdingMoney,
  CACHE_TTL_MS,
  MAINNET_COINS,
  SOL_MINT,
  RATE_MAX_AGE_MS,
  type ClusterId,
  type FiatCurrency,
  CLUSTERS,
  billKey,
  formatUnits,
  fromBase64,
  percent,
  PublicIdSchema,
  shortAddress,
  swapAmount,
  toBase64,
  WalletProblem,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useRef, useState } from 'react'
import { useMarketPrice } from './market-live'
import { useSwapsHere } from './desk'
import { useAssetBalance } from './discovery'
import { apiProblem } from './queries'
import type { ApiClient, Queries } from './index'
import { sayProblem, Unreachable } from './problems'
import type { SignPayment } from './payments'

/** Indicative USD is display only. A quote, including a receive target, always
 * uses the exact decimal amount in the selected token's wallet units. */
function usdCaption(amount: string, rate: number | null, locale: string, loading: boolean, pending: boolean) {
  if (!amount && pending) return '—'
  const units = Number(amount)
  if (units === 0) return money(0, 'USD', locale)
  if (rate == null || rate <= 0 || !Number.isFinite(units * rate)) return loading ? 'Checking USD…' : 'USD unavailable'
  const label = holdingMoney(units * rate, 'USD', locale)
  return label.startsWith('<') ? label : '≈ ' + label
}

export type Side = 'buy' | 'sell'
type Draft = {
  target?: boolean
  amount: string
  side: Side
  intent: string
  last?: string
}
type Store = {
  get: () => Draft
  use: () => Draft
  set: (draft: Draft) => void
}
const amountPattern = /^\d{0,20}(?:\.\d{0,18})?$/
export const newTrade = (side: Side): Draft => ({
  amount: '',
  side,
  intent: billKey(),
})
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
const prepare = (api: ApiClient, cluster: ClusterId, wallet: string, mint: string, d: Draft, payment: string, counter?: string) =>
  parseResponse(
    api.v1.trades.prepare.$post({
      json: {
        cluster,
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
  const test = order.cluster === 'devnet'
  // The test desk swaps at one price and pays the fee, so a test swap has fewer lines to read.
  const rows: [string, string][] = test
    ? [
        ['You pay', q.pay + ' ' + pay],
        ['You receive', q.minimum + ' ' + receive],
        ['Network fee', 'Paid by Kanjo'],
        ['Wallet', shortAddress(order.wallet)],
      ]
    : [
        ['You pay', q.pay + ' ' + pay],
        ['Minimum received', q.minimum + ' ' + receive],
        ['Network fee', sol(r?.fee ?? q.fee)],
        ['Account rent', sol(r?.rent ?? q.rent)],
        ['Price impact', q.priceImpactPct == null ? 'Unavailable' : percent(q.priceImpactPct * 100, locale, { digits: 4 })],
        ['Wallet', shortAddress(order.wallet)],
      ]
  const details: [string, string][] = test
    ? [
        ['Price', 'CoinGecko, no spread'],
        ['Route', q.venues.join(' → ')],
      ]
    : [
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
  // The same word the form and the approval button use.
  const what = q.counter ? 'swap' : q.side === 'buy' ? 'buy' : 'sale'
  const What = what[0]!.toUpperCase() + what.slice(1)
  const title = {
    confirmed: What + ' confirmed',
    quoted: 'Review ' + what,
    approving: 'Checking wallet approval',
    sent: 'Checking with Solana',
    failed: What + ' failed',
    expired: What + ' expired',
    checking: 'Reviewing balance changes',
  }[order.status]
  const note = {
    confirmed: 'The final amounts match the wallet changes on Solana ' + CLUSTERS[order.cluster].label + '.',
    quoted: test ? 'Test tokens at today’s real price. No real money moves.' : 'Estimated amount received',
    approving:
      'If you closed the wallet, wait until the approval window closes. Kanjo checks whether it went through before another order.',
    sent: 'No need to approve again. You can leave and come back here.',
    failed: test
      ? 'The transaction failed and nothing moved. Try again.'
      : 'The transaction failed. Solana may still have charged a network fee.',
    expired: 'This order closed and nothing moved. Get a new quote to try again.',
    checking: 'Something about this order needs another look. Please don’t repeat it.',
  }[order.status]
  return {
    closed,
    title,
    note,
    rows,
    details,
    receive,
    pay,
    /** The tokens that really moved: on Devnet, the test desk's own. */
    mints: {
      pay: q.desk?.input ?? q.input,
      receive: q.desk?.output ?? q.output,
    },
    url: order.signature ? CLUSTERS[order.cluster].explorerTx(order.signature) : null,
    at: r?.time ?? order.updatedAt,
  }
}
// The network prompt can resolve the same public pair as the ticket without
// opening a wallet, fetching balances, starting a quote or changing networks.
export function useTradeAssets(queries: Queries, cluster: ClusterId, mint: string, side: Side, counter?: string) {
  const here = useSwapsHere(queries.desk(), cluster)
  const token = useQuery({
    ...queries.token(mint),
    refetchInterval: CACHE_TTL_MS.markets,
  })
  const otherToken = useQuery({
    ...queries.token(counter || ''),
    refetchInterval: CACHE_TTL_MS.markets,
  })
  const rates = useQuery({
    ...queries.rates(),
    refetchInterval: CACHE_TTL_MS.prices,
  })
  function asset(key: string, market: typeof token) {
    const coin = rates.data?.value.coins[MAINNET_COINS[key] ?? '']
    const listed = here.label(key)
    const known = market.data?.value.symbol || coin?.symbol || listed?.symbol || (key === SOL_MINT ? 'SOL' : '')
    return {
      symbol: known || (market.isPending ? '…' : shortAddress(key)),
      image: market.data?.value.image || coin?.image || listed?.image,
      identified: !!known,
    }
  }
  const primary = asset(mint, token)
  const other = counter
    ? asset(counter, otherToken)
    : {
        symbol: 'USDC',
        image: rates.data?.value.coins['usd-coin']?.image,
        identified: true,
      }
  const [from, to] = side === 'buy' ? [other, primary] : [primary, other]
  return { token, otherToken, rates, primary, from, to }
}

export function useTrade(
  api: ApiClient,
  queries: Queries,
  cluster: ClusterId,
  mint: string,
  wallet: string,
  store: Store,
  now: number,
  locale: string,
  check: () => void,
  balanceOwner = wallet,
  counter?: string,
  origin = '',
) {
  const d = store.use(),
    client = useQueryClient()
  const endpoint = api.v1.trades,
    scope = { wallet, cluster }
  const [message, say] = useState(''),
    [busy, working] = useState(false)
  const lock = useRef(false)
  const [local, setLocal] = useState<Order>()
  const { token, rates, otherToken, primary, from: input, to: output } = useTradeAssets(queries, cluster, mint, d.side, counter)
  const otherMint = counter ?? CLUSTERS[cluster].usdcMint
  const payMint = d.side === 'buy' ? otherMint : mint
  const receiveMint = d.side === 'buy' ? mint : otherMint
  const { available, portion, reserve } = useAssetBalance(queries, cluster, balanceOwner, payMint, receiveMint)
  const symbol = primary.symbol
  const pay = input.symbol,
    receive = output.symbol
  const spendingCash = !counter && (d.side === 'buy') !== !!d.target
  const amount = d.amount
  const valid = /^\d+(?:\.\d+)?$/.test(amount) && /[1-9]/.test(amount) && (!spendingCash || (amount.split('.')[1]?.length ?? 0) <= 6)
  const [debounced, delay] = useState('')
  useEffect(() => {
    const t = setTimeout(() => delay(amount), 550)
    return () => clearTimeout(t)
  }, [amount])
  const quote = useQuery({
    queryKey: ['trade-estimate', cluster, mint, otherMint, d.side, amount, !!d.target, d.intent],
    enabled: !!mint && valid && debounced === amount && !d.last,
    queryFn: async () => {
      const json = { cluster, side: d.side, mint, counter, amount }
      const q = await (d.target ? parseResponse(endpoint.target.$post({ json })) : parseResponse(endpoint.estimate.$post({ json })))
      if (q.inputMint !== payMint || q.outputMint !== receiveMint || q.side !== d.side || q.mint !== mint)
        throw new WalletProblem('Check the selected assets and refresh your quote.')
      return q
    },
    staleTime: 12000,
    gcTime: 0,
    // Only this read-only estimate may retry. Never replay a trade or wallet approval.
    retry: (attempt, error) => {
      const { status, code } = apiProblem(error)
      return attempt < 1 && (status === 429 || (status === 502 && code === 'provider-unavailable'))
    },
    retryDelay: (_, error) => (apiProblem(error).status === 429 ? 5500 : 900),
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
        item.cluster !== cluster ||
        item.wallet !== wallet ||
        item.mint !== mint ||
        item.review.counter !== counter ||
        item.id !== activeId
      )
        throw new WalletProblem('This order doesn’t match this token or wallet.')
      return item
    },
    gcTime: 0,
    retry: false,
    refetchInterval: (q) => (['sent', 'approving', 'checking'].includes(q.state.data?.status ?? '') ? 4000 : false),
  })
  const history = useQuery({
    queryKey: ['trade-history', cluster, wallet],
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
    void client.invalidateQueries({ queryKey: ['holdings', cluster, wallet] })
    void client.invalidateQueries({ queryKey: ['pnl', cluster, wallet] })
    void client.invalidateQueries({
      queryKey: ['trade-history', cluster, wallet],
    })
    void client.invalidateQueries({
      queryKey: ['swap-history', cluster, wallet],
    })
  }, [client, cluster, wallet, status])
  const summary = order ? tradeDetails(order, locale) : undefined
  const estimate = valid && !activeId && debounced === amount ? quote.data : undefined
  const price = order?.review ?? estimate
  const seconds = price ? Math.max(0, Math.ceil((Date.parse(price.expiresAt) - Math.max(Date.now(), now)) / 1000)) : 0
  const approveLabel = 'Approve ' + (counter ? 'swap' : d.side === 'buy' ? 'buy' : 'sale')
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
    if (!lock.current)
      commit({
        ...newTrade(d.side),
        target: keep && d.target,
        amount: keep ? d.amount : '',
      })
  }
  const quoted = estimate && seconds > 0 && !quote.isError && !quote.isFetching ? estimate : undefined
  const payValue = d.target ? (quoted?.amount ?? '') : amount
  const receiveValue = d.target ? amount : (quoted?.receive ?? '')
  const payment = order?.review.amount ?? payValue
  const refreshNeeded = !activeId && valid && debounced === amount && !quote.isFetching && !quoted
  // Use each mint's own price per shown token (including Token-2022 scaling).
  // Never treat a USDC as a dollar or use the trade ratio to price both sides.
  const tokenTick = useMarketPrice(origin, MAINNET_COINS[mint] || token.data?.value.coingeckoId || '').tick
  const counterTick = useMarketPrice(origin, counter ? MAINNET_COINS[counter] || otherToken.data?.value.coingeckoId || '' : '').tick
  function reference(key: string) {
    const asset = key === mint ? token : otherToken
    const tick = key === mint ? tokenTick : counterTick
    const tracked = MAINNET_COINS[key]
    const priceAt = asset.data?.value.priceAt ?? asset.data?.sourceAt ?? asset.data?.fetchedAt
    const rateAt = rates.data?.sourceAt ?? rates.data?.fetchedAt
    const rate = tracked ? rates.data?.value.coins[tracked]?.prices.USD : null
    const useRate =
      rate != null && rate > 0 && !rates.isError && !rates.data?.stale && rateAt && now - Date.parse(rateAt) <= RATE_MAX_AGE_MS
    const at = useRate ? rateAt : priceAt
    if (tick && (!at || Date.parse(tick.at) >= Date.parse(at))) return { rate: tick.usd, loading: false, at: tick.at }
    if (useRate) return { rate, loading: false, at: rateAt }
    const stale = asset.data?.value.priceStale ?? asset.data?.stale
    const value = !asset.isError && !stale && priceAt && now - Date.parse(priceAt) <= CACHE_TTL_MS.token ? asset.data?.value.price : null
    return {
      rate: value != null && value > 0 ? value : null,
      loading: tracked ? rates.isLoading : asset.isLoading,
      at: priceAt,
    }
  }
  const from = reference(payMint),
    to = reference(receiveMint)
  const checking = quote.isFetching || (valid && debounced !== amount)
  // An expired estimate has no amount. Preserve the editable leg and make the other
  // leg visibly unavailable until a new quote has been checked.
  const expired = refreshNeeded && !!estimate && !quote.isError && seconds === 0
  const calculatedPlaceholder = checking ? '…' : amount && !quoted ? '—' : '0'
  const payUsd = expired && d.target ? 'Quote expired' : usdCaption(payValue, from.rate, locale, from.loading, !!d.target && !!amount)
  const receiveUsd = expired && !d.target ? 'Quote expired' : usdCaption(receiveValue, to.rate, locale, to.loading, !d.target && !!amount)
  const unitRate =
    quoted && Number(quoted.amount) > 0 && Number(quoted.receive) > 0
      ? '1 ' +
        pay +
        ' ≈ ' +
        (Number(quoted.receive) / Number(quoted.amount)).toLocaleString(locale, { maximumSignificantDigits: 4 }) +
        ' ' +
        receive
      : null
  // Said while typing, before Review asks the server. The SOL kept back for fees counts as held here: the server decides that.
  const short = !order && valid && available != null && Number(payValue) > Number(available) + Number(reserve ?? 0)
  const canReview = !!(valid && payment && (order || quoted) && !short)
  async function review() {
    if (!canReview || !wallet || lock.current || open) return
    working(true)
    lock.current = true
    say('')
    try {
      check()
      const next = d.last ? { ...newTrade(d.side), amount: d.amount, target: d.target } : d
      if (d.last) store.set(next)
      const item = await prepare(api, cluster, wallet, mint, next, payment, counter)
      check()
      if (
        store.get().intent !== next.intent ||
        item.wallet !== wallet ||
        item.cluster !== cluster ||
        item.mint !== mint ||
        item.review.counter !== counter ||
        item.review.input !== payMint ||
        item.review.output !== receiveMint ||
        item.review.amount !== payment ||
        item.review.minimumReceive !== (d.target ? d.amount : undefined) ||
        item.review.side !== d.side
      )
        throw new WalletProblem('This order changed. Get a new quote.')
      setLocal(item)
      store.set({ ...next, last: item.id })
    } catch (e) {
      say(sayProblem(e, 'That order couldn’t be prepared. Check the amount and wallet.'))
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
      say('This order changed. Get a new quote.')
      return
    }
    working(true)
    lock.current = true
    say('')
    try {
      check()
      const response = await parseResponse(
        endpoint.approve.$post({
          json: {
            ...scope,
            id,
            mint,
            counter,
            raw: q.raw,
            minRaw: q.minRaw,
            fee: q.fee,
            rent: q.rent,
          },
        }),
      )
      if (
        id !== response.id ||
        wallet !== response.wallet ||
        JSON.stringify(q) !== JSON.stringify(response.review) ||
        store.get().last !== id
      )
        throw new WalletProblem('Review the updated order before continuing.')
      check()
      const signed = toBase64(await sign(fromBase64(response.transaction)))
      for (let pass = 0; ; pass++) {
        check()
        try {
          await parseResponse(
            endpoint.signed.$post({
              json: { ...scope, id, transaction: signed },
            }),
          )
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
  const estimateRows: [string, string][] = quoted
    ? [
        ['You pay', quoted.amount + ' ' + pay],
        ...(cluster === 'devnet'
          ? ([
              ['You receive', quoted.receive + ' ' + receive],
              ['Quote', seconds + 's'],
              ['Network fee', 'Paid by Kanjo'],
            ] as [string, string][])
          : ([
              ['Estimated receive', quoted.receive + ' ' + receive],
              ['Minimum received', quoted.minimum + ' ' + receive],
              ['Quote', 'Jupiter · ' + seconds + 's'],
              ['Slippage limit', percent(quoted.slippageBps / 100, locale)],
              ['Price impact', quoted.priceImpactPct == null ? 'Unavailable' : percent(quoted.priceImpactPct * 100, locale, { digits: 4 })],
            ] as [string, string][])),
        ['Route', quoted.venues.join(' → ')],
      ]
    : []
  const error =
    message ||
    (orderQuery.error
      ? sayProblem(orderQuery.error, 'The status didn’t load.')
      : short
        ? 'Not enough ' + pay + ' in this wallet.'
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
    payUsd,
    receiveUsd,
    compactPay: swapAmount(payValue),
    compactReceive: swapAmount(receiveValue),
    compactBalance: available != null ? swapAmount(available) : null,
    presets: Number(available) > 0 && !amount,
    payMint,
    receiveMint,
    unitRate,
    payValue,
    receiveValue,
    reserve,
    balanceValue: (rate: number | null, currency: FiatCurrency) => {
      return available != null && rate != null && from.rate != null
        ? holdingMoney(Number(available) * from.rate * rate, currency, locale)
        : null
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
    payImage: input.image,
    receiveImage: output.image,
    estimateRows,
    historyFailed: history.isError,
    orderMissing: activeId && !order,
    token: token.data?.value,
    at: [from.at, to.at].filter((x): x is string => !!x).sort()[0],
    checking,
    calculatedPlaceholder,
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
