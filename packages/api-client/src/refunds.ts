import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { parseResponse } from 'hono/client'
import { billKey, WalletProblem, checkDirectTransfer, fromBase64, toBase64, formatUnits, usdcAmount, CLUSTERS } from '@kanjo/domain'
import type { ApiClient } from './index'
import type { Bill } from './bills'
import type { SignPayment } from './payments'
import { sayProblem } from './problems'

export interface RefundPart {
  id: string
  amount: string
  raw: string
  payer: string
  signature: string
  pending: boolean
  sent: boolean
  confirmed: boolean
  refundLink: string | null
  refundFee: string | null
  note: string | null
}
const load = (api: ApiClient, bill: Bill, address: string, part: RefundPart) =>
  parseResponse(
    api.v1.requests[':id'].refunds.quote.$post({ param: { id: bill.id }, json: { creditId: part.id, address, cluster: bill.cluster } }),
  )
const sol = (amount: string) => formatUnits(BigInt(amount), 9) + ' SOL'
export function useRefund(api: ApiClient, bill: Bill, address: string, part: RefundPart) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [key, setKey] = useState(billKey)
  const submitting = useRef(false)
  const client = useQueryClient()
  const quote = useQuery({
    queryKey: ['refund-check', bill.cluster, bill.id, part.id, address],
    queryFn: () => load(api, bill, address, part),
    retry: false,
    enabled: open && !part.sent && !part.confirmed,
    gcTime: 0,
    refetchOnWindowFocus: false,
  })
  const q = quote.isError ? undefined : quote.data
  const mismatch =
    q &&
    (q.original !== part.signature ||
      q.creditId !== part.id ||
      q.payer !== address ||
      q.recipient !== part.payer ||
      q.cluster !== bill.cluster ||
      q.usdcBase !== part.raw)
  const blocked = busy || !q || !!mismatch || !!q.short || quote.isFetching || part.sent || part.confirmed
  const reviewNote = q?.pending ? q.privateNote : note
  async function approve(sign: SignPayment, check: () => void) {
    if (!q || blocked || submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      check()
      const endpoint = api.v1.requests[':id'].refunds
      const param = { id: bill.id }
      const scope = { cluster: bill.cluster, address, creditId: part.id }
      const { feeLamports, rentLamports } = q.costs
      const attempt = await parseResponse(
        endpoint.$post(
          { param, json: { ...scope, usdcBase: part.raw, recipient: part.payer, feeLamports, rentLamports, note: reviewNote.trim() } },
          { headers: { 'Idempotency-Key': key } },
        ),
      )
      if (
        !attempt.prepared ||
        attempt.payer !== address ||
        attempt.recipient !== part.payer ||
        attempt.original !== part.signature ||
        attempt.cluster !== bill.cluster ||
        attempt.creditId !== part.id ||
        attempt.usdcBase !== part.raw ||
        attempt.costs.feeLamports !== feeLamports ||
        attempt.costs.rentLamports !== rentLamports
      )
        throw new WalletProblem('Refund details changed. Review the transfer again.')
      const bytes = fromBase64(attempt.prepared.transaction)
      checkDirectTransfer(bytes, { ...attempt, reference: attempt.prepared.reference })
      check()
      const signed = await sign(bytes)
      check()
      const response = await parseResponse(
        endpoint.signed.$post({ param, json: { ...scope, refundId: attempt.prepared.id, transaction: toBase64(signed) } }),
      )
      if (response.id !== attempt.prepared.id) throw new WalletProblem('Check your refund status before trying again.')
      setOpen(false)
    } catch (e) {
      setError(sayProblem(e, 'Check the refund status before trying again.'))
      setKey(billKey())
      void quote.refetch()
    } finally {
      await client.invalidateQueries({ queryKey: ['credit-review', bill.cluster, address, bill.id] })
      setBusy(false)
      submitting.current = false
    }
  }
  return {
    open,
    busy,
    note: reviewNote,
    locked: !!q?.pending || busy,
    setNote,
    approve,
    blocked,
    show: () => {
      setError('')
      setKey(billKey())
      setOpen(true)
    },
    close: () => {
      if (!busy) setOpen(false)
    },
    loading: quote.isPending,
    refresh: () => {
      setError('')
      void quote.refetch()
    },
    network: CLUSTERS[bill.cluster].label,
    label: busy ? 'Waiting for approval…' : 'Refund ' + part.amount,
    fees: q ? sol(q.costs.feeLamports) : null,
    rent: q ? sol(q.costs.rentLamports) : null,
    available: q ? usdcAmount(q.available) : null,
    sol: q ? sol(q.lamports) : null,
    problem: mismatch
      ? 'This refund does not match the original payment.'
      : error || (quote.isError ? sayProblem(quote.error, 'Couldn’t check refund costs.') : q?.short),
  }
}
