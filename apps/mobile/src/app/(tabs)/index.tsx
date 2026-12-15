import { useKeptTestWallet, useSwapsHere, type Bill, type useActivity } from '@kanjo/api-client'
import {
  shortAddress,
  money,
  isFiatCurrency,
  isTestWallet,
  CLUSTERS,
  summarizeWallet,
  timeOnly,
  statusText,
  dayMove,
  signedMoney,
  lockedFiat,
  type HoldingLine,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Redirect } from 'expo-router'
import { Discover } from '@/ui/discovery'
import { CurrencyChip, CurrencySheet } from '@/ui/preferences'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { Platform, Pressable, View } from 'react-native'

import { billStore } from '@/lib/bills'
import { isSignedIn, useSession } from '@/lib/session'
import { LoanStrip } from '@/ui/loans'
import { TryKanjo } from '@/ui/try-kanjo'
import { WidgetCard } from '@/ui/widget-card'
import { api, queries, queryClient } from '@/lib/api'
import { setPrefs, useActiveWallet, usePrefs, type DeviceWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useOnline, useView, type View as ViewState } from '@/lib/view'
import {
  Amount,
  gecko,
  Banner,
  Bone,
  Inset,
  Chip,
  Button,
  Moment,
  Spread,
  IconButton,
  Label,
  QuickActions,
  Row,
  SectionHead,
  SectionLink,
  SkeletonRows,
  TextButton,
  WalletChip,
  go,
} from '@/ui/parts'
import { HoldingRow, Watchlist } from '@/ui/rows'
import { Screen } from '@/ui/screen'
import { Sheet, afterSheet } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WalletsSheet } from '@/ui/wallets-sheet'
import { openTestWallet } from '@/wallets/test-wallet'
import { useTestWallet } from '@/wallets/use-test-wallet'

/** Home lists the largest holdings; Portfolio lists them all. */
const HOME_ROWS = 4

export default function Home() {
  const view = useView()
  const wallet = useActiveWallet()
  const { welcomed, wallets } = usePrefs()
  const [sheet, setSheet] = useState<'more' | 'wallets' | 'currency' | null>(null)
  const currency = <CurrencyChip currency={view.currency} onPress={() => setSheet('currency')} />
  // A new phone meets the welcome first. Links into the app open what they name.
  if (!welcomed && !wallets.length) return <Redirect href="/welcome" />
  return (
    <Screen
      kind="root"
      title=""
      withNav
      refresh
      lead={
        wallet ? (
          <WalletChip name={wallet.name} address={wallet.address} onOpen={() => setSheet('wallets')} />
        ) : undefined
      }
    >
      {wallet ? (
        <>
          <Spread style={{ marginBottom: 14 }}>
            {currency}
            <View style={{ flexDirection: 'row', marginRight: -10 }}>
              <IconButton glyph="magnifying-glass" label="Search markets" onPress={() => go('/explore')} />
              <IconButton glyph="bell" label="Price alerts" onPress={() => go('/alerts')} />
              <IconButton
                glyph={view.hidden ? 'eye-slash' : 'eye'}
                label={view.hidden ? 'Show balances' : 'Hide balances'}
                onPress={() => setPrefs({ hidden: !view.hidden })}
              />
            </View>
          </Spread>
          <WalletHome key={wallet.address + view.cluster} wallet={wallet} view={view} onMore={() => setSheet('more')} />
        </>
      ) : (
        <Discover>
          <T role="page" accessibilityRole="header">
            Your wallet
          </T>
          <Inset style={{ paddingVertical: 9 }}>
            <Row inset glyph="wallet" title="Connect wallet" sub="Use a wallet or create one" href="/connect" />
            <TestWalletRow />
          </Inset>
          <Spread>
            {currency}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="How Kanjo works"
              hitSlop={7}
              onPress={() => go('/welcome')}
            >
              <Chip style={{ paddingVertical: 6, paddingHorizontal: 11 }}>How Kanjo works</Chip>
            </Pressable>
          </Spread>
          <QuickActions onMore={() => setSheet('more')} />
          <Watchlist view={view} />
        </Discover>
      )}
      <CurrencySheet open={sheet === 'currency'} onClose={() => setSheet(null)} />
      <MoreSheet open={sheet === 'more'} onClose={() => setSheet(null)} view={view} />
      <WalletsSheet open={sheet === 'wallets'} onClose={() => setSheet(null)} />
    </Screen>
  )
}

