/**
 * Home (S02 checks 28–30), as on web and the board's phone variants: the active wallet's real
 * holdings on the current cluster, valued with CoinGecko prices in the display currency, with the
 * time of every figure. On Android a Seeker label shows on Mainnet when the wallet holds a Seeker
 * Genesis Token. Guests see how to start.
 */
import { CLUSTERS, summarizeWallet, timeOnly } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Redirect } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Platform, View } from 'react-native'

import { queries } from '@/lib/api'
import { setPrefs, useActiveWallet, usePrefs, type DeviceWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useOnline, useView, type View as ViewState } from '@/lib/view'
import { Icon } from '@/ui/marks'
import {
  Amount,
  Banner,
  Bone,
  Button,
  Card,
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
  StatusBlock,
  TerminalCredit,
  TextButton,
  WalletChip,
  go,
} from '@/ui/parts'
import { HoldingRow, PnlStrip, Watchlist } from '@/ui/rows'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { T } from '@/ui/text'
import { WalletsSheet } from '@/ui/wallets-sheet'

/** Home lists the largest holdings; Portfolio lists them all. */
const HOME_ROWS = 10

export default function Home() {
  const { welcomed } = usePrefs()
  const view = useView()
  const wallet = useActiveWallet()
  const [sheet, setSheet] = useState<'more' | 'wallets' | null>(null)
  // The welcome shows once, on first launch (check 25).
  if (!welcomed) return <Redirect href="/welcome" />
  return (
    <Screen
      kind="root"
      title="Home"
      withNav
      refresh
      glow={wallet ? 'soft' : 'none'}
      lead={<WalletChip address={wallet?.address ?? null} onOpen={() => setSheet('wallets')} />}
      actions={<IconButton glyph="bell" label="Price alerts" onPress={() => go('/alerts')} />}
    >
      {wallet ? <WalletHome wallet={wallet} view={view} onMore={() => setSheet('more')} /> : <GuestHome view={view} />}
      <MoreSheet open={sheet === 'more'} onClose={() => setSheet(null)} view={view} />
      <WalletsSheet open={sheet === 'wallets'} onClose={() => setSheet(null)} />
    </Screen>
  )
}

const Column = ({ children, busy = false }: { children: ReactNode; busy?: boolean }) => (
  <View style={{ gap: 28 }} accessibilityState={busy ? { busy } : undefined}>
    {children}
  </View>
)

function GuestHome({ view }: { view: ViewState }) {
  const mainnet = view.cluster === 'mainnet'
  return (
    <Column>
      <View style={{ gap: 12 }}>
        <Label>
          {mainnet ? 'Solana\u00a0Mainnet · no wallet connected' : 'Solana\u00a0Devnet · no wallet connected'}
        </Label>
        <T role="titleLg" accessibilityRole="header">
          {mainnet ? 'See your balance and holdings on Mainnet' : 'Request, pay and check tokens on Solana'}
        </T>
        <T role="bodySm">
          {mainnet
            ? 'Mainnet uses real money. Your balance and activity read straight from the network once a wallet is connected.'
            : 'Connect a wallet to see your balance and holdings. Devnet test tokens are free and have no cash value.'}
        </T>
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button glyph="wallet" href="/connect">
            Connect a wallet
          </Button>
          {mainnet ? (
            <Button kind="secondary" onPress={() => setPrefs({ cluster: 'devnet' })}>
              Switch to Devnet
            </Button>
          ) : (
            <Button kind="secondary" href="/test-funds">
              Try with Devnet test funds
            </Button>
          )}
        </View>
      </View>
      <Watchlist view={view} />
    </Column>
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
  const hideToggle = (
    <IconButton
      glyph={view.hidden ? 'eye-slash' : 'eye'}
      label={view.hidden ? 'Show balances' : 'Hide balances'}
      onPress={() => setPrefs({ hidden: !view.hidden })}
      style={{ marginVertical: -14, marginRight: -12 }}
    />
  )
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
          : 'Real money. Values use CoinGecko prices.'
        : 'Devnet tokens have no cash value. Values use mainnet prices.'
  const perk = mainnet && seeker.data && seeker.data.value.holds

  const shown = summary.lines.slice(0, HOME_ROWS)
  return (
    <Column>
      {notes.length ? <View style={{ gap: 8 }}>{notes}</View> : null}
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>{tag}</Label>
          {hideToggle}
        </View>
        <Amount
          value={summary.total}
          currency={view.currency}
          locale={view.locale}
          hidden={view.hidden}
          ariaPrefix={mainnet ? 'Balance ' : 'Test value '}
        />
        <T role="bodySm">{note}</T>
        {perk ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="seal-check" size={16} color={p.ember} />
            <T style={{ fontSize: 14, lineHeight: 20 }}>Seeker · Fees on us</T>
          </View>
        ) : null}
        {mainnet ? <PnlStrip pnl={pnl.data?.value} failed={pnl.isError} view={view} /> : null}
      </View>
      <QuickActions onMore={onMore} />
      {summary.empty ? (
        mainnet ? (
          <Card>
            <StatusBlock glyph="wallet" tone="ember" title="Add money to start" inCard>
              Mainnet uses real money. Add USDC or SOL from an exchange or a card, or receive it from someone.
            </StatusBlock>
            <Button glyph="plus" href="/add">
              Add money
            </Button>
          </Card>
        ) : (
          <Card>
            <StatusBlock glyph="drop" tone="ember" title="Get free test funds" inCard>
              Devnet SOL pays network fees and test USDC pays requests. Both are free and have no cash value.
            </StatusBlock>
            <Button href="/test-funds">Get test funds</Button>
          </Card>
        )
      ) : (
        <View>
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
      {/* As on the board: one credit block closes the page, after the Watchlist, for every source shown. */}
      <Watchlist view={view} credit={false} />
      <Credits>
        <PriceCredit at={prices.fetchedAt} stale={prices.stale} locale={view.locale} />
        {pnl.data && pnl.data.value.traded ? (
          <PriceCredit at={pnl.data.fetchedAt} stale={pnl.data.stale} locale={view.locale} prefix="Profit and loss: " />
        ) : null}
        {summary.usesOnchainPrices ? <TerminalCredit at={answer.fetchedAt} locale={view.locale} /> : null}
        <RpcCredit cluster={view.cluster} at={answer.fetchedAt} locale={view.locale} />
      </Credits>
    </Column>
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
          title="Charge at a counter"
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
          title="Counter tags"
          sub="Reusable QR and NFC tags for a counter"
          onPress={to('/counters')}
        />
        <Row subLines={2} glyph="export" title="Export activity" sub="CSV of your receipts" onPress={to('/export')} />
      </View>
    </Sheet>
  )
}
