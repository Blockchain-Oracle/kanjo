import { exportTrades, useSwapHistory } from './swap-history'
import { type FiatCurrency, COINGECKO_CREDIT_URL, money } from '@kanjo/domain'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useState, useEffect } from 'react'
import { timeOnly, formatUnits, shortAddress, statusText, usdcAmount, type ClusterId, CLUSTERS } from '@kanjo/domain'
import type { ApiClient } from './index'

export const ACTIVITY_FILTERS = ['All', 'Requests', 'Received', 'Sent', 'Pending', 'Shop', 'Swaps'] as const
export const EXPORT_RANGES = ['7 days', '30 days', 'All time'] as const
type Filter = (typeof ACTIVITY_FILTERS)[number]
type Page = { cursor: string; before: string }
type Scope = { address: string; cluster: ClusterId; currency: FiatCurrency }
const page = (
  api: ApiClient,
  scope: Scope,
  filter: Exclude<Filter, 'Swaps'> | 'Settled',
  q: string,
  position: Page | null,
  after?: string,
) =>
  parseResponse(
    api.v1.activity.$get({ query: { ...scope, filter, ...(q ? { q } : {}), ...(position ?? {}), ...(after ? { after } : {}) } }),
  )
type Entry = Awaited<ReturnType<typeof page>>['items'][number]
function describe(item: Entry, locale: string, hidden: boolean, currency: FiatCurrency) {
  const { receipt, incoming } = item
  const paid = !!receipt
  const charge = item.kind === 'charge'
  const name =
    item.kind === 'send'
      ? paid
        ? incoming
          ? 'Transfer received'
          : 'Sent USDC'
        : item.status === 'open'
          ? 'Review send'
          : item.status === 'cancelled'
            ? 'Transfer cancelled'
            : item.status === 'expired'
              ? 'Review expired'
              : statusText[item.status]
      : item.needsReview
        ? paid
          ? 'Extra payment'
          : item.status === 'underpaid'
            ? 'Partial payment'
            : 'Transfer to review'
        : paid
          ? incoming
            ? charge
              ? 'Sale received'
              : 'Payment received'
            : charge
              ? 'Purchase'
              : 'Payment sent'
          : item.status === 'open'
            ? charge
              ? 'Charge open'
              : 'Request open'
            : item.status === 'expired'
              ? charge
                ? 'Charge expired'
                : 'Request expired'
              : item.status === 'cancelled'
                ? charge
                  ? 'Charge cancelled'
                  : 'Request cancelled'
                : statusText[item.status]
  const other = receipt ? (incoming ? receipt.payer : receipt.recipient) : null
  const detail =
    item.label ||
    (other
      ? (incoming ? 'From ' : 'To ') + shortAddress(other)
      : item.kind === 'send'
        ? 'To ' + item.recipient
        : charge
          ? 'Shop charge'
          : 'Payment request')
  const paidSol = !incoming && receipt?.paidSol
  const input = incoming ? null : receipt?.jupiter
  const amount = input
    ? (hidden ? '•••• ' : '−' + input.shown + ' ') + input.symbol
    : paidSol
      ? hidden
        ? '•••• SOL'
        : '−' + formatUnits(BigInt(paidSol), 9) + ' SOL'
      : hidden
        ? '•••• USDC'
        : (paid ? (incoming ? '+' : '−') : '') + usdcAmount(item.reviewBase ?? receipt?.creditedBase ?? item.usdcBase)
  const date = new Date(item.at)
  const day = item.needsReview
    ? 'Needs a look'
    : ['open', 'paying', 'checking'].includes(item.status)
      ? 'Waiting'
      : date.toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' })
  return {
    id: item.id,
    symbol: input?.symbol ?? (paidSol ? 'SOL' : 'USDC'),
    image: input ? input.image : undefined,
    name,
    detail,
    day,
    amount,
    positive: incoming && paid,
    time: timeOnly(date, locale),
    value:
      !paid || hidden || !item.observed
        ? ''
        : item.observed.value
          ? '≈ ' + money(Number(item.observed.value), currency, locale) + ' at settlement'
          : 'Historical price unavailable',
  }
}
export function useActivity(api: ApiClient, scope: Scope, locale: string, hidden: boolean) {
  const [picked, setFilter] = useState<Filter>('All')
  const main = scope.cluster === 'mainnet'
  const filter = !main && picked === 'Swaps' ? 'All' : picked
  const filters = ACTIVITY_FILTERS.filter((k) => main || k !== 'Swaps')
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 250)
    return () => clearTimeout(timer)
  }, [input])
  const swaps = useSwapHistory(
    api,
    main && (filter === 'All' || filter === 'Swaps') ? scope.address : '',
    scope.currency,
    locale,
    hidden,
    q,
  )
  const feed = useInfiniteQuery({
    enabled: filter !== 'Swaps',
    gcTime: 0,
    queryKey: ['activity', scope.cluster, scope.address, scope.currency, filter, q],
    initialPageParam: null as Page | null,
    queryFn: ({ pageParam }) => page(api, scope, filter === 'Swaps' ? 'All' : filter, q, pageParam),
    getNextPageParam: (p) => p.next,
    refetchInterval: 15000,
    retry: false,
  })
  const week = useQuery({
    queryKey: ['activity-week', scope.cluster, scope.address],
    queryFn: () => parseResponse(api.v1.activity.week.$get({ query: scope })),
    refetchInterval: 30000,
    retry: false,
  })
  const groups = new Map<string, ReturnType<typeof describe>[]>()
  const seen = new Set<string>()
  for (const p of feed.data?.pages ?? [])
    for (const item of p.items) {
      if (seen.has(item.id)) continue
      seen.add(item.id)
      const row = describe(item, locale, hidden, scope.currency)
      const items = groups.get(row.day) ?? []
      items.push(row)
      groups.set(row.day, items)
    }
  const summary =
    filter === 'All' &&
    !q &&
    !week.isError &&
    week.data &&
    (week.data.assets?.length || week.data.sent !== '0' || week.data.received !== '0' || (!!week.data.sentSol && week.data.sentSol !== '0'))
      ? {
          assets: hidden ? [] : (week.data.assets ?? []).map((a) => ['Paid with ' + a.symbol + ' · ' + shortAddress(a.mint), a.amount]),
          sentSol: hidden || !week.data.sentSol || week.data.sentSol === '0' ? null : formatUnits(BigInt(week.data.sentSol), 9) + ' SOL',
          sent: hidden ? '••••' : usdcAmount(week.data.sent),
          received: hidden ? '••••' : usdcAmount(week.data.received),
        }
      : null
  const empty = q || filter !== 'All' ? 'No matching activity' : 'No activity yet'
  return {
    swaps,
    filters,
    groups: [...groups].sort(([a], [b]) => (a === 'Waiting' ? -1 : b === 'Waiting' ? 1 : 0)),
    empty,
    summary,
    filter,
    setFilter,
    input,
    setInput,
    feed,
  }
}