/** For someone without a wallet, or not ready to bring one: the whole app, already full. */
function TestWalletRow() {
  const test = useTestWallet()
  return (
    <Row
      inset
      glyph="drop"
      title="Try a test wallet"
      sub={test.busy ?? (test.problem || 'Stocks and money to try')}
      subLines={2}
      busy={!!test.busy}
      onPress={() => void test.open()}
    />
  )
}

const Column = ({ children, busy = false }: { children: ReactNode; busy?: boolean }) => (
  <View style={{ gap: 16 }} accessibilityState={busy ? { busy } : undefined}>
    {children}
  </View>
)

function WalletHome({ wallet, view, onMore }: { wallet: DeviceWallet; view: ViewState; onMore: () => void }) {
  const p = useEmber()
  const mainnet = view.cluster === 'mainnet'
  const holdings = useQuery(queries.holdings(view.cluster, wallet.address))
  // As on the board: Android shows the Seeker label on Mainnet (DESIGN.md, Seeker).
  const seeker = useQuery({ ...queries.seeker(wallet.address), enabled: mainnet && Platform.OS === 'android' })
  const online = useOnline()
  useNow()
  const test = isTestWallet(wallet)

  const tag = mainnet ? 'Balance · Mainnet' : test ? 'Test money' : 'Test value · Devnet'
  const retry = (
    <TextButton onPress={() => void holdings.refetch()} color={p.ember}>
      Retry
    </TextButton>
  )

  if (!holdings.data) {
    if (holdings.isError) {
      return (
        <Column>
          <Banner glyph="wifi-slash" fail action={retry}>
            {online
              ? `Solana ${CLUSTERS[view.cluster].label} didn't answer, so your balance can't load. Your funds are safe on the network.`
              : "You're offline, so your balance can't load. Your funds are safe on the network."}
          </Banner>
          <QuickActions onMore={onMore} />
          <Watchlist view={view} />
        </Column>
      )
    }
    return (
      <Column busy>
        <View style={{ gap: 12 }}>
          <Label>{tag}</Label>
          <Bone width="60%" height={56} />
          <Bone width="72%" />
        </View>
        <QuickActions onMore={onMore} />
        <View>
          <SectionHead title="Holdings" />
          <SkeletonRows count={2} />
        </View>
      </Column>
    )
  }

  const answer = holdings.data
  const summary = summarizeWallet(answer.value.holdings, view.fxRate, mainnet ? [] : [CLUSTERS.devnet.usdcMint])
  const prices = answer.value.prices
  const unpricedNames = summary.lines
    .filter((line) => line.priceUsd == null && line.shown !== '0')
    .map((line) => line.symbol)

  const notes: ReactNode[] = []
  if (!online) {
    notes.push(
      <Banner key="offline" glyph="wifi-slash">
        {`You're offline. Showing balances from ${timeOnly(answer.fetchedAt, view.locale)}.`}
      </Banner>,
    )
  } else if (holdings.isRefetchError) {
    notes.push(
      <Banner key="rpc" glyph="clock" action={retry}>
        {`Couldn't refresh from Solana ${CLUSTERS[view.cluster].label}. Showing balances from ${timeOnly(answer.fetchedAt, view.locale)}.`}
      </Banner>,
    )
  }
  if (prices.stale && !summary.empty) {
    notes.push(
      <Banner key="stale" glyph="clock" action={retry}>
        {prices.fetchedAt != null
          ? gecko(
              `Couldn't refresh prices. Showing CoinGecko's prices from ${timeOnly(prices.fetchedAt, view.locale)}.`,
            )
          : gecko("Couldn't load prices from CoinGecko, so values are unavailable.")}
      </Banner>,
    )
  }
  if (unpricedNames.length) {
    notes.push(
      <Banner key="partial" glyph="warning-circle">
        {unpricedNames.length === 1 ? `${unpricedNames[0]} has` : `${unpricedNames.length} tokens have`} no price right
        now, so the total leaves {unpricedNames.length === 1 ? 'it' : 'them'} out.
      </Banner>,
    )
  }

  const move = dayMove(summary.lines)
  const first = summary.empty && !mainnet && !test
  const shown = summary.lines.slice(0, HOME_ROWS)
  const note = view.hidden
    ? 'Balances hidden'
    : !mainnet
      ? (summary.unpriced ? 'Partial test value' : 'Test value') + ' · No cash value'
      : summary.empty
        ? 'Personal · ' + shortAddress(wallet.address)
        : view.fxRate == null
          ? `CoinGecko has no ${view.currency} rate right now.`
          : move
            ? signedMoney(move.value, view.currency, view.locale) + ' today'
            : null
  return (
    <View style={{ gap: summary.empty || view.hidden ? 16 : 10, flexGrow: 1 }}>
      <View style={{ gap: 8 }}>
        <Amount
          value={summary.empty ? 0 : summary.total}
          currency={view.currency}
          locale={view.locale}
          hidden={view.hidden}
          ariaPrefix={mainnet ? 'Balance ' : 'Test value '}
        />
        {note && (
          <T role="body" tone="fg3" tnum>
            {gecko(note)}
          </T>
        )}
        {mainnet && seeker.data?.value.holds && !view.hidden && !summary.empty ? (
          <T role="rowSub">Seeker · Fees on eligible bills</T>
        ) : null}
      </View>
      {!first && <QuickActions onMore={onMore} />}
      {notes.length ? <View style={{ gap: 8 }}>{notes}</View> : null}
      {first ? (
        <>
          <T role="title" accessibilityRole="header">
            Start here
          </T>
          <View>
            <Row glyph="receipt" title="Ask a friend" sub="Share a bill or QR" href="/get-paid?side=friend" />
            <Row
              glyph="storefront"
              title="Open a shop counter"
              sub="Take payments in person"
              href="/get-paid?side=shop"
            />
            <Row glyph="drop" title="Devnet faucet" sub="Free test USDC and SOL" href="/test-funds" />
          </View>
          <Watchlist view={view} limit={1} />
        </>
      ) : summary.empty ? (
        <>
          <Moment glyph="wallet" title="Ready to receive">
            Add money or share a bill.
          </Moment>
          <View style={{ gap: 6 }}>
            <Button href="/add">Add money</Button>
            <TextButton style={{ alignSelf: 'center' }} onPress={() => go('/get-paid')}>
              Get paid
            </TextButton>
          </View>
        </>
      ) : (
        <>
          {!view.hidden && <NeedsYou view={view} address={wallet.address} />}
          <SectionLink
            title="Holdings"
            chevron={!view.hidden}
            label={summary.lines.length > HOME_ROWS ? 'Holdings, see all ' + summary.lines.length : 'Holdings'}
            onPress={() => go('/portfolio')}
          />
          <View>
            {shown.map((line) => (
              <HoldingRow
                key={line.mint}
                line={line}
                currency={view.currency}
                locale={view.locale}
                dense={!view.hidden}
                hidden={view.hidden}
                change24h={line.change24h}
              />
            ))}
          </View>
          {summary.unnamed > 0 && (
            <T role="rowSub">
              {summary.unnamed === 1 ? '1 other token' : `${summary.unnamed} other tokens`} with no name or price{' '}
              {summary.unnamed === 1 ? "isn't shown." : "aren't shown."}
            </T>
          )}
        </>
      )}
      {test ? <KeepTestWallet address={wallet.address} lines={summary.lines} /> : null}
      {mainnet ? (
        <LoanStrip home />
      ) : first ? null : (
        <TryKanjo address={wallet.address} lines={summary.lines} test={test} />
      )}
      {summary.empty ? null : <WidgetCard at={holdings.dataUpdatedAt} />}
    </View>
  )
}

