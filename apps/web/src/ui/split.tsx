import {
  createSplitBills,
  saveSplit,
  sayProblem,
  splitMessage,
  splitProblem,
  useSplit,
  type SplitDraft,
} from '@kanjo/api-client'
import {
  amountEntry,
  amountParts,
  blankDraft,
  fiatMinorToUsdcBase,
  formatUnits,
  money,
  newSplit,
  requestMinor,
  splitTotal,
  timeOnly,
  type Split,
} from '@kanjo/domain'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'

import { api } from '@/lib/api'
import type { useEntry } from '@/lib/bill-entry'
import { billStore, splits, useSplits } from '@/lib/bills'
import { LOCALE } from '@/lib/prefs'
import { billUrl, useShare } from '@/lib/share'
import { useDesktop } from '@/lib/view'

import { Facts, Moment } from './live-bill'
import { Icon } from './marks'
import { ClusterChip, Switch } from './parts'
import { Screen } from './screen'
import { Sheet } from './sheet'

/** The first letter of a name, or the friend's number until they have one. */
const initial = (name: string, index: number) =>
  /^Friend \d+$/.test(name) ? String(index + 1) : ([...name.trim()][0]?.toUpperCase() ?? String(index + 1))

/** One column: content, then its actions, docked on phones and under the content from 810 px. */
function SplitPage({
  title,
  chip,
  dock,
  children,
}: {
  title: string
  chip?: ReactNode
  dock?: ReactNode
  children: ReactNode
}) {
  const desktop = useDesktop()
  return (
    <Screen
      kind="pushed"
      title={title}
      tab="getpaid"
      back="/request"
      narrow
      actions={chip}
      dock={desktop ? null : dock}
    >
      <div className="bill-page desk-narrow">
        <div className="bill-main">{children}</div>
        {desktop && dock ? <div className="bill-dock">{dock}</div> : null}
      </div>
    </Screen>
  )
}

/** One person's amount. Equal until it is typed over; emptied, it is equal again. */
function ShareInput({
  minor,
  fixed,
  show,
  label,
  disabled,
  onChange,
}: {
  minor: bigint
  /** Typed by hand, so tapping it again edits that amount. */
  fixed: boolean
  show: (minor: bigint) => string
  label: string
  disabled: boolean
  onChange: (minor: bigint | null) => void
}) {
  /** What is being typed; null while the field only shows its amount. */
  const [text, setText] = useState<string | null>(null)
  return (
    <input
      className="split-share tnum"
      aria-label={label}
      title="Type a different amount"
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      value={text ?? show(minor)}
      placeholder={show(minor)}
      onFocus={(event) => {
        setText(fixed ? formatUnits(minor, 2) : '')
        const field = event.currentTarget
        requestAnimationFrame(() => field.select())
      }}
      onBlur={() => setText(null)}
      onChange={(event) => {
        const next = event.target.value
        if (!amountEntry.test(next)) return
        setText(next)
        onChange(next ? requestMinor(next) : null)
      }}
    />
  )
}

/** How many people share the bill, on the Get paid page: off, or 2 to 10 with you among them. */
export function SplitStepper({ split, disabled }: { split: SplitDraft; disabled: boolean }) {
  const friends = split.friends.length
  return (
    <div className="spread entry-split">
      <div>
        <span className="row-title">Split the bill</span>
        <span className="row-sub" aria-live="polite">
          {split.on
            ? (split.me ? 'You and ' : '') + friends + (friends === 1 ? ' friend' : ' friends')
            : 'Divide it with friends'}
        </span>
      </div>
      <div className="stepper">
        <button
          type="button"
          className="stepper-button"
          aria-label={split.least ? 'Stop splitting' : 'One person fewer'}
          disabled={disabled || !split.on}
          onClick={split.fewer}
        >
          <Icon name="minus" />
        </button>
        <span className={'step-value tnum' + (split.on ? '' : ' off')}>{split.on ? split.count : 'Off'}</span>
        <button
          type="button"
          className="stepper-button"
          aria-label={split.on ? 'One more person' : 'Split this bill'}
          disabled={disabled || split.full}
          onClick={split.add}
        >
          <Icon name="plus" />
        </button>
      </div>
    </div>
  )
}

