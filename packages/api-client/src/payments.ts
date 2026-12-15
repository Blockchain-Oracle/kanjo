import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, useRef } from 'react'
import { DetailedError, parseResponse } from 'hono/client'
import {
  CLUSTERS,
  dateTime,
  formatUnits,
  lockedFiat,
  usdcAmount,
  checkDirectTransfer,
  fromBase64,
  toBase64,
  shortAddress,
  WalletProblem,
} from '@kanjo/domain'
import type { ApiClient } from './index'
import { useRequestCosts, type Bill } from './bills'
import { sayProblem, Unreachable } from './problems'

export type SignPayment = (bytes: Uint8Array) => Promise<Uint8Array>
// Re-deliver only the original signed payload. A missing HTTP response never
// starts another attempt or asks the wallet for another signature.
export async function deliverSigned(
  api: ApiClient,
  payload: Parameters<ApiClient['v1']['attempts'][':id']['signed']['$post']>[0],
  check: () => void,
  retrying: () => void,
) {
  for (let pass = 0; ; pass++) {
    check()
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8500)
    try {
      const response = await parseResponse(
        api.v1.attempts[':id'].signed.$post(payload, {
          init: { signal: controller.signal },
        }),
      )
      if (response.id !== payload.param.id || ['failed', 'expired'].includes(response.status))
        throw new WalletProblem('This attempt closed. Check the request before trying again.')
      return response
    } catch (error) {
      const transient =
        controller.signal.aborted || error instanceof Unreachable || (error instanceof DetailedError && (error.statusCode ?? 0) >= 500)
      if (!transient) throw error
      if (pass >= 2) throw new WalletProblem('Payment status unknown. Reconnect and check Activity before approving another payment.')
    } finally {
      clearTimeout(timeout)
    }
    retrying()
    await new Promise((resolve) => setTimeout(resolve, pass === 0 ? 700 : 1800))
  }
}
export function usePayment(api: ApiClient, bill: Bill, payer: string, hidden: boolean, checkWallet: () => void) {
  const { id, cluster, usdcBase } = bill
  const costs = useRequestCosts(api, id, payer, cluster)
  const data = costs.data
  const matches =
    !!data &&
    data.cluster === cluster &&
    data.payer === payer &&
    data.requestId === id &&
    data.due === usdcBase &&
    data.directSend === (bill.kind === 'send') &&
    (!data.directSend || (bill.transferTo === data.recipient && bill.sender === payer)) &&
    shortAddress(data.recipient) === bill.recipient
  const units = matches ? BigInt(data.directUnits) : null
  const lamports = matches ? BigInt(data.lamports) : null
  const needsSol = lamports !== null && !!costs.data && !costs.data.sponsor && lamports < BigInt(costs.data.totalLamports)
  const short =
    units === null || lamports === null || !costs.data
      ? 'Check this wallet and the requested amount again.'
      : units < BigInt(usdcBase)
        ? bill.kind === 'send'
          ? 'Not enough USDC for this transfer.'
          : 'Not enough USDC for this request.'
        : needsSol
          ? 'Not enough SOL to cover the total cost.'
          : ''
  const options = matches
    ? data.options.map((o) => {
        const symbol = o.symbol || shortAddress(o.mint)
        const label =
          o.method === 'direct'
            ? units !== null && units >= BigInt(usdcBase)
              ? 'Direct transfer'
              : 'Not enough USDC'
            : o.method === 'raydium'
              ? o.raw === '0'
                ? 'No SOL available'
                : 'See what it costs'
              : o.method === 'jupiter'
                ? o.raw === '0'
                  ? 'No balance'
                  : 'See what it costs'
                : o.method === 'other-account'
                  ? 'Separate token account'
                  : o.method === 'unverified'
                    ? 'Amount unverified'
                    : 'Can’t pay test bills'
        return {
          ...o,
          symbol,
          label,
          balance: hidden ? '••••' : (o.shown ?? 'Unavailable'),
          key: o.account ?? o.mint,
          enabled: o.method === 'direct' || ((o.method === 'raydium' || o.method === 'jupiter') && o.raw !== '0'),
        }
      })
    : []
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
      checkWallet()
      if (current.current.id !== id || current.current.payer !== payer || current.current.cluster !== cluster)
        throw new WalletProblem('The paying wallet or network has changed. Review again.')
    }
    try {
      assertCurrent()
      const { feeLamports, rentLamports, sponsor } = quote
      const attempt = await parseResponse(
        api.v1.requests[':id'].attempts.$post({
          param: { id },
          json: {
            payer,
            cluster,
            usdcBase,
            feeLamports,
            rentLamports,
            sponsor,
          },
        }),
      )
      assertCurrent()
      if (
        attempt.cluster !== cluster ||
        attempt.requestId !== id ||
        attempt.payer !== payer ||
        attempt.usdcBase !== usdcBase ||
        attempt.recipient !== quote.recipient ||
        shortAddress(attempt.recipient) !== bill.recipient ||
        attempt.sponsor !== sponsor ||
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
      const payload = {
        param: { id: attempt.id },
        json: { transaction: toBase64(signed), cluster, requestId: id },
      }
      await deliverSigned(api, payload, assertCurrent, () => setMessage('Connection interrupted. Checking the same signed payment…'))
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
  const status = costs.data?.cover
  const cover =
    status === 'seeker'
      ? 'Seeker benefit · Kanjo covers the network fee and any account setup.'
      : status === 'low-sol'
        ? 'Kanjo covers the network fee and any account setup.'
        : status === 'limit'
          ? 'You’ve used all 20 covered payments for today. Cover resets at 00:00 UTC.'
          : status === 'budget'
            ? 'Today’s fee cover has been used up.'
            : status === 'unavailable'
              ? 'Fee cover is unavailable. Your wallet pays the costs shown.'
              : ''
  return {
    costs,
    message,
    approve,
    busy,
    submitted,
    options,
    short,
    needsSol,
    cover,
    refresh: () => {
      void costs.refetch()
    },
  }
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
        receipt.mint !== CLUSTERS[bill.cluster].usdcMint ||
        receipt.fiatMinor !== bill.fiatMinor ||
        receipt.fiatCurrency !== bill.fiatCurrency ||
        receipt.rate !== bill.rate ||
        receipt.kind !== bill.kind ||
        !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(receipt.signature) ||
        !/^[1-9]\d*$/.test(receipt.creditedBase) ||
        shortAddress(receipt.recipient) !== bill.recipient
      )
        throw new WalletProblem('This receipt does not match the request.')
      return receipt
    },
  })
}

