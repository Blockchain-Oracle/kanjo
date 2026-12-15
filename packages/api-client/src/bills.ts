import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import {
  amountEntry,
  isFiatCurrency,
  requestMinor,
  rateProblem,
  fiatMinorToUsdcBase,
  formatUnits,
  blankDraft,
  billKey,
  shortAddress,
  PublicIdSchema,
  RATE_LOCK_MS,
  type BillDraft,
  type BillKind,
  type ClusterId,
} from '@kanjo/domain'
import { sayProblem } from './problems'
import type { ApiClient } from './index'
import type { Queries } from './queries'

type Store = { get: () => BillDraft; set: (next: BillDraft) => void; use: () => BillDraft }
export function useBillEntry({
  api,
  queries,
  store,
  cluster,
  kind,
  address,
  verified,
  online,
  now,
}: {
  api: ApiClient
  queries: Queries
  store: Store
  cluster: ClusterId
  kind: BillKind
  address?: string
  verified: boolean
  online: boolean
  now: number
}) {
  const draft = store.use()
  const [showRecent, setShowRecent] = useState(false)
  const recent = useQuery({
    queryKey: ['recentBills', cluster, kind, address],
    enabled: showRecent && !!address && verified && online,
    queryFn: () => parseResponse(api.v1.requests.$get({ query: { address: address ?? '', cluster, kind } })),
    retry: false,
    gcTime: 0,
    refetchOnMount: 'always',
  })
  function reuse(item: Bill) {
    if (!isFiatCurrency(item.fiatCurrency) || item.cluster !== cluster || item.kind !== kind) return
    edit({ currency: item.fiatCurrency, amount: formatUnits(BigInt(item.fiatMinor), 2), label: item.label ?? '' })
    setShowRecent(false)
  }
  const [confirmed, setConfirmed] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const lock = useRef(false)
  const price = useQuery({ ...queries.rates(), refetchInterval: 30000 })
  const at = price.data?.value.usdcUpdatedAt
  const rate = price.data?.value.usdc[draft.currency]
  const available = rate && !price.data?.stale && !rateProblem({ value: rate, sourceAt: at }, now)
  const minor = requestMinor(draft.amount)
  const quote = available && rate && minor > 0n ? formatUnits(fiatMinorToUsdcBase(minor, draft.currency, rate), 6) : null
  const confirmation = [address, cluster, kind, draft.key].join('/')
  const ready = confirmed === confirmation && verified && !!address
  function edit(change: Partial<Pick<BillDraft, 'amount' | 'label' | 'currency'>>) {
    if (lock.current) return
    if (change.amount != null && !amountEntry.test(change.amount)) return
    setProblem('')
    setConfirmed(null)
    store.set({ ...store.get(), ...change, key: billKey() })
  }
  function digit(key: string) {
    const current = store.get().amount
    edit({
      amount: key === '⌫' ? current.slice(0, -1) : key === '.' && !current ? '0.' : current === '0' && key !== '.' ? key : current + key,
    })
  }
  // Choosing a wallet never waits for an amount: a guest can connect (or try a test wallet) first.
  const needsWallet = !address || !verified
  const disabled = busy || (!needsWallet && (minor === 0n || !online || !quote))
  const action = !address
    ? 'Connect wallet'
    : !verified
      ? 'Verify this wallet'
      : !ready
        ? 'Review receiving wallet'
        : kind === 'charge'
          ? 'Create charge'
          : 'Create request'
  async function submit(setup: () => void, open: (id: string) => void) {
    if (lock.current || disabled || store.get().key !== draft.key) return
    if (needsWallet) {
      setup()
      return
    }
    if (!ready) {
      setConfirmed(confirmation)
      return
    }
    lock.current = true
    setBusy(true)
    setProblem('')
    try {
      const bill = await parseResponse(
        api.v1.requests.$post(
          {
            json: {
              kind,
              cluster,
              recipient: address,
              fiatCurrency: draft.currency,
              fiatMinor: minor.toString(),
              label: draft.label.trim(),
            },
          },
          { headers: { 'Idempotency-Key': draft.key } },
        ),
      )
      if (store.get().key === draft.key) store.set({ ...blankDraft(draft.currency), last: { id: bill.id, address } })
      setConfirmed(null)
      open(bill.id)
    } catch (e) {
      setProblem(sayProblem(e, 'Could not create the request. Your draft is saved.'))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return {
    draft,
    reuse,
    showRecent: showRecent && verified,
    setShowRecent,
    recent,
    verified,
    edit,
    digit,
    submit,
    problem,
    ready,
    busy,
    disabled,
    action,
    quote,
    rate,
    at,
    available,
    price,
    previous: address && draft.last?.address === address ? draft.last.id : null,
    destination: address ? shortAddress(address) : 'Choose a wallet next',
    message: !online
      ? 'You’re offline. Your draft is saved.'
      : !available
        ? price.isPending
          ? 'Getting the latest rate…'
          : 'A fresh USDC rate is unavailable.'
        : '',
  }
}
const fetchBill = (api: ApiClient, id: string) => parseResponse(api.v1.requests[':id'].$get({ param: { id } }))
export type Bill = Awaited<ReturnType<typeof fetchBill>>
export function useLiveBill(api: ApiClient, apiUrl: string, id: string, now: number, online: boolean, verifiedAddress: string | undefined) {
  const client = useQueryClient()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const valid = PublicIdSchema.safeParse(id).success
  const query = useQuery({
    queryKey: ['request', id],
    queryFn: async () => {
      const latest = await fetchBill(api, id)
      const current = client.getQueryData<Bill>(['request', id])
      return current && current.version > latest.version ? current : latest
    },
    enabled: valid,
    refetchInterval: 5000,
    retry: false,
  })
  const bill = query.data
  const ownership = useQuery({
    queryKey: ['requestOwner', id, verifiedAddress],
    queryFn: () => parseResponse(api.v1.requests[':id'].owner.$get({ param: { id } })),
    enabled: !!verifiedAddress && !!bill && online,
    retry: false,
  })
  const owner = !!verifiedAddress && ownership.data?.owner === verifiedAddress && !ownership.isError
  useEffect(() => {
    if (!valid || !online) return
    let closed = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let socket: WebSocket | undefined
    function connect() {
      if (closed) return
      try {
        const ws = new WebSocket(apiUrl.replace(/^http/, 'ws') + '/v1/ws')
        socket = ws
        ws.onopen = () => ws.send(JSON.stringify({ type: 'subscribe', channel: 'request:' + id }))
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data))
            if (
              msg.type === 'event' &&
              msg.channel === 'request:' + id &&
              msg.version > (client.getQueryData<Bill>(['request', id])?.version ?? 0)
            ) {
              void client.invalidateQueries({ queryKey: ['request', id] })
            }
          } catch {
            /* The next poll reads the authoritative bill. */
          }
        }
        ws.onclose = () => {
          if (!closed) timer = setTimeout(connect, 5000)
        }
      } catch {
        /* Poll when sockets are unavailable. */
      }
    }
    connect()
    return () => {
      closed = true
      clearTimeout(timer)
      socket?.close()
    }
  }, [apiUrl, client, id, online, valid])
  async function cancel() {
    if (busy || !bill || bill.status !== 'open') return
    setBusy(true)
    setError('')
    try {
      const result = await parseResponse(api.v1.requests[':id'].cancel.$post({ param: { id } }))
      client.setQueryData<Bill>(['request', id], (prev) => (prev && prev.version > result.version ? prev : result))
    } catch (e) {
      setError(sayProblem(e, 'Could not cancel. Check the request status.'))
      void query.refetch()
    } finally {
      setBusy(false)
    }
  }
  // Home and Activity are often the next screen, so they read again the moment it is paid.
  const paid = bill?.status === 'paid'
  useEffect(() => {
    if (paid) for (const key of ['holdings', 'activity']) void client.invalidateQueries({ queryKey: [key] })
  }, [client, paid])
  const remaining = bill ? Math.max(0, Date.parse(bill.expiresAt) - now) : 0
  const seconds = Math.ceil(remaining / 1000)
  const countdown = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  return {
    bill,
    query,
    owner,
    ownership,
    cancel,
    busy,
    error,
    valid,
    progress: Math.min(1, remaining / RATE_LOCK_MS),
    countdown,
    open: bill?.status === 'open' && remaining > 0 && online && !query.isError,
  }
}

/** Nothing is signed during review. Actual approval requires a newly checked message. */
export function useRequestCosts(api: ApiClient, id: string, payer: string, cluster: ClusterId) {
  return useQuery({
    queryKey: ['paymentCosts', id, cluster, payer],
    queryFn: () => parseResponse(api.v1.requests[':id'].options.$get({ param: { id }, query: { cluster, payer } })),
    retry: false,
    refetchInterval: 30_000,
    staleTime: 15_000,
  })
}
