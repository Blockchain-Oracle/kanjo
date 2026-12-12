import {
  billKey,
  dateTime,
  formatUnits,
  fromBase64,
  loanActions,
  loanChange,
  loanNames,
  percent,
  price,
  rawToShown,
  shortAddress,
  shownToRaw,
  toBase64,
  transferBase,
  WalletProblem,
  type FiatCurrency,
  type LoanAction,
  type LoanTerms,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useRef, useState } from 'react'
import type { ApiClient } from './index'
import { sayProblem, Unreachable } from './problems'
import type { SignPayment } from './payments'

const vaultList = (api: ApiClient) => parseResponse(api.v1.loans.vaults.$get())
const scope = (wallet: string) => ({ cluster: 'mainnet' as const, wallet })
const orderList = (api: ApiClient, wallet: string) => parseResponse(api.v1.loans.history.$get({ query: scope(wallet) }))
export type StockVault = Awaited<ReturnType<typeof vaultList>>['items'][number]
type Order = Awaited<ReturnType<typeof orderList>>['items'][number]
type View = { locale: string; currency: FiatCurrency; fxRate: number | null; hidden: boolean }
type Rows = [string, string][]
export const loanModes = loanActions.filter((a) => a !== 'borrow')
export const showUsdc = (raw: string) => formatUnits(BigInt(raw), 6) + ' USDC'
const sol = (s: string) => formatUnits(BigInt(s), 9) + ' SOL'
const stock = (v: LoanTerms, delta: string) => rawToShown(BigInt(delta) < 0n ? -BigInt(delta) : BigInt(delta), v.decimals, v.multiplier)
export const loanLabels = {
  ...loanNames,
  confirmed: 'Confirmed',
  checking: 'Checking balance changes',
  failed: 'Transaction failed',
  sent: 'Waiting for finality',
  expired: 'Expired',
  quoted: 'Review loan action',
  approving: 'Waiting for wallet',
}
export function loanTerms(v: StockVault, view: View) {
  const t = v.terms,
    p = (n: number) => percent(n, view.locale)
  const money = (n: string) => price(view.fxRate === null ? null : Number(n) * view.fxRate, view.currency, view.locale)
  const display = (n: string) => (view.currency === 'USD' || view.fxRate === null ? n + ' USDC' : money(n) + ' · ' + n + ' USDC')
  const terms: Rows = [
    ['Price per ' + v.symbol, display(v.price)],
    ['Variable annual rate', p(t.rate / 100)],
    ['Borrow limit', p(t.limit / 10)],
    ['Liquidation threshold', p(t.liquidation / 10)],
    ['Liquidation penalty', p(t.penalty / 100)],
    ['Minimum debt', showUsdc(t.minimum)],
    ['Available in vault', new Intl.NumberFormat(view.locale, { maximumFractionDigits: 6 }).format(Number(t.available) / 1e6) + ' USDC'],
  ]
  if (t.fee) terms.push(['Borrow fee', p(t.fee / 100)])
  return {
    terms,
    display,
    summary: p(t.limit / 10) + ' limit · ' + p(t.rate / 100) + ' variable APR',
    source: 'Jupiter Lend · ' + v.oracleName + ' · ' + dateTime(v.at, view.locale) + (v.stale ? ' · Out of date' : ''),
  }
}
export function useLoanVaults(api: ApiClient) {
  return useQuery({ queryKey: ['stock-vaults'], queryFn: () => vaultList(api), staleTime: 25000, refetchInterval: 60000, retry: false })
}
export function useLoans(api: ApiClient, wallet: string) {
  return useQuery({
    queryKey: ['stock-loans', wallet],
    enabled: !!wallet,
    queryFn: () => parseResponse(api.v1.loans.positions.$get({ query: scope(wallet) })),
    staleTime: 12000,
    refetchInterval: 60000,
    retry: false,
    gcTime: 0,
  })
}
export type LoanProps = { vaultId: number; positionId: number; wallet: string }
const pending = (o: Order) => ['sent', 'checking', 'approving'].includes(o.status)
type Draft = { mode: LoanAction; amount: string; all: boolean }
export const parseLoanDraft = (v: unknown): Draft | null => {
  const q = v as Draft
  return q &&
    loanActions.includes(q.mode) &&
    typeof q.amount === 'string' &&
    /^\d{0,14}(?:\.\d{0,18})?$/.test(q.amount) &&
    typeof q.all === 'boolean' &&
    (!q.all || (!q.amount && ['repay', 'withdraw'].includes(q.mode)))
    ? q
    : null
}
export const newLoanDraft = (positionId: number): Draft => ({ mode: positionId ? 'repay' : 'borrow', amount: '', all: false })
type Store = { use: () => Draft; get: () => Draft; set: (d: Draft) => void }
export function useLoanHistory(api: ApiClient, wallet: string) {
  return useQuery({
    queryKey: ['loan-history', wallet],
    enabled: !!wallet,
    queryFn: () => orderList(api, wallet),
    retry: false,
    gcTime: 0,
    refetchInterval: (q) => (q.state.data?.items.some(pending) ? 4000 : false),
  })
}
export function useLoanTicket(api: ApiClient, props: LoanProps, view: View, check: () => void, store: Store, now: number) {
  const { vaultId, positionId, wallet } = props,
    endpoint = api.v1.loans,
    client = useQueryClient(),
    locale = view.locale
  const draft = store.use()
  const [selected, select] = useState<Order>(),
    [message, say] = useState(''),
    [busy, work] = useState(false)
  const lock = useRef(false)
  const account = useQuery({
    queryKey: ['loan-account', wallet, vaultId, positionId],
    enabled: !!wallet,
    queryFn: () =>
      parseResponse(endpoint.account.$get({ query: { ...scope(wallet), vaultId: String(vaultId), positionId: String(positionId) } })),
    retry: false,
    gcTime: 0,
    refetchInterval: 45000,
  })
  const history = useLoanHistory(api, wallet)
  const list = history.data?.items ?? []
  const matches = (o: Order) =>
    o.wallet === wallet &&
    o.cluster === 'mainnet' &&
    o.review.vaultId === vaultId &&
    (o.review.positionId === positionId || (o.review.nftId === positionId && o.status === 'confirmed'))
  const outstanding = list.find(pending)
  const active = outstanding && matches(outstanding) ? outstanding : undefined
  const order = active ?? (selected && matches(selected) ? (list.find((o) => o.id === selected.id && matches(o)) ?? selected) : undefined)
  const q = order?.review,
    receipt = order?.receipt
  const a = account.data,
    v = q?.vault ?? a?.vault,
    terms = v?.terms
  const last = list.find((o) => o.status === 'confirmed')?.id
  useEffect(() => {
    if (last)
      for (const queryKey of [
        ['holdings', 'mainnet', wallet],
        ['stock-loans', wallet],
        ['loan-account', wallet],
        ['basket-positions', wallet],
      ])
        void client.invalidateQueries({ queryKey })
  }, [last, client, wallet])
  const unavailableMode =
    positionId &&
    a &&
    ((draft.mode === 'repay' && a.balances.debt === '0') || (['more', 'withdraw'].includes(draft.mode) && a.balances.supply === '0'))
  const { mode, amount, all } = unavailableMode
    ? { mode: a.balances.debt === '0' ? ('withdraw' as const) : ('add' as const), amount: '', all: false }
    : draft
  const stockMode = mode === 'add' || mode === 'withdraw'
  const precision = stockMode ? (terms?.decimals ?? 8) : 6
  const value =
    all || !amount || !/^\d+(?:\.\d+)?$/.test(amount) || !terms
      ? 0n
      : stockMode
        ? shownToRaw(amount, precision, terms.multiplier)
        : transferBase(amount)
  const current = a ? loanChange(a.vault.terms, a.balances, mode, value, all) : undefined
  const change = q?.change ?? current
  const cost = q ? sol(receipt?.fee ?? q.fee) : ''
  const seconds = q ? Math.max(0, Math.ceil((Date.parse(q.expiresAt) - Math.max(Date.now(), now)) / 1000)) : 0
  const problem = !a ? '' : a.vault.stale ? 'Waiting for a current oracle price.' : (current?.problem ?? '')
  const unit = stockMode ? (v?.symbol ?? 'shares') : 'USDC'
  const isClose = mode === 'repay' || mode === 'withdraw'
  const target = mode === 'repay' ? 'Repay all' : mode === 'withdraw' ? 'Withdraw all' : ''
  const reset = (mode: LoanAction) => {
    if (!lock.current) {
      say('')
      select(undefined)
      store.set({ mode, amount: '', all: false })
    }
  }
  const edit = (value: string) => {
    const input = value.trim().replace(',', '.').replace(/^\./, '0.')
    if (!lock.current && /^\d{0,14}(?:\.\d{0,18})?$/.test(input) && (input.split('.')[1]?.length ?? 0) <= precision) {
      say('')
      store.set({ mode, amount: input, all: false })
    }
  }
  async function run(fn: () => Promise<void>) {
    if (!wallet || lock.current || outstanding || history.isError) return
    work(true)
    say('')
    lock.current = true
    try {
      check()
      await fn()
    } catch (e) {
      say(sayProblem(e, 'The loan action was interrupted. Check this loan before trying again.'))
    } finally {
      await history.refetch()
      lock.current = false
      work(false)
    }
  }
  const review = () =>
    run(async () => {
      if (!a || problem || account.isError) return
      const order = await parseResponse(
        endpoint.prepare.$post({ json: { ...scope(wallet), vaultId, positionId, amount, action: mode, all, intent: billKey() } }),
      )
      check()
      if (
        !matches(order) ||
        order.review.positionId !== positionId ||
        order.review.action !== mode ||
        order.review.amount !== amount ||
        order.review.all !== all ||
        order.review.mint !== a.vault.mint
      )
        throw new WalletProblem('Review the updated loan terms.')
      select(order)
    })
  const approve = async (sign: SignPayment) => {
    if (!order || !q || order.status !== 'quoted' || seconds <= 0 || !matches(order)) return
    const id = order.id
    await run(async () => {
      const response = await parseResponse(endpoint.approve.$post({ json: { ...scope(wallet), id, hash: order.hash } }))
      if (JSON.stringify(response.order) !== JSON.stringify(order) || Date.parse(q.expiresAt) <= Date.now())
        throw new WalletProblem('The review expired. Check a fresh quote.')
      check()
      const transaction = toBase64(await sign(fromBase64(response.transaction)))
      for (let i = 0; ; i++) {
        check()
        try {
          select(await parseResponse(endpoint.signed.$post({ json: { ...scope(wallet), id, transaction } })))
          break
        } catch (e) {
          if (i || !(e instanceof Unreachable)) throw e
        }
      }
      store.set(newLoanDraft(positionId))
    })
  }
  const summary = v ? loanTerms(v, view) : null
  const detail: Rows = [],
    estimate: Rows = []
  const show = (n: string) => (view.hidden && !q ? '••••' : n)
  const before = change?.before
  const after = change && (!problem || q) ? change.after : before
  const ratio = (n: number | null) => (n == null ? 'No collateral' : percent(n / 100, locale))
  const action = q?.action ?? mode
  if (v && terms && before && after && summary) {
    if (!q && a) {
      detail.push(['Available', show(a.shown + ' ' + v.symbol)], ['Wallet USDC', show(showUsdc(a.balances.usdc))])
      if (positionId) detail.push(['Locked', show(a.locked + ' ' + v.symbol)], ['Current debt', show(before.debt + ' USDC')])
      else detail.push(['Collateral to lock', show(a.shown + ' ' + v.symbol)])
      if (mode === 'borrow' || mode === 'more')
        detail.push([
          'Borrowing room',
          show(showUsdc(mode === 'more' ? before.room : loanChange(terms, a.balances, 'borrow', 0n, false).after.room)),
        ])
    }
    if (q) {
      const ds = receipt?.stockDelta ?? q.previewStock,
        du = receipt?.usdcDelta ?? q.previewUsdc
      detail.push(['Wallet', shortAddress(wallet)], ['Vault / position', v.id + ' / ' + q.nftId])
      if (BigInt(ds))
        detail.push([
          BigInt(ds) > 0n ? (receipt ? 'Stock returned' : 'Stock to return') : receipt ? 'Stock locked' : 'Stock to lock',
          stock(terms, ds) + ' ' + v.symbol,
        ])
      if (BigInt(du))
        detail.push([
          BigInt(du) > 0n ? (receipt ? 'USDC received' : 'You receive') : q.all && !receipt ? 'Estimated repayment' : 'Repayment',
          showUsdc(String(BigInt(du) < 0n ? -BigInt(du) : BigInt(du))),
        ])
      detail.push(['Network fee', cost], ['Account setup', sol(receipt?.setup ?? q.setup)])
      if (receipt) detail.push(['Finalized slot', receipt.slot])
    }
    if ((q?.all ?? all) && action === 'repay' && !receipt) detail.push(['Balance needed', showUsdc(q?.reserve ?? before.reserve)])
    estimate.push(
      ['Loan to value', show(ratio(before.ltvBps) + (before.ltvBps === after.ltvBps ? '' : ' → ' + ratio(after.ltvBps)))],
      [q || !problem ? 'Estimated debt after' : 'Debt', show(after.debt + ' USDC')],
      ['Annual interest at this rate', show(after.yearly + ' USDC')],
    )
    if (after.liquidationPrice) estimate.push(['Liquidation price', show(summary.display(after.liquidationPrice))])
    if (after.bufferBps !== null) estimate.push(['Price drop to threshold', show(percent(Math.max(0, after.bufferBps) / 100, locale))])
  }
  const error =
    message ||
    (history.isError
      ? 'Loan history unavailable. Try again.'
      : outstanding && !active
        ? 'Another loan action is pending. Open that loan to check it.'
        : account.error && !order
          ? sayProblem(account.error, 'Couldn’t load the selected position. Check your wallet and try again.')
          : '')
  const disabled = busy || history.isError || history.isLoading || !!outstanding
  const showProblem =
    amount || all || a?.vault.stale || (mode === 'borrow' && a?.balances.free === '0') || (mode === 'repay' && a?.balances.debt === '0')
  return {
    v,
    a,
    mode,
    order,
    receipt,
    action,
    summary,
    detail,
    estimate,
    after,
    amount,
    all,
    unit,
    isClose,
    target,
    edit,
    reset,
    review,
    approve,
    seconds,
    busy,
    disabled,
    error,
    problem: showProblem ? problem : '',
    canReview: !!a && !account.isError && !problem && !disabled,
    waiting: !!active,
    loading: account.isLoading && !q,
    health: after?.health,
    ratio: after?.ltvBps,
    close: () => reset(positionId ? 'repay' : 'borrow'),
    toggle: () => {
      if (!lock.current && isClose) {
        say('')
        store.set({ mode, amount: '', all: !all })
      }
    },
    retry: () => {
      say('')
      void account.refetch()
      void history.refetch()
    },
    history: list
      .filter((o) => matches(o) && !['quoted', 'expired'].includes(o.status))
      .map((o) => ({
        id: o.id,
        title: loanNames[o.review.action] + ' · ' + loanLabels[o.status],
        time: dateTime(o.at, locale),
        open: () => {
          if (!lock.current) {
            say('')
            select(o)
          }
        },
      })),
  }
}