export async function paymentCsv(api: ApiClient, scope: Scope, range: (typeof EXPORT_RANGES)[number]) {
  const after = range === 'All time' ? undefined : new Date(Date.now() - (range === '7 days' ? 7 : 30) * 86400000).toISOString()
  const rows = [
    [
      'Transaction UTC',
      'Network',
      'Type',
      'Direction',
      'USDC',
      'Counterparty',
      'Requested amount',
      'Currency',
      'Fee SOL',
      'Fee payer',
      'Signature',
      'Request',
      'Receipt',
      'Swapped SOL',
      'Account setup SOL',
      'Swap provider',
      'Input mint',
      'Input symbol',
      'Input amount',
      'USDC change',
      'Output mint',
      'Output symbol',
      'Output amount',
      'USD value at trade or settlement',
      'Display currency',
      'Estimated value',
      'Price observation UTC',
      'Value source',
      'Source link',
      'Finality source',
      'Pool',
      'Fill ID',
    ],
  ]
  let position: Page | null = null
  const seen = new Set<string>()
  const charged = new Set<string>()
  do {
    const result = await page(api, scope, 'Settled', '', position, after)
    for (const item of result.items) {
      const r = item.receipt
      if (!r || !item.receiptId || seen.has(item.receiptId) || r.cluster !== scope.cluster) continue
      seen.add(item.receiptId)
      charged.add(r.signature)
      rows.push([
        r.blockTime ?? r.finalizedAt,
        CLUSTERS[r.cluster].label,
        r.kind,
        item.incoming ? 'Received' : 'Sent',
        formatUnits(BigInt(r.creditedBase), 6),
        item.incoming ? r.payer : r.recipient,
        formatUnits(BigInt(r.fiatMinor), 2),
        r.fiatCurrency,
        formatUnits(BigInt(r.feeLamports), 9),
        r.feePayer,
        r.parts?.map((p) => p.signature).join(' ') ?? r.signature,
        item.id,
        item.receiptId,
        r.paidSol ? formatUnits(BigInt(r.paidSol), 9) : '',
        r.rentLamports ? formatUnits(BigInt(r.rentLamports), 9) : '',
        r.jupiter ? 'Jupiter' : r.paidSol ? 'Raydium' : '',
        r.jupiter?.mint ?? (r.paidSol ? 'So11111111111111111111111111111111111111112' : ''),
        r.jupiter?.symbol ?? (r.paidSol ? 'SOL' : ''),
        r.jupiter?.shown ?? (r.paidSol ? formatUnits(BigInt(r.paidSol), 9) : ''),
        r.jupiter ? formatUnits(BigInt(r.jupiter.change), 6) : '',
        CLUSTERS[r.cluster].usdcMint,
        'USDC',
        formatUnits(BigInt(r.creditedBase), 6),
        item.observed?.usd ?? '',
        scope.currency,
        item.observed?.value ?? '',
        item.observed?.priceAt ?? '',
        item.observed?.source ?? 'Devnet test funds',
        item.observed ? COINGECKO_CREDIT_URL : '',
        'Solana RPC',
        '',
        '',
      ])
    }
    position = result.next
  } while (position)
  if (scope.cluster === 'mainnet') {
    for await (const items of exportTrades(api, scope.address, scope.currency, range === 'All time' ? null : range === '7 days' ? 7 : 30)) {
      for (const fill of items) {
        if (seen.has('fill-' + fill.id)) continue
        seen.add('fill-' + fill.id)
        const fee = charged.has(fill.signature) ? '' : (fill.fee ?? '')
        if (fee) charged.add(fill.signature)
        rows.push([
          fill.chainAt ?? fill.at,
          'Mainnet',
          'Swap fill',
          fill.kind,
          '',
          fill.pool,
          '',
          '',
          fee,
          fill.feePayer ?? '',
          fill.signature,
          '',
          '',
          '',
          '',
          fill.dex,
          fill.input.mint,
          fill.input.symbol,
          fill.input.amount,
          '',
          fill.output.mint,
          fill.output.symbol,
          fill.output.amount,
          fill.observed.usd ?? '',
          scope.currency,
          fill.observed.value ?? '',
          fill.observed.priceAt ?? '',
          fill.observed.source,
          COINGECKO_CREDIT_URL,
          fill.fee ? 'Solana RPC' : 'Unverified',
          fill.pool,
          fill.id,
        ])
      }
    }
  }
  if (!seen.size) return null
  const header = rows.shift()!
  rows.sort((a, b) => Date.parse(b[0]!) - Date.parse(a[0]!))
  rows.unshift(header)
  const cell = (v: string) => '"' + (/^[=+@\-\t\r]/.test(v) ? "'" : '') + v.replace(/"/g, '""') + '"'
  return {
    name: 'Kanjo-' + scope.cluster + '-' + scope.address.slice(0, 5) + '-' + new Date().toISOString().slice(0, 10) + '.csv',
    text: rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n',
  }
}
