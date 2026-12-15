import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { View, TextInput, useWindowDimensions, Pressable, Alert, Share, BackHandler } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { MoneyCurrency } from './preferences'
import { CLUSTERS, amountEntry, shortAddress, lockedFiat, counterSheet, type FiatCurrency } from '@kanjo/domain'
import {
  useShop,
  useCheckout,
  SALES_FILTERS,
  saleFilterNames,
  counterPrice,
  counterCard,
  shopTitles,
  saleTime,
  sayProblem,
} from '@kanjo/api-client'
import { api } from '@/lib/api'
import { usePrefs, useActiveWallet, LOCALE, setPrefs } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { APP_ORIGIN } from '@/lib/config'
import { stored } from '@/lib/stored'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { Screen } from './screen'
import {
  Button,
  Row,
  Keypad,
  PayeeTabs,
  Card,
  Chip,
  MoneyDisplay,
  amountSize,
  ClusterChip,
  CopyButton,
  Problem,
} from './parts'
import { T, FACE } from './text'
import { WriteSticker } from './tap'
import { QR } from './qr'

function usePending(key: string) {
  return useMemo(
    () =>
      stored<string | null>(
        'kanjo.shop.v1.' + key,
        () => null,
        (raw) => (typeof raw === 'string' ? raw : null),
      ),
    [key],
  )
}
function Input({
  label,
  value,
  change,
  placeholder,
  currency,
  search = false,
  keypad = false,
}: {
  label: string
  value: string
  change: (v: string) => void
  placeholder?: string
  currency?: FiatCurrency
  search?: boolean
  keypad?: boolean
}) {
  const p = useEmber()
  const width = useWindowDimensions().width
  return (
    <View style={{ gap: 6 }}>
      <T role="rowTitle">
        {label}
        {currency ? ' · ' + currency : ''}
      </T>
      <TextInput
        style={{
          fontFamily: currency ? FACE[500] : FACE[400],
          color: p.fg,
          backgroundColor: keypad ? 'transparent' : p.inset,
          paddingHorizontal: keypad ? 0 : 14,
          borderRadius: 18,
          textAlign: keypad ? 'center' : 'left',
          minHeight: currency ? 68 : 50,
          fontVariant: ['tabular-nums'],
          fontSize: currency
            ? keypad
              ? amountSize(value.length, width)
              : Math.min(width < 360 ? 26 : 30, amountSize(value.length + 2, width))
            : 15,
        }}
        accessibilityLabel={label}
        placeholderTextColor={p.fg2}
        value={value}
        onChangeText={change}
        showSoftInputOnFocus={!keypad}
        keyboardType={currency ? 'decimal-pad' : 'default'}
        placeholder={currency ? '0.00' : placeholder}
        maxLength={currency ? 15 : search ? 80 : 32}
      />
    </View>
  )
}
function Options({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{children}</View>
}
function Choice({ name, active, onPress }: { name: string; active: boolean; onPress: () => void }) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        minHeight: 44,
        minWidth: 49,
        justifyContent: 'center',
        alignItems: 'center',
        borderRadius: 24,
        paddingHorizontal: 13,
        backgroundColor: active ? p.fg : p.inset,
      }}
    >
      <T role="label" style={{ color: active ? p.surface : p.fg }}>
        {name}
      </T>
    </Pressable>
  )
}
const billPath = (id: string) => ({ pathname: '/r/[id]' as const, params: { id } })
const open = (id: string) => router.push(billPath(id))
export function Shop({ onFriend }: { onFriend?: () => void }) {
  const tabs = <PayeeTabs shop onChange={onFriend ?? (() => router.replace('/request'))} />
  const { cluster } = usePrefs(),
    address = useActiveWallet()?.address
  const session = useSession(),
    now = useNow()
  if (!address || !isSignedIn(address, session) || Date.parse(session?.expiresAt ?? '') <= now)
    return (
      <Screen
        kind={onFriend ? 'root' : 'pushed'}
        withNav={!!onFriend}
        title="Get paid"
        actions={<ClusterChip cluster={cluster} short />}
      >
        <View style={{ gap: 16 }}>
          {tabs}
          <T role="title">Take payments at your counter</T>
          <T role="body" tone="fg2">
            Use one QR code for every customer. Each sale gets its own ticket and receipt. Sign in with the wallet that
            receives USDC.
          </T>
          <Button href={{ pathname: '/connect', params: { then: '/counters' } }}>Choose a receiving wallet</Button>
          <Button kind="secondary" href="/charge">
            Make a one-off charge
          </Button>
        </View>
      </Screen>
    )
  return <Seller key={address + cluster} address={address} tabs={tabs} withNav={!!onFriend} />
}
function Seller({ address, tabs, withNav }: { address: string; tabs: ReactNode; withNav: boolean }) {
  const [find, setFind] = useState('')
  const p = useEmber()
  const { cluster, currency, hidden } = usePrefs()
  const m = useShop(api, { address, cluster }, currency, usePending(cluster + '.' + address), open)
  const { mode, current: c } = m
  const till =
    m.list.data?.counters.length === 1 && !m.list.data.counters[0]?.paused ? m.list.data.counters[0] : undefined
  const card = c && counterCard(c, LOCALE)
  const url = (process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN) + '/c/' + c?.id
  const back = mode === 'list' ? undefined : m.back
  useFocusEffect(
    useCallback(() => {
      if (!back) return
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        back()
        return true
      })
      return () => subscription.remove()
    }, [back]),
  )
  async function print() {
    if (!c || !card || c.paused) return
    try {
      const { printAsync } = await import('expo-print')
      await printAsync({ html: counterSheet(url, c.name, card.instruction, card.destination) })
    } catch {
      Alert.alert('Print didn’t finish', 'You can also share the counter link.')
    }
  }
  return (
    <Screen
      key={mode}
      kind={mode === 'list' && withNav ? 'root' : 'pushed'}
      withNav={withNav}
      title={mode === 'list' ? 'Get paid' : mode === 'ring' ? 'New sale' : shopTitles[mode]}
      back={back}
      actions={<ClusterChip cluster={cluster} short />}
    >
      <View style={{ gap: 16 }}>
        {m.error ? (
          <>
            <Problem>{m.error}</Problem>
            <Button kind="secondary" onPress={() => void m.refresh()}>
              Refresh shop
            </Button>
          </>
        ) : null}
        {mode === 'list' && (
          <>
            {tabs}
            <T role="title">Counters</T>
            <T role="bodySm" tone="fg2">
              Receiving USDC at {shortAddress(address)}
            </T>
            {m.list.isPending ? <T>Checking counters…</T> : null}
            {m.list.data?.counters.length === 0 ? (
              <>
                <T role="title">One code for every customer</T>
                <T role="body" tone="fg2">
                  Set a price or let the customer enter it. Every sale gets its own ticket.
                </T>
              </>
            ) : null}
            {(m.list.data?.counters.length ?? 0) > 1 && (
              <Input label="Find a counter" search placeholder="Counter name" value={find} change={setFind} />
            )}
            {m.list.data?.counters
              .filter(
                (row) =>
                  m.list.data?.counters.length === 1 || row.name.toLowerCase().includes(find.trim().toLowerCase()),
              )
              .map((row) => (
                <Row
                  key={row.id}
                  glyph="storefront"
                  title={row.name}
                  sub={(row.paused ? 'Paused · ' : '') + counterPrice(row, LOCALE)}
                  onPress={() => m.show('detail', row.id)}
                />
              ))}
            {till && (
              <Button glyph="plus" onPress={() => m.show('ring', till.id)}>
                New sale
              </Button>
            )}
            <Button kind={till ? 'tonal' : 'primary'} onPress={() => m.show('create')}>
              New counter
            </Button>
            <Button kind="secondary" href="/charge">
              One-off sale
            </Button>
          </>
        )}
        {mode === 'create' && (
          <>
            <Input label="Counter name" placeholder="Front till" value={m.name} change={m.setName} />
            <T role="rowTitle">Who sets the price?</T>
            <Options>
              <Choice name="Fixed price" active={m.fixed} onPress={() => m.setFixed(true)} />
              <Choice name="Customer" active={!m.fixed} onPress={() => m.setFixed(false)} />
            </Options>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T role="rowTitle">Currency</T>
              <MoneyCurrency title="Counter currency" currency={m.currency} select={m.setCurrency} />
            </View>
            {m.fixed && <Input label="Price" currency={m.currency} value={m.price} change={m.setPrice} />}
            <T role="bodySm" tone="fg2">
              Every checkout locks a fresh USDC amount. This counter will always pay this {CLUSTERS[cluster].label}{' '}
              wallet.
            </T>
            <T role="mono" selectable>
              {address}
            </T>
            <Button busy={m.busy} disabled={!m.canCreate} onPress={() => void m.create()}>
              Create counter
            </Button>
          </>
        )}
        {mode === 'detail' && card && c && (
          <>
            {!c.paused && (
              <Button glyph="plus" onPress={() => m.show('ring')}>
                New sale
              </Button>
            )}
          </>
        )}
        {mode === 'ring' && c && (
          <>
            <T role="title">{c.name}</T>
            <Input label="Order name" placeholder="Table 4" value={m.order} change={m.setOrder} />
            <T role="bodySm" tone="fg2">
              Anyone scanning this code can see open order names and prices. Leave out personal details.
            </T>
            <Input label="Order total" currency={c.currency} value={m.price} change={m.setPrice} keypad />
            <Keypad
              disabled={m.busy}
              press={(digit) => {
                const next =
                  digit === '⌫'
                    ? m.price.slice(0, -1)
                    : digit === '.' && !m.price
                      ? '0.'
                      : m.price === '0' && digit !== '.'
                        ? digit
                        : m.price + digit
                if (amountEntry.test(next)) m.setPrice(next)
              }}
            />
            <T role="bodySm" tone="fg2">
              Customers choose an order instead of the usual price while any orders are open.
            </T>
            <Button busy={m.busy} disabled={!m.canRing} onPress={() => void m.ring()}>
              Create ticket
            </Button>
          </>
        )}
        {['detail', 'ring'].includes(mode) && !c && !m.error ? (
          <T>{m.list.isPending ? 'Loading counter…' : 'Counter unavailable. Check the selected wallet.'}</T>
        ) : null}
        {mode === 'sales' && (
          <>
            <T role="title">{c?.name ?? 'All counters'}</T>
            <Input
              label="Search charges"
              placeholder="Name or ticket number"
              search
              value={m.search}
              change={m.setSearch}
            />
            <Options>
              {SALES_FILTERS.map((key) => (
                <Choice
                  key={key}
                  name={saleFilterNames[key]}
                  active={m.filter === key}
                  onPress={() => m.setFilter(key)}
                />
              ))}
            </Options>
          </>
        )}
        {mode !== 'ring' && mode !== 'create' && (
          <>
            {mode !== 'sales' && (
              <Row
                glyph="clock-counter-clockwise"
                title="Recent tickets"
                sub="Search and filter all charges"
                onPress={() => m.show('sales')}
              />
            )}
            {!m.visible.length && !m.sales.isError ? (
              <T role="bodySm" tone="fg2">
                {m.sales.isPending ? 'Loading charges…' : mode === 'sales' ? 'No matching charges.' : 'No charges yet.'}
              </T>
            ) : null}
            {m.visible.slice(0, mode === 'sales' ? undefined : 3).map((row) => (
              <View key={row.id} style={{ borderTopWidth: 1, borderColor: p.line, gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => open(row.id)}
                  style={{ paddingVertical: 12, gap: 5 }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                    <T role="rowTitle">{row.title}</T>
                    <T role="rowTitle">{hidden ? '••••' : lockedFiat(row.fiatMinor, row.fiatCurrency, LOCALE)}</T>
                  </View>
                  <T role="rowSub" tone="fg2">
                    {row.description} · {saleTime(row.createdAt, LOCALE)}
                  </T>
                  {row.status === 'paid' && row.receiptId && !row.needsReview ? (
                    <Chip tone="paid" glyph="check" style={{ alignSelf: 'flex-start' }}>
                      {row.statusLabel}
                    </Chip>
                  ) : (
                    <T role="label">{row.statusLabel}</T>
                  )}
                </Pressable>
                {row.handover && (
                  <Button
                    disabled={m.busy || m.sales.isError || m.sales.isPaused}
                    kind={m.confirm === row.id ? 'primary' : 'secondary'}
                    onPress={() => void m.handover(row)}
                  >
                    {m.confirm === row.id ? 'Confirm handover' : 'Hand over'}
                  </Button>
                )}
                {m.confirm === row.id && (
                  <Button kind="tonal" onPress={() => m.setConfirm('')}>
                    Cancel
                  </Button>
                )}
              </View>
            ))}
            {mode === 'sales' && m.sales.hasNextPage && (
              <Button kind="secondary" busy={m.sales.isFetchingNextPage} onPress={() => void m.sales.fetchNextPage()}>
                Load more
              </Button>
            )}
          </>
        )}
        {mode === 'detail' && card && c && (
          <>
            <Card style={{ alignItems: 'center' }}>
              <T role="title" style={{ textAlign: 'center' }}>
                {c.name}
              </T>
              {!c.paused && <QR url={url} label={'QR code for ' + c.name} />}
              <T role="button" style={{ textAlign: 'center' }}>
                {card.instruction}
              </T>
              <T role="monoSm" style={{ textAlign: 'center' }}>
                {card.destination}
              </T>
            </Card>
            {!c.paused && (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Button
                    kind="secondary"
                    small
                    style={{ flexGrow: 1 }}
                    onPress={() =>
                      void Share.share({ message: c.name + ' · ' + card.destination + '\n' + url }).catch(() =>
                        Alert.alert('Couldn’t share', 'Copy the counter link instead.'),
                      )
                    }
                  >
                    Share link
                  </Button>
                  <Button kind="secondary" small style={{ flexGrow: 1 }} onPress={() => void print()}>
                    Print QR
                  </Button>
                  <CopyButton text={url} label="Copy counter link" />
                </View>
                <WriteSticker key={url} url={url} name={c.name} />
              </>
            )}
            <Button kind={c.paused ? 'primary' : 'tonal'} disabled={m.busy} onPress={() => void m.pause()}>
              {c.paused ? 'Resume counter' : 'Pause counter'}
            </Button>
          </>
        )}
      </View>
    </Screen>
  )
}

export function Checkout({ id }: { id: string }) {
  const { cluster } = usePrefs()
  const review = (request: string) => router.replace(billPath(request))
  const q = useCheckout(api, id, cluster, usePending('checkout.' + id), review)
  const c = q.data
  return (
    <Screen kind="pushed" title="Checkout" actions={<ClusterChip cluster={c?.cluster ?? cluster} short />}>
      <View style={{ gap: 16 }}>
        {q.counter.isError || q.counter.isPaused ? (
          <>
            <Problem>
              {sayProblem(q.counter.error, 'Can’t check the counter. Confirm the link and connection.')}
            </Problem>
            <Button kind="secondary" onPress={() => void q.counter.refetch()}>
              Try again
            </Button>
          </>
        ) : !c ? (
          <T>Checking counter…</T>
        ) : (
          <>
            <T role="titleLg">{c.name}</T>
            <T role="bodySm" tone="fg2">
              Receiving USDC at {c.recipient} · {CLUSTERS[c.cluster].label}
            </T>
            {c.paused ? (
              <>
                <T role="title">Payments paused</T>
                <T>Ask the seller to resume this counter.</T>
              </>
            ) : cluster !== c.cluster ? (
              <>
                <T>
                  You’re on {CLUSTERS[cluster].label}. This counter uses {CLUSTERS[c.cluster].label}.
                  {c.cluster === 'mainnet' ? ' Mainnet uses real funds.' : ''}
                </T>
                <Button onPress={() => setPrefs({ cluster: c.cluster })}>Switch to {CLUSTERS[c.cluster].label}</Button>
              </>
            ) : c.orders.length ? (
              <>
                <T role="title">{c.orders.length === 1 ? 'Confirm your ticket' : 'Choose your ticket'}</T>
                {c.orders.map((o) => (
                  <Row
                    key={o.id}
                    glyph="tag"
                    title={'#' + o.ticket + ' · ' + o.order}
                    end={
                      <T role="rowTitle" tnum style={{ maxWidth: '45%', textAlign: 'right' }}>
                        {lockedFiat(o.minor, c.currency, LOCALE)}
                      </T>
                    }
                    sub={o.status === 'open' ? 'Review ticket' : 'Payment in progress'}
                    subLines={2}
                    disabled={o.status !== 'open'}
                    onPress={() => review(o.id)}
                  />
                ))}
                <T tone="fg2" role="bodySm">
                  If your order is missing, check with the seller before paying.
                </T>
              </>
            ) : (
              <>
                {c.fixedMinor ? (
                  <MoneyDisplay text={counterPrice(c, LOCALE)} />
                ) : (
                  <Input label="Amount" currency={c.currency} value={q.input} change={q.setInput} />
                )}
                <T tone="fg2" role="bodySm">
                  Continue to get a ticket and review the USDC amount before approving payment.
                </T>
                <Button busy={q.busy} disabled={q.disabled} onPress={() => void q.create()}>
                  Continue to review
                </Button>
              </>
            )}
            {q.message ? <Problem>{q.message}</Problem> : null}
          </>
        )}
      </View>
    </Screen>
  )
}