/** Who shares the bill, and what each pays: a drawer over Get paid. Creates one link per friend. */
export function SplitSheet({
  open,
  onClose,
  split,
  b,
  total,
}: {
  open: boolean
  onClose: () => void
  split: SplitDraft
  b: ReturnType<typeof useEntry>
  total: bigint
}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const { currency, label } = b.draft
  const show = (minor: bigint | number) => money(Number(minor) / 100, currency, LOCALE)
  const links = split.friends.length
  const problem = splitProblem(split, show) || (b.quote ? failed : b.message)
  async function create() {
    if (busy || !b.address) return
    setBusy(true)
    setFailed('')
    const made = newSplit(
      { cluster: b.cluster, address: b.address, currency, label: label.trim() },
      split.mine,
      split.friends,
    )
    saveSplit(splits, made)
    try {
      await createSplitBills(api, splits, made.id)
    } catch (error) {
      // Whatever was created is saved, and the next page offers the rest. With none, stay here and say why.
      if (!splits.get().some((s) => s.id === made.id && s.people.some((person) => person.bill))) {
        splits.set(splits.get().filter((s) => s.id !== made.id))
        setFailed(sayProblem(error, 'Couldn’t create the links. Try again.'))
        setBusy(false)
        return
      }
    }
    const store = billStore(b.cluster, 'request')
    store.set({ ...blankDraft(currency), last: store.get().last })
    void navigate({ to: '/split/$id', params: { id: made.id } })
  }
  return (
    <Sheet open={open} locked={busy} onClose={onClose} title={'Split ' + show(total)}>
      <div className="split-sheet">
        <div>
          <div className="split-person">
            <span className={'avatar' + (split.me ? '' : ' neutral')}>{b.address?.slice(0, 2).toUpperCase()}</span>
            <span className="row-main">
              <span className="row-title">You</span>
              <span className="row-sub">
                {split.me ? (split.least ? 'Needs two people' : 'Your own share') : 'Not sharing the cost'}
              </span>
            </span>
            {split.me ? (
              <ShareInput
                minor={split.mine}
                fixed={split.mineFixed}
                show={show}
                label="Your share"
                disabled={busy}
                onChange={(minor) => split.setShare('me', minor)}
              />
            ) : null}
            <Switch
              on={split.me}
              label="Count me in"
              disabled={busy || (split.me && split.least)}
              onChange={split.setMe}
            />
          </div>
          {split.friends.map((friend, i) => (
            <div className="split-person" key={i}>
              <span className="avatar neutral">{initial(friend.typed, i)}</span>
              <input
                aria-label={'Name of friend ' + (i + 1)}
                placeholder="Add a name"
                value={friend.typed}
                maxLength={24}
                disabled={busy}
                autoComplete="off"
                onChange={(event) => split.rename(i, event.target.value)}
              />
              <ShareInput
                minor={friend.minor}
                fixed={friend.fixed}
                show={show}
                label={'Share of ' + friend.name}
                disabled={busy}
                onChange={(minor) => split.setShare(i, minor)}
              />
              {split.least ? null : (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={'Remove ' + friend.name}
                  disabled={busy}
                  onClick={() => split.remove(i)}
                >
                  <Icon name="minus" size="sm" />
                </button>
              )}
            </div>
          ))}
          {split.full ? null : (
            <button type="button" className="split-person split-add" disabled={busy} onClick={split.add}>
              <span className="avatar neutral">
                <Icon name="plus" />
              </span>
              <span className="row-title">Add a friend</span>
            </button>
          )}
        </div>
        <Facts
          rows={[
            { label: 'You collect', value: show(split.collect) },
            { label: 'Paid into', value: b.destination },
            {
              label: 'You get about',
              value:
                b.quote && b.rate && split.collect > 0n
                  ? formatUnits(fiatMinorToUsdcBase(split.collect, currency, b.rate), 6) + ' USDC'
                  : 'Waiting for a rate',
            },
            { label: 'Links work for', value: '15 minutes' },
          ]}
        />
        {problem ? (
          <p className="body-sm" role="alert">
            {problem}
          </p>
        ) : null}
        <button
          type="button"
          className="button"
          disabled={busy || !b.quote || !split.ready}
          onClick={() => void create()}
        >
          {busy ? <Icon name="spinner-gap" className="spin" /> : null}
          {'Create ' + links + (links === 1 ? ' link' : ' links')}
        </button>
        <p className="row-sub center">Names only go in the message you share.</p>
      </div>
    </Sheet>
  )
}

