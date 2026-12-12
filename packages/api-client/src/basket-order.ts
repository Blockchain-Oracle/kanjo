import {
  basketAllocation,
  billKey,
  dateTime,
  formatUnits,
  fromBase64,
  percent,
  shortAddress,
  SLIPPAGE_BPS,
  toBase64,
  transferBase,
  transferEntry,
  WalletProblem,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useRef, useState } from 'react'
import type { SavedBasket } from './baskets'
import type { ApiClient } from './index'
import { sayProblem, Unreachable } from './problems'

const requestHistory = (api: ApiClient, wallet: string, basketId: string) =>
  parseResponse(api.v1['basket-orders'].history.$get({ query: { cluster: 'mainnet', wallet, basketId } }))
type Order = Awaited<ReturnType<typeof requestHistory>>['items'][number]
type Action = Order['action']
const names = { buy: 'Buy', sell: 'Sell', rebalance: 'Rebalance' }
const titles = {
  quoted: 'Review order',
  approving: 'Checking wallet approval',
  sent: 'Waiting for finality',
  confirmed: 'Order confirmed',
  partial: 'Partially filled',
  checking: 'Checking wallet changes',
  failed: 'Order failed',
  expired: 'Order expired',
}
const notes = {
  quoted: 'Check each amount before approving. Each swap has a minimum you must receive.',
  approving: 'If you left the wallet, Kanjo checks the network until this approval expires. No need to approve again.',
  sent: 'You can leave this screen. Reopen this basket to check the result.',
  confirmed: 'Kanjo matched the amounts below to the final changes in this wallet.',
  partial: 'Some trades settled. Leave those stocks in place and review only the unfilled trades.',
  checking: 'The network changes need another check. Do not repeat this order.',
  failed: 'Solana may charge a network fee for a failed transaction.',
  expired: 'The order closed without a verified trade. Check a fresh quote before continuing.',
}
const outstanding = (o: Order) => ['sent', 'approving', 'checking'].includes(o.status)
const usdc = (v: string) => formatUnits(BigInt(v), 6) + ' USDC'
const sol = (v: string) => formatUnits(BigInt(v), 9) + ' SOL'
export const basketActions = Object.entries(names) as [Action, string][]
export type OrderProps = { wallet: string; basket: SavedBasket }
function details(order: Order, locale: string) {
  const { status, groups } = order
  const filled = groups.filter((g) => g.receipt).length
  const total = (key: 'fee' | 'rent') => sol(String(groups.reduce((a, g) => a + BigInt(g[key]), 0n)))
  const batch = groups.length > 1
  return {
    label: names[order.action] + (order.retryOf ? ' · Remaining stocks' : ''),
    title: titles[status],
    note: notes[status],
    closed: !outstanding(order) && status !== 'quoted',
    cost: 'Network fees up to ' + total('fee') + ' · Account rent up to ' + total('rent'),
    progress: batch
      ? filled +
        ' of ' +
        groups.length +
        ' transactions confirmed. Each settles separately. If one fails, earlier trades stay in your wallet.'
      : 'One Solana transaction',
    groups: groups.map((g, i) => {
      const receipt = g.receipt
      const price = (n: string, side: 'buy' | 'sell', ticker: string) => n + ' ' + (side === 'buy' ? ticker : 'USDC')
      const state = status === 'expired' && g.state === 'quoted' ? 'expired' : g.state
      return {
        key: g.hash,
        title: (batch ? 'Transaction ' + (i + 1) + ' · ' : '') + titles[state],
        cost: 'Fee ' + sol(receipt?.fee ?? g.fee) + ' · Rent ' + sol(receipt?.rent ?? g.rent),
        result: receipt
          ? 'Net change ' + usdc(receipt.netUsdc) + ' · Slot ' + receipt.slot + (receipt.time ? ' · ' + dateTime(receipt.time, locale) : '')
          : null,
        signature: receipt || state === 'failed' ? g.signature : null,
        legs: g.legs.map((l) => {
          const actual = receipt?.received.find((v) => v.mint === l.mint)
          return {
            mint: l.mint,
            name: names[l.side] + ' ' + l.symbol + ' · ' + shortAddress(l.mint),
            text: actual
              ? (l.side === 'buy' ? 'Received ' : 'Sold ') + actual.units + ' ' + l.symbol
              : l.pay + ' ' + (l.side === 'buy' ? 'USDC' : l.symbol) + ' → about ' + price(l.receive, l.side, l.symbol),
            floor: 'Minimum ' + price(l.minReceive, l.side, l.symbol) + ' · ' + l.venues.join(' → '),
            extra: [
              'Impact ' + (l.impact === null ? 'unavailable' : percent(l.impact * 100, locale, { digits: 4 })),
              l.multiplier !== '1' ? 'Multiplier × ' + l.multiplier : '',
              ...l.controls,
            ]
              .filter(Boolean)
              .join(' · '),
          }
        }),
      }
    }),
  }
}
export function useBasketOrder(api: ApiClient, { wallet, basket }: OrderProps, locale: string, now: number, check: () => void) {
  const endpoint = api.v1['basket-orders'],
    client = useQueryClient()
  const scope = { wallet, basketId: basket.id, cluster: 'mainnet' as const }
  const key = ['basket-positions', wallet, basket.id]
  const positions = useQuery({
    queryKey: key,
    queryFn: () => parseResponse(endpoint.positions.$get({ query: scope })),
    enabled: !!wallet,
    gcTime: 0,
    retry: false,
    staleTime: 12000,
  })
  const history = useQuery({
    queryKey: ['basket-orders', wallet, basket.id],
    queryFn: async () => {
      const page = await requestHistory(api, wallet, basket.id)
      if (page.items.some((t) => t.wallet !== wallet || t.basketId !== basket.id || t.cluster !== 'mainnet'))
        throw new WalletProblem('This order does not match the selected basket and wallet.')
      return page
    },
    enabled: !!wallet,
    gcTime: 0,
    retry: false,
    refetchInterval: (q) => (q.state.data?.open ? 4000 : false),
  })
  const [action, choose] = useState<Action>('buy'),
    [amount, setAmount] = useState(''),
    [sale, setSale] = useState('25')
  const [local, select] = useState<Order>(),
    [busy, work] = useState(false),
    [message, say] = useState('')
  const lock = useRef(false)
  const items = history.data?.items ?? []
  const open = history.data?.open,
    pending = items.find(outstanding)
  const order = pending ?? (local ? (items.find((o) => o.id === local.id) ?? local) : undefined)
  const settled = items.find((t) => t.status === 'partial' || t.status === 'confirmed')
  const seconds = order?.status === 'quoted' ? Math.max(0, Math.ceil((Date.parse(order.expiresAt) - Math.max(now, Date.now())) / 1000)) : 0
  const data = positions.data
  const size = action === 'buy' ? amount : action === 'sell' ? sale : ''
  const allocation = basketAllocation(transferBase(amount), basket.legs)
  const min = usdc(String(allocation.minimum))
  const saleOk = /^(?:2[5-9]|[3-9]\d|100)$/.test(sale)
  const problem =
    action === 'buy'
      ? !allocation.valid
        ? 'Enter at least ' + min + ' to put 1 USDC or more in every stock.'
        : data && transferBase(amount) > BigInt(data.usdcBase)
          ? 'Not enough USDC for this order.'
          : ''
      : action === 'sell'
        ? !saleOk
          ? 'Choose a whole percentage from 25 to 100.'
          : data && !data.positions.some((p) => BigInt(p.raw) > 0n)
            ? 'There are no available stocks to sell.'
            : ''
        : data && !data.positions.some((p) => BigInt(p.sell) > 0n)
          ? 'No stock is overweight by both two percentage points and US$1.'
          : ''
  const refreshId = settled?.id
  useEffect(() => {
    if (!refreshId) return
    for (const queryKey of [
      ['holdings', 'mainnet', wallet],
      ['pnl', 'mainnet', wallet],
      ['basket-positions', wallet],
    ])
      void client.invalidateQueries({ queryKey })
  }, [client, wallet, refreshId])
  function edit(v: string) {
    if (lock.current) return
    say('')
    if (action === 'buy' && transferEntry.test(v)) setAmount(v.replace(',', '.'))
    if (action === 'sell' && /^\d{0,3}$/.test(v)) setSale(v)
  }
  const canRetry = order?.status === 'partial' && settled?.id === order.id
  async function run(fn: () => Promise<void>) {
    if (lock.current || !wallet || history.isError || open) return
    work(true)
    lock.current = true
    say('')
    try {
      check()
      await fn()
    } catch (e) {
      say(sayProblem(e, 'Couldn’t finish this step. Check order history before trying again.'))
    } finally {
      await history.refetch()
      work(false)
      lock.current = false
    }
  }
  function review(retry = false) {
    if (!data || positions.isError || (retry ? !canRetry : !!problem)) return
    const request = {
      ...scope,
      action: retry ? order!.action : action,
      amount: retry ? order!.amount : size,
      intent: billKey(),
      retryOf: retry ? order!.id : undefined,
    }
    return run(async () => {
      const q = await parseResponse(endpoint.prepare.$post({ json: request }))
      check()
      if (
        q.wallet !== wallet ||
        q.cluster !== 'mainnet' ||
        q.basketId !== basket.id ||
        q.action !== request.action ||
        q.amount !== request.amount ||
        q.retryOf !== (request.retryOf ?? null) ||
        q.groups.some((g) => g.legs.some((l) => !basket.legs.some((t) => t.mint === l.mint)))
      )
        throw new WalletProblem('The basket changed. Review it again.')
      select(q)
    })
  }
  async function approve(sign: (transactions: Uint8Array[]) => Promise<Uint8Array[]>) {
    if (!order || order.status !== 'quoted' || !seconds) return
    const id = order.id
    await run(async () => {
      const answer = await parseResponse(endpoint.approve.$post({ json: { ...scope, id, hashes: order.groups.map((g) => g.hash) } }))
      if (
        JSON.stringify(order) !== JSON.stringify(answer.review) ||
        answer.transactions.length !== order.groups.length ||
        Date.parse(order.expiresAt) <= Date.now()
      )
        throw new WalletProblem('Check the latest quote before approving.')
      check()
      const signed = await sign(answer.transactions.map((t) => fromBase64(t)))
      if (signed.length !== answer.transactions.length) throw new WalletProblem('The wallet did not sign every transaction.')
      const transactions = signed.map((t) => toBase64(t))
      for (let i = 0; ; i++) {
        check()
        try {
          select(await parseResponse(endpoint.signed.$post({ json: { ...scope, id, transactions } })))
          break
        } catch (e) {
          if (i || !(e instanceof Unreachable)) throw e
        }
      }
    })
  }
  const error =
    message ||
    (history.isError
      ? 'Order history unavailable. Check again before trading.'
      : positions.error && !order
        ? sayProblem(positions.error, 'Holdings unavailable. Try again.')
        : open && !pending
          ? 'Another basket has an unfinished order. Check My baskets.'
          : '')
  const rows = (data?.positions ?? []).map((p) => ({
    mint: p.mint,
    symbol: p.symbol,
    shown: p.shown,
    weights: percent(p.currentBps / 100, locale) + ' now · ' + p.weight + '% target',
  }))
  return {
    order,
    summary: order ? details(order, locale) : null,
    action,
    rows,
    amount: size,
    edit,
    problem,
    min,
    busy,
    error,
    seconds,
    review,
    approve,
    canRetry,
    slippage: percent(SLIPPAGE_BPS / 100, locale),
    available: data ? usdc(data.usdcBase) + ' · ' + sol(data.sol) : null,
    at: data?.at,
    loading: positions.isLoading || history.isLoading,
    disabled: busy || !!open || history.isError || history.isLoading || !data || positions.isError,
    past: items
      .filter((o) => o.status !== 'quoted' && (o.status !== 'expired' || o.groups.some((g) => g.signature)))
      .map((t) => ({
        id: t.id,
        label: names[t.action] + ' · ' + titles[t.status],
        time: dateTime(t.createdAt, locale),
        show: () => {
          if (!lock.current) {
            say('')
            select(t)
          }
        },
      })),
    refresh: () => {
      say('')
      void positions.refetch()
      void history.refetch()
    },
    mode: (a: Action) => {
      if (!lock.current) {
        say('')
        choose(a)
      }
    },
    close: () => {
      if (!lock.current) {
        say('')
        select(undefined)
      }
    },
  }
}
