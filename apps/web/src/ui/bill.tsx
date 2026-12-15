import { splitSummary, useSplitDraft } from '@kanjo/api-client'
import {
  FIAT_CURRENCIES,
  currencyName,
  isFiatCurrency,
  lockedFiat,
  money,
  requestMinor,
  splitTotal,
  statusText,
  type BillKind,
  type FiatCurrency,
} from '@kanjo/domain'
import { Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { useEntry } from '@/lib/bill-entry'
import { useSplits } from '@/lib/bills'
import { LOCALE } from '@/lib/prefs'
import { useDesktop } from '@/lib/view'

import { Facts, Line } from './live-bill'
import { Flag, Icon } from './marks'
import { Amount, ClusterChip, PriceCredit, Row } from './parts'
import { GetPaidSwitch, Screen } from './screen'
import { Sheet } from './sheet'
import { SplitSheet, SplitStepper } from './split'

function CurrencyPick({
  currency,
  disabled,
  onChange,
}: {
  currency: FiatCurrency
  disabled: boolean
  onChange: (next: FiatCurrency) => void
}) {
  return (
    <label className="currency-chip">
      <Flag currency={currency} size={22} />
      {currency}
      <Icon name="caret-down" size="sm" />
      <select
        aria-label="Request currency"
        value={currency}
        disabled={disabled}
        onChange={(event) => {
          if (isFiatCurrency(event.target.value)) onChange(event.target.value)
        }}
      >
        {FIAT_CURRENCIES.map((code) => (
          <option key={code} value={code}>
            {currencyName(code, LOCALE)} · {code}
          </option>
        ))}
      </select>
    </label>
  )
}

export function BillEntry({ kind }: { kind: BillKind }) {
  const navigate = useNavigate()
  const desktop = useDesktop()
  const b = useEntry(kind)
  const total = requestMinor(b.draft.amount)
  const split = useSplitDraft(total)
  const [people, setPeople] = useState(false)
  const shared = useSplits().filter((s) => s.cluster === b.cluster && s.address === b.address)
  const charge = kind === 'charge',
    route = charge ? '/charge' : '/request'
  const open = (id: string) => void navigate({ to: '/r/$id', params: { id } })
  const setup = () => void navigate({ to: '/connect', search: { then: route } })
  const { amount, currency, label } = b.draft
  const value = Number(total) / 100
  const cash = (minor: bigint | number) => money(Number(minor) / 100, currency, LOCALE)
  const action =
    charge || !b.verified ? b.action : !value ? 'Enter amount' : split.on ? 'Choose who pays what' : 'Create bill'
  const pick = <CurrencyPick currency={currency} disabled={b.busy} onChange={(next) => b.edit({ currency: next })} />
  const recentTitle = charge ? 'Recent charges' : 'Recent bills'
  return (
    <Screen
      kind={charge ? 'pushed' : 'root'}
      tab="getpaid"
      title={charge ? 'One-off sale' : 'Get paid'}
      back={charge ? '/counters' : undefined}
      actions={<ClusterChip cluster={b.cluster} short />}
      narrow
      pinned={charge ? null : <GetPaidSwitch current="friend" />}
      titleEnd={pick}
      dock={
        <button
          className="button"
          disabled={b.disabled}
          onClick={() => {
            if (!split.on || !b.verified) return void b.submit(setup, open)
            setPeople(true)
          }}
        >
          {b.busy && !b.ready ? <Icon name="spinner-gap" className="spin" /> : null}
          {action}
        </button>
      }
    >
      <div className="bill-entry desk-narrow">
        {desktop ? (
          <div className="spread">
            <label className="row-title" htmlFor="bill-amount">
              {charge ? 'Customer pays' : 'You ask for'}
            </label>
            {pick}
          </div>
        ) : null}
        <div className="entry-amount">
          <div aria-hidden="true">
            <Amount value={value} currency={currency} locale={LOCALE} />
          </div>
          {/* The figure above is what shows. This field takes the typing, and the phone keypad below feeds it. */}
          <input
            id="bill-amount"
            aria-label={charge ? 'Customer pays' : 'You ask for'}
            inputMode={desktop ? 'decimal' : 'none'}
            autoComplete="off"
            autoFocus={desktop}
            value={amount}
            disabled={b.busy}
            onChange={(event) => b.edit({ amount: event.target.value })}
          />
        </div>
        <p className="entry-rate" aria-live="polite">
          {b.message ||
            (!value
              ? 'Enter an amount'
              : split.on
                ? splitSummary(split, cash)
                : b.quote
                  ? 'You get about ' + b.quote + ' USDC'
                  : 'Estimate unavailable')}
          {b.message && !b.price.isFetching ? (
            <button className="link" onClick={() => void b.price.refetch()}>
              Retry
            </button>
          ) : null}
        </p>
        <div className="entry-note">
          <label>
            <span className="row-sub">{charge ? 'Order or table' : 'Public note'}</span>
            <input
              placeholder="Optional"
              maxLength={100}
              value={label}
              disabled={b.busy}
              onChange={(event) => b.edit({ label: event.target.value })}
            />
          </label>
          {b.verified ? (
            <button
              type="button"
              className="icon-button"
              aria-label={recentTitle}
              disabled={b.busy}
              onClick={() => b.setShowRecent(true)}
            >
              <Icon name="clock-counter-clockwise" />
            </button>
          ) : null}
        </div>
        {charge ? null : <SplitStepper split={split} disabled={b.busy} />}
        {b.problem && !b.ready ? (
          <p className="body-sm" role="alert">
            {b.problem}
          </p>
        ) : null}
        {!b.verified && b.previous ? (
          <Link className="text-button" to="/r/$id" params={{ id: b.previous }}>
            View last {kind}
          </Link>
        ) : null}
        {charge ? (
          <Link className="button tonal" to="/counters">
            Counters and open charges
          </Link>
        ) : null}
        {desktop ? null : (
          <div className="keypad">
            {Array.from('123456789.0⌫').map((n) => (
              <button
                key={n}
                type="button"
                className="key"
                aria-label={n === '⌫' ? 'Delete last digit' : n}
                disabled={b.busy}
                onClick={() => b.digit(n)}
              >
                {n === '⌫' ? <Icon name="backspace" /> : n}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="credit bill-credit">
        <PriceCredit at={b.at} stale={!b.available} locale={LOCALE} />
      </p>

      {/* Changing anything on the page, Edit included, clears the confirmation and closes this. */}
      <Sheet
        open={b.ready}
        locked={b.busy}
        onClose={() => b.edit({})}
        title={charge ? 'Check your ticket' : 'Check your bill'}
      >
        <div className="bill-sheet">
          <div className="bill-inset">
            <Line
              lead={<Flag currency={currency} size={40} className="flag big" />}
              title={label || (charge ? 'Shop ticket' : 'Bill')}
              sub={label ? 'Seen by anyone with the link' : currencyName(currency, LOCALE)}
              end={money(value, currency, LOCALE)}
            />
          </div>
          <Facts
            rows={[
              { label: 'Paid into', value: b.destination },
              { label: 'You get about', value: b.quote ? b.quote + ' USDC' : 'Waiting for a rate' },
              { label: 'Rate fixed for', value: '15 minutes' },
            ]}
          />
          <div>
            <p className="row-sub">Full receiving address</p>
            <p className="mono bill-address">{b.address}</p>
          </div>
          {b.problem ? (
            <p className="body-sm" role="alert">
              {b.problem}
            </p>
          ) : null}
          <div>
            <button className="button" disabled={b.disabled} onClick={() => void b.submit(setup, open)}>
              {b.busy ? <Icon name="spinner-gap" className="spin" /> : null}
              {'Create ' + money(value, currency, LOCALE) + (charge ? ' ticket' : ' bill')}
            </button>
            <button className="button plain" disabled={b.busy} onClick={() => b.edit({})}>
              Edit
            </button>
          </div>
        </div>
      </Sheet>

      <SplitSheet open={people} onClose={() => setPeople(false)} split={split} b={b} total={total} />
      <Sheet open={b.showRecent} onClose={() => b.setShowRecent(false)} title={recentTitle}>
        <div className="bill-sheet">
          {charge || !shared.length ? null : (
            <div className="list">
              {shared.slice(0, 5).map((s) => (
                <Row
                  key={s.id}
                  glyph="users-three"
                  title={s.label || 'Split bill'}
                  sub={
                    money(splitTotal(s) / 100, s.currency, LOCALE) +
                    ' · ' +
                    s.people.length +
                    (s.people.length === 1 ? ' friend' : ' friends') +
                    ' · ' +
                    new Date(s.createdAt).toLocaleDateString(LOCALE)
                  }
                  link={{ to: '/split/$id', params: { id: s.id } }}
                />
              ))}
            </div>
          )}
          <p className="body-sm">
            Reuse the amount and note at a fresh rate. You’ll confirm the receiving wallet again.
          </p>
          {b.recent.isError ? (
            <button type="button" className="button secondary" onClick={() => void b.recent.refetch()}>
              Retry recent {kind}s
            </button>
          ) : b.recent.isPending ? (
            <p>Loading…</p>
          ) : !b.recent.data.items.length ? (
            <p>No {kind}s yet on this network.</p>
          ) : (
            b.recent.data.items.map((item) => (
              <div className="bill-inset held" key={item.id}>
                <div className="spread">
                  <strong className="row-title tnum">{lockedFiat(item.fiatMinor, item.fiatCurrency, LOCALE)}</strong>
                  <span className="row-sub">{statusText[item.status]}</span>
                </div>
                <p className="row-sub bill-address">
                  {[item.label, new Date(item.createdAt).toLocaleString(LOCALE)].filter(Boolean).join(' · ')}
                </p>
                <div className="buttons-row">
                  <button
                    className="button secondary"
                    onClick={() => {
                      b.setShowRecent(false)
                      open(item.id)
                    }}
                  >
                    View
                  </button>
                  <button className="button" onClick={() => b.reuse(item)}>
                    Use again
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Sheet>
    </Screen>
  )
}