/** Signs a test wallet back in and fills it, saying so only while the stocks and money are on their way. */
function KeepTestWallet({ address, lines }: { address: string; lines: HoldingLine[] }) {
  const desk = useSwapsHere(queries.desk(), 'devnet')
  const signed = isSignedIn(address, useSession())
  const filling = useKeptTestWallet({ api, desk, wallet: address, signed, lines, signIn: openTestWallet })
  return filling ? <Banner glyph="clock">Adding test stocks and money to your wallet…</Banner> : null
}

// Subscribe only to snapshots that Activity and the last live bills have already loaded.
// Avoid starting background polls or mounting a query with a different fetch policy.
const subscribe = (notify: () => void) => queryClient.getQueryCache().subscribe(notify)
function useLastBill(view: ViewState, address: string, kind: 'request' | 'charge') {
  const store = billStore(view.cluster, kind)
  const { last } = useSyncExternalStore(store.subscribe, store.get)
  return useSyncExternalStore(subscribe, () =>
    last?.address === address ? queryClient.getQueryData<Bill>(['request', last.id]) : undefined,
  )
}
function NeedsYou({ view, address }: { view: ViewState; address: string }) {
  const session = useSession()
  const now = useNow(1000)
  const request = useLastBill(view, address, 'request')
  const charge = useLastBill(view, address, 'charge')
  type Feed = NonNullable<ReturnType<typeof useActivity>['feed']['data']>
  const feed = useSyncExternalStore(subscribe, () =>
    queryClient.getQueryData<Feed>(['activity', view.cluster, address, view.currency, 'All', '']),
  )
  const p = useEmber()
  if (!isSignedIn(address, session) || Date.parse(session?.expiresAt ?? '') <= now) return null
  const rows = new Map<
    string,
    { title: string; sub: string; bill: Pick<Bill, 'fiatCurrency' | 'fiatMinor'>; review: boolean }
  >()
  for (const item of feed?.pages.flatMap((page) => page.items) ?? []) {
    if (item.needsReview)
      rows.set(item.id, {
        title: item.label || (item.receipt ? 'Paid twice' : 'Check transfers'),
        sub: item.receipt ? 'Review refund' : 'Review payment',
        bill: item,
        review: true,
      })
  }
  for (const bill of [request, charge]) {
    if (
      !bill ||
      rows.has(bill.id) ||
      bill.cluster !== view.cluster ||
      !['open', 'checking', 'paying', 'underpaid'].includes(bill.status)
    )
      continue
    const seconds = Math.ceil((Date.parse(bill.expiresAt) - now) / 1000)
    if (bill.status === 'open' && seconds <= 0) continue
    rows.set(bill.id, {
      title: bill.label || (bill.kind === 'request' ? 'Bill' : 'Shop ticket'),
      sub:
        bill.status === 'open'
          ? `Waiting · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} left`
          : statusText[bill.status],
      bill,
      review: false,
    })
  }
  if (!rows.size) return null
  return (
    <View style={{ gap: 10 }}>
      <SectionLink title="Needs you" onPress={() => go('/activity')} />
      <Inset style={{ paddingVertical: 14, gap: 0 }}>
        {Array.from(rows)
          .slice(0, 3)
          .map(([id, { title, sub, bill, review }], index) => (
            <View key={id} style={index ? { borderTopWidth: 1, borderTopColor: p.line } : undefined}>
              <Row
                inset
                glyph={review ? 'arrows-clockwise' : 'receipt'}
                title={title}
                sub={sub}
                end={
                  <T role="rowTitle" tnum style={{ maxWidth: '53%' }}>
                    {isFiatCurrency(bill.fiatCurrency)
                      ? money(Number(bill.fiatMinor) / 100, bill.fiatCurrency, view.locale)
                      : lockedFiat(bill.fiatMinor, bill.fiatCurrency, view.locale)}
                  </T>
                }
                href={{ pathname: '/r/[id]', params: { id } }}
              />
            </View>
          ))}
      </Inset>
    </View>
  )
}

function MoreSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: ViewState }) {
  const devnet = view.cluster !== 'mainnet'
  const test = isTestWallet(useActiveWallet())
  const to = (href: Parameters<typeof go>[0]) => () => {
    onClose()
    afterSheet(() => go(href))
  }
  return (
    <Sheet open={open} onClose={onClose} title="More">
      <View style={{ gap: 2 }}>
        <Row glyph="storefront" title="Shop" sub="Counters and open tickets" onPress={to('/get-paid?side=shop')} />
        <Row
          glyph="paper-plane-tilt"
          title="Cash out"
          sub={devnet ? 'Solana Mainnet only' : 'Bank or wallet'}
          onPress={to('/cash-out')}
          disabled={devnet}
        />
        <Row glyph="house" title="Widgets" sub="Your balance on the Home Screen" onPress={to('/widget')} />
        <Row glyph="lock-simple" title="Stock loans" sub="Jupiter Lend" onPress={to('/loan')} />
        <Row glyph="arrow-down" title="Export activity" sub="CSV" onPress={to('/export')} />
        <Row glyph="bell" title="Price alerts" onPress={to('/alerts')} />
        {devnet && !test && (
          <Row glyph="drop" title="Devnet faucet" sub="Free test USDC and SOL" onPress={to('/test-funds')} />
        )}
        <Row glyph="storefront" title="One-off sale" sub="A price for a customer to pay" onPress={to('/charge')} />
        <Row glyph="qr-code" title="Receive to address" sub="Your address and QR" onPress={to('/receive')} />
        <Row glyph="question" title="How Kanjo works" onPress={to('/welcome')} />
      </View>
    </Sheet>
  )
}
