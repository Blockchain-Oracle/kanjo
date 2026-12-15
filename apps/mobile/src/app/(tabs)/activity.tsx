import { useActivity, sayProblem } from '@kanjo/api-client'
import { isFiatCurrency, money, statusText, timeOnly, type ClusterId } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Linking, Pressable, ScrollView, View, useWindowDimensions } from 'react-native'
import { api, queries } from '@/lib/api'
import { useSplits } from '@/lib/bills'
import { LOCALE, usePrefs, useActiveWallet } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useEmber } from '@/lib/theme'
import { useGutter, useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { SearchField } from '@/ui/search'
import { Sheet, SheetRadioRow } from '@/ui/sheet'
import { T } from '@/ui/text'
import { Inset, go, Button, IconButton, Logo, SkeletonRows, Moment, Spread, Row, TextButton } from '@/ui/parts'
import { Icon } from '@/ui/marks'

type ActivityState = ReturnType<typeof useActivity>
type Filter = ActivityState['filter']
type Swaps = ActivityState['swaps']
type Fill = NonNullable<Swaps['history']['data']>['pages'][number]['items'][number]
type Payment = ActivityState['groups'][number][1][number]
type Entry = NonNullable<ActivityState['feed']['data']>['pages'][number]['items'][number]

export default function Activity() {
  const { cluster, hidden } = usePrefs()
  const address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow()
  const signed = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  const connect = { pathname: '/connect', params: { then: '/activity' } } as const
  return (
    <Screen kind="root" title="" withNav refresh>
      <Spread style={{ marginBottom: 16 }}>
        <T role="titleLg" accessibilityRole="header">
          Activity
        </T>
        <IconButton
          label="Export activity"
          glyph="arrow-down"
          style={{ marginRight: -10 }}
          onPress={() => go('/export')}
        />
      </Spread>
      {address && signed ? (
        <Feed key={cluster + address} address={address} cluster={cluster} hidden={hidden} />
      ) : (
        <>
          <View style={{ flexDirection: 'row' }}>
            <SearchField
              placeholder="Search activity"
              accessibilityLabel="Search activity"
              showSoftInputOnFocus={false}
              onPressIn={() => go(connect)}
            />
          </View>
          <Moment glyph="lock-simple" title="Verify your wallet">
            Sign in to see private history.
          </Moment>
          <Button href={connect}>Connect wallet</Button>
        </>
      )}
    </Screen>
  )
}

/** Where an empty filter sends a person to put something in it. */
const STARTS = {
  ask: ['Get paid', '/get-paid?side=friend'],
  send: ['Send', '/send'],
  shop: ['Open a counter', '/counters'],
  markets: ['Markets', '/explore'],
} as const

function Filters({
  filters,
  active,
  pick,
}: {
  filters: ActivityState['filters']
  active: Filter
  pick: (f: Filter) => void
}) {
  const [open, setOpen] = useState(false)
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  const gutter = useGutter()
  // As on the board: the common ones in a row, and the chosen one alone beside All.
  const choices: readonly (Filter | 'Filters')[] =
    active === 'All'
      ? [...filters.filter((f) => f !== 'Received' && f !== 'Pending'), 'Filters']
      : ['All', active, 'Filters']
  return (
    <>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -gutter, flexGrow: 0 }}
        contentContainerStyle={{ gap: compact ? 4 : 5, paddingHorizontal: gutter }}
      >
        {choices.map((f) => {
          const selected = f === active
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected }}
              key={f}
              onPress={() => (f === 'Filters' ? setOpen(true) : pick(f))}
              hitSlop={{ top: 4, bottom: 4 }}
              style={{
                paddingHorizontal: compact ? 9 : 12,
                paddingVertical: compact ? 8 : 9,
                borderRadius: 24,
                backgroundColor: selected ? p.fg : p.inset,
              }}
            >
              <T role="label" style={{ fontSize: compact ? 12 : 13, color: selected ? p.surface : p.fg }}>
                {f}
              </T>
            </Pressable>
          )
        })}
      </ScrollView>
      <Sheet title="Filters" open={open} onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Filters">
          {filters.map((filter) => (
            <SheetRadioRow
              key={filter}
              title={filter}
              checked={filter === active}
              onPress={() => {
                pick(filter)
                setOpen(false)
              }}
            />
          ))}
        </View>
      </Sheet>
    </>
  )
}

function Values({ amount, detail, quiet }: { amount: string; detail?: string; quiet?: boolean }) {
  return (
    <View style={{ alignItems: 'flex-end', maxWidth: '53%' }}>
      <T role="rowTitle" tone={quiet ? 'fg3' : 'fg'} tnum style={{ textAlign: 'right' }}>
        {amount}
      </T>
      {!!detail && (
        <T role="rowSub" tnum style={{ textAlign: 'right' }}>
          {detail}
        </T>
      )}
    </View>
  )
}