/** The figure inside the ring, with raised cents, sized so a long amount stays inside it. */
function RingAmount({ minor, currency }: { minor: number; currency: Split['currency'] }) {
  const parts = amountParts(minor / 100, { currency, locale: LOCALE })
  const whole = parts.symbol + parts.whole
  const size = Math.min(32, Math.floor(138 / (whole.length * 0.56 + parts.decimals.length * 0.34)))
  return (
    <strong className="amount tnum" aria-label={parts.label} style={{ fontSize: size }}>
      <span className="amount-whole">{whole}</span>
      {parts.decimals ? <span className="amount-dec">{parts.decimals}</span> : null}
    </strong>
  )
}

const RING = 194
const STROKE = 8

function SplitRing({
  people,
  share,
  children,
}: {
  people: { name: string; paid: boolean; index: number }[]
  share: number
  children: ReactNode
}) {
  const r = (RING - STROKE) / 2
  const length = 2 * Math.PI * r
  // Paid people sit along the filled part of the ring.
  const order = [...people].sort((a, b) => Number(b.paid) - Number(a.paid))
  return (
    <div className="split-ring" style={{ width: RING, height: RING }}>
      <svg viewBox={`0 0 ${RING} ${RING}`} aria-hidden="true">
        <circle cx={RING / 2} cy={RING / 2} r={r} className="split-track" strokeWidth={STROKE} fill="none" />
        <circle
          cx={RING / 2}
          cy={RING / 2}
          r={r}
          stroke="var(--ember)"
          strokeWidth={STROKE}
          fill="none"
          strokeDasharray={`${length * share} ${length}`}
        />
      </svg>
      <div>{children}</div>
      {order.map((person, i) => {
        const angle = ((i + 0.5) / order.length) * 2 * Math.PI
        return (
          <span
            key={person.index}
            aria-hidden="true"
            className={'avatar' + (person.paid ? '' : ' neutral')}
            style={{ left: RING / 2 + r * Math.sin(angle), top: RING / 2 - r * Math.cos(angle) }}
          >
            {initial(person.name, person.index)}
          </span>
        )
      })}
    </div>
  )
}