/** What left the payer's wallet: the swapped token, or the bill's own USDC. */
export function spent(r: ReturnType<typeof useReceipt>['data'], usdcBase: string): { symbol: string; amount: string } {
  if (r?.jupiter)
    return {
      symbol: r.jupiter.symbol,
      amount: r.jupiter.shown + ' ' + r.jupiter.symbol,
    }
  if (r?.paidSol)
    return {
      symbol: 'SOL',
      amount: formatUnits(BigInt(r.paidSol), 9) + ' SOL',
    }
  return { symbol: 'USDC', amount: usdcAmount(usdcBase) }
}

export function receiptDetails(r: NonNullable<ReturnType<typeof useReceipt>['data']>, address: string | undefined, locale: string) {
  const incoming = address === r.recipient
  const outgoing = address === r.payer
  const primary = incoming ? 'You received' : outgoing ? (r.kind === 'send' ? 'You sent' : 'You paid') : 'Payment complete'
  const other = incoming ? r.payer : r.recipient
  const type = r.kind === 'send' ? 'Direct transfer' : r.kind === 'charge' ? 'Shop ticket' : 'Bill'
  const rows: { label: string; value: string; copy?: string }[] = [
    {
      label: incoming ? 'Into' : 'Sent from',
      value: shortAddress(incoming ? r.recipient : r.payer),
      copy: incoming ? r.recipient : r.payer,
    },
    {
      label: 'Network fee',
      value: formatUnits(BigInt(r.feeLamports), 9) + ' SOL',
    },
    ...(r.covered ? [{ label: 'Fee paid by', value: 'Kanjo' }] : []),
    {
      label: 'Finalized',
      value: CLUSTERS[r.cluster].label + ' · ' + dateTime(r.blockTime ?? r.finalizedAt, locale),
    },
  ]
  if (r.jupiter) {
    const paid = r.jupiter
    rows.splice(
      1,
      0,
      { label: 'Paid with', value: paid.shown + ' ' + paid.symbol },
      { label: 'Swap', value: 'Jupiter' },
      { label: 'Mint', value: shortAddress(paid.mint), copy: paid.mint },
    )
    if (paid.mode === 'ExactIn')
      rows.splice(2, 0, {
        label: 'Change to payer',
        value: usdcAmount(paid.change),
      })
    if (paid.issuer) rows.splice(2, 0, { label: 'Issuer', value: paid.issuer })
  } else if (r.paidSol)
    rows.splice(1, 0, { label: 'Paid with', value: formatUnits(BigInt(r.paidSol), 9) + ' SOL' }, { label: 'Swap', value: 'Raydium' })
  if (r.rentLamports && r.rentLamports !== '0')
    rows.splice(rows.length - 1, 0, {
      label: 'Account setup',
      value: formatUnits(BigInt(r.rentLamports), 9) + ' SOL',
    })
  if (r.acceptedByRecipient && r.creditedBase !== r.requestedBase)
    rows.splice(1, 0, { label: 'Requested', value: usdcAmount(r.requestedBase) }, { label: 'Accepted', value: usdcAmount(r.creditedBase) })
  const proof = [
    {
      label: r.kind === 'send' ? 'Reference' : 'Request',
      value: shortAddress(r.reference),
      copy: r.reference,
    },
    {
      label: (r.parts?.length ?? 0) > 1 ? 'Last transfer' : 'Transaction',
      value: shortAddress(r.signature),
      copy: r.signature,
    },
  ]
  return {
    primary,
    type,
    other,
    party: incoming ? 'From' : 'To',
    rows,
    proof,
    incoming,
    amount: usdcAmount(r.creditedBase),
    parts: (r.parts ?? []).map((part) => ({
      signature: part.signature,
      amount: usdcAmount(part.creditedBase),
      link: CLUSTERS[r.cluster].explorerTx(part.signature),
    })),
    fiat: (r.kind === 'send' ? 'About ' : r.acceptedByRecipient ? 'Requested · ' : '') + lockedFiat(r.fiatMinor, r.fiatCurrency, locale),
    network: CLUSTERS[r.cluster].label,
    explorer: CLUSTERS[r.cluster].explorerTx(r.signature),
  }
}