function PaymentRow({
  item,
  row,
  hidden,
  image,
}: {
  item: Entry
  row: Payment
  hidden: boolean
  image?: string | null
}) {
  const review = item.needsReview
  const paid = !!item.receipt
  const bill = item.kind !== 'send'
  const fiat = hidden
    ? '••••'
    : isFiatCurrency(item.fiatCurrency)
      ? money(Number(item.fiatMinor) / 100, item.fiatCurrency, LOCALE)
      : null
  const amount = (review || (!paid && bill)) && fiat ? fiat : row.amount
  const status = paid
    ? item.incoming
      ? 'Received'
      : 'Sent'
    : item.status === 'open' && bill
      ? 'Waiting'
      : row.closed
        ? statusText[item.status]
        : row.name
  const title = review && paid ? 'Paid twice' : row.title
  const sub = review ? (paid ? 'Review refund' : 'Review payment') : row.time + ' · ' + status
  return (
    <Row
      title={title}
      sub={sub}
      glyph={review ? 'arrows-clockwise' : 'receipt'}
      lead={
        !review && paid ? <Logo symbol={row.symbol} src={row.image !== undefined ? row.image : image} /> : undefined
      }
      end={
        <Values
          amount={amount}
          quiet={row.closed}
          detail={review ? '›' : row.value.replace('≈ ', '').replace(' at settlement', '')}
        />
      }
      href={{ pathname: '/r/[id]', params: { id: row.id } }}
    />
  )
}

function SwapRow({
  swaps,
  group: g,
  hidden,
  fill,
}: {
  swaps: Swaps
  group: Swaps['groups'][number]
  hidden: boolean
  fill: Fill
}) {
  const single = g.lines.length === 1 ? fill : null
  const expanded = swaps.selected === g.id
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => swaps.select(expanded ? '' : g.id)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 7 }}
      >
        <Logo src={g.image} symbol={g.symbol} />
        <View style={{ flex: 1 }}>
          <T role="rowTitle">{single && !g.gift ? 'Swapped ' + single.input.symbol : g.title}</T>
          <T role="rowSub">
            {timeOnly(fill.at, LOCALE)} · {g.gift ? 'Starter stocks' : hidden ? g.title : g.amount}
          </T>
        </View>
        {single ? (
          <Values
            amount={(hidden ? '' : '+') + g.got + ' ' + single.output.symbol}
            detail={g.gift ? g.amount : (hidden ? '' : '−') + g.paid + ' ' + single.input.symbol}
          />
        ) : (
          <Values amount={g.amount} />
        )}
      </Pressable>
      {expanded && (
        <Inset>
          <T role="rowTitle">{g.evidence}</T>
          <T role="rowSub">{g.note}</T>
          {g.lines.map((l) => (
            <View key={l.id} style={{ gap: 5 }}>
              <T role="bodySm">{l.name}</T>
              <T role="monoSm">{l.mints}</T>
              <T role="rowTitle">{l.price}</T>
              <T role="rowSub">{l.source}</T>
            </View>
          ))}
          <T role="bodySm">Network fee · {g.fee}</T>
          <Button kind="secondary" onPress={() => void Linking.openURL(g.url)}>
            Open Solana Explorer
          </Button>
        </Inset>
      )}
    </View>
  )
}

