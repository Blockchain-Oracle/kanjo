/**
 * Home (S02 checks 28–30), as on web and the board's phone variants: the active wallet's real
 * holdings on the current cluster, valued with CoinGecko prices in the display currency, with the
 * time of every figure. On Android a Seeker label shows on Mainnet when the wallet holds a Seeker
 * Genesis Token. Guests see how to start.
 */
import type { Bill, useActivity } from '@kanjo/api-client'
import {
  CURRENCY_FLAG,
  CLUSTERS,
  summarizeWallet,
  timeOnly,
  statusText,
  dayMove,
  signedMoney,
  lockedFiat,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import type { FlagCode } from '@kanjo/tokens'
import { Discover } from '@/ui/discovery'
import { NetworkSheet, CurrencySheet } from '@/ui/preferences'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { Platform, Pressable, View } from 'react-native'

import { billStore } from '@/lib/bills'
import { isSignedIn, useSession } from '@/lib/session'
import { LoanStrip } from '@/ui/loans'
import { queries, queryClient } from '@/lib/api'
import { setPrefs, useActiveWallet, type DeviceWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useOnline, useView, type View as ViewState } from '@/lib/view'
import { Icon, Flag } from '@/ui/marks'
import {
  Amount,
  Banner,
  Bone,
  Avatar,
  ClusterChip,
  Inset,
  Credits,
  IconButton,
  Label,
  PriceCredit,
  QuickActions,
  Row,
  RpcCredit,
  SectionHead,
  SeeAll,
  SkeletonRows,
  TerminalCredit,
  TextButton,
  WalletChip,
  go,
} from '@/ui/parts'
import { HoldingRow, Watchlist, PnlStrip } from '@/ui/rows'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WalletsSheet } from '@/ui/wallets-sheet'

/** Home lists the largest holdings; Portfolio lists them all. */
const HOME_ROWS = 10

