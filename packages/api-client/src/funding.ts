import {
  amountEntry,
  billKey,
  cardMethods,
  cardStatus,
  formatUnits,
  quotedFiat,
  requestMinor,
  shortAddress,
  lockedFiat,
  PublicIdSchema,
  type CardDraft,
  type ClusterId,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { parseResponse } from 'hono/client'
import { sayProblem } from './problems'
import type { ApiClient } from './index'
interface Memory {
  use: () => CardDraft
  set: (draft: CardDraft) => void
  get: () => CardDraft
}
type Context = {
  api: ApiClient
  cluster: ClusterId
  wallet?: string
  request?: string
  returned?: string
  store: Memory
  platform: 'android' | 'ios' | 'web'
  theme: 'light' | 'dark'
  setup: () => void
  open: (url: string) => Promise<void>
}
const terminal = ['arrived', 'failed', 'unpaid']
export function useFunding({ api, cluster, wallet, store, request, returned, platform, theme, setup, open }: Context) {
  const draft = store.use()
  const { currency, country, method, amount, order, key } = draft
  const requestId = PublicIdSchema.safeParse(request).data
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState('')
  const returnedOnce = useRef<string | undefined>(undefined)
  const working = useRef(false)
  const current = useRef({ wallet, cluster, key })
  current.current = { wallet, cluster, key }
  const client = useQueryClient()
  const [picker, setPicker] = useState<'country' | 'method' | 'currency' | null>(null)
  const [search, setSearch] = useState('')
  const test = cluster === 'devnet'
  const asset = test ? 'SOL' : 'USDC'
  const provider = test ? 'MoonPay' : 'Coinbase'
  const minor = requestMinor(amount)
  const ready = !!minor && amount === checked
  const scope = { cluster, wallet: wallet ?? '' }
  const owner = ['top-ups', cluster, wallet]
  useEffect(() => {
    const timer = setTimeout(() => setChecked(amount), 400)
    return () => clearTimeout(timer)
  }, [amount])
  useEffect(() => {
    if (!wallet || !returned || !/^kanjo-[0-9a-f-]{36}$/.test(returned) || returnedOnce.current === returned) return
    returnedOnce.current = returned
    store.set({ ...store.get(), order: returned })
  }, [returned, wallet, store])
  useEffect(() => {
    setMessage('')
    setPicker(null)
    setSearch('')
  }, [wallet, cluster])
  const terms = useQuery({
    queryKey: ['card-terms', cluster, country, currency, method, ready ? String(minor) : null],
    queryFn: () =>
      parseResponse(
        api.v1.funding.terms.$get({ query: { cluster, country, currency, method, ...(ready ? { minor: String(minor) } : {}) } }),
      ),
    placeholderData: (prev) =>
      prev?.cluster === cluster && prev.currency === currency && (!country || prev.country === country)
        ? { ...prev, quote: null, problem: null, canCheck: false }
        : undefined,
    retry: false,
    staleTime: 15000,
    refetchInterval: ready ? 60000 : false,
    enabled: !order,
  })
  const history = useQuery({
    queryKey: [...owner, order],
    queryFn: () => parseResponse(api.v1.funding.orders.$get({ query: { ...scope, id: order ?? undefined } })),
    retry: false,
    enabled: !!wallet,
    refetchOnMount: 'always',
    refetchInterval: (q) => (order && !terminal.includes(q.state.data?.items[0]?.status ?? '') ? 6000 : false),
  })
  const row = order ? history.data?.items.find((o) => o.id === order && o.wallet === wallet && o.cluster === cluster) : null
  const data = terms.data
  const quote = ready && !terms.isError ? data?.quote : null
  const checkOnly = ready && !!data?.canCheck
  const options = (data?.choices ?? []).filter(
    (m) => platform === 'web' || m === 'card' || (platform === 'ios' && m === 'apple') || (platform === 'android' && m === 'google'),
  )
  const warning = test
    ? 'MoonPay test mode. Use a test card. You get 1/100 of the quoted SOL on Devnet.'
    : 'Coinbase uses real money and requires a Coinbase account. The current trial limit is 5 USD.'
  const success = row?.status === 'arrived' && !!row.signature && !!row.delivery
  useEffect(() => {
    if (success)
      void client.invalidateQueries({ predicate: (q) => ['holdings', 'portfolio', 'balance', 'wallet'].includes(String(q.queryKey[0])) })
  }, [client, success])
  function edit(patch: Partial<CardDraft>) {
    if (working.current || (patch.amount !== undefined && !amountEntry.test(patch.amount))) return
    store.set({ ...draft, ...patch, key: billKey(), order: null })
    setPicker(null)
    setSearch('')
    setMessage('')
  }
  function select(id: string | null) {
    if (working.current) return
    store.set({ ...draft, key: billKey(), order: id, amount: id ? draft.amount : '' })
    setMessage('')
    setPicker(null)
  }
  const unavailable = (!wallet && !!order) || (!!order && !row) || terms.isPaused || terms.isError
  const disabled = busy || !!picker || !!order || !ready || unavailable || (!checkOnly && !quote) || !data?.country
  const action = !wallet ? 'Choose receiving wallet' : checkOnly ? 'Check with Coinbase' : 'Continue to ' + provider
  async function launch() {
    if (disabled || working.current || !data?.country) return
    if (!wallet) {
      setup()
      return
    }
    working.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await parseResponse(
        api.v1.funding.orders.$post(
          { json: { ...scope, method, currency, country: data.country, minor: String(minor), theme, checkOnly, requestId } },
          { headers: { 'Idempotency-Key': key } },
        ),
      )
      if (
        result.order.wallet !== wallet ||
        result.order.cluster !== cluster ||
        result.order.minor !== String(minor) ||
        result.order.currency !== currency ||
        result.order.requestId !== (requestId ?? null)
      )
        throw new Error('Order changed')
      if (
        store.get().key !== key ||
        current.current.key !== key ||
        current.current.cluster !== cluster ||
        current.current.wallet !== wallet
      )
        return
      store.set({ ...draft, order: result.order.id })
      if (result.url) {
        if (!(test ? /^https:\/\/buy-sandbox\.moonpay\.com[/?]/ : /^https:\/\/(pay|buy)\.coinbase\.com[/?]/).test(result.url))
          throw new Error('Invalid provider')
        await open(result.url)
      }
    } catch (error) {
      setMessage(sayProblem(error, 'Couldn’t open checkout. Check your top-ups before trying again.'))
    } finally {
      working.current = false
      setBusy(false)
      void client.invalidateQueries({ queryKey: owner })
    }
  }
  async function refresh() {
    if (!wallet || !order || working.current) return
    working.current = true
    setBusy(true)
    setMessage('')
    try {
      await parseResponse(api.v1.funding.check.$post({ json: { ...scope, id: order } }))
      await history.refetch()
    } catch (error) {
      setMessage(sayProblem(error, 'Couldn’t check your order. Hold off on another purchase until the status is clear.'))
    } finally {
      working.current = false
      setBusy(false)
    }
  }
  const rows = quote
    ? [
        ['Provider fee', quotedFiat(quote.fee) + ' ' + currency],
        ['Network fee', quotedFiat(quote.network) + ' ' + currency],
        ...(Number(quote.extra) ? [['Other fees', quotedFiat(quote.extra) + ' ' + currency]] : []),
        ...(test ? [['Full quote', formatUnits(BigInt(quote.quotedBase), 9) + ' SOL']] : []),
        ['Estimated delivery', formatUnits(BigInt(quote.deliveryBase), test ? 9 : 6) + ' ' + asset],
      ]
    : []
  const states: Record<string, string> = {
    starting: 'Check the status before trying again.',
    waiting: 'If you closed ' + provider + ' without paying, check the status here before trying again.',
    check: 'Follow the instructions in ' + provider + '.',
    sending: 'The provider is processing this purchase.',
    verifying: 'The provider reported a transfer. We’re checking the credit to this wallet.',
    review: 'The delivery details need checking. Keep the order ID and contact the provider before trying again.',
    unpaid: 'No payment was reported within 15 minutes. If you were charged, check again before starting another top-up.',
    failed: 'The provider could not complete this top-up. Check your provider account before trying again.',
    arrived: 'Solana confirmed delivery to this wallet.',
  }
  const label = row ? (cardStatus[row.status] ?? 'Checking delivery') : 'Checking your order…'
  return {
    draft,
    edit,
    action,
    launch,
    disabled,
    busy,
    terms,
    provider,
    asset,
    options,
    warning,
    rows,
    quote,
    checkOnly,
    picker,
    setPicker,
    search,
    setSearch,
    countries: (data?.countries ?? []).filter((c) => (c.name + ' ' + c.code).toLowerCase().includes(search.trim().toLowerCase())),
    methodName: cardMethods[method],
    countryName: data?.countryName ?? country ?? 'Choose country',
    scope: wallet ? shortAddress(wallet) : 'Select a wallet',
    message:
      message ||
      (order
        ? history.isError
          ? 'No order available for this wallet and network. Check the original wallet.'
          : ''
        : terms.isError || terms.isPaused
          ? 'Can’t check this provider. Reconnect and retry.'
          : (data?.problem ?? '')),
    refresh,
    row,
    select,
    success,
    label,
    orderText: row ? states[row.status] : null,
    delivery: success ? formatUnits(BigInt(row.delivery!), test ? 9 : 6) + ' ' + asset : null,
    records: (history.data?.items ?? []).map((v) => ({
      ...v,
      label: cardStatus[v.status] ?? 'Checking',
      title: lockedFiat(v.minor, v.currency ?? '', 'en-US'),
    })),
    requestId,
    canRefresh: row && !['failed', 'arrived'].includes(row.status),
    active: row && !terminal.includes(row.status),
    historyError: history.isError,
  }
}