function Feed({ cluster, address, hidden }: { cluster: ClusterId; address: string; hidden: boolean }) {
  const rates = useQuery(queries.rates())
  const { currency } = usePrefs()
  const [weekly, setWeekly] = useState(false)
  const a = useActivity(api, { cluster, address, currency }, LOCALE, hidden, useSplits())
  const { feed, swaps, summary } = a
  const active = a.filter
  const pick = a.setFilter
  const only = active === 'Swaps'
  const showSwaps = a.swapsHere && (only || active === 'All')
  const showSummary = active === 'All' && (!!summary || !!swaps.summary)
  const today = new Date().setHours(0, 0, 0, 0)
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const days = new Map<number, ReactNode[]>()
  const needs: ReactNode[] = []
  const entries = new Map(feed.data?.pages.flatMap((p) => p.items.map((item) => [item.id, item] as const)))
  const timeline: { at: number; row: ReactNode }[] = []
  if (!only)
    for (const [, rows] of a.groups)
      for (const row of rows) {
        const item = entries.get(row.id)
        if (!item) continue
        const payment = (
          <PaymentRow
            key={row.id}
            item={item}
            row={row}
            hidden={hidden}
            image={rates.data?.value.coins[row.symbol === 'SOL' ? 'solana' : 'usd-coin']?.image}
          />
        )
        if (item.needsReview) needs.push(payment)
        else timeline.push({ at: Date.parse(item.at), row: payment })
      }
  if (showSwaps) {
    const fills = new Map(swaps.history.data?.pages.flatMap((p) => p.items.map((f) => [f.id, f] as const)))
    for (const group of swaps.groups) {
      const fill = group.lines.length ? fills.get(group.lines[0].id) : undefined
      if (fill)
        timeline.push({
          at: Date.parse(fill.at),
          row: <SwapRow fill={fill} key={group.id} group={group} swaps={swaps} hidden={hidden} />,
        })
    }
  }
  for (const { at, row } of timeline.sort((a, b) => b.at - a.at)) {
    const day = new Date(at).setHours(0, 0, 0, 0)
    const rows = days.get(day) ?? []
    rows.push(row)
    days.set(day, rows)
  }
  const loading = (!only && feed.isPending) || (showSwaps && swaps.history.isPending)
  const failed = (!only && feed.isError) || (showSwaps && swaps.history.isError)
  const empty = !failed && !loading && !days.size && !needs.length
  const first = empty && active === 'All' && !a.input && !a.searching
  const start = a.empty.start && STARTS[a.empty.start]
  const weeklyLink = showSummary && (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => setWeekly(true)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      <T role="label" tone="fg2">
        Weekly summary
      </T>
      <Icon name="caret-right" size={18} />
    </Pressable>
  )
  return (
    <View style={{ gap: 16, flexGrow: 1 }}>
      <View style={{ flexDirection: 'row' }}>
        <SearchField
          accessibilityLabel={showSwaps ? 'Search activity' : 'Search payments'}
          placeholder="Search activity"
          maxLength={100}
          value={a.input}
          onChangeText={a.setInput}
        />
      </View>
      {first ? (
        <>
          <Moment glyph="clock-counter-clockwise" title="Your receipts go here">
            Ask for a payment or send USDC.
          </Moment>
          <Button href="/get-paid">Get paid</Button>
        </>
      ) : (
        <>
          {(!loading || active !== 'All' || days.size > 0 || needs.length > 0) && (
            <Filters filters={a.filters} active={active} pick={pick} />
          )}
          {showSwaps && swaps.history.isError && (
            <Button kind="secondary" onPress={() => void swaps.history.refetch()}>
              Retry swap history
            </Button>
          )}
          {showSwaps && swaps.partial && <T role="bodySm">Some swaps may be missing or out of date.</T>}
          {!only && feed.isError && (
            <View style={{ gap: 8 }}>
              <T role="bodySm">{sayProblem(feed.error, 'Couldn’t refresh your activity. Try again.')}</T>
              <Button kind="secondary" onPress={() => void feed.refetch()}>
                Retry
              </Button>
            </View>
          )}
          {!!needs.length && (
            <>
              <Spread>
                <T role="title" accessibilityRole="header">
                  Needs you
                </T>
                {!days.size && weeklyLink}
              </Spread>
              <View>{needs}</View>
            </>
          )}
          {Array.from(days, ([day, rows], index) => (
            <View key={day} style={{ gap: 16 }}>
              <Spread>
                <T role="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
                  {day === today
                    ? 'Today'
                    : day === yesterday.getTime()
                      ? 'Yesterday'
                      : new Date(day).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric', year: 'numeric' })}
                </T>
                {index === 0 && weeklyLink}
              </Spread>
              <View>{rows}</View>
            </View>
          ))}
          {loading && <SkeletonRows count={days.size ? 1 : 4} />}
          {empty && (
            <>
              <T role="bodySm">
                {only && (a.searching || swaps.history.hasNextPage)
                  ? 'No matching swaps in the loaded dates.'
                  : a.empty.title}
              </T>
              {a.searching ? (
                <Button
                  kind="secondary"
                  onPress={() => {
                    pick('All')
                    a.setInput('')
                  }}
                >
                  Clear filters
                </Button>
              ) : start ? (
                <Button kind="secondary" href={start[1]}>
                  {start[0]}
                </Button>
              ) : null}
            </>
          )}
        </>
      )}
      {only && swaps.from && <T role="rowSub">Showing back to {swaps.from}</T>}
      {only && swaps.history.hasNextPage && (
        <Button
          kind="secondary"
          busy={swaps.history.isFetchingNextPage}
          onPress={() => void swaps.history.fetchNextPage()}
        >
          {swaps.isMore ? 'More swaps' : 'Previous 30 days'}
        </Button>
      )}
      {!first && !only && showSwaps && swaps.history.hasNextPage && (
        <TextButton onPress={() => pick('Swaps')}>View swap history</TextButton>
      )}
      {!only && feed.hasNextPage && (
        <Button kind="secondary" busy={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()}>
          Show earlier activity
        </Button>
      )}
      <Sheet title="Weekly summary" open={weekly} onClose={() => setWeekly(false)}>
        <View style={{ gap: 12 }}>
          <T role="rowSub">Last 7 days</T>
          {summary &&
            [
              ['Received', summary.received],
              ['Sent', summary.sent],
              ...(summary.sentSol ? [['Paid with SOL', summary.sentSol]] : []),
              ...summary.assets,
            ].map(([label, value]) => (
              <Spread key={label}>
                <T role="bodySm" style={{ flexShrink: 1 }}>
                  {label}
                </T>
                <T role="rowTitle" tnum>
                  {value}
                </T>
              </Spread>
            ))}
          {!!swaps.summary && <T>{swaps.summary}</T>}
          {!!swaps.realized && <T role="rowSub">{swaps.realized}</T>}
        </View>
      </Sheet>
    </View>
  )
}
