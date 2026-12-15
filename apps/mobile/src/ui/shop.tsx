import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { View, TextInput, useWindowDimensions, Pressable, Alert, Share, BackHandler } from 'react-native'
import { router, useFocusEffect } from 'expo-router'
import { MainnetButton, MoneyCurrency, CurrencyChip } from './preferences'
import { CLUSTERS, amountEntry, money, usdcAmount, lockedFiat, counterSheet, type FiatCurrency } from '@kanjo/domain'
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
  Amount,
  Moment,
  TextButton,
  Spread,
  SectionLink,
  SkeletonRows,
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
import { Icon, KanjoMark } from './marks'
import { Sheet } from './sheet'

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
          letterSpacing: 0,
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
function FirstCounter({ create }: { create: () => void }) {
  return (
    <>
      <Moment glyph="storefront" title="Open a counter">
        Reuse one QR. Give every sale its own ticket.
      </Moment>
      <Button onPress={create}>New counter</Button>
      <TextButton style={{ alignSelf: 'center' }} onPress={() => router.push('/charge')}>
        One-off charge
      </TextButton>
    </>
  )
}

/** The Shop side of Get paid: today's sales on one counter. */
export function Shop({ onFriend }: { onFriend: () => void }) {
  return <ForSeller tabs={<PayeeTabs shop onChange={onFriend} />} />
}

/** Every counter, with the QR, sticker and price each one has. Opened from Shop. */
export function Counters() {
  return <ForSeller />
}

/** `tabs` only under the tab bar, where Friend and Shop share a page. */
function ForSeller({ tabs }: { tabs?: ReactNode }) {
  const { cluster } = usePrefs()
  const address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow()
  if (!address || !isSignedIn(address, session) || Date.parse(session?.expiresAt ?? '') <= now)
    return (
      <Screen kind={tabs ? 'root' : 'pushed'} withNav={!!tabs} title="" pinned={tabs} prices={false}>
        <FirstCounter create={() => router.push({ pathname: '/connect', params: { then: '/get-paid?side=shop' } })} />
      </Screen>
    )
  return <Seller key={address + cluster} address={address} tabs={tabs} />
}

type ShopState = ReturnType<typeof useShop>
function Workspace({ m, c }: { m: ShopState; c: NonNullable<ShopState['current']> }) {
  const [sheet, setSheet] = useState<'counters' | 'closeout' | null>(null)
  const { hidden } = usePrefs()
  const now = useNow()
  const start = new Date(now).setHours(0, 0, 0, 0)
  // The feed is newest first by creation time. Don't present a partial page as the whole day.
  const tickets = Array.from(new Map(m.visible.map((row) => [row.id, row])).values())
  const complete =
    !!m.sales.data &&
    !m.sales.isError &&
    !m.sales.isPaused &&
    (!m.sales.hasNextPage || tickets.some((row) => Date.parse(row.createdAt) < start))
  const paid = tickets.filter((row) => row.status === 'paid' && row.receiptId && Date.parse(row.createdAt) >= start)
  const total = paid.reduce((sum, ticket) => sum + BigInt(ticket.fiatMinor), 0n)
  const usdc = paid.reduce((sum, ticket) => sum + BigInt(ticket.usdcBase), 0n)
  const waiting = tickets.filter((row) => ['open', 'paying', 'checking', 'underpaid'].includes(row.status))
  const review = () => {
    setSheet(null)
    m.show('sales')
  }
  const summary = complete ? (
    <View style={{ gap: 8 }}>
      <Amount
        decimals={c.currency === 'NGN' && total % 100n === 0n ? 0 : 2}
        value={Number(total) / 100}
        currency={c.currency}
        locale={LOCALE}
        hidden={hidden}
      />
      <T role="body" tone="fg3" tnum>
        {paid.length} {paid.length === 1 ? 'sale' : 'sales'} today · {hidden ? '•••• USDC' : usdcAmount(String(usdc))}
      </T>
    </View>
  ) : m.sales.isPending ? (
    <SkeletonRows count={1} />
  ) : m.sales.hasNextPage ? (
    <Button kind="tonal" busy={m.sales.isFetchingNextPage} onPress={() => void m.sales.fetchNextPage()}>
      Load earlier tickets for today’s total
    </Button>
  ) : null
  return (
    <>
      <Spread>
        <KanjoMark size={24} />
        <CurrencyChip
          currency={c.currency}
          label={'Counter currency ' + c.currency}
          onPress={() => setSheet('counters')}
        />
      </Spread>
      <T role="page" accessibilityRole="header">
        {c.name}
      </T>
      {summary}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button style={{ flex: 1 }} kind="tonal" href="/counters">
          Counters
        </Button>
        <Button style={{ flex: 1 }} disabled={c.paused || m.busy} onPress={() => m.show('ring')}>
          New sale
        </Button>
      </View>
      <SectionLink
        title="Open tickets"
        onPress={() => {
          m.show('sales')
          m.setFilter('waiting')
        }}
      />
      <View>
        {waiting.map((ticket) => (
          <Row
            key={ticket.id}
            glyph="receipt"
            title={ticket.number == null ? ticket.title : '#' + String(ticket.number).padStart(3, '0')}
            sub={ticket.order || ticket.label || undefined}
            end={
              <View style={{ alignItems: 'flex-end', maxWidth: '53%' }}>
                <T role="rowTitle" tnum>
                  {hidden
                    ? '••••'
                    : money(
                        Number(ticket.fiatMinor) / 100,
                        c.currency,
                        LOCALE,
                        c.currency === 'NGN' && BigInt(ticket.fiatMinor) % 100n === 0n
                          ? { minimumFractionDigits: 0 }
                          : undefined,
                      )}
                </T>
                <T role="rowSub">{ticket.status === 'open' && !ticket.needsReview ? 'Waiting' : ticket.statusLabel}</T>
              </View>
            }
            onPress={() => open(ticket.id)}
          />
        ))}
        {!waiting.length && m.sales.data && !m.sales.hasNextPage && !m.error && <T role="bodySm">No open tickets</T>}
        {m.sales.hasNextPage && (
          <TextButton
            onPress={() => {
              m.show('sales')
              m.setFilter('waiting')
            }}
          >
            See all open tickets
          </TextButton>
        )}
      </View>
      <Pressable accessibilityRole="button" onPress={() => setSheet('closeout')} hitSlop={8}>
        <Spread>
          <T role="rowTitle">End of day</T>
          <Icon name="caret-right" size={18} />
        </Spread>
      </Pressable>
      <TextButton style={{ alignSelf: 'center' }} onPress={() => void m.pause()}>
        {c.paused ? 'Resume counter' : 'Pause counter'}
      </TextButton>
      <Sheet title="Counters" open={sheet === 'counters'} onClose={() => setSheet(null)}>
        {m.list.data?.counters.map((counter) => (
          <Row
            key={counter.id}
            glyph="storefront"
            title={counter.name}
            sub={counter.currency + (counter.paused ? ' · Paused' : '')}
            onPress={() => {
              setSheet(null)
              m.show('detail', counter.id)
            }}
          />
        ))}
      </Sheet>
      <Sheet title="End of day" open={sheet === 'closeout'} onClose={() => setSheet(null)}>
        <View style={{ gap: 14 }}>
          <T role="title">{c.name}</T>
          {summary}
          <T role="bodySm">
            Paid tickets created today on this counter, in local time. Totals use ticket prices before refunds.
          </T>
          <Button
            onPress={() => {
              setSheet(null)
              router.push('/export')
            }}
          >
            Export CSV
          </Button>
          <Button kind="tonal" onPress={review}>
            Review sales
          </Button>
        </View>
      </Sheet>
    </>
  )
}

