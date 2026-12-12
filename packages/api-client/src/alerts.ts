import {
  alertKinds,
  alertLabels,
  alertBoundary,
  alertProduct,
  alertError,
  billKey,
  dateTime,
  precisePrice,
  AddressSchema,
  CLUSTERS,
  SKR_MINT,
  SOL_MINT,
  shortAddress,
  usdcNetwork,
  LOAN_ALERT_BUFFERS_PCT,
  alertRule,
  alertTarget,
  type AlertRule,
  type AlertSample,
  type AlertPoint,
  type FiatCurrency,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { useEffect, useState, useRef } from 'react'
import type { ApiClient, Queries } from './index'
import { sayProblem } from './problems'

const list = (api: ApiClient, wallet: string, event?: string) => parseResponse(api.v1.alerts.list.$get({ query: { wallet, event } }))
type History = Awaited<ReturnType<typeof list>>
export type AlertItem = History['items'][number]
export type AlertSeed = { asset?: string; vault?: number; id?: number; event?: string }
type Draft = { rule: AlertRule; intent: string; edit?: { id: string; version: number }; series?: AlertPoint[] }
type View = { locale: string; currency: FiatCurrency; fxRate: number | null }
const starter = (subject: string, currency: FiatCurrency, loan?: AlertSeed): Draft => ({
  rule:
    loan?.vault && loan.id
      ? {
          subject,
          kind: 'loan-health',
          comparator: 'below',
          frequency: 'repeat',
          currency: 'USD',
          vaultId: loan.vault,
          positionId: loan.id,
          threshold: '10',
        }
      : { subject, kind: 'price', comparator: 'above', frequency: 'once', currency, threshold: '' },
  intent: billKey(),
})
const assetRef = (ref: string) =>
  ref === 'solana' ? SOL_MINT : ref === 'usd-coin' ? CLUSTERS.mainnet.usdcMint : ref === 'seeker' ? SKR_MINT : ref
export function alertValue(rule: AlertRule, value: string, locale: string) {
  return rule.kind === 'top10'
    ? new Intl.NumberFormat(locale, { maximumFractionDigits: 8 }).format(Number(value)) + '%'
    : precisePrice(Number(value), 1, rule.currency, locale)
}
export function describeAlert(rule: AlertRule, sample: AlertSample | null, locale: string) {
  const label = alertLabels[rule.kind]
  const title = sample?.symbol || shortAddress(rule.subject)
  return {
    title,
    label,
    summary:
      rule.kind === 'loan-health'
        ? 'Loan #' + rule.positionId + ' · ' + rule.threshold + '% above liquidation'
        : label + ' ' + rule.comparator + ' ' + alertValue(rule, rule.threshold, locale),
  }
}
export function alertChart(points: AlertPoint[]) {
  const start = points[0],
    end = points.at(-1)
  if (!start || !end || points.length < 2 || Date.parse(end.at) <= Date.parse(start.at)) return null
  const values = points.flatMap((p) => [Number(p.value), Number(p.target)])
  const min = Math.min(...values),
    range = Math.max(...values) - min
  const x = (p: AlertPoint) => 6 + (288 * (Date.parse(p.at) - Date.parse(start.at))) / (Date.parse(end.at) - Date.parse(start.at))
  const y = (v: string) => (range ? 94 - (84 * (Number(v) - min)) / range : 52)
  const line = (k: 'target' | 'value') => points.map((p, i) => (i ? 'L' : 'M') + x(p).toFixed(2) + ' ' + y(p[k]).toFixed(2)).join(' ')
  return { value: line('value'), target: line('target'), y: y(end.value), start: start.at, end: end.at }
}
function useHistory(api: ApiClient, wallet: string, event?: string) {
  return useQuery({
    queryKey: ['alert-history', wallet, event],
    queryFn: () => list(api, wallet, event),
    enabled: !!wallet,
    retry: false,
    refetchInterval: 30000,
    gcTime: 0,
  })
}
export function useTradeOrigin(api: ApiClient, address: string, mint: string, locale: string, id?: string) {
  const history = useHistory(api, id ? address : '', id)
  const match = history.data?.events.find((e) => e.id === id && e.snapshot.sample.mint === mint && e.snapshot.rule.kind !== 'loan-health')
  if (!id || !address) return ''
  if (!match) return history.isLoading ? 'Looking up the alert…' : 'This alert is unavailable for this wallet.'
  const s = match.snapshot
  return (
    describeAlert(s.rule, s.sample, locale).summary +
    ' · Crossed at ' +
    alertValue(s.rule, s.to.value, locale) +
    ' · ' +
    dateTime(s.to.at, locale) +
    '. Quotes use current prices.'
  )
}
export function useAlerts(api: ApiClient, queries: Queries, wallet: string, view: View, seed: AlertSeed) {
  const { currency, locale } = view
  const [draft, setDraft] = useState<Draft | null>(() => (seed.asset ? starter(assetRef(seed.asset), currency, seed) : null))
  const [eventId, setEvent] = useState(seed.event)
  const history = useHistory(api, wallet, eventId)
  const [picking, pick] = useState(false)
  const [query, search] = useState('')
  const [term, setTerm] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [removing, remove] = useState('')
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query.trim()), 300)
    return () => clearTimeout(timer)
  }, [query])
  const remote = useQuery({ ...queries.search(term), enabled: picking && term === query.trim() && term.length >= 2 && term.length <= 80 })
  const hits = term === query.trim() && term.length >= 2 ? (remote.data?.hits ?? []) : []
  const quick = [
    { name: 'Solana', symbol: 'SOL', ref: SOL_MINT },
    { name: 'Seeker', symbol: 'SKR', ref: SKR_MINT },
    { name: 'USDC', symbol: 'USDC', ref: CLUSTERS.mainnet.usdcMint },
  ]
  const rows = history.data?.items ?? [],
    events = history.data?.events ?? []
  const event = events.find((e) => e.id === eventId)
  const snap = event?.snapshot,
    rule = draft?.rule ?? snap?.rule
  const target = alertTarget.safeParse(rule)
  const reading = useQuery({
    queryKey: ['alert-reading', wallet, target.data],
    enabled: !!wallet && target.success,
    queryFn: () => parseResponse(api.v1.alerts.reading.$post({ json: { wallet, target: target.data! } })),
    retry: 1,
    retryDelay: 2400,
    refetchInterval: 60000,
    gcTime: 0,
  })
  const sample = reading.data
  const latest = snap?.sample ?? sample
  const news = useQuery(queries.context(snap?.sample.coinId ?? '', snap?.to.at))
  const loan = rule?.kind === 'loan-health'
  const mint = latest?.mint ?? (rule && AddressSchema.safeParse(rule.subject).success ? rule.subject : '')
  const canSwap = !!mint && !usdcNetwork(mint) && !loan
  const format = (value: string) => (rule ? alertValue(rule, value, locale) : '')
  const invalid = rule && sample ? alertError(rule, sample) : ''
  const ready = !!draft && !!sample && !reading.isError && !invalid && !busy
  const boundary = rule && latest && alertRule.safeParse(rule).success ? alertBoundary(rule, latest) : ''
  const chartId = draft?.rule.kind === 'price' && sample?.source === 'CoinGecko' ? (sample.coinId ?? '') : ''
  const trend = useQuery(queries.chart(chartId, '1'))
  const mintTrend = useQuery(
    queries.mintChart(draft?.rule.kind === 'price' && sample?.mint && (!chartId || trend.isError) ? sample.mint : '', '1'),
  )
  const chartData = mintTrend.isEnabled ? mintTrend.data : trend.data
  const fx = rule?.currency === 'USD' ? 1 : rule?.currency === currency ? view.fxRate : null
  const timeline =
    boundary && fx && chartData
      ? (chartData.value.points ?? []).map(([at, usd]) => ({ at: new Date(at).toISOString(), value: String(usd * fx), target: boundary }))
      : []
  const observed = snap?.series ?? (boundary && !loan ? draft?.series?.map((p) => ({ ...p, target: boundary })) : undefined)
  const chart = alertChart(observed?.length && observed.length > 1 ? observed : timeline)
  const options = alertKinds.filter((k) =>
    loan ? k === 'loan-health' : k === 'price' || (k !== 'loan-health' && mint && mint !== SOL_MINT),
  )
  function back() {
    setDraft(null)
    pick(false)
    setEvent(undefined)
    setSaved(false)
    setError('')
    remove('')
    search('')
  }
  function patch(change: Partial<AlertRule>) {
    if (busy || !draft) return
    setError('')
    setDraft({ ...draft, rule: { ...draft.rule, ...change }, intent: billKey() })
  }
  function measure(kind: AlertRule['kind']) {
    if (!rule || rule.kind === kind || loan) return
    patch({ kind, threshold: '', subject: mint || rule.subject })
    setDraft((d) => (d ? { ...d, series: undefined } : null))
  }
  function relative(n: number) {
    if (!sample || !rule) return
    const exact = alertProduct(sample.value, 100 + n, 2)
    patch({
      threshold: exact
        .replace(/(\.\d{18})\d+$/, '$1')
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, ''),
      comparator: n > 0 ? 'above' : 'below',
    })
  }
  async function execute(action: () => Promise<unknown>, saving = false) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await action()
      back()
      setSaved(saving)
    } catch (e) {
      setError(sayProblem(e, 'Couldn’t update this alert. Check the rule and try again.'))
    } finally {
      pending.current = false
      setBusy(false)
      void history.refetch()
    }
  }
  const save = () => {
    if (ready && draft)
      void execute(
        () => parseResponse(api.v1.alerts.save.$post({ json: { wallet, rule: draft.rule, edit: draft.edit, intent: draft.intent } })),
        true,
      )
  }
  const change = ({ id, version }: AlertItem, action: 'pause' | 'resume' | 'remove') =>
    void execute(() => parseResponse(api.v1.alerts.change.$post({ json: { wallet, id, version, action } })))
  const edit = ({ rule, id, version, series }: AlertItem) => {
    back()
    setDraft({ rule, series, edit: { id, version }, intent: billKey() })
  }
  const start = () => {
    back()
    pick(true)
  }
  const choose = (ref: string) => {
    back()
    setDraft(starter(assetRef(ref), currency))
  }
  const open = (id: string) => {
    back()
    setEvent(id)
  }
  const problems = error || (reading.isError && rule ? sayProblem(reading.error, 'A current reading is unavailable.') : '')
  const shown = latest && rule ? describeAlert(rule, latest, locale) : undefined
  const unit = rule?.kind === 'top10' ? '%' : rule?.currency
  const name = rule?.kind === 'loan-health' ? 'Loan #' + rule.positionId : rule && alertLabels[rule.kind]
  const explanation = snap
    ? snap.rule.kind === 'loan-health'
      ? 'The oracle price reached the buffer above liquidation. Review collateral and debt before taking action.'
      : snap.rule.kind === 'top10'
        ? 'This is the share held by the ten largest accounts. A change can reflect transfers or a change in supply.'
        : snap.rule.kind === 'liquidity'
          ? 'This measures available pool liquidity. Lower liquidity can increase the price impact of a swap.'
          : 'The observed price crossed your threshold. Related news can provide context, but does not establish a cause.'
    : ''
  return {
    wallet,
    locale,
    name,
    shown,
    unit,
    options,
    buffers: LOAN_ALERT_BUFFERS_PCT,
    format,
    chart,
    chartStale: !observed?.length && !!chartData?.stale,
    boundary,
    loan,
    mint,
    canSwap,
    news,
    explanation,
    rule,
    sample,
    latest,
    reading,
    history,
    rows,
    events,
    event,
    eventId,
    snap,
    query,
    search,
    remote,
    hits,
    quick,
    picking,
    draft,
    removing,
    remove,
    problems,
    invalid,
    ready,
    busy,
    saved,
    back,
    save,
    change,
    edit,
    start,
    choose,
    open,
    patch,
    relative,
    measure,
  }
}
export type AlertCenter = ReturnType<typeof useAlerts>

export function alertLink(input: AlertSeed) {
  const seed: AlertSeed = {}
  if (input.event && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.event)) seed.event = input.event
  else if (input.asset && alertTarget.shape.subject.safeParse(input.asset).success) {
    seed.asset = input.asset
    if (
      input.id &&
      input.vault &&
      Number.isSafeInteger(+input.id) &&
      +input.id > 0 &&
      Number.isSafeInteger(+input.vault) &&
      +input.vault > 0
    ) {
      seed.id = +input.id
      seed.vault = +input.vault
    }
  }
  const query = Object.entries(seed)
    .map(([k, v]) => k + '=' + encodeURIComponent(String(v)))
    .join('&')
  return { seed, then: '/alerts' + (query ? '?' + query : '') }
}