export function SplitGroup({ id }: { id: string }) {
  const split = useSplits().find((s) => s.id === id)
  const s = useSplit(api, splits, split)
  const only = s.open.length === 1 ? s.open[0] : undefined
  const [lost] = s.missing
  const what = only
    ? only.name + '’s link'
    : (s.open.length === 2 ? 'both' : 'all ' + s.open.length) + ' in one message'
  const all = useShare('Share ' + what, 'Copy ' + what)
  if (!split)
    return (
      <SplitPage
        title="Split bill"
        dock={
          <>
            <Link className="button" to="/activity">
              See your bills
            </Link>
            <Link className="button plain" to="/request">
              Get paid
            </Link>
          </>
        }
      >
        <Moment glyph="receipt" title="Split not found">
          Splits are kept in the browser that made them. Each friend’s bill is still in Activity.
        </Moment>
      </SplitPage>
    )
  const show = (minor: number | bigint) => money(Number(minor) / 100, split.currency, LOCALE)
  const message = (people: typeof s.people) => splitMessage(split, people, show, billUrl)
  return (
    <SplitPage
      title={s.done ? 'Everyone paid' : split.label || 'Split bill'}
      chip={<ClusterChip cluster={split.cluster} short />}
      dock={
        s.done ? (
          <Link className="button" to="/">
            Go to Home
          </Link>
        ) : s.open.length || s.missing.length ? (
          <>
            {s.open.length ? (
              <button className="button" onClick={() => all.share(message(s.open))}>
                {all.label}
              </button>
            ) : null}
            {s.missing.length ? (
              <button
                className={s.open.length ? 'button plain' : 'button'}
                disabled={s.busy}
                onClick={() => void s.renew()}
              >
                {s.busy ? <Icon name="spinner-gap" className="spin" /> : null}
                {s.missing.length === 1 && lost
                  ? 'Create a new link for ' + lost.name
                  : 'Create ' + s.missing.length + ' new links'}
              </button>
            ) : null}
          </>
        ) : undefined
      }
    >
      <SplitRing people={s.people} share={s.totalMinor ? s.paidMinor / s.totalMinor : 0}>
        <RingAmount minor={s.paidMinor} currency={split.currency} />
        <span className="row-sub tnum">of {show(s.totalMinor)}</span>
        <span className="row-sub tnum">
          {s.paid} of {s.people.length} paid
        </span>
      </SplitRing>
      <div>
        {s.people.map((person) => (
          <PersonRow
            key={person.index}
            person={person}
            amount={show(Number(person.minor))}
            message={message([person])}
            busy={s.busy}
            renew={() => void s.renew(person.index)}
          />
        ))}
      </div>
      {all.manual ? <p className="mono bill-address">{all.manual}</p> : null}
      <Facts
        rows={[
          { label: 'Whole bill', value: show(splitTotal(split)) },
          ...(split.mine === '0' ? [] : [{ label: 'Your share', value: show(Number(split.mine)) }]),
          ...(s.until ? [{ label: 'Links work until', value: timeOnly(s.until, LOCALE) }] : []),
        ]}
      />
      {s.problem ? (
        <p className="body-sm" role="alert">
          {s.problem}
        </p>
      ) : null}
    </SplitPage>
  )
}

function PersonRow({
  person,
  amount,
  message,
  busy,
  renew,
}: {
  person: ReturnType<typeof useSplit>['people'][number]
  amount: string
  message: string
  busy: boolean
  renew: () => void
}) {
  const { share, label } = useShare('Share', 'Copy')
  const body = (
    <>
      <span className={'avatar' + (person.paid ? '' : ' neutral')}>{initial(person.name, person.index)}</span>
      <span className="row-main">
        <span className="row-title">{person.name}</span>
        <span className="row-sub">{person.paid ? 'See receipt' : person.text}</span>
      </span>
      {person.paid ? (
        <span className="chip chip-paid">
          <Icon name="check" size="sm" />
          Paid
        </span>
      ) : (
        <span className="row-title tnum">{amount}</span>
      )}
    </>
  )
  return (
    <div className="split-row">
      {person.bill && !person.needsLink ? (
        <Link className="row flush" to="/r/$id" params={{ id: person.bill }}>
          {body}
        </Link>
      ) : (
        <button type="button" className="row flush" disabled={busy} onClick={renew}>
          {body}
        </button>
      )}
      {person.open ? (
        <button
          type="button"
          className="icon-button"
          aria-label={label + ' ' + person.name + '’s link'}
          onClick={() => share(message)}
        >
          <Icon name={label === 'Copied' ? 'check' : label === 'Copy' ? 'copy' : 'share-network'} />
        </button>
      ) : person.paid ? null : (
        // Keeps every amount on the same line when one row has no link to share.
        <span className="icon-button" aria-hidden="true" />
      )}
    </div>
  )
}
