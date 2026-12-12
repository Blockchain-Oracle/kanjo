import {
  billKey,
  Recipe,
  BasketDraft,
  equalWeights,
  BASKET_MAX_LEGS,
  PublicIdSchema,
  shortAddress,
  percent,
  dateTime,
  type BasketLeg,
} from '@kanjo/domain'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, useMemo } from 'react'
import { parseResponse } from 'hono/client'
import { sayProblem } from './problems'
import type { ApiClient } from './index'

const blank = (): BasketDraft => ({ name: '', legs: [], key: billKey() })
const parse = (v: unknown) => BasketDraft.safeParse(v).data ?? null
type MakeStore = (
  key: string,
  fallback: () => BasketDraft,
  restore: typeof parse,
) => { use: () => BasketDraft; get: () => BasketDraft; set: (v: BasketDraft) => void }
const savedList = (api: ApiClient, wallet: string) => parseResponse(api.v1.baskets.saved.$get({ query: { wallet, cluster: 'mainnet' } }))
export type SavedBasket = Awaited<ReturnType<typeof savedList>>['items'][number]
const universe = (api: ApiClient) => parseResponse(api.v1.baskets.universe.$get())
export type Stock = Awaited<ReturnType<typeof universe>>['value'][number]
export function useBaskets(api: ApiClient, stored: MakeStore, wallet: string, locale: string, sharedId?: string, resume?: string) {
  const client = useQueryClient(),
    resource = api.v1.baskets
  const guest = useMemo(() => stored('kanjo.basket.guest', blank, parse), [stored])
  const draft = useMemo(() => (wallet ? stored('kanjo.basket.' + wallet, blank, parse) : guest), [stored, wallet, guest])
  const d = draft.use()
  const [search, filter] = useState('')
  const [mode, show] = useState<'pick' | 'edit' | 'preview'>(sharedId || resume ? 'preview' : 'pick')
  const [days, range] = useState<'30' | '365'>('30')
  const [limit, showMore] = useState(10)
  const [busy, work] = useState(false),
    [error, setError] = useState('')
  const [opened, choose] = useState<SavedBasket>()
  const shared = useQuery({
    queryKey: ['basket-link', sharedId],
    enabled: !!sharedId && PublicIdSchema.safeParse(sharedId).success,
    queryFn: () => parseResponse(resource.shared[':id'].$get({ param: { id: sharedId! } })),
    retry: false,
    gcTime: 0,
  })
  const list = useQuery({
    queryKey: ['saved-baskets', wallet],
    queryFn: () => savedList(api, wallet),
    enabled: !!wallet && !sharedId,
    gcTime: 0,
    retry: false,
  })
  const market = useQuery({ queryKey: ['basket-stocks'], queryFn: () => universe(api), staleTime: 120000, retry: false })
  const stocks = market.data?.value ?? []
  const lookup = (mint: string) => stocks.find((c) => c.mint === mint)
  const restore = () => {
    const g = guest.get()
    return resume && g.key === resume ? g : null
  }
  const fromGuest = wallet && resume ? restore() : null
  useEffect(() => {
    if (!fromGuest) return
    draft.set(fromGuest)
    guest.set(blank())
  }, [fromGuest, guest, draft])
  const active = sharedId ? shared.data : (opened ?? fromGuest ?? d)
  const legs = active?.legs ?? []
  const total = legs.reduce((sum, l) => sum + l.weight, 0)
  const title = active?.name.trim() || legs.map((l) => lookup(l.mint)?.symbol ?? shortAddress(l.mint)).join(' + ')
  const recipe = Recipe.safeParse({ name: title, legs }).data
  const retired = legs.some((l) => lookup(l.mint)?.id !== l.id)
  const problem =
    legs.length === 0
      ? 'Choose up to five xStocks.'
      : retired
        ? 'A stock is no longer listed under this mint. Remove it or check the issuer.'
        : legs.some((l) => l.weight <= 0)
          ? 'Every stock needs a positive weight.'
          : total !== 100
            ? 'Weights must add up to 100%.'
            : !recipe
              ? 'Check the basket name and stock selection.'
              : ''
  const b = legs.map((l) => l.id + ':' + l.weight).join(',')
  const history = useQuery({
    queryKey: ['basket-history', days, b],
    enabled: mode === 'preview' && !!recipe && !retired,
    queryFn: () => parseResponse(resource.history.$get({ query: { days, b } })),
    retry: false,
    staleTime: 300000,
  })
  const points = history.data?.value.points ?? []
  const change = points.length ? percent((points.at(-1)![1] / points[0]![1] - 1) * 100, locale, { signed: true }) : null
  const span = history.data ? dateTime(history.data.value.start, locale) + ' – ' + dateTime(history.data.value.end, locale) : ''
  const q = search.trim().toLowerCase()
  const matches = stocks.filter((c) => !q || [c.symbol, c.id, c.name, c.mint].some((v) => v.toLowerCase().includes(q)))
  const update = (patch: Partial<BasketDraft>) => {
    if (busy) return
    choose(undefined)
    setError('')
    draft.set({ ...d, ...patch, key: billKey() })
  }
  function toggle(c: Stock) {
    const included = d.legs.some((l) => l.mint === c.mint)
    if (!included && d.legs.length >= BASKET_MAX_LEGS) return
    const next = included ? d.legs.filter((l) => l.mint !== c.mint) : [...d.legs, { id: c.id, mint: c.mint, weight: 0 }]
    const previous = d.legs.length ? equalWeights(d.legs.length) : []
    const automatic = d.legs.every((l, i) => l.weight === previous[i])
    const even = next.length ? equalWeights(next.length) : []
    update({ legs: automatic ? next.map((l, i) => ({ ...l, weight: even[i]! })) : next })
  }
  function weight(mint: string, value: string) {
    if (/^\d{0,3}$/.test(value) && Number(value) <= 100)
      update({ legs: d.legs.map((l) => (l.mint === mint ? { ...l, weight: Number(value) } : l)) })
  }
  function split() {
    if (d.legs.length) {
      const w = equalWeights(d.legs.length)
      update({ legs: d.legs.map((l, i) => ({ ...l, weight: w[i]! })) })
    }
  }
  function copy() {
    if (!active) return
    draft.set({ name: active.name, legs, key: billKey() })
    choose(undefined)
    setError('')
    show('edit')
    return draft.get().key
  }
  function open(row: SavedBasket) {
    choose(row)
    setError('')
    show('preview')
  }
  async function save() {
    if (busy || !wallet || !recipe || problem || sharedId) return
    work(true)
    setError('')
    try {
      const row = await parseResponse(resource.save.$post({ json: { wallet, cluster: 'mainnet', recipe, intent: d.key } }))
      await client.invalidateQueries({ queryKey: ['saved-baskets', wallet] })
      open(row)
    } catch (e) {
      setError(sayProblem(e, 'Couldn’t save this basket. Your draft is still here.'))
    } finally {
      work(false)
    }
  }
  async function share(enabled: boolean) {
    if (!opened || busy || !wallet) return
    work(true)
    setError('')
    try {
      const next = await parseResponse(resource.share.$post({ json: { wallet, cluster: 'mainnet', id: opened.id, enabled } }))
      choose(next)
      await client.invalidateQueries({ queryKey: ['saved-baskets', wallet] })
    } catch (e) {
      setError(sayProblem(e, 'Couldn’t update sharing. Check again.'))
    } finally {
      work(false)
    }
  }
  const rows = legs.map((l) => ({ ...l, stock: lookup(l.mint) }))
  const unavailable = !!sharedId && !shared.isLoading && (!shared.data || shared.isError)
  return {
    d,
    title,
    total,
    problem,
    stockRows: matches.slice(0, limit),
    rows,
    search,
    filter,
    toggle,
    weight,
    split,
    canAdd: legs.length < BASKET_MAX_LEGS,
    more: matches.length > limit ? () => showMore(limit + 15) : null,
    market,
    history,
    change,
    span,
    points,
    days,
    range,
    unavailable,
    loading: market.isLoading || shared.isLoading,
    share,
    opened,
    open,
    sharedId,
    copy,
    mode,
    show,
    save,
    busy,
    error,
    saved: list.data?.items ?? [],
    saveFailed: list.isError,
    name: (name: string) => update({ name }),
    remove: (l: BasketLeg) => update({ legs: legs.filter((t) => t.mint !== l.mint) }),
    home: () => {
      choose(undefined)
      show('pick')
      filter('')
      setError('')
    },
    reset: () => {
      update(blank())
      show('pick')
      filter('')
    },
    then: '/basket?resume=' + d.key,
  }
}
