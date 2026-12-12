import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { parseResponse } from 'hono/client'
import { CLUSTERS, shortAddress, usdcAmount, dateTime, formatUnits } from '@kanjo/domain'
import type { ApiClient } from './index'
import type { Bill } from './bills'
import { sayProblem } from './problems'

const review = (api: ApiClient, bill: Bill, address: string) =>
  parseResponse(api.v1.requests[':id'].review.$get({ param: { id: bill.id }, query: { address, cluster: bill.cluster } }))
type Item = Awaited<ReturnType<typeof review>>['items'][number]
export function useCredits(api: ApiClient, bill: Bill, address: string, locale: string) {
  const { cluster, id } = bill
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['credit-review', cluster, address, id, bill.version],
    queryFn: () => review(api, bill, address),
    retry: false,
    refetchInterval: (q) => (q.state.data?.items.some((i) => i.refund && i.refund.status !== 'confirmed') ? 4000 : 30000),
    staleTime: 5000,
    gcTime: 0,
  })
  const [error, setError] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [confirm, setConfirm] = useState('')
  const working = useRef(false)
  const frozen = ['paying', 'checking'].includes(bill.status)
  const closed = ['paid', 'expired', 'cancelled'].includes(bill.status)
  const items = query.data?.items ?? []
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    const key = item.status === 'held' && !closed && item.kind !== 'late' ? item.payer + '-' + item.feePayer : item.id
    const list = groups.get(key) ?? []
    list.push(item)
    groups.set(key, list)
  }
  async function run(items?: Item[], choice?: 'keep' | 'accept') {
    if (working.current || frozen) return
    working.current = true
    setPending(items?.[0]?.id ?? 'refresh')
    setError('')
    try {
      const endpoint = api.v1.requests[':id'].review
      if (items && choice) {
        const ids = items.map((item) => item.id)
        const amount = String(items.reduce((acc, item) => acc + BigInt(item.creditedBase), 0n))
        await parseResponse(endpoint.resolve.$post({ param: { id }, json: { address, cluster, ids, amount, choice } }))
      } else await parseResponse(endpoint.refresh.$post({ param: { id }, json: { address, cluster } }))
    } catch (e) {
      setError(sayProblem(e, 'Couldn’t check these transfers. Review the current status before trying again.'))
    } finally {
      setConfirm('')
      await Promise.all(
        ['credit-review', 'request', 'activity', 'activity-week'].map((key) =>
          client.invalidateQueries({ queryKey: key === 'request' ? [key, id] : [key] }),
        ),
      )
      working.current = false
      setPending(null)
    }
  }
  const held = items.filter((i) => i.status === 'held')
  const heldBase = held.reduce((a, i) => a + BigInt(i.creditedBase), 0n)
  const rows = [...groups.values()]
    .filter((group) => !held.length || group[0]?.status === 'held')
    .map((group) => {
      const first = group[0]!
      const total = group.reduce((a, i) => a + BigInt(i.creditedBase), 0n)
      const due = BigInt(bill.usdcBase)
      const late = first.kind === 'late'
      const choice = closed || late ? 'keep' : 'accept'
      const amount = usdcAmount(String(total))
      const text =
        first.status === 'refunded'
          ? 'Returned to sender'
          : first.status === 'kept' && first.kind === 'short'
            ? 'Accepted payment part'
            : late
              ? 'Transfer after the request closed'
              : first.kind === 'paid-twice'
                ? 'Additional payment'
                : total === due
                  ? 'Transfer for the requested amount'
                  : total < due
                    ? 'Short by ' + usdcAmount(String(due - total))
                    : 'Extra ' + usdcAmount(String(total - due))
      const action = choice === 'keep' ? 'Keep ' + amount : 'Accept ' + amount + ' as payment'
      const key = group.map((item) => item.id).join(':')
      const selected = confirm === key
      const note =
        choice === 'keep'
          ? 'The original request and its receipt will stay unchanged.'
          : 'Accepting closes this request. The receipt will show the requested amount and the amount received.'
      return {
        id: first.id,
        amount,
        text,
        from: shortAddress(first.payer),
        status: first.status,
        selected,
        action,
        note,
        disabled: !!pending || query.isError || frozen || group.some((item) => item.refund),
        busy: pending === first.id,
        select: () => (selected ? void run(group, choice) : setConfirm(key)),
        cancel: () => setConfirm(''),
        parts: group.map((item) => ({
          id: item.id,
          payer: item.payer,
          signature: item.signature,
          raw: item.creditedBase,
          pending: item.refund?.status === 'pending',
          sent: item.refund?.status === 'sent',
          confirmed: item.refund?.status === 'confirmed',
          refundId: item.refund?.id ?? null,
          refundLink: item.refund?.receipt ? CLUSTERS[cluster].explorerTx(item.refund.receipt.signature) : null,
          refundFee: item.refund?.receipt ? formatUnits(BigInt(item.refund.receipt.feeLamports), 9) + ' SOL' : null,
          note: item.refund?.note ?? null,
          date: item.blockTime ? dateTime(item.blockTime, locale) : 'Finalized',
          amount: usdcAmount(item.creditedBase),
          link: CLUSTERS[cluster].explorerTx(item.signature),
        })),
      }
    })
  const network = CLUSTERS[cluster].label
  return {
    rows,
    network,
    held: held.length,
    waiting: !!pending || frozen,
    refresh: () => void run(),
    refreshing: pending === 'refresh',
    error: error || (query.isError ? 'Couldn’t load the transfer history. Try again.' : ''),
    loading: query.isPending,
    extra: held.length ? usdcAmount(String(heldBase)) : null,
    requested: usdcAmount(bill.usdcBase),
    checked: query.data?.checkedAt ? dateTime(query.data.checkedAt, locale) : null,
  }
}