export function useRecentLoans(api: ApiClient, wallet: string, view: View) {
  const h = useLoanHistory(api, wallet)
  const records = (h.data?.items ?? []).filter(
    (o) => o.cluster === 'mainnet' && o.wallet === wallet && !['expired', 'quoted'].includes(o.status),
  )
  return {
    error: h.isError,
    retry: () => void h.refetch(),
    items: records.map((o) => {
      const q = o.review,
        r = o.receipt,
        ds = BigInt(r?.stockDelta ?? '0'),
        du = BigInt(r?.usdcDelta ?? '0')
      const moves = [
        ds ? (ds > 0n ? '+' : '−') + stock(q.vault.terms, String(ds)) + ' ' + q.vault.symbol : '',
        du ? (du > 0n ? '+' : '') + showUsdc(String(du)) : '',
        r ? sol(r.fee) + ' fee' : '',
        r ? sol(r.setup) + ' setup' : '',
      ]
        .filter(Boolean)
        .join(' · ')
      return {
        id: o.id,
        title: loanLabels[q.action] + ' · ' + loanLabels[o.status],
        line: q.vault.symbol + ' #' + q.nftId + ' · ' + dateTime(r?.time ?? o.at, view.locale),
        moves: view.hidden && moves ? 'Balances hidden' : moves,
        vault: q.vaultId,
        position: q.positionId,
        waiting: pending(o),
        signature: r?.signature,
      }
    }),
  }
}
