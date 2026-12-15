import { LoanStrip } from '@/ui/loans'
/**
 * Home (S02 checks 28–30): the active wallet's real holdings on the current cluster, valued with
 * CoinGecko prices in the display currency, with the time of every figure. Guests see how to start.
 */
import { CLUSTERS, summarizeWallet, timeOnly } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'

import { queries } from '@/lib/api'
import { setPrefs, useActiveWallet, type DeviceWallet } from '@/lib/prefs'
import { useSheet } from '@/lib/sheet'
import { useNow, useOnline, useView, type View } from '@/lib/view'
import { CurrencySheet, NetworkSheet } from '@/ui/preferences'
import { Discover } from '@/ui/discovery'
import { Icon, Flag } from '@/ui/marks'
import {
  Amount,
  Banner,
  Credits,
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
} from '@/ui/parts'
import { HoldingRow } from '@/ui/rows'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { HomeActivity, PnlStrip, Watchlist } from '@/ui/wallet-blocks'

export const Route = createFileRoute('/')({ component: Home })

/** Home lists the largest holdings; Portfolio lists them all. */
const HOME_ROWS = 10

function Home() {
  const view = useView()
  const wallet = useActiveWallet()
  const { sheet, open, close } = useSheet<'more' | 'wallets' | 'network' | 'currency'>()
  return (
    <Screen
      kind="root"
      tab="home"
      title="Home"
      lead="wallet"
      glow={wallet ? 'soft' : 'none'}
      onWallets={() => open('wallets')}
      actions={
        <>
          {!wallet ? (
            <>
              <button type="button" className="home-control" aria-label="Display currency" onClick={() => open('currency')}>
                <Flag currency={view.currency} size={18} />
                {view.currency}
              </button>
              <button
                type="button"
                className={`home-control ${view.cluster === 'devnet' ? 'chip-test' : ''}`.trim()}
                aria-label={view.cluster === 'devnet' ? 'Network: Solana Devnet, test money' : 'Network: Solana Mainnet'}
                onClick={() => open('network')}
              >
                {view.cluster === 'devnet' ? 'Test money' : 'Mainnet'}
              </button>
            </>
          ) : null}
          <Link className="icon-button" to="/alerts" aria-label="Price alerts">
            <Icon name="bell" />
          </Link>
        </>
      }
    >
      {wallet ? (
        <WalletHome wallet={wallet} view={view} onMore={() => open('more')} />
      ) : (
        <GuestHome view={view} onMore={() => open('more')} />
      )}
      <NetworkSheet open={sheet === 'network'} cluster={view.cluster} onClose={close} />
      <CurrencySheet open={sheet === 'currency'} onClose={close} />
      <MoreSheet open={sheet === 'more'} onClose={close} view={view} />
    </Screen>
  )
}

function GuestHome({ view, onMore }: { view: View; onMore: () => void }) {
  const mainnet = view.cluster === 'mainnet'
  return (
    <div className="guest-grid">
      <div className="guest-left stack">
        <section className="guest-card enter">
          <div className="spread">
            <h1 className="title">Your wallet</h1>
            <Link className="icon-button" to="/welcome" aria-label="How Kanjo works">
              <Icon name="question" />
            </Link>
          </div>
          <p className="body-sm">
            {mainnet
              ? 'Connect a wallet to see your balance on Mainnet. Mainnet uses real money.'
              : 'See your balance on Devnet. Test tokens have no cash value.'}
          </p>
          <div className="guest-buttons">
            <Link className="button small" to="/connect">
              <Icon name="wallet" />
              Connect wallet
            </Link>
            <Link className="button small secondary" to="/test-funds">
              <Icon name="drop" />
              Test funds
            </Link>
          </div>
        </section>
        <QuickActions guest onMore={onMore} />
        <section className="guest-invest">
          <SectionHead title="Explore" />
          <Row
            glyph="chart-line-up"
            title="Tokenized stocks"
            sub="Buy and sell with USDC"
            link={{ to: '/explore', search: { category: 'Stocks' } }}
          />
          <Row glyph="basket" title="Funds" sub="Explore tokenized funds" link={{ to: '/explore', search: { category: 'Funds' } }} />
        </section>
      </div>
      <Discover>
        <Watchlist view={view} />
      </Discover>
    </div>
  )
}

