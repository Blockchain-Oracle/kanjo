import {
  billKey,
  blankSend,
  isBase58Address,
  shortAddress,
  transferBase,
  usdcAmount,
  type Contacts,
  type SendDraft,
  type FiatCurrency,
  type ClusterId,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useRef, useState } from 'react'
import { sayProblem } from './problems'
import type { ApiClient } from './index'
type Store<T> = { use: () => T; get: () => T; set: (value: T) => void }

export function useSend({
  draft,
  contacts,
  api,
  cluster,
  sender,
  verified,
  fiatCurrency,
  initial,
  available,
  open,
  setup,
}: {
  draft: Store<SendDraft>
  contacts: Store<Contacts>
  api: ApiClient
  cluster: ClusterId
  sender?: string
  verified: boolean
  fiatCurrency: FiatCurrency
  initial?: string
  /** USDC this wallet can send, when its balance has loaded. */
  available?: string | null
  open: (id: string) => void
  setup: () => void
}) {
  const saved = contacts.use()
  const value = draft.use()
  const { to, amount } = value
  const [checked, setChecked] = useState('')
  const [name, setName] = useState('')
  const [naming, setNaming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const lock = useRef(false)
  const seen = useRef<string | undefined>(undefined)
  const latest = useRef({ sender, cluster })
  useEffect(() => {
    latest.current = { sender, cluster }
    setName('')
    setNaming(false)
    setMessage('')
  }, [sender, cluster, verified])
  useEffect(() => {
    if (!initial || seen.current === initial || !isBase58Address(initial)) return
    seen.current = initial
    const prev = draft.get()
    if (prev.to !== initial) draft.set({ ...blankSend(), to: initial, amount: prev.last ? '' : prev.amount })
  }, [draft, initial])
  useEffect(() => {
    const timer = setTimeout(() => setChecked(to), 220)
    return () => clearTimeout(timer)
  }, [to])
  const valid = !!to && isBase58Address(to)
  const ready = valid && to === checked && to !== sender
  const destination = useQuery({
    queryKey: ['send-check', cluster, checked],
    enabled: ready,
    retry: false,
    refetchOnMount: 'always',
    queryFn: () => parseResponse(api.v1['send-check'].$get({ query: { cluster, to: checked } })),
  })
  const recent = useQuery({
    queryKey: ['recent-sends', cluster, sender],
    enabled: !!sender && verified,
    retry: false,
    refetchOnMount: 'always',
    queryFn: () => parseResponse(api.v1.activity.$get({ query: { cluster, address: sender!, filter: 'Sent' } })),
  })
  const previous = [
    ...new Set(
      (recent.data?.items ?? []).flatMap((item) => (item.receipt && item.receipt.payer === sender ? [item.receipt.recipient] : [])),
    ),
  ].slice(0, 5)
  const contact = saved.find((c) => c.address === to)
  const info = ready && destination.data?.value.to === to && destination.data.value.cluster === cluster ? destination.data.value : null
  const problem = !to
    ? ''
    : !valid
      ? 'Check the address. It must be a Solana wallet.'
      : sender === to
        ? 'Choose a wallet other than the one you’re sending from.'
        : !ready
          ? ''
          : destination.isError || destination.data?.stale || destination.isPaused
            ? 'Can’t verify the wallet. Reconnect and check again.'
            : !info
              ? ''
              : info.destinationKind === 'mint'
                ? 'This is a token mint. Ask for the recipient’s wallet address.'
                : info.destinationKind === 'token-account'
                  ? 'This is a token account. Enter the owner’s wallet address.'
                  : !info.destinationIsWallet
                    ? 'This address can’t receive a wallet transfer. Check with the recipient.'
                    : ''
  const safe = !!info && info.destinationIsWallet && !problem
  const known = previous.includes(to)
  const verdict =
    problem ||
    (!to
      ? 'Paste a wallet address or scan a QR code.'
      : !safe
        ? 'Checking the address…'
        : (known
            ? 'You’ve sent to this wallet before.'
            : !info.exists
              ? 'New address on this network. Confirm it with the recipient.'
              : contact
                ? 'Saved as ' + contact.name + '.'
                : 'Confirm the full wallet address with the recipient.') +
          (!info.hasTokenAccount ? ' This transfer opens a USDC account. Review the rent before sending.' : ''))
  const units = transferBase(amount)
  const short = !value.last && available != null && units > transferBase(available)
  const last = verified && value.last?.sender === sender ? value.last?.id : undefined
  // Choosing a wallet never waits for an address or amount: a guest can connect (or try a test wallet) first.
  const needsWallet = !last && (!sender || !verified)
  const disabled = busy || (!last && !needsWallet && (!safe || !units || short))
  function edit(change: Partial<Pick<SendDraft, 'amount' | 'to'>>) {
    if (lock.current) return
    const current = draft.get()
    setMessage('')
    if (change.to !== undefined) {
      change.to = change.to.trim().slice(0, 128)
      setName('')
      setNaming(false)
    }
    if ((change.to === undefined || change.to === current.to) && (change.amount === undefined || change.amount === current.amount)) return
    draft.set({ ...current, ...change, key: billKey(), last: null })
  }
  function toggleSaved() {
    if (!sender || !verified || !safe) return
    if (contact) {
      contacts.set(saved.filter((c) => c.address !== to))
      return
    }
    if (!naming) {
      setNaming(true)
      return
    }
    const label = name.trim()
    if (!label) return
    contacts.set([{ address: to, name: label }, ...saved.filter((c) => c.address !== to)])
    setName('')
    setNaming(false)
  }
  async function review() {
    if (disabled || lock.current) return
    if (last) {
      open(last)
      return
    }
    if (!sender || !verified) {
      setup()
      return
    }
    lock.current = true
    setBusy(true)
    setMessage('')
    try {
      const result = await parseResponse(
        api.v1.sends.$post(
          { json: { sender, recipient: to, cluster, usdcBase: String(units), fiatCurrency } },
          { headers: { 'Idempotency-Key': value.key } },
        ),
      )
      if (
        result.kind !== 'send' ||
        result.cluster !== cluster ||
        result.sender !== sender ||
        result.transferTo !== to ||
        result.usdcBase !== String(units) ||
        result.recipient !== shortAddress(to)
      )
        throw new Error('Transfer mismatch')
      if (draft.get().key !== value.key || latest.current.sender !== sender || latest.current.cluster !== cluster) {
        setMessage('Wallet or network changed. Check Activity for the transfer.')
        return
      }
      draft.set({ ...value, last: { id: result.id, sender } })
      open(result.id)
    } catch (error) {
      setMessage(sayProblem(error, 'Couldn’t open your transfer. Check the network and try again.'))
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  const action = last ? 'Open transfer' : !sender ? 'Connect wallet' : !verified ? 'Verify this wallet' : 'Review send'
  return {
    to,
    amount,
    saved,
    previous,
    contact,
    name,
    naming,
    busy,
    message,
    setName,
    setNaming,
    toggleSaved,
    edit,
    review,
    verdict,
    problem,
    action,
    disabled,
    valid: safe,
    reviewed: !!last,
    amountError:
      amount && !units ? 'Enter a positive USDC amount with up to six decimal places.' : short ? 'Not enough USDC in this wallet.' : '',
    exact: units ? usdcAmount(String(units)) : '',
    reset: () => {
      if (!lock.current) {
        draft.set(blankSend())
        setName('')
        setNaming(false)
        setMessage('')
      }
    },
    canRetry: ready && (destination.isError || destination.data?.stale || destination.isPaused),
    retry: () => void destination.refetch(),
  }
}
