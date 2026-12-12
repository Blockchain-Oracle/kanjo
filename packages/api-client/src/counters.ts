import { billKey, requestMinor, lockedFiat, statusText, type ClusterId, type FiatCurrency, PublicIdSchema } from '@kanjo/domain'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useRef, useState, useEffect } from 'react'
import type { ApiClient } from './index'
import { sayProblem } from './problems'

export const SALES_FILTERS = ['all', 'waiting', 'handover', 'done'] as const
export const saleFilterNames = { all: 'All', waiting: 'Waiting', handover: 'To hand over', done: 'Handed over' } as const
type Filter = (typeof SALES_FILTERS)[number]
type Scope = { address: string; cluster: ClusterId }
export type PendingShopAction = { get: () => string | null; set: (value: string | null) => void }
type Mode = 'list' | 'create' | 'detail' | 'ring' | 'sales'
export function useCounter(api: ApiClient, id: string) {
  return useQuery({
    queryKey: ['counter', id],
    enabled: !!id,
    retry: false,
    refetchInterval: 12000,
    refetchOnMount: 'always',
    queryFn: async () => {
      if (!PublicIdSchema.safeParse(id).success) throw new Error('Invalid counter link')
      const c = await parseResponse(api.v1.counters[':id'].$get({ param: { id } }))
      if (c.id !== id) throw new Error('Counter mismatch')
      return c
    },
  })
}
export function counterPrice(c: { fixedMinor: string | null; currency: FiatCurrency }, locale: string) {
  return c.fixedMinor ? lockedFiat(c.fixedMinor, c.currency, locale) : 'Customer enters the amount'
}
function useWrite(store: PendingShopAction) {
  const waiting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function submit(input: object, action: (headers: { 'Idempotency-Key': string }) => Promise<void>) {
    if (waiting.current) return
    waiting.current = true
    setBusy(true)
    setMessage('')
    try {
      const hash = JSON.stringify(input)
      let previous
      try {
        previous = JSON.parse(store.get() ?? 'null') as { key: string; hash: string } | null
      } catch {
        previous = null
      }
      const key = previous?.hash === hash && PublicIdSchema.safeParse(previous.key).success ? previous.key : billKey()
      const entry = JSON.stringify({ key, hash })
      store.set(entry)
      await action({ 'Idempotency-Key': key })
      if (store.get() === entry) store.set(null)
    } catch (e) {
      setMessage(sayProblem(e, 'Couldn’t confirm the change. Check your connection and try again.'))
    } finally {
      waiting.current = false
      setBusy(false)
    }
  }
  return { busy, message, setMessage, submit }
}
export function useCheckout(api: ApiClient, id: string, cluster: ClusterId, store: PendingShopAction, open: (id: string) => void) {
  const counter = useCounter(api, id)
  const state = useWrite(store)
  const [input, setInput] = useState('')
  const data = counter.data
  const value = data?.fixedMinor ?? String(requestMinor(input))
  const disabled =
    !data ||
    counter.isPaused ||
    counter.isError ||
    data.paused ||
    cluster !== data.cluster ||
    value === '0' ||
    state.busy ||
    !!data.orders.length
  async function create() {
    if (disabled) return
    const json = { cluster, fiatMinor: value }
    await state.submit({ id, ...json }, async (headers) => {
      const bill = await parseResponse(api.v1.counters[':id'].checkout.$post({ param: { id }, json }, { headers }))
      if (
        bill.cluster !== cluster ||
        bill.kind !== 'charge' ||
        bill.fiatMinor !== value ||
        bill.fiatCurrency !== data.currency ||
        bill.recipient !== data.recipient
      )
        throw new Error('Charge changed')
      open(bill.id)
    })
    void counter.refetch()
  }
  return { counter, data, input, setInput, value, disabled, create, ...state }
}

