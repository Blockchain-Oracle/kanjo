import { CLUSTERS, dateTime, money, shortAddress, tokenAmount, WalletProblem, type ClusterId, type FiatCurrency } from '@kanjo/domain'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useState } from 'react'
import type { ApiClient } from './index'

type Window = { from: number; to: number; cursor?: string }
const day = 86400,
  first = 1577836800
const start = (days: number): Window => {
  const to = Math.floor(Date.now() / 60000) * 60
  return { from: to - days * day, to }
}
const load = (api: ApiClient, cluster: ClusterId, address: string, currency: FiatCurrency, { from, to, cursor }: Window) =>
  parseResponse(
    api.v1.activity.swaps.$get({
      query: {
        address,
        currency,
        from: String(from),
        to: String(to),
        cluster,
        cursor,
      },
    }),
  )
type Page = Awaited<ReturnType<typeof load>>
type Fill = Page['items'][number]
const older = (page: Page): Window | undefined => {
  if (page.next) return { from: page.from, to: page.to, cursor: page.next }
  if (page.from <= first || (page.earliest !== null && page.earliest >= page.from)) return
  return { from: Math.max(first, page.from - 30 * day), to: page.from }
}
export function groupFills(items: Fill[]) {
  const result = new Map<string, Fill[]>(),
    seen = new Set<string>()
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    // The starter stocks arrive in one transaction, and each is its own line.
    const key = item.kind === 'gift' ? item.id : item.signature
    const fills = result.get(key) ?? []
    fills.push(item)
    result.set(key, fills)
  }
  return [...result.values()].sort((a, b) => Date.parse(b[0]!.at) - Date.parse(a[0]!.at))
}
export async function* exportTrades(api: ApiClient, cluster: ClusterId, address: string, currency: FiatCurrency, days: number | null) {
  let window: Window | undefined = start(days ?? 30)
  const seen = new Set<string>()
  while (window) {
    const stamp = window.from + '-' + window.to + '-' + (window.cursor ?? '')
    if (seen.has(stamp)) throw new WalletProblem('Trade history repeated a page. Please retry the export.')
    seen.add(stamp)
    const page = await load(api, cluster, address, currency, window)
    if (page.partial || page.stale) throw new WalletProblem('Trade history is incomplete. Refresh before exporting.')
    yield page.items
    window = page.next || !days ? older(page) : undefined
  }
}
export function useSwapHistory(
  api: ApiClient,
  cluster: ClusterId,
  address: string,
  currency: FiatCurrency,
  locale: string,
  hidden: boolean,
  term: string,
) {
  const mainnet = cluster === 'mainnet'
  const [selected, select] = useState('')
  const active = !!address
  const history = useInfiniteQuery({
    queryKey: ['swap-history', cluster, address, currency],
    enabled: active,
    initialPageParam: start(7),
    staleTime: 60000,
    gcTime: 0,
    queryFn: ({ pageParam }) => load(api, cluster, address, currency, pageParam),
    retry: false,
    getNextPageParam: (page, _, __, params) => {
      const next = older(page)
      if (!next || params.some((p) => p.from === next.from && p.to === next.to && p.cursor === next.cursor)) return
      return next
    },
  })
  const pages = history.data?.pages ?? []
  const last = pages.at(-1)
  const grouped = groupFills(pages.flatMap((p) => p.items))
  const price = (s: string | null) => (hidden ? '••••' : s == null ? 'Value unavailable' : money(Number(s), currency, locale))
  const matches = (f: Fill) =>
    [
      f.signature,
      f.kind,
      f.pool,
      f.dex,
      f.input.mint,
      f.output.mint,
      f.input.symbol,
      f.output.symbol,
      f.input.amount,
      f.output.amount,
    ].some((v) => v?.toLowerCase().includes(term.toLowerCase()))
  const groups = grouped
    .filter((fills) => !term || fills.some(matches))
    .map((fills) => {
      const first = fills[0]!
      const gift = first.kind === 'gift'
      const symbol = first.kind === 'buy' || gift ? first.output : first.input
      const multi = fills.length > 1
      const same = fills.every((f) => f.input.mint === first.input.mint && f.output.mint === first.output.mint)
      const available = fills.every((f) => f.observed.value != null)
      const value = available && same ? String(fills.reduce((total, f) => total + Number(f.observed.value), 0)) : null
      const title = gift ? 'Received ' + first.output.symbol : same ? first.input.symbol + ' → ' + first.output.symbol : 'Routed swap'
      const lines = fills.map((f) => ({
        id: f.id,
        name:
          (gift ? '' : (hidden ? '' : f.input.amount + ' ') + f.input.symbol + ' → ') +
          (hidden ? '' : f.output.amount + ' ') +
          f.output.symbol,
        mints: (gift ? '' : shortAddress(f.input.mint) + ' → ') + shortAddress(f.output.mint),
        price: f.dex + ' · ' + price(f.observed.value),
        source: f.observed.source + (f.observed.priceAt ? ' · ' + dateTime(f.observed.priceAt, locale) : ''),
      }))
      return {
        id: gift ? first.id : first.signature,
        gift,
        /** One swap's two sides, written as the same tokens are in Holdings. */
        paid: hidden ? '••••' : tokenAmount(first.input.amount, locale, { min: 0 }),
        got: hidden ? '••••' : tokenAmount(first.output.amount, locale, { min: 0 }),
        into: first.output.symbol,
        symbol: symbol.symbol,
        image: symbol.image,
        title,
        time: dateTime(first.at, locale),
        amount: !same ? 'See fills' : price(value),
        lines,
        evidence: first.fee ? 'Finalized on ' + CLUSTERS[cluster].label : 'Finality unavailable',
        note:
          (gift ? 'Starter stocks' : multi ? fills.length + ' pool fills' : first.dex) +
          (value && !gift ? ' · estimated at trade time' : ''),
        fee: !first.fee
          ? 'Fee unavailable'
          : !first.feePayer
            ? 'Paid by Kanjo'
            : hidden
              ? 'Fee hidden'
              : first.fee + ' SOL · ' + shortAddress(first.feePayer),
        url: CLUSTERS[cluster].explorerTx(first.signature),
      }
    })
  const week = grouped.filter((items) => items[0]!.kind !== 'gift' && Date.parse(items[0]!.at) >= Date.now() - 7 * day * 1000)
  const buys = week.filter((f) => f.every((t) => t.kind === 'buy')).length,
    sells = week.filter((f) => f.every((t) => t.kind === 'sell')).length
  const mixed = week.length - buys - sells
  const partial = pages.some((p) => p.partial || p.stale)
  const more = !!last?.next && last.from >= (pages[0]?.from ?? 0)
  const summary =
    pages.length && !hidden && week.length
      ? (partial || more ? 'At least ' : '') + buys + ' buys · ' + sells + ' sales' + (mixed ? ' · ' + mixed + ' mixed routes' : '')
      : ''
  const pnl = useQuery({
    queryKey: ['pnl', 'mainnet', address],
    enabled: mainnet && active && !!summary,
    queryFn: () => parseResponse(api.v1.wallets[':owner'].pnl.$get({ param: { owner: address } })),
    staleTime: 300000,
    retry: false,
  })
  const total = pnl.data?.value
  const realized =
    total && !hidden && total.realizedUsd != null && total.counted
      ? 'Realized P&L · ' +
        money(total.realizedUsd, 'USD', locale) +
        ' USD · all time' +
        (!total.complete || total.unmatched || total.neverBought ? ' · partial coverage' : '')
      : ''
  return {
    history,
    groups,
    summary,
    realized,
    partial,
    at: pages[0]?.fetchedAt,
    selected,
    select,
    from: last ? dateTime(last.from * 1000, locale) : '',
    isMore: !!last?.next,
  }
}