function WalletHome({ wallet, view, onMore }: { wallet: DeviceWallet; view: View; onMore: () => void }) {
  const mainnet = view.cluster === 'mainnet'
  const holdings = useQuery(queries.holdings(view.cluster, wallet.address))
  const rates = useQuery(queries.rates())
  const pnl = useQuery({ ...queries.pnl(wallet.address), enabled: mainnet })
  const online = useOnline()
  useNow()

  const tag = mainnet ? 'Balance · Mainnet' : 'Test value · Devnet'
  const hideToggle = (
    <button
      type="button"
      className="icon-button"
      onClick={() => setPrefs({ hidden: !view.hidden })}
      aria-label={view.hidden ? 'Show balances' : 'Hide balances'}
      style={{ margin: '-14px -12px -14px 0' }}
    >
      <Icon name={view.hidden ? 'eye-slash' : 'eye'} />
    </button>
  )

  if (!holdings.data) {
    if (holdings.isError) {
      return (
        <div className="stack desk-split">
          <div className="stack desk-left">
            <Banner
              glyph="wifi-slash"
              fail
              action={
                <button type="button" className="text-button" onClick={() => void holdings.refetch()}>
                  Retry
                </button>
              }
            >
              {online
                ? `Solana ${CLUSTERS[view.cluster].label} didn't answer, so your balance can't load. Your funds are safe on the network.`
                : "You're offline, so your balance can't load. Your funds are safe on the network."}
            </Banner>
            <QuickActions onMore={onMore} />
          </div>
          <div className="stack desk-right">
            <Watchlist view={view} />
          </div>
        </div>
      )
    }
    return (
      <div className="stack desk-split" aria-busy="true">
        <div className="stack desk-left">
          <section className="hero-block">
            <Label>{tag}</Label>
            <span className="bone amount-bone" />
            <span className="bone" style={{ width: '72%' }} />
          </section>
          <QuickActions onMore={onMore} />
          <section>
            <SectionHead title="Holdings" />
            <SkeletonRows count={2} />
          </section>
        </div>
        <div className="stack desk-right">
          <Watchlist view={view} />
        </div>
      </div>
    )
  }

  const answer = holdings.data
  const summary = summarizeWallet(answer.value.holdings, view.fxRate, mainnet ? [] : [CLUSTERS.devnet.usdcMint])
  const prices = answer.value.prices
  const change = (coinId: string | null) => (coinId ? (rates.data?.value.coins[coinId]?.change24h ?? null) : null)
  const unpricedNames = summary.lines.filter((line) => line.priceUsd == null && line.shown !== '0').map((line) => line.symbol)

  const notes: React.ReactNode[] = []
  if (!online) {
    notes.push(
      <Banner key="offline" glyph="wifi-slash">
        You're offline. Showing balances from {timeOnly(answer.fetchedAt, view.locale)}.
      </Banner>,
    )
  } else if (holdings.isRefetchError) {
    notes.push(
      <Banner
        key="rpc"
        glyph="clock"
        action={
          <button type="button" className="text-button" onClick={() => void holdings.refetch()}>
            Retry
          </button>
        }
      >
        Couldn't refresh from Solana {CLUSTERS[view.cluster].label}. Showing balances from {timeOnly(answer.fetchedAt, view.locale)}.
      </Banner>,
    )
  }
  if (prices.stale && !summary.empty) {
    notes.push(
      <Banner
        key="stale"
        glyph="clock"
        action={
          <button type="button" className="text-button" onClick={() => void holdings.refetch()}>
            Retry
          </button>
        }
      >
        {prices.fetchedAt != null
          ? `Couldn't refresh prices. Showing CoinGecko's prices from ${timeOnly(prices.fetchedAt, view.locale)}.`
          : "Couldn't load prices from CoinGecko, so values are unavailable."}
      </Banner>,
    )
  }
  if (!mainnet && unpricedNames.length) {
    notes.push(
      <Banner key="partial" glyph="warning-circle">
        {unpricedNames.length === 1 ? `${unpricedNames[0]} has` : `${unpricedNames.length} tokens have`} no price right now, so the total
        leaves {unpricedNames.length === 1 ? 'it' : 'them'} out.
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

  const shown = summary.lines.slice(0, HOME_ROWS)
  return (
    <div className="stack desk-split">
      <div className="stack desk-left">
        {notes}
        <section className="hero-block enter">
          <div className="spread">
            <Label>{tag}</Label>
            {hideToggle}
          </div>
          <Amount
            value={summary.total}
            currency={view.currency}
            locale={view.locale}
            hidden={view.hidden}
            ariaPrefix={mainnet ? 'Balance ' : 'Test value '}
          />
          <p className="body-sm amount-note">{note}</p>
          {mainnet ? <PnlStrip pnl={pnl.data?.value} failed={pnl.isError} view={view} /> : null}
        </section>
        <QuickActions onMore={onMore} />
        {summary.empty ? (
          mainnet ? (
            <section className="card">
              <StatusBlock glyph="wallet" tone="ember" title="Add money to start" inCard>
                Mainnet uses real money. Add USDC or SOL from an exchange or a card, or receive it from someone.
              </StatusBlock>
              <Link className="button" to="/add">
                <Icon name="plus" />
                Add money
              </Link>
            </section>
          ) : (
            <section className="card">
              <StatusBlock glyph="drop" tone="ember" title="Get free test funds" inCard>
                Devnet SOL pays network fees and test USDC pays requests. Both are free and have no cash value.
              </StatusBlock>
              <Link className="button" to="/test-funds">
                Get test funds
              </Link>
            </section>
          )
        ) : (
          <section>
            <SectionHead
              title="Holdings"
              action={<SeeAll to="/portfolio" text={summary.lines.length > HOME_ROWS ? `See all ${summary.lines.length}` : 'See all'} />}
            />
            <div className="list">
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
            </div>
            {summary.unnamed > 0 ? (
              <p className="row-sub" style={{ padding: '8px 10px 0', textWrap: 'pretty' }}>
                {summary.unnamed === 1 ? '1 other token' : `${summary.unnamed} other tokens`} with no name or price{' '}
                {summary.unnamed === 1 ? "isn't\u00a0shown." : "aren't\u00a0shown."}
              </p>
            ) : null}
          </section>
        )}
      </div>
      {/* As on the board: one credit block closes the page, after the Watchlist, for every source shown. */}
      <div className="stack desk-right">
        <HomeActivity address={wallet.address} cluster={view.cluster} view={view} />
        {mainnet ? <LoanStrip home /> : null}
        <Watchlist view={view} credit={false} />
        <Credits>
          <PriceCredit at={prices.fetchedAt} stale={prices.stale} locale={view.locale} />
          {pnl.data && pnl.data.value.traded ? (
            <PriceCredit at={pnl.data.fetchedAt} stale={pnl.data.stale} locale={view.locale} prefix="Profit and loss: " />
          ) : null}
          {summary.usesOnchainPrices ? <TerminalCredit at={answer.fetchedAt} locale={view.locale} /> : null}
          <RpcCredit cluster={view.cluster} at={answer.fetchedAt} locale={view.locale} />
        </Credits>
      </div>
    </div>
  )
}

function MoreSheet({ open, onClose, view }: { open: boolean; onClose: () => void; view: View }) {
  const router = useRouter()
  const replace = Boolean(router.state.location.state.sheetOpened)
  const devnet = view.cluster !== 'mainnet'
  return (
    <Sheet open={open} onClose={onClose} title="More">
      <div className="list">
        <Row glyph="storefront" title="Charge at a counter" sub="A price for a customer to pay" link={{ to: '/charge', replace }} />
        <Row glyph="qr-code" title="Receive to address" sub="Your address and QR" link={{ to: '/receive', replace }} />
        <Row
          glyph="bank"
          title="Cash out"
          sub={devnet ? 'Solana\u00a0Mainnet only' : 'Send to an exchange or provider'}
          link={{ to: '/cash-out', replace }}
          disabled={devnet}
        />
        <Row glyph="tag" title="Counter tags" sub="Reusable QR and NFC tags for a counter" link={{ to: '/counters', replace }} />
        <Row glyph="export" title="Export activity" sub="CSV of your receipts" link={{ to: '/export', replace }} />
      </div>
    </Sheet>
  )
}