function Seller({ address, tabs }: { address: string; tabs?: ReactNode }) {
  const withNav = !!tabs
  const [find, setFind] = useState('')
  const p = useEmber()
  const { cluster, currency, hidden } = usePrefs()
  const m = useShop(api, { address, cluster }, currency, usePending(cluster + '.' + address), open)
  const { mode, current: c } = m
  const card = c && counterCard(c, LOCALE)
  const url = (process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN) + '/c/' + c?.id
  const workspace = withNav && (mode === 'detail' || mode === 'list')
  const counters = m.list.data?.counters
  const initial = counters?.find((item) => !item.paused) ?? counters?.[0]
  // Selecting a counter scopes useShop's sales query and pause action to that exact counter.
  const show = m.show
  useEffect(() => {
    if (withNav && mode === 'list' && initial) show('detail', initial.id)
  }, [mode, withNav, initial, show])
  const back = mode === 'list' || workspace ? undefined : m.back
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
      key={workspace ? 'workspace' : mode}
      kind={workspace ? 'root' : 'pushed'}
      pinned={workspace ? tabs : undefined}
      prices={workspace && !!initial}
      withNav={withNav}
      title={workspace ? '' : mode === 'ring' ? 'New sale' : shopTitles[mode]}
      back={back}
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        !workspace && mode === 'list' && !!counters?.length ? (
          <>
            <Button onPress={() => m.show('create')}>New counter</Button>
            <Button kind="plain" href="/charge">
              One-off charge
            </Button>
          </>
        ) : undefined
      }
    >
      <View style={{ gap: 16, flexGrow: 1 }}>
        {m.error ? (
          <>
            <Problem>{m.error}</Problem>
            <Button kind="secondary" onPress={() => void m.refresh()}>
              Refresh shop
            </Button>
          </>
        ) : null}
        {workspace &&
          (c ? (
            <Workspace key={c.id} c={c} m={m} />
          ) : counters?.length === 0 ? (
            <FirstCounter create={() => m.show('create')} />
          ) : (
            !m.error && <SkeletonRows count={4} />
          ))}
        {!workspace && mode === 'list' && (
          <>
            {m.list.isPending ? <SkeletonRows count={4} /> : null}
            {counters?.length === 0 ? <FirstCounter create={() => m.show('create')} /> : null}
            {(counters?.length ?? 0) > 1 && (
              <Input label="Search counters" search placeholder="Search counters" value={find} change={setFind} />
            )}
            {counters
              ?.filter((row) => counters.length === 1 || row.name.toLowerCase().includes(find.trim().toLowerCase()))
              .map((row) => (
                <Row
                  key={row.id}
                  glyph="storefront"
                  title={row.name}
                  sub={(row.paused ? 'Paused · ' : '') + counterPrice(row, LOCALE)}
                  onPress={() => m.show('detail', row.id)}
                />
              ))}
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
        {!workspace && mode === 'detail' && card && c && (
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
        {!workspace && ['detail', 'ring'].includes(mode) && !c && !m.error ? (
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
        {!workspace && mode !== 'ring' && mode !== 'create' && (mode !== 'list' || !!counters?.length) && (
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
        {!workspace && mode === 'detail' && card && c && (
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
                {c.cluster === 'mainnet' ? (
                  <MainnetButton />
                ) : (
                  <Button onPress={() => setPrefs({ cluster: 'devnet' })}>Switch to Devnet</Button>
                )}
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