export default function Home() {
  const view = useView()
  const p = useEmber()
  const wallet = useActiveWallet()
  const [sheet, setSheet] = useState<'more' | 'wallets' | 'network' | 'currency' | null>(null)
  return (
    <Screen
      kind="root"
      title=""
      withNav
      refresh
      actions={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Network"
          onPress={() => setSheet('network')}
          style={{ minHeight: 44, justifyContent: 'center' }}
        >
          <ClusterChip cluster={view.cluster} short />
        </Pressable>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="You"
            onPress={() => go('/you')}
            style={{ minHeight: 44, justifyContent: 'center' }}
          >
            <Avatar size={36} address={wallet?.address ?? null} neutral={!wallet} />
          </Pressable>
          {wallet ? (
            <WalletChip name={wallet.name} address={wallet.address} onOpen={() => setSheet('wallets')} />
          ) : (
            <T role="title">Kanjo</T>
          )}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {wallet ? (
            <IconButton glyph="magnifying-glass" label="Search markets" onPress={() => go('/explore')} />
          ) : null}
          <IconButton glyph="bell" label="Price alerts" onPress={() => go('/alerts')} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Pressable
          accessibilityLabel="Display currency"
          accessibilityRole="button"
          onPress={() => setSheet('currency')}
          style={{
            flexDirection: 'row',
            minHeight: 44,
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 12,
            borderRadius: 24,
            backgroundColor: p.inset,
          }}
        >
          <Flag code={CURRENCY_FLAG[view.currency] as FlagCode} size={22} />
          <T role="rowTitle">{view.currency}</T>
          <Icon name="caret-down" size={14} />
        </Pressable>
        <View style={{ flex: 1 }} />
        {wallet ? (
          <IconButton
            glyph={view.hidden ? 'eye-slash' : 'eye'}
            label={view.hidden ? 'Show balances' : 'Hide balances'}
            onPress={() => setPrefs({ hidden: !view.hidden })}
          />
        ) : (
          <TextButton label="How Kanjo works" onPress={() => go('/welcome')}>
            Guide
          </TextButton>
        )}
      </View>
      {wallet ? (
        <WalletHome key={wallet.address + view.cluster} wallet={wallet} view={view} onMore={() => setSheet('more')} />
      ) : (
        <GuestHome view={view} onMore={() => setSheet('more')} />
      )}
      <NetworkSheet open={sheet === 'network'} cluster={view.cluster} onClose={() => setSheet(null)} />
      <CurrencySheet open={sheet === 'currency'} onClose={() => setSheet(null)} />
      <MoreSheet open={sheet === 'more'} onClose={() => setSheet(null)} view={view} />
      <WalletsSheet open={sheet === 'wallets'} onClose={() => setSheet(null)} />
    </Screen>
  )
}

const Column = ({ children, busy = false }: { children: ReactNode; busy?: boolean }) => (
  <View style={{ gap: 16 }} accessibilityState={busy ? { busy } : undefined}>
    {children}
  </View>
)

function GuestHome({ view, onMore }: { view: ViewState; onMore: () => void }) {
  return (
    <Discover>
      <T role="titleLg" accessibilityRole="header">
        Your wallet
      </T>
      <Inset style={{ paddingVertical: 4 }}>
        <Row glyph="wallet" title="Connect wallet" sub="Use a wallet or create one" href="/connect" />
      </Inset>
      <QuickActions onMore={onMore} />
      <Row glyph="drop" title="Get test money" sub="Try a bill on Devnet for free" href="/test-funds" />
      <Watchlist view={view} />
    </Discover>
  )
}

function WalletHome({ wallet, view, onMore }: { wallet: DeviceWallet; view: ViewState; onMore: () => void }) {
  const p = useEmber()
  const mainnet = view.cluster === 'mainnet'
  const holdings = useQuery(queries.holdings(view.cluster, wallet.address))
  const rates = useQuery(queries.rates())
  const pnl = useQuery({ ...queries.pnl(wallet.address), enabled: mainnet })
  // As on the board: Android shows the Seeker label on Mainnet (DESIGN.md, Seeker).
  const seeker = useQuery({ ...queries.seeker(wallet.address), enabled: mainnet && Platform.OS === 'android' })
  const online = useOnline()
  useNow()

  const tag = mainnet ? 'Balance · Mainnet' : 'Test value · Devnet'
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
        <Watchlist view={view} />
      </Column>
    )
  }

  const answer = holdings.data
  const summary = summarizeWallet(answer.value.holdings, view.fxRate, mainnet ? [] : [CLUSTERS.devnet.usdcMint])
  const prices = answer.value.prices
  const change = (coinId: string | null) => (coinId ? (rates.data?.value.coins[coinId]?.change24h ?? null) : null)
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
          ? `Couldn't refresh prices. Showing CoinGecko's prices from ${timeOnly(prices.fetchedAt, view.locale)}.`
          : "Couldn't load prices from CoinGecko, so values are unavailable."}
      </Banner>,
    )
  }
  if (!mainnet && unpricedNames.length) {
    notes.push(
      <Banner key="partial" glyph="warning-circle">
        {unpricedNames.length === 1 ? `${unpricedNames[0]} has` : `${unpricedNames.length} tokens have`} no price right
        now, so the total leaves {unpricedNames.length === 1 ? 'it' : 'them'} out.
      </Banner>,
    )
  }

  const note = summary.empty
    ? `Your ${CLUSTERS[view.cluster].label} wallet is empty.`
    : view.fxRate == null
      ? `CoinGecko has no ${view.currency} rate right now, so values are unavailable.`
      : mainnet
        ? summary.unpriced
          ? `${summary.unpriced === 1 ? '1 token has' : `${summary.unpriced} tokens have`} no price, so the total leaves ${summary.unpriced === 1 ? 'it' : 'them'} out.`
          : 'Real money · Mainnet'
        : 'Test value · No cash value · Mainnet prices'
  const perk = mainnet && seeker.data && seeker.data.value.holds

  const move = dayMove(summary.lines, change)
  const shown = summary.lines.slice(0, HOME_ROWS)
  return (
    <Column>
      {notes.length ? <View style={{ gap: 8 }}>{notes}</View> : null}
      <View style={{ gap: 8 }}>
        <Amount
          value={summary.empty ? 0 : summary.total}
          currency={view.currency}
          locale={view.locale}
          hidden={view.hidden}
          ariaPrefix={mainnet ? 'Balance ' : 'Test value '}
        />
        {move && !view.hidden && !summary.empty && (
          <T role="rowSub" tnum>
            {signedMoney(move.value, view.currency, view.locale)} · 24h
          </T>
        )}
        <T role="rowSub">{note}</T>
        {perk ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="seal-check" size={16} color={p.ember} />
            <T style={{ fontSize: 14, lineHeight: 20 }}>Seeker · Fees on us</T>
          </View>
        ) : null}
      </View>
      {summary.empty ? (
        <View>
          <SectionHead title="Start here" />
          <Row glyph="receipt" title="Ask a friend" sub="Share a bill or QR" href="/request" />
          <Row glyph="storefront" title="Open a shop counter" sub="Take payments in person" href="/counters" />
          <Row
            glyph="plus"
            title={mainnet ? 'Add money' : 'Get test money'}
            sub={mainnet ? 'Fund your wallet' : 'Try a payment'}
            href={mainnet ? '/add' : '/test-funds'}
          />
          <QuickActions onMore={onMore} />
        </View>
      ) : (
        <View>
          <QuickActions onMore={onMore} />
          <NeedsYou view={view} address={wallet.address} />
          <SectionHead
            title="Holdings"
            action={
              <SeeAll
                href="/portfolio"
                text={summary.lines.length > HOME_ROWS ? `See all ${summary.lines.length}` : 'See all'}
              />
            }
          />
          <View style={{ gap: 2 }}>
            {shown.map((line) => (
              <HoldingRow
                key={line.mint}
                line={line}
                currency={view.currency}
                locale={view.locale}
                hidden={view.hidden}
                change24h={change(line.coinId)}
              />
            ))}
          </View>
          {summary.unnamed > 0 ? (
            <T role="rowSub" style={{ paddingTop: 8, paddingHorizontal: 10 }}>
              {summary.unnamed === 1 ? '1 other token' : `${summary.unnamed} other tokens`} with no name or price{' '}
              {summary.unnamed === 1 ? "isn't\u00a0shown." : "aren't\u00a0shown."}
            </T>
          ) : null}
        </View>
      )}
      {mainnet && !summary.empty && <PnlStrip pnl={pnl.data?.value} failed={pnl.isError} view={view} />}
      {mainnet ? <LoanStrip home /> : null}
      <Watchlist view={view} credit={false} />
      <Credits>
        <PriceCredit at={prices.fetchedAt} stale={prices.stale} locale={view.locale} />
        {pnl.data && pnl.data.value.traded ? (
          <PriceCredit
            at={pnl.data.fetchedAt}
            stale={pnl.data.stale}
            locale={view.locale}
            prefix="Profit and loss · "
          />
        ) : null}
        {summary.usesOnchainPrices ? <TerminalCredit at={answer.fetchedAt} locale={view.locale} /> : null}
        <RpcCredit cluster={view.cluster} at={answer.fetchedAt} locale={view.locale} />
      </Credits>
    </Column>
  )
}

