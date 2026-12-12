import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CLUSTERS, usdcNetwork, resolveScan, usdcAmount, lockedFiat, statusText, type ClusterId, type Scanned } from '@kanjo/domain'
import { parseResponse } from 'hono/client'
import type { ApiClient } from './index'
import { sayProblem } from './problems'

const titleFor = (code: Scanned | null) =>
  code?.kind === 'counter'
    ? 'Shop counter'
    : code?.kind === 'request'
      ? 'Payment request'
      : code?.kind === 'key'
        ? 'Solana address'
        : code?.kind === 'transfer'
          ? 'Solana Pay transfer'
          : code?.kind === 'transaction-request'
            ? 'External payment request'
            : 'Unrecognized code'

export function useScanner(api: ApiClient, cluster: ClusterId, locale: string, origins: readonly string[]) {
  const [input, setInput] = useState('')
  const [code, setCode] = useState<Scanned | null>(null)
  const [message, setMessage] = useState('')
  const requestId = code?.kind === 'request' ? code.id : ''
  const address = code?.kind === 'key' ? code.address : code?.kind === 'transfer' ? code.recipient : ''
  const mintNetwork = usdcNetwork(address) ?? (code?.kind === 'transfer' ? usdcNetwork(code.splToken) : undefined)
  const switchTo = mintNetwork && mintNetwork !== cluster ? mintNetwork : undefined
  const lookup = !!address && !switchTo
  const request = useQuery({
    queryKey: ['scan-request', requestId],
    queryFn: () => parseResponse(api.v1.requests[':id'].$get({ param: { id: requestId } })),
    enabled: !!requestId,
    retry: false,
    gcTime: 0,
  })
  const account = useQuery({
    queryKey: ['scan-address', cluster, address],
    queryFn: () => parseResponse(api.v1.accounts[':address'].$get({ param: { address }, query: { cluster } })),
    enabled: lookup,
    retry: false,
    gcTime: 0,
  })
  const bill = requestId ? request.data : undefined
  const info = lookup ? account.data?.value : undefined
  const offline = requestId ? request.isPaused : lookup && account.isPaused
  const loading = !offline && (requestId ? request.isPending : lookup && account.isPending)
  const failed = offline || (!!requestId && request.isError) || (lookup && account.isError)
  const problem = offline
    ? 'You’re offline. Reconnect to check this code.'
    : failed
      ? sayProblem(requestId ? request.error : account.error, 'Unable to check this code. Try again.')
      : ''
  const title = switchTo
    ? 'Check the network'
    : info?.kind === 'mint'
      ? 'Token mint'
      : info?.kind === 'wallet' && code?.kind === 'key'
        ? 'Wallet address'
        : titleFor(code)
  const network = CLUSTERS[cluster].label
  const wrongNetwork = !!bill && cluster !== bill.cluster
  const caption =
    code?.kind === 'counter'
      ? 'Open the counter to check the shop, amount and network before paying.'
      : switchTo
        ? 'This is the USDC mint on ' + CLUSTERS[switchTo].label + '. You’re on ' + network + '. Check the network before continuing.'
        : code?.kind === 'unsupported'
          ? 'Use a Kanjo request, a Solana Pay link, a wallet address or a token mint.'
          : code?.kind === 'transaction-request'
            ? 'Check this external address with the sender. Kanjo hasn’t opened the site or requested a signature.'
            : info
              ? info.kind === 'mint'
                ? 'This address identifies a token on ' + network + '.'
                : info.kind === 'wallet'
                  ? info.exists
                    ? 'Wallet on Solana ' + network + '.'
                    : 'No account exists at this address on ' + network + '. Check the address and network with the recipient.'
                  : 'This is a ' +
                    (info.kind === 'token-account' ? 'token account' : info.kind === 'program' ? 'program' : 'different account type') +
                    ', not a wallet address.'
              : bill
                ? 'To ' +
                  bill.recipient +
                  ' · ' +
                  CLUSTERS[bill.cluster].label +
                  ' · ' +
                  lockedFiat(bill.fiatMinor, bill.fiatCurrency, locale)
                : ''
  const action = bill
    ? wrongNetwork
      ? 'Switch to ' + CLUSTERS[bill.cluster].label + ' and review'
      : bill.status === 'paid'
        ? 'View receipt'
        : bill.status === 'open'
          ? 'Review payment'
          : 'View request'
    : ''
  const amount = switchTo
    ? null
    : bill
      ? usdcAmount(bill.usdcBase)
      : code?.kind === 'transfer' && code.amount
        ? code.amount + ' ' + (code.splToken === CLUSTERS[cluster].usdcMint ? 'USDC' : code.splToken ? 'tokens' : 'SOL')
        : null
  const detail = switchTo
    ? null
    : bill
      ? bill.status !== 'open'
        ? statusText[bill.status]
        : bill.label
      : code?.kind === 'transfer'
        ? code.label || code.message
        : code?.kind === 'transaction-request'
          ? code.link
          : null
  const mint = info?.kind === 'mint' ? address : code?.kind === 'transfer' ? code.splToken : null
  const accept = (data: string) => {
    setMessage('')
    if (!data.trim()) {
      setMessage('Paste a request link or Solana address first.')
      return
    }
    const next = data.length > 4096 ? { kind: 'unsupported' as const } : resolveScan(data, origins)
    setCode((current) => current ?? next)
  }
  return {
    input,
    setInput,
    code,
    sendTo: info?.kind === 'wallet' && !switchTo && code?.kind === 'key' ? address : null,
    counter: code?.kind === 'counter' ? code.id : null,
    bill,
    amount,
    caption,
    action,
    detail,
    mint,
    address,
    switchTo,
    switchLabel: switchTo ? 'Switch to ' + CLUSTERS[switchTo].label + ' and check' : '',
    title,
    loading,
    failed,
    problem,
    accept,
    close: () => {
      setCode(null)
      setMessage('')
    },
    retry: () => {
      if (requestId) void request.refetch()
      else if (address) void account.refetch()
    },
    message,
    setMessage,
    network,
    token: info?.kind === 'mint' && cluster === 'mainnet' ? address : null,
  }
}
