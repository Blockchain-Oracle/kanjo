import { splitSummary, useBillEntry, useSplitDraft } from '@kanjo/api-client'
import {
  CURRENCY_FLAG,
  FIAT_CURRENCIES,
  currencyName,
  lockedFiat,
  money,
  requestMinor,
  splitTotal,
  statusText,
  type BillKind,
} from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { router, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { TextInput, View } from 'react-native'

import { api, queries } from '@/lib/api'
import { billStore, useSplits } from '@/lib/bills'
import { LOCALE, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useEmber } from '@/lib/theme'
import { useNow, useOnline } from '@/lib/view'

import { Flag } from './marks'
import {
  Amount,
  Button,
  Card,
  ClusterChip,
  Facts,
  IconButton,
  Inset,
  Keypad,
  PayeeTabs,
  Row,
  Spread,
  TextButton,
} from './parts'
import { CurrencyChip } from './preferences'
import { Screen } from './screen'
import { Sheet, SheetRadioRow } from './sheet'
import { SplitSheet, SplitStepper } from './split'
import { FACE, T, UNSEEN } from './text'

export function useEntry(kind: BillKind) {
  const { cluster } = usePrefs(),
    address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow(5000)
  const verified = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  const b = useBillEntry({
    api,
    queries,
    store: billStore(cluster, kind),
    cluster,
    kind,
    address,
    verified,
    online: useOnline(),
    now,
  })
  return { ...b, cluster, address }
}
function Panel({ children }: { children: ReactNode }) {
  return <Card style={{ gap: 10 }}>{children}</Card>
}
export function BillEntry({ kind, onShop }: { kind: BillKind; onShop?: () => void }) {
  const p = useEmber()
  const b = useEntry(kind)
  const [show, setShow] = useState(false)
  const total = requestMinor(b.draft.amount)
  const split = useSplitDraft(total)
  const [people, setPeople] = useState(false)
  const shared = useSplits().filter((s) => s.cluster === b.cluster && s.address === b.address)
  const charge = kind === 'charge',
    route = charge ? '/charge' : '/get-paid?side=friend'
  const open = (id: string) => router.push(('/r/' + id) as Href)
  const setup = () => router.push({ pathname: '/connect', params: { then: route } })
  const { amount, currency, label } = b.draft
  const value = Number(total) / 100
  const cash = (minor: bigint | number) => money(Number(minor) / 100, currency, LOCALE)
  const action =
    charge || !b.verified ? b.action : !value ? 'Enter amount' : split.on ? 'Choose who pays what' : 'Create bill'
  return (
    <Screen
      kind={onShop ? 'root' : 'pushed'}
      withNav={!!onShop}
      title=""
      actions={<ClusterChip cluster={b.cluster} short />}
      pinned={onShop && <PayeeTabs shop={false} disabled={b.busy} onChange={onShop} />}
      prices
      dock={
        <Button
          busy={b.busy}
          disabled={b.disabled}
          onPress={() => {
            if (!split.on || !b.verified) return void b.submit(setup, open)
            setPeople(true)
          }}
        >
          {action}
        </Button>
      }
    >
      <View style={{ gap: 9, flexGrow: 1 }}>
        <Spread>
          <T role="page" numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>
            {charge ? 'One-off sale' : 'Get paid'}
          </T>
          <CurrencyChip
            currency={currency}
            label={'Request currency, ' + currency}
            onPress={() => setShow(true)}
            disabled={b.busy}
          />
        </Spread>
        <View style={{ gap: 4 }}>
          <View>
            {/* Keep the native input for hardware keyboards and paste. Never write grouping back to the draft. */}
            <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Amount entry value={value} currency={currency} locale={LOCALE} />
            </View>
            <TextInput
              accessibilityLabel={charge ? 'Customer pays' : 'You ask for'}
              accessibilityValue={{ text: money(value, currency, LOCALE) }}
              keyboardType="decimal-pad"
              showSoftInputOnFocus={false}
              caretHidden
              selectionColor="transparent"
              editable={!b.busy}
              value={amount}
              onChangeText={(amount) => b.edit({ amount })}
              style={{ position: 'absolute', inset: 0, color: UNSEEN, letterSpacing: 0, padding: 0 }}
            />
          </View>
          <View accessibilityLiveRegion="polite" style={{ alignItems: 'center' }}>
            <T role="body" tone="fg3" tnum style={{ textAlign: 'center' }}>
              {b.message ||
                (!value
                  ? 'Enter an amount'
                  : split.on
                    ? splitSummary(split, cash)
                    : b.quote
                      ? 'You get about ' + b.quote + ' USDC'
                      : 'Estimate unavailable')}
            </T>
            {b.message && !b.price.isFetching ? (
              <TextButton onPress={() => void b.price.refetch()}>Retry</TextButton>
            ) : null}
          </View>
        </View>
        <View
          style={{
            borderRadius: 18,
            minHeight: 56,
            paddingVertical: 9,
            paddingHorizontal: 14,
            backgroundColor: p.inset,
            flexDirection: 'row',
            alignItems: 'center',
          }}
        >
          <View style={{ flex: 1, gap: 5 }}>
            <T role="rowSub">{charge ? 'Order or table' : 'Public note'}</T>
            <TextInput
              accessibilityLabel={charge ? 'Order or table' : 'Add a note'}
              placeholder="Optional"
              returnKeyType="done"
              maxLength={100}
              value={label}
              editable={!b.busy}
              onChangeText={(label) => b.edit({ label })}
              placeholderTextColor={p.fg3}
              style={{
                color: p.fg,
                fontSize: 15,
                fontFamily: FACE[500],
                letterSpacing: 0.29,
                padding: 0,
                minHeight: 20,
              }}
            />
          </View>
          {b.verified && (
            <IconButton
              glyph="clock-counter-clockwise"
              label={charge ? 'Recent charges' : 'Recent bills'}
              onPress={() => {
                if (!b.busy) b.setShowRecent(true)
              }}
              style={{ marginRight: -10 }}
            />
          )}
        </View>
        {charge ? null : <SplitStepper split={split} disabled={b.busy} />}
        {b.problem && !b.ready ? (
          <T accessibilityRole="alert" role="bodySm">
            {b.problem}
          </T>
        ) : null}
        {!b.verified && b.previous && <TextButton onPress={() => open(b.previous!)}>View last {kind}</TextButton>}
        {charge && (
          <Button kind="tonal" href="/counters">
            Counters and open charges
          </Button>
        )}
        <View style={{ marginTop: 'auto' }}>
          <Keypad compact disabled={b.busy} press={b.digit} />
        </View>
      </View>
      {/* Changing anything on the page, Edit included, clears the confirmation and closes this. */}
      <Sheet
        open={b.ready}
        locked={b.busy}
        onClose={() => b.edit({})}
        title={charge ? 'Check your ticket' : 'Check your bill'}
      >
        <View style={{ gap: 14 }}>
          <Inset style={{ paddingVertical: 8 }}>
            <Row
              inset
              lead={<Flag code={CURRENCY_FLAG[currency] as FlagCode} size={40} />}
              title={label || (charge ? 'Shop ticket' : 'Bill')}
              sub={label ? 'Seen by anyone with the link' : currencyName(currency, LOCALE)}
              end={
                <T role="rowTitle" tnum>
                  {money(value, currency, LOCALE)}
                </T>
              }
            />
          </Inset>
          <Facts
            rows={[
              { label: 'Paid into', value: b.destination },
              { label: 'You get about', value: b.quote ? b.quote + ' USDC' : 'Waiting for a rate' },
              { label: 'Rate fixed for', value: '15 minutes' },
            ]}
          />
          <View style={{ gap: 4 }}>
            <T role="rowSub">Full receiving address</T>
            <T role="mono" selectable>
              {b.address}
            </T>
          </View>
          {b.problem ? (
            <T accessibilityRole="alert" role="bodySm">
              {b.problem}
            </T>
          ) : null}
          <View>
            <Button busy={b.busy} disabled={b.disabled} onPress={() => void b.submit(setup, open)}>
              {'Create ' + money(value, currency, LOCALE) + (charge ? ' ticket' : ' bill')}
            </Button>
            <Button kind="plain" disabled={b.busy} onPress={() => b.edit({})}>
              Edit
            </Button>
          </View>
        </View>
      </Sheet>
      <SplitSheet open={people} onClose={() => setPeople(false)} split={split} b={b} total={total} />
      <Sheet open={show} title="Request currency" onClose={() => setShow(false)}>
        {FIAT_CURRENCIES.map((code) => (
          <SheetRadioRow
            key={code}
            checked={currency === code}
            title={currencyName(code, LOCALE)}
            sub={code}
            lead={<Flag code={CURRENCY_FLAG[code] as FlagCode} size={30} />}
            onPress={() => {
              b.edit({ currency: code })
              setShow(false)
            }}
          />
        ))}
      </Sheet>
      <Sheet
        open={b.showRecent}
        onClose={() => b.setShowRecent(false)}
        title={charge ? 'Recent charges' : 'Recent bills'}
      >
        <View style={{ gap: 12 }}>
          {charge
            ? null
            : shared.slice(0, 5).map((s) => (
                <Row
                  key={s.id}
                  dense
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
                  onPress={() => {
                    b.setShowRecent(false)
                    router.push({ pathname: '/split/[id]', params: { id: s.id } })
                  }}
                />
              ))}
          <T role="bodySm">Reuse the amount and note at a fresh rate. You’ll confirm the receiving wallet again.</T>
          {b.previous && (
            <TextButton
              onPress={() => {
                b.setShowRecent(false)
                open(b.previous!)
              }}
            >
              View last {kind}
            </TextButton>
          )}
          {b.recent.isError ? (
            <Button kind="secondary" onPress={() => void b.recent.refetch()}>
              Retry recent {kind}s
            </Button>
          ) : b.recent.isPending ? (
            <T>Loading…</T>
          ) : !b.recent.data.items.length ? (
            <T>No {kind}s yet on this network.</T>
          ) : (
            b.recent.data.items.map((item) => (
              <Panel key={item.id}>
                <T role="title">{lockedFiat(item.fiatMinor, item.fiatCurrency, LOCALE)}</T>
                {item.label ? <T role="body">{item.label}</T> : null}
                <T role="rowSub">
                  {statusText[item.status]} · {new Date(item.createdAt).toLocaleString(LOCALE)}
                </T>
                <Button
                  kind="secondary"
                  onPress={() => {
                    b.setShowRecent(false)
                    open(item.id)
                  }}
                >
                  View
                </Button>
                <Button onPress={() => b.reuse(item)}>Use as template</Button>
              </Panel>
            ))
          )}
        </View>
      </Sheet>
    </Screen>
  )
}
