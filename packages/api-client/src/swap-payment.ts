import { SOL_MINT, formatUnits, fromBase64, toBase64, shortAddress, usdcAmount, WalletProblem } from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { parseResponse } from 'hono/client'
import type { ApiClient } from './index'
import type { Bill } from './bills'
import type { Queries } from './queries'
import { deliverSigned, type SignPayment } from './payments'
import { sayProblem } from './problems'
import { apiProblem } from './queries'

const sol = (value: bigint | string) => formatUnits(BigInt(value), 9) + ' SOL'

export function useSwapPayment(
  api: ApiClient,
  bill: Bill,
  payer: string,
  recipient: string,
  mint: string,
  queries: Queries,
  now: number,
  check: () => void,
) {
  const param = { id: bill.id }
  const endpoint = api.v1.requests[':id']
  const devnet = { payer, cluster: 'devnet' as const }
  const mainnet = { payer, cluster: 'mainnet' as const, mint }
  const client = useQueryClient()
  const waiting = useRef(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const quote = useQuery({
    queryKey: ['swap-review', bill.id, payer, bill.cluster, recipient, mint, bill.status],
    enabled: !busy && !submitted,
    gcTime: 0,
    staleTime: Infinity,
    refetchInterval: bill.status === 'paying' ? 10000 : false,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const q =
        bill.cluster === 'mainnet'
          ? await parseResponse(endpoint['swap-quote'].$post({ param, json: mainnet }))
          : await parseResponse(endpoint['sol-quote'].$post({ param, json: devnet }))
      if (
        q.cluster !== bill.cluster ||
        (q.source === 'jupiter' ? bill.cluster !== 'mainnet' || q.input !== mint : bill.cluster !== 'devnet' || mint !== SOL_MINT) ||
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
  const jup = q?.source === 'jupiter' ? q : null
  const symbol = jup?.symbol ?? 'SOL'
  const reference = jup ? jup.priceUsd : rates.data?.value.coins.solana?.prices.USD
  const usdc = rates.data?.value.coins['usd-coin']?.prices.USD
  const seconds = q ? Math.max(0, Math.ceil((Date.parse(q.expiresAt) - Math.max(Date.now(), now)) / 1000)) : 0
  const expired = !!q && (q.resuming ? bill.status !== 'paying' : seconds <= 0)
  const blocked = !q || busy || submitted || expired || quote.isFetching
  const setup = q ? BigInt(q.feeLamports) + BigInt(q.rentLamports) : 0n
  const change = jup?.mode === 'ExactIn'
  const expected = Number(q?.usdcBase ?? 0) + Number(jup?.change ?? 0)
  const implied = q ? expected / 1e6 / (jup ? Number(jup.estimateShown) : Number(q.estimate) / 1e9) : 0
  const difference = reference && usdc && !rates.data?.stale && Number.isFinite(implied) ? ((implied * usdc) / reference - 1) * 100 : null
  const lines: [string, string][] = []
  if (q) {
    lines.push(['They receive', usdcAmount(q.usdcBase)])
    if (change)
      lines.push(
        ['You swap', jup.estimateShown + ' ' + symbol],
        ['Estimated change', usdcAmount(jup.change)],
        ['Minimum change', usdcAmount(jup.minimumChange)],
      )
    else
      lines.push(
        ['Estimated swap', jup ? jup.estimateShown + ' ' + symbol : sol(q.estimate)],
        ['Maximum swap', jup ? jup.maximumShown + ' ' + symbol : sol(q.maximum)],
      )
    lines.push(
      ['Network fee', sol(q.feeLamports)],
      ['Recipient setup', sol(BigInt(q.rentLamports) - BigInt(q.routeRentLamports))],
      [jup ? 'Your USDC account' : 'Swap account setup', sol(q.routeRentLamports)],
      mint === SOL_MINT ? ['Maximum total', sol(BigInt(q.maximum) + setup)] : ['Your network costs', sol(setup)],
    )
  }
  async function approve(sign: SignPayment) {
    if (blocked || !q || waiting.current || (!q.resuming && Date.parse(q.expiresAt) <= Date.now())) return
    waiting.current = true
    setBusy(true)
    setMessage('Checking the spend limit and recipient…')
    try {
      check()
      const a =
        bill.cluster === 'mainnet'
          ? await parseResponse(
              endpoint['swap-approval'].$post({
                param,
                json: { ...mainnet, quoteId: q.quoteId },
              }),
            )
          : await parseResponse(
              endpoint['sol-approval'].$post({
                param,
                json: { ...devnet, quoteId: q.quoteId },
              }),
            )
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
        {
          param: { id: a.id },
          json: {
            cluster: bill.cluster,
            requestId: bill.id,
            transaction: toBase64(bytes),
          },
        },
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
    label: busy ? 'Checking payment…' : q?.resuming ? 'Resume approval' : 'Pay with ' + symbol,
    countdown: q
      ? q.resuming
        ? 'Existing approval · same spending limit'
        : expired
          ? 'Quote expired'
          : 'Quote valid for ' + seconds + 's'
      : '',
    details: jup,
    route: jup
      ? 'Jupiter · Mainnet · ' + (change ? 'Swap with change' : 'Exact USDC amount')
      : q
        ? 'Raydium · ' + q.pools.length + (q.pools.length === 1 ? ' pool' : ' pools') + ' · Devnet'
        : '',
    comparison:
      difference == null ? null : (difference > 0 ? '+' : '') + difference.toFixed(2) + '% vs CoinGecko’s Mainnet ' + symbol + ' price',
    impact: q?.impact == null ? null : 'Price impact ' + q.impact.toFixed(2) + '%',
    at: jup?.priceAt ?? rates.data?.fetchedAt,
    message:
      (quote.isError ? sayProblem(quote.error, 'Couldn’t verify the route. Check again.') : message) ||
      (quote.isFetching ? 'Checking the swap and fees…' : ''),
    /** The wallet can't cover the swap and its fees: more SOL is the next step, not another quote. */
    needsSol: quote.isError && !quote.isFetching && apiProblem(quote.error).code === 'need-sol',
    refresh: () => {
      setMessage('')
      void quote.refetch()
    },
    canRefresh: !submitted && !busy && !quote.isFetching && (!q?.resuming || quote.isError),
  }
}