export function useShop(api: ApiClient, scope: Scope, defaultCurrency: FiatCurrency, store: PendingShopAction, open: (id: string) => void) {
  const client = useQueryClient()
  const [mode, setMode] = useState<Mode>('list')
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState(defaultCurrency)
  const [fixed, setFixed] = useState(true)
  const [order, setOrder] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [confirm, setConfirm] = useState('')
  const state = useWrite(store)
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 220)
    return () => clearTimeout(t)
  }, [search])
  const list = useQuery({
    queryKey: ['counter-list', scope],
    queryFn: () => parseResponse(api.v1.counters.$get({ query: scope })),
    refetchInterval: 15000,
    retry: false,
  })
  const current = list.data?.counters.find((c) => c.id === id)
  const sales = useInfiniteQuery({
    queryKey: ['charges', scope, id, filter, query],
    enabled: mode === 'sales' || mode === 'detail' || mode === 'list',
    initialPageParam: null as string | null,
    refetchInterval: 8000,
    retry: false,
    queryFn: ({ pageParam }: { pageParam: string | null }) =>
      parseResponse(
        api.v1.charges.$get({
          query: { ...scope, filter, q: query || undefined, counter: id || undefined, cursor: pageParam || undefined },
        }),
      ),
    getNextPageParam: (p) => p.next,
  })
  const entries = sales.data?.pages.flatMap((p) => p.items) ?? []
  const disabled = state.busy || list.isError || list.isPaused
  function show(next: Mode, selected = id) {
    if (state.busy) return
    setId(next === 'list' || next === 'create' ? '' : selected)
    setConfirm('')
    state.setMessage('')
    setMode(next)
    setQuery('')
    setSearch('')
    setFilter('all')
    if (next === 'create') {
      setName('')
      setPrice('')
      setCurrency(defaultCurrency)
      setFixed(true)
    }
    if (next === 'ring') {
      setOrder('')
      setPrice('')
    }
  }
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['counter-list', scope] }),
      client.invalidateQueries({ queryKey: ['charges', scope] }),
      client.invalidateQueries({ queryKey: ['counter', id] }),
    ])
  }
  const minor = requestMinor(price)
  const canCreate = !disabled && !!name.trim() && (!fixed || minor > 0n)
  async function create() {
    if (!canCreate) return
    const json = { ...scope, name: name.trim(), fixedMinor: fixed ? String(minor) : null, fiatCurrency: currency }
    await state.submit(json, async (headers) => {
      const result = await parseResponse(api.v1.counters.$post({ json }, { headers }))
      await refresh()
      show('detail', result.id)
    })
  }
  const canRing = !disabled && !!current && !current.paused && !!order.trim() && minor > 0n
  async function ring() {
    if (!canRing) return
    const json = { ...scope, order: order.trim(), fiatMinor: String(minor) }
    await state.submit({ id, ...json }, async (headers) => {
      const r = await parseResponse(api.v1.counters[':id'].ring.$post({ param: { id }, json }, { headers }))
      void refresh()
      show('detail')
      open(r.id)
    })
  }
  async function pause() {
    if (disabled || !current) return
    const json = { ...scope, paused: !current.paused }
    await state.submit({ id, ...json }, async () => {
      await parseResponse(api.v1.counters[':id'].pause.$post({ param: { id }, json }))
      await refresh()
    })
  }
  async function handover(row: (typeof entries)[number]) {
    if (disabled || sales.isPaused || row.needsReview || row.status !== 'paid' || row.handedAt || !row.receiptId || sales.isError) return
    if (confirm !== row.id) {
      setConfirm(row.id)
      return
    }
    const json = { ...scope, receipt: row.receiptId }
    await state.submit(json, async () => {
      await parseResponse(api.v1.charges[':id'].handover.$post({ param: { id: row.id }, json }))
      setConfirm('')
      await refresh()
    })
  }
  const visible = entries.map((r) => ({
    ...r,
    title: r.order || (r.number ? 'No. ' + r.number : r.label || 'One-off charge'),
    description: r.counterName ? (r.order ? 'No. ' + r.number + ' · ' : '') + r.counterName : 'One-off charge',
    statusLabel: r.needsReview
      ? 'Check transfers'
      : r.handedAt
        ? 'Handed over'
        : r.status === 'paid'
          ? 'Paid · To hand over'
          : (statusText[r.status] ?? 'Checking'),
    handover: !!r.receiptId && r.status === 'paid' && !r.handedAt && !r.needsReview,
  }))
  const error =
    state.message ||
    (list.isPaused || sales.isPaused ? 'You’re offline. Reconnect to confirm payments.' : '') ||
    (list.isError || sales.isError ? sayProblem(list.error ?? sales.error, 'Couldn’t refresh the shop. Try again.') : '')
  const back = mode === 'ring' || (mode === 'sales' && id) ? 'detail' : 'list'
  return {
    mode,
    show,
    back: () => show(back),
    name,
    setName,
    price,
    setPrice,
    currency,
    setCurrency,
    fixed,
    setFixed,
    order,
    setOrder,
    filter,
    setFilter,
    search,
    setSearch,
    confirm,
    setConfirm,
    create,
    pause,
    ring,
    handover,
    canCreate,
    canRing,
    busy: state.busy,
    error,
    refresh: async () => {
      state.setMessage('')
      await refresh()
    },
    list,
    current,
    visible,
    sales,
  }
}

export const shopTitles = { list: 'Counters', detail: 'Counter', ring: 'New order', create: 'New counter', sales: 'Charges' }
export function counterCard(c: NonNullable<ReturnType<typeof useShop>['current']>, locale: string) {
  return {
    instruction: c.paused
      ? 'Payments paused'
      : c.fixedMinor
        ? 'Scan to pay ' + counterPrice(c, locale)
        : 'Scan, then enter the amount in ' + c.currency,
    destination: 'USDC · ' + (c.cluster === 'mainnet' ? 'Mainnet' : 'Devnet') + ' · ' + c.recipient,
  }
}
export function saleTime(iso: string, locale: string) {
  return new Date(iso).toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}
