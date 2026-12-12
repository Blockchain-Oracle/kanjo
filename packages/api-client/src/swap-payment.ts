import { formatUnits, fromBase64, toBase64, shortAddress, usdcAmount, WalletProblem } from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { parseResponse } from 'hono/client'
import type { ApiClient } from './index'
import type { Bill } from './bills'
import type { Queries } from './queries'
import { deliverSigned, type SignPayment } from './payments'
import { sayProblem } from './problems'

const sol = (value: bigint | string) => formatUnits(BigInt(value), 9) + ' SOL'

export function useSwapPayment(
  api: ApiClient,
  bill: Bill,
  payer: string,
  recipient: string,
  queries: Queries,
  now: number,
  check: () => void,
) {
  const param = { id: bill.id }
  const endpoint = api.v1.requests[':id']
  const json = { payer, cluster: 'devnet' as const }
  const client = useQueryClient()
  const waiting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const quote = useQuery({
    queryKey: ['swap-review', bill.id, payer, bill.cluster, recipient],
    enabled: bill.cluster === 'devnet',
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const q = await parseResponse(endpoint['sol-quote'].$post({ param, json }))
      if (
        q.cluster !== bill.cluster ||
        q.cluster !== 'devnet' ||
        q.source !== 'raydium' ||
        q.payer !== payer ||
        q.requestId !== bill.id ||
        q.usdcBase !== bill.usdcBase ||
        q.recipient !== recipient ||
        shortAddress(q.recipient) !== bill.recipient ||
        BigInt(q.estimate) <= 0n ||
        BigInt(q.maximum) < BigInt(q.estimate)
      )
        throw new WalletProblem('This quote doesn’t match the request.')
      return q
    },
  })
  const q = quote.isError ? undefined : quote.data
  const rates = useQuery(queries.rates())
  const reference = rates.data?.value.coins.solana?.prices.USD
  const usdc = rates.data?.value.coins['usd-coin']?.prices.USD
  const seconds = q ? Math.max(0, Math.ceil((Date.parse(q.expiresAt) - now) / 1000)) : 0
  const expired = !!q && !q.resuming && seconds <= 0
  const blocked = !q || busy || submitted || expired || quote.isFetching
  const total = q ? BigInt(q.maximum) + BigInt(q.feeLamports) + BigInt(q.rentLamports) : 0n
  const implied = q ? (Number(q.usdcBase) * 1000) / Number(q.estimate) : 0
  const difference = reference && usdc && !rates.data?.stale ? ((implied * usdc) / reference - 1) * 100 : null
  const lines = q
    ? ([
        ['They receive', usdcAmount(q.usdcBase)],
        ['Estimated swap', sol(q.estimate)],
        ['Maximum swap', sol(q.maximum)],
        ['Network fee', sol(q.feeLamports)],
        ['Recipient setup', sol(BigInt(q.rentLamports) - BigInt(q.routeRentLamports))],
        ['Swap account setup', sol(q.routeRentLamports)],
        ['Maximum total', sol(total)],
      ] as const)
    : []
  async function approve(sign: SignPayment) {
    if (blocked || !q || waiting.current) return
    waiting.current = true
    setBusy(true)
    setMessage('Checking the SOL limit and recipient…')
    try {
      check()
      const a = await parseResponse(endpoint['sol-approval'].$post({ param, json: { ...json, quoteId: q.quoteId } }))
      const wire = fromBase64(a.transaction)
      // Only the reviewed message and its new reference signature may reach the wallet.
      if (
        a.payer !== payer ||
        a.cluster !== bill.cluster ||
        a.requestId !== bill.id ||
        a.quoteId !== q.quoteId ||
        wire.length > 1232 ||
        wire[0] !== 2 ||
        wire[129] !== 128 ||
        wire[130] !== 2 ||
        wire.slice(1, 65).some((n) => n !== 0) ||
        !wire.slice(65, 129).some((n) => n !== 0) ||
        toBase64(wire.slice(129)) !== q.message
      )
        throw new WalletProblem('The swap no longer matches the review.')
      check()
      setMessage('Approve in your wallet.')
      const bytes = await sign(wire)
      check()
      setMessage('Submitting this payment…')
      await deliverSigned(
        api,
        { param: { id: a.id }, json: { cluster: 'devnet', requestId: bill.id, transaction: toBase64(bytes) } },
        check,
        () => setMessage('Rechecking the same signed payment…'),
      )
      setSubmitted(true)
      setMessage('Submitted. Waiting for the USDC to arrive.')
    } catch (e) {
      setMessage(sayProblem(e, 'Couldn’t finish the swap. Reopen the request to check its status.'))
    } finally {
      void client.invalidateQueries({ queryKey: ['request', bill.id] })
      void client.invalidateQueries({ queryKey: ['paymentCosts', bill.id] })
      setBusy(false)
      waiting.current = false
    }
  }
  return {
    lines,
    busy,
    blocked,
    submitted,
    approve,
    recipient: q?.recipient,
    quote: q,
    label: busy ? 'Checking payment…' : q?.resuming ? 'Resume SOL approval' : 'Pay with SOL',
    countdown: q
      ? q.resuming
        ? 'Existing approval · same SOL limit'
        : expired
          ? 'Quote expired'
          : 'Quote valid for ' + seconds + 's'
      : '',
    route: q ? 'Raydium · ' + q.pools.length + (q.pools.length === 1 ? ' pool' : ' pools') + ' · Devnet' : '',
    comparison: difference == null ? null : (difference > 0 ? '+' : '') + difference.toFixed(2) + '% vs CoinGecko’s Mainnet SOL price',
    impact: q?.impact == null ? null : 'Price impact ' + q.impact.toFixed(2) + '%',
    at: rates.data?.fetchedAt,
    message:
      message ||
      (quote.isFetching
        ? 'Checking the Devnet swap…'
        : quote.isError
          ? sayProblem(quote.error, 'Couldn’t check the SOL route. Try again.')
          : ''),
    refresh: () => {
      setMessage('')
      void quote.refetch()
    },
    canRefresh: !submitted && !busy && !quote.isFetching,
  }
}