// Subscribe only to snapshots that Activity and the last live bills have already loaded.
// Avoid starting background polls or mounting a query with a different fetch policy.
const subscribe = (notify: () => void) => queryClient.getQueryCache().subscribe(notify)
function useLastBill(view: ViewState, address: string, kind: 'request' | 'charge') {
  const last = billStore(view.cluster, kind).use().last
  return useSyncExternalStore(subscribe, () =>
    last?.address === address ? queryClient.getQueryData<Bill>(['request', last.id]) : undefined,
  )
}
function NeedsYou({ view, address }: { view: ViewState; address: string }) {
  const session = useSession()
  const now = useNow()
  const request = useLastBill(view, address, 'request')
  const charge = useLastBill(view, address, 'charge')
  type Feed = NonNullable<ReturnType<typeof useActivity>['feed']['data']>
  const feed = useSyncExternalStore(subscribe, () =>
    queryClient.getQueryData<Feed>(['activity', view.cluster, address, view.currency, 'All', '']),
  )
  if (!isSignedIn(address, session) || Date.parse(session?.expiresAt ?? '') <= now) return null
  const rows = new Map<string, { title: string; sub: string }>()
  for (const bill of [request, charge]) {
    if (
      !bill ||
      bill.cluster !== view.cluster ||
      !['open', 'checking', 'paying', 'underpaid'].includes(bill.status) ||
      (bill.status === 'open' && Date.parse(bill.expiresAt) <= now)
    )
      continue
    rows.set(bill.id, {
      title: bill.label || (bill.kind === 'request' ? 'Bill' : 'Shop ticket'),
      sub:
        statusText[bill.status] +
        (view.hidden ? '' : ' · ' + lockedFiat(bill.fiatMinor, bill.fiatCurrency, view.locale)),
    })
  }
  for (const item of feed?.pages.flatMap((page) => page.items) ?? []) {
    if (item.needsReview)
      rows.set(item.id, {
        title: item.label || 'Check transfers',
        sub: item.receipt ? 'Review extra payment' : 'Review payment',
      })
  }
  if (!rows.size) return null
  return (
    <View style={{ marginTop: 16 }}>
      <SectionHead title="Needs you" action={<SeeAll href="/activity" />} />
      <Inset style={{ paddingVertical: 4, gap: 0 }}>
        {Array.from(rows)
          .slice(0, 3)
          .map(([id, row]) => (
            <Row key={id} glyph="receipt" {...row} href={{ pathname: '/r/[id]', params: { id } }} />
          ))}
      </Inset>
    </View>
  )
}

function MoreSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: ViewState }) {
  const devnet = view.cluster !== 'mainnet'
  const to = (href: Parameters<typeof go>[0]) => () => {
    onClose()
    go(href)
  }
  return (
    <Sheet open={open} onClose={onClose} title="More">
      <View style={{ gap: 2 }}>
        <Row
          subLines={2}
          glyph="storefront"
          title="One-off sale"
          sub="A price for a customer to pay"
          onPress={to('/charge')}
        />
        <Row
          subLines={2}
          glyph="qr-code"
          title="Receive to address"
          sub="Your address and QR"
          onPress={to('/receive')}
        />
        <Row
          subLines={2}
          glyph="bank"
          title="Cash out"
          sub={devnet ? 'Solana\u00a0Mainnet only' : 'Send to an exchange or provider'}
          onPress={to('/cash-out')}
          disabled={devnet}
        />
        <Row
          subLines={2}
          glyph="tag"
          title="Shop counters"
          sub="Reusable QR and NFC tags for a counter"
          onPress={to('/counters')}
        />
        <Row subLines={2} glyph="export" title="Export activity" sub="CSV of your receipts" onPress={to('/export')} />
      </View>
    </Sheet>
  )
}
