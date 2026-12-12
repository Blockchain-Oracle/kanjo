import {
  billKey,
  cashSteps,
  formatUnits,
  lockedFiat,
  parseCash,
  saleUnits,
  shortAddress,
  type CashDraft,
  type ClusterId,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useState, useEffect, useRef } from 'react'
import { sayProblem } from './problems'
import type { ApiClient } from './index'
interface Memory {
  use: () => CashDraft
  get: () => CashDraft
  set: (v: CashDraft) => void
}
interface Setup {
  cluster: ClusterId
  wallet?: string
  api: ApiClient
  returned?: string
  store: Memory
  setup: () => void
  review: (id: string) => void
  open: (url: string) => Promise<void>
}
const terminal = ['completed', 'failed', 'unpaid']
export function useCashOut({ cluster, wallet, api, returned, store, setup, review, open }: Setup) {
  const d = store.use(),
    { country, amount, method, currency, order, key } = d
  const test = cluster === 'devnet',
    provider = test ? 'MoonPay' : 'Coinbase',
    asset = test ? 'SOL' : 'USDC'
  const base = saleUnits(amount, test)
  const [checked, setChecked] = useState('')
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState('')
  const [picker, setPicker] = useState<'country' | 'currency' | 'method' | null>(null)
  const [filter, setFilter] = useState('')
  const lock = useRef(false),
    current = useRef({ wallet, cluster, key }),
    seen = useRef('')
  current.current = { wallet, cluster, key }
  const client = useQueryClient()
  const queryApi = api.v1['cash-out']
  const scope = { cluster, wallet: wallet ?? '' }
  const active = () =>
    current.current.wallet === wallet && current.current.cluster === cluster && current.current.key === key && store.get().key === key
  const topic = ['cash-out-orders', cluster, wallet]
  useEffect(() => {
    const t = setTimeout(() => setChecked(amount), 400)
    return () => clearTimeout(t)
  }, [amount])
  useEffect(() => {
    setMessage('')
    setFilter('')
    setPicker(null)
  }, [wallet, cluster])
  useEffect(() => {
    if (wallet && returned && /^kanjo-[0-9a-f-]{36}$/.test(returned) && returned !== seen.current) {
      seen.current = returned
      store.set({ ...store.get(), order: returned })
    }
  }, [wallet, returned, store])
  const input = amount === checked && base ? base : undefined
  const terms = useQuery({
    queryKey: ['cash-out', cluster, country, currency, method, input],
    queryFn: () => parseResponse(queryApi.options.$get({ query: { cluster, country, currency, method, amount: input } })),
    enabled: !order,
    staleTime: 15000,
    retry: false,
    refetchInterval: input ? 60000 : false,
    placeholderData: (last) =>
      last?.cluster === cluster && last.currency === currency && (!country || last.country === country)
        ? { ...last, problem: null, quote: null }
        : undefined,
  })
  const history = useQuery({
    queryKey: [...topic, order],
    enabled: !!wallet,
    queryFn: () => parseResponse(queryApi.orders.$get({ query: { ...scope, id: order ?? undefined } })),
    refetchInterval: (q) => (order && !terminal.includes(q.state.data?.items[0]?.status ?? '') ? 8000 : false),
    retry: false,
  })
  const row = order ? history.data?.items.find((i) => i.id === order && i.wallet === wallet && i.cluster === cluster) : null
  const data = terms.data,
    q = input && !terms.isError ? data?.quote : null
  const disabled = busy || !!picker || !!order || !q || !data?.country || terms.isPaused || !input
  const choice = data?.methods.find((m) => m.id === method) ?? data?.methods[0]
  function edit(fields: Partial<CashDraft>) {
    if (lock.current) return
    const draft = parseCash({ ...d, ...fields, key: billKey() })
    if (!draft) return
    store.set(draft)
    setMessage('')
    setPicker(null)
    setFilter('')
  }
  async function start() {
    if (disabled || !data?.country || !q || !input || lock.current) return
    if (!wallet) {
      setup()
      return
    }
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await parseResponse(
        queryApi.orders.$post(
          { json: { ...scope, currency, amount: input, method: q.method, total: q.minor, country: data.country } },
          { headers: { 'Idempotency-Key': key } },
        ),
      )
      if (!active()) return
      const own = result.order
      if (own.wallet !== wallet || own.cluster !== cluster || own.total !== q.minor || own.currency !== currency || own.amount !== input)
        throw new Error('Order changed')
      store.set({ ...d, order: own.id })
      if (result.url) {
        if (!(test ? /^https:\/\/sell-sandbox\.moonpay\.com\// : /^https:\/\/pay\.coinbase\.com\//).test(result.url))
          throw new Error('Provider mismatch')
        await open(result.url)
      }
    } catch (e) {
      setMessage(sayProblem(e, 'Couldn’t open this cash-out. Check the order and refresh the quote.'))
    } finally {
      setBusy(false)
      lock.current = false
      void client.invalidateQueries({ queryKey: topic })
    }
  }
  async function check(deposit: boolean) {
    if (!wallet || !order || lock.current) return
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await parseResponse(queryApi.check.$post({ json: { ...scope, id: order, review: deposit } }))
      if (!active()) return
      if (result.order.wallet !== wallet || result.order.cluster !== cluster || result.order.id !== order) throw new Error('Order changed')
      if (result.review && result.order.destination === row?.destination && result.order.amount === row.amount) review(result.review)
    } catch (e) {
      setMessage(sayProblem(e, 'Couldn’t check this order. Hold off on another transfer.'))
    } finally {
      void history.refetch()
      setBusy(false)
      lock.current = false
    }
  }
  const assetAmount = (base: string) => formatUnits(BigInt(base), test ? 9 : 6) + ' ' + asset
  const status = row ? cashSteps[row.status] : null
  const problem =
    message ||
    (order
      ? history.isError
        ? 'No matching cash-out for this wallet and network. Check your original wallet.'
        : ''
      : terms.isPaused || terms.isError
        ? 'Couldn’t check payout options. Try again or use Send.'
        : amount && !base
          ? 'Use a positive amount with up to ' + (test ? 9 : 6) + ' decimals.'
          : (data?.problem ?? ''))
  return {
    d,
    edit,
    start,
    check,
    asset,
    provider,
    disabled,
    busy,
    picker,
    setPicker,
    filter,
    setFilter,
    choice,
    terms,
    problem,
    row,
    status,
    destination: row?.destination,
    canCheck: row && !terminal.includes(row.status),
    canSend: row?.status === 'deposit' && !!row.destination && !test,
    assetAmount,
    quote: q,
    summary: row ? lockedFiat(row.total, row.currency ?? '', 'en-US') : null,
    countries: (data?.countries ?? []).filter((c) => (c.name + ' ' + c.code).toLowerCase().includes(filter.trim().toLowerCase())),
    records: (history.data?.items ?? []).map((i) => ({
      ...i,
      label: cashSteps[i.status]?.[0] ?? 'Checking',
      title: assetAmount(i.amount),
    })),
    action: !wallet ? 'Choose a wallet' : 'Continue to ' + provider,
    account: wallet ? shortAddress(wallet) : 'Select a wallet',
    warning: test
      ? 'Devnet SOL has no cash value. MoonPay test sales never pay real money.'
      : 'Cash out USDC from Mainnet. Review the provider’s final terms, then approve the deposit separately.',
    reset: () => edit({ order: null, amount: '' }),
  }
}
