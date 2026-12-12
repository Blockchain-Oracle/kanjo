import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useRef } from 'react'
import { parseResponse } from 'hono/client'
import { CLUSTERS, usdcAmount, checkDirectTransfer, fromBase64, toBase64, shortAddress, WalletProblem } from '@kanjo/domain'
import type { Queries } from './queries'
import type { ApiClient } from './index'
import { useRequestCosts, type Bill } from './bills'
import { sayProblem } from './problems'

export type SignPayment = (bytes: Uint8Array) => Promise<Uint8Array>
export function usePayment(api: ApiClient, bill: Bill, payer: string, queries: Queries, hidden: boolean) {
  const { id, cluster, usdcBase } = bill
  const costs = useRequestCosts(api, id, payer, cluster)
  const holdings = useQuery({
    ...queries.holdings(cluster, payer),
    refetchInterval: 20000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const balances = holdings.isError || holdings.data?.stale ? undefined : holdings.data?.value.holdings
  const units =
    balances && costs.data
      ? BigInt(balances.find((t) => t.account === costs.data?.source && t.mint === CLUSTERS[cluster].usdcMint)?.raw ?? '0')
      : null
  const lamports = balances ? BigInt(balances.find((t) => t.program === 'native')?.raw ?? '0') : null
  const short =
    units === null || lamports === null || !costs.data
      ? ''
      : units < BigInt(usdcBase)
        ? 'Not enough USDC for this request.'
        : lamports < BigInt(costs.data.totalLamports)
          ? 'Not enough SOL to cover the total cost.'
          : ''
  const available = units == null ? (holdings.isPending ? 'Checking…' : 'Unavailable') : hidden ? '•••• USDC' : usdcAmount(String(units))
  const client = useQueryClient()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const paying = useRef(false)
  const current = useRef({ payer, cluster, id })
  current.current = { payer, cluster, id }
  async function approve(sign: SignPayment) {
    const quote = costs.data
    if (!quote || short || submitted || costs.isError || paying.current) return
    paying.current = true
    setBusy(true)
    setMessage('Checking your balance and the transfer…')
    const assertCurrent = () => {
      if (current.current.id !== id || current.current.payer !== payer || current.current.cluster !== cluster)
        throw new WalletProblem('The paying wallet or network has changed. Review again.')
    }
    try {
      const { feeLamports, rentLamports } = quote
      const attempt = await parseResponse(
        api.v1.requests[':id'].attempts.$post({ param: { id }, json: { payer, cluster, usdcBase, feeLamports, rentLamports } }),
      )
      assertCurrent()
      if (
        attempt.cluster !== cluster ||
        attempt.requestId !== id ||
        attempt.payer !== payer ||
        attempt.usdcBase !== usdcBase ||
        attempt.recipient !== quote.recipient ||
        shortAddress(attempt.recipient) !== bill.recipient ||
        attempt.costs.feeLamports !== feeLamports ||
        attempt.costs.rentLamports !== rentLamports
      )
        throw new WalletProblem('The payment details changed. Check them before continuing.')
      const wire = fromBase64(attempt.transaction)
      checkDirectTransfer(wire, { ...attempt, reference: quote.reference })
      setMessage('Approve the transfer in your wallet.')
      const signed = await sign(wire)
      assertCurrent()
      setMessage('Submitting your signed payment…')
      const payload = { param: { id: attempt.id }, json: { transaction: toBase64(signed), cluster, requestId: id } }
      await parseResponse(api.v1.attempts[':id'].signed.$post(payload))
      setSubmitted(true)
      setMessage('Payment submitted. Waiting for Solana to verify it.')
    } catch (error) {
      setMessage(sayProblem(error, 'Could not finish this payment. Check its status before trying again.'))
      void costs.refetch()
    } finally {
      await client.invalidateQueries({ queryKey: ['request', id] })
      setBusy(false)
      paying.current = false
    }
  }
  return { costs, message, approve, busy, submitted, available, short, refresh: () => void holdings.refetch() }
}
export function useReceipt(api: ApiClient, bill: Bill) {
  const id = bill.receiptId
  return useQuery({
    queryKey: ['receipt', bill.cluster, bill.id, id],
    enabled: bill.status === 'paid' && !!id,
    retry: false,
    queryFn: async () => {
      if (!id) throw new WalletProblem('This receipt is unavailable.')
      const receipt = await parseResponse(api.v1.receipts[':id'].$get({ param: { id } }))
      if (
        receipt.id !== id ||
        receipt.requestId !== bill.id ||
        receipt.cluster !== bill.cluster ||
        receipt.requestedBase !== bill.usdcBase ||
        shortAddress(receipt.recipient) !== bill.recipient
      )
        throw new WalletProblem('This receipt does not match the request.')
      return receipt
    },
  })
}
