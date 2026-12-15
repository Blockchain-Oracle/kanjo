import { useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { parseResponse } from 'hono/client'
import { SPLIT_MAX, billKey, splitShares, splitTotal, type Split } from '@kanjo/domain'
import { sayProblem } from './problems'
import type { ApiClient } from './index'

type Store = { get: () => Split[]; set: (next: Split[]) => void }

export const saveSplit = (store: Store, split: Split) => store.set([split, ...store.get().filter((s) => s.id !== split.id)])

/** Asks for each person’s bill in turn and saves every answer at once, so a dropped connection keeps what exists. */
export async function createSplitBills(api: ApiClient, store: Store, id: string) {
  for (let i = 0; ; i++) {
    const split = store.get().find((s) => s.id === id)
    const person = split?.people[i]
    if (!split || !person) return
    if (person.bill) continue
    const bill = await parseResponse(
      api.v1.requests.$post(
        {
          json: {
            kind: 'request',
            cluster: split.cluster,
            recipient: split.address,
            fiatCurrency: split.currency,
            fiatMinor: person.minor,
            label: split.label,
          },
        },
        { headers: { 'Idempotency-Key': person.key } },
      ),
    )
    edit(store, id, i, { bill: bill.id })
  }
}

function edit(store: Store, id: string, index: number, change: Partial<Split['people'][number]>) {
  store.set(
    store.get().map((s) =>
      s.id === id
        ? {
            ...s,
            people: s.people.map((p, i) => (i === index ? { ...p, ...change } : p)),
          }
        : s,
    ),
  )
}

/** A typed share counts only for the bill it was typed against: change the amount and it is equal again. */
type Typed = { of: bigint; minor: bigint }
type Friend = { name: string; typed?: Typed }

/**
 * Who shares the bill being typed, before any link exists. You are the first person unless you say
 * otherwise, as in every app that splits a bill: you paid, so your friends owe the rest. Shares are
 * equal until someone's amount is typed.
 */
export function useSplitDraft(total: bigint) {
  /** One entry per friend, blank until named. None means one ordinary bill. */
  const [list, setList] = useState<Friend[]>([])
  const [me, setMe] = useState(true)
  const [own, setOwn] = useState<Typed>()
  const count = list.length + (me ? 1 : 0)
  const fixed = (typed?: Typed) => (typed?.of === total ? typed.minor : null)
  const typed = [...(me ? [fixed(own)] : []), ...list.map((friend) => fixed(friend.typed))]
  const { minor, left } = splitShares(total, typed)
  const friends = list.map((friend, i) => ({
    typed: friend.name,
    name: friend.name.trim() || 'Friend ' + (i + 1),
    minor: minor[i + (me ? 1 : 0)] ?? 0n,
    fixed: fixed(friend.typed) !== null,
  }))
  const least = minor.at(-1) ?? 0n
  function clear() {
    setList([])
    setMe(true)
    setOwn(undefined)
  }
  const change = (index: number, next: Partial<Friend>) => setList((now) => now.map((old, i) => (i === index ? { ...old, ...next } : old)))
  const typing = (amount: bigint | null) => (amount === null ? undefined : { of: total, minor: amount })
  return {
    on: list.length > 0,
    count,
    friends,
    me,
    mine: me ? (minor[0] ?? 0n) : 0n,
    mineFixed: me && fixed(own) !== null,
    /** What each person pays while shares are equal. Uneven cents make it an "about". */
    each: least,
    even: minor[0] === least,
    /** Someone's amount was typed. */
    custom: typed.some((amount) => amount !== null),
    left,
    /** Every friend owes something and the shares add up to the bill. */
    ready: left === 0n && friends.every((friend) => friend.minor > 0n),
    collect: friends.reduce((sum, friend) => sum + friend.minor, 0n),
    full: list.length >= SPLIT_MAX - 1,
    /** Two people are the fewest that can share. */
    least: count <= 2,
    add: () => setList((now) => (now.length >= SPLIT_MAX - 1 ? now : [...now, { name: '' }])),
    /** Takes the last friend off; below two people it is one bill again. */
    fewer: () => (count <= 2 ? clear() : setList((now) => now.slice(0, -1))),
    remove: (index: number) => setList((now) => now.filter((_, i) => i !== index)),
    rename: (index: number, name: string) => change(index, { name }),
    /** Gives one friend, or you, an amount of their own. Null makes it an equal share again. */
    setShare: (index: number | 'me', amount: bigint | null) =>
      index === 'me' ? setOwn(typing(amount)) : change(index, { typed: typing(amount) }),
    setMe,
    clear,
  }
}
export type SplitDraft = ReturnType<typeof useSplitDraft>

type Show = (minor: bigint | number) => string

/** One line under the bill's amount: how it is shared. */
export const splitSummary = (split: SplitDraft, show: Show) =>
  split.count + ' people · ' + (split.custom ? 'different amounts' : (split.even ? '' : 'about ') + show(split.each) + ' each')

/** Why links can't be made yet, or nothing. */
export const splitProblem = (split: SplitDraft, show: Show) =>
  split.left > 0n
    ? show(split.left) + ' of the bill is still to share.'
    : split.left < 0n
      ? 'That’s ' + show(-split.left) + ' more than the bill.'
      : split.ready
        ? ''
        : 'Every friend needs an amount above zero.'

/** What a friend reads: their share, of what, and the link to pay it. */
export function splitMessage(
  split: Split,
  people: { name: string; minor: string; bill: string | null }[],
  show: Show,
  url: (id: string) => string,
) {
  const total = show(splitTotal(split))
  const lines = people.map((person) => {
    const named = people.length > 1 || !/^Friend \d+$/.test(person.name)
    return (
      (named ? person.name + ', your' : 'Your') +
      ' share of ' +
      total +
      ' is ' +
      show(Number(person.minor)) +
      ':\n' +
      url(person.bill ?? '')
    )
  })
  return [split.label, ...lines].filter(Boolean).join('\n\n')
}

/** Live state of one split. `split` comes from the device’s store, each bill’s status from the API. */
export function useSplit(api: ApiClient, store: Store, split: Split | undefined) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const bills = useQueries({
    queries: (split?.people ?? []).map((person) => ({
      queryKey: ['request', person.bill],
      queryFn: () => parseResponse(api.v1.requests[':id'].$get({ param: { id: person.bill ?? '' } })),
      enabled: !!person.bill,
      refetchInterval: 8000,
      retry: false,
    })),
  })
  const people = (split?.people ?? []).map((person, i) => {
    const bill = bills[i]?.data
    // The server closes a late bill within a minute; the link has already stopped working.
    const late = bill?.status === 'open' && Date.parse(bill.expiresAt) <= (bills[i]?.dataUpdatedAt ?? 0)
    const status = late ? 'expired' : bill?.status
    const closed = status === 'expired' || status === 'cancelled'
    return {
      ...person,
      index: i,
      status,
      paid: status === 'paid',
      /** No link yet, or one that can’t be paid any more. */
      needsLink: !person.bill || closed,
      open: !!person.bill && !closed && status !== 'paid',
      expiresAt: bill?.expiresAt,
      text: !person.bill
        ? 'No link yet · Make one'
        : status === 'paid'
          ? 'Paid'
          : status === 'checking'
            ? 'Checking payment'
            : status === 'paying'
              ? 'Approving now'
              : status === 'underpaid'
                ? 'Partly paid'
                : status === 'expired'
                  ? 'Expired · Make a new link'
                  : status === 'cancelled'
                    ? 'Cancelled · Make a new link'
                    : bills[i]?.isError
                      ? 'Couldn’t check'
                      : status
                        ? 'Not paid · Show QR'
                        : 'Checking…',
    }
  })
  const paid = people.filter((p) => p.paid)
  const sum = (list: typeof people) => list.reduce((n, p) => n + Number(p.minor), 0)

  /** New links, at today’s rate, for everyone whose link is missing or closed, or for one of them. */
  async function renew(only?: number) {
    if (!split || busy) return
    setBusy(true)
    setProblem('')
    try {
      for (const person of people)
        if (person.needsLink && person.bill && (only === undefined || only === person.index))
          edit(store, split.id, person.index, { bill: null, key: billKey(), past: [...(person.past ?? []), person.bill].slice(-20) })
      await createSplitBills(api, store, split.id)
    } catch (e) {
      setProblem(sayProblem(e, 'Couldn’t create every link. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return {
    people,
    paid: paid.length,
    paidMinor: sum(paid),
    totalMinor: sum(people),
    done: people.length > 0 && paid.length === people.length,
    missing: people.filter((p) => p.needsLink),
    open: people.filter((p) => p.open),
    /** When the first link still open stops working. */
    until: people
      .flatMap((p) => (p.open && p.expiresAt ? [p.expiresAt] : []))
      .sort()
      .at(0),
    renew,
    busy,
    problem,
  }
}
