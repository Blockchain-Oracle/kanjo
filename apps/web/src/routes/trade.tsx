import { MainnetButton } from '@/ui/preferences'
import { lazy, Suspense, useState } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { CLUSTERS, AddressSchema, shortAddress, dateTime, usdcNetwork, ago, type ClusterId } from '@kanjo/domain'
import { useSwapsHere, useTradeAssets, type Side } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { useTradeTicket, useTrader } from '@/lib/trade'
import { useView } from '@/lib/view'
import { usePrefs, LOCALE } from '@/lib/prefs'
import { SwapAssets } from '@/ui/swap-assets'
import { DockSlot, Screen } from '@/ui/screen'
import { CopyButton, ClusterChip, GeckoLink, SkeletonRows, GeckoText, Problem } from '@/ui/parts'
import { Icon, Logo } from '@/ui/marks'
import '@/styles/trade.css'

const PrivyPayment = lazy(() => import('@/wallets/privy').then((m) => ({ default: m.PrivyPayment })))
export const Route = createFileRoute('/trade')({
  validateSearch: z.object({
    mint: AddressSchema.optional().catch(undefined),
    counter: z.string().optional().catch(''),
    side: z.enum(['buy', 'sell']).catch('buy'),
    alert: z.uuid().optional().catch(undefined),
    resume: z.string().optional().catch(undefined),
  }),
  component: Trade,
})
function PairHeading({ mint, counter, side }: { mint: string; counter?: string; side: Side }) {
  const { from, to } = useTradeAssets(queries, 'mainnet', mint, side, counter)
  if (!from.identified || !to.identified) return <h2 className="title">Swap on Mainnet</h2>
  return (
    <h2 className="title cluster">
      <Logo symbol={from.symbol} src={from.image} size="sm" />
      {from.symbol} → <Logo symbol={to.symbol} src={to.image} size="sm" />
      {to.symbol}
    </h2>
  )
}
function Trade() {
  const { mint, counter, side, resume, alert } = Route.useSearch(),
    { cluster } = usePrefs()
  const address = useTrader(cluster)
  const here = useSwapsHere(queries.desk(), cluster)
  if (
    !mint ||
    usdcNetwork(mint) ||
    (counter !== undefined && (!AddressSchema.safeParse(counter).success || usdcNetwork(counter) || counter === mint))
  )
    return (
      <Screen kind="pushed" title="Swap" back="/explore" narrow>
        <div className="stack desk-narrow">
          <p>Choose two different tokens.</p>
          <Link className="button" to="/explore">
            Open Markets
          </Link>
        </div>
      </Screen>
    )
  if (here.checking)
    return (
      <Screen kind="pushed" title="Swap" back="/explore" narrow actions={<ClusterChip cluster="devnet" short />}>
        <div className="desk-narrow">
          <SkeletonRows count={3} />
        </div>
      </Screen>
    )
  if (!here.has(mint) || (counter && !here.has(counter)))
    return (
      <Screen kind="pushed" title="Swap" back="/explore" narrow actions={<ClusterChip cluster="devnet" short />}>
        <div className="stack desk-narrow">
          <PairHeading mint={mint} counter={counter} side={side} />
          <p className="body-sm">
            {here.open ? 'Kanjo’s test swaps don’t cover this pair. ' : ''}It trades on Mainnet with real money.
            Switching networks won’t move your funds.
          </p>
          <MainnetButton />
          <Link className="button secondary" to="/token/$ref" params={{ ref: mint }}>
            Stay on Devnet
          </Link>
        </div>
      </Screen>
    )
  return (
    <Ticket
      key={[cluster, mint, counter, side, address].join('.') + (alert ?? '')}
      cluster={cluster}
      mint={mint}
      counter={counter}
      side={side}
      address={address}
      resume={resume}
      alert={alert}
    />
  )
}

function Ticket({
  cluster,
  mint,
  counter,
  side,
  address,
  resume,
  alert,
}: {
  cluster: ClusterId
  mint: string
  counter?: string
  side: Side
  address: string
  resume?: string
  alert?: string
}) {
  const view = useView(),
    { hidden } = view
  const [picking, pick] = useState<'pay' | 'receive' | null>(null)
  const [fiat, toggle] = useState(false)
  const [focused, focus] = useState<string | null>(null)
  const navigate = Route.useNavigate()
  const t = useTradeTicket(cluster, mint, side, address, resume, alert, counter)
  const network = CLUSTERS[cluster].label
  const { estimate: q, order, summary, d, open } = t
  const [expanded, expand] = useState(false)
  const [showDetails, toggleDetails] = useState(false)
  const local = t.balanceValue(view.fxRate, view.currency)
  const balance = hidden || t.available == null ? null : fiat && local ? '≈ ' + local : t.compactBalance
  const hasFunds = !!balance && Number(t.available) > 0
  const portion = (n: number) => (
    <button
      key={n}
      className="pair-portion"
      disabled={t.busy}
      onClick={() => t.usePortion(n)}
      title={'Use ' + n + '% of available ' + t.pay}
    >
      <span>{n === 100 ? 'Max' : n + '%'}</span>
    </button>
  )
  const field = (out: boolean) => {
    const symbol = out ? t.receive : t.pay
    const id = out ? 'receive-size' : 'trade-size'
    const exact = out ? t.receiveValue : t.payValue
    const value = focused === id ? exact : out ? t.compactReceive : t.compactPay
    return (
      <div className="trade-box">
        <div className="spread">
          <label className="body-sm" htmlFor={id}>
            {out ? (d.target ? 'Receive at least' : 'You receive') : 'You pay'}
          </label>
          {!out && balance ? (
            <div className="pair-funds">
              <button
                className="pair-balance tnum"
                disabled={!local}
                onClick={() => toggle(!fiat)}
                aria-label={(fiat && local ? local : t.available + ' ' + t.pay) + ' available'}
                title={local ? 'Show balance in ' + (fiat ? t.pay : view.currency) : undefined}
              >
                <Icon name="wallet" size="sm" />
                <span>{balance}</span>
              </button>
              {hasFunds ? portion(100) : null}
            </div>
          ) : null}
          {out && t.checking ? (
            <span role="status" className="row-sub">
              Quoting…
            </span>
          ) : null}
        </div>
        <div className="pair-line">
          <div className="pair-number">
            <input
              id={id}
              className="tnum trade-amount"
              disabled={t.busy}
              inputMode="decimal"
              autoComplete="off"
              aria-label={out ? 'Receive in ' + symbol : 'Amount in ' + symbol}
              value={value}
              title={exact && exact !== value ? exact + ' ' + symbol : undefined}
              onBlur={() => focus(null)}
              style={{ fontSize: 'clamp(14px,' + Math.floor(150 / Math.max(value.length, 1)) + 'cqi,38px)' }}
              placeholder={!!d.target === out ? '0' : t.calculatedPlaceholder}
              onFocus={(e) => {
                focus(id)
                if (exact && (!!d.target !== out || exact !== value)) {
                  const input = e.currentTarget
                  requestAnimationFrame(() => {
                    if (input === document.activeElement && input.value === exact) input.select()
                  })
                }
              }}
              onChange={(e) => t.edit(e.target.value, out)}
            />
          </div>
          <button
            className="trade-unit"
            aria-label={'Change ' + (out ? 'receive' : 'pay') + ' asset, ' + symbol}
            disabled={t.busy}
            onClick={() => pick(out ? 'receive' : 'pay')}
          >
            <Logo src={out ? t.receiveImage : t.payImage} symbol={symbol} size="sm" />
            {symbol}
            <Icon name="caret-down" size="sm" />
          </button>
        </div>
        <div className="pair-values">
          {!out && hasFunds && t.presets ? (
            <div className="pair-portions" aria-label="Use available balance" role="group">
              {[25, 50, 75].map(portion)}
            </div>
          ) : (
            <p className="pair-usd tnum" aria-live="polite">
              {out ? t.receiveUsd : t.payUsd}
            </p>
          )}
        </div>
      </div>
    )
  }
  const action = (label: string, click: () => void, disabled = false) => (
    <button type="button" className="button" disabled={t.busy || disabled} onClick={click}>
      {t.busy ? 'Checking…' : label}
    </button>
  )
  const cta = t.orderMissing ? (
    action('Check status', t.refresh)
  ) : order && summary ? (
    summary.closed ? (
      action(counter ? 'New swap' : 'New order', () => t.restart())
    ) : order.status !== 'quoted' ? (
      action('Check status', t.refresh)
    ) : !t.seconds ? (
      action('Refresh quote', () => void t.review())
    ) : t.device?.via === 'privy' ? (
      <Suspense fallback={<p>Opening wallet…</p>}>
        <PrivyPayment
          payer={address}
          cluster={cluster}
          label={t.approveLabel}
          busy={t.busy || !!t.error}
          approve={t.approve}
        />
      </Suspense>
    ) : (
      action(t.approveLabel, () => void t.approve(t.signTransfer), !!t.error)
    )
  ) : open ? (
    open.mint === mint && open.review.counter === counter ? (
      action('Check open order', () => t.reopen(open))
    ) : (
      <Link
        className="button"
        to="/trade"
        search={{ mint: open.mint, counter: open.review.counter, side: open.review.side }}
      >
        Check open order
      </Link>
    )
  ) : t.noRoute ? (
    <Link className="button" to="/explore">
      Explore other markets
    </Link>
  ) : t.refreshNeeded ? (
    action('Refresh quote', t.refresh)
  ) : !address ? (
    <Link className="button" to="/connect" search={{ then: t.then }}>
      Connect wallet
    </Link>
  ) : (
    action(
      counter ? 'Review swap' : d.side === 'buy' ? 'Review buy' : 'Review sale',
      () => void t.review(),
      !t.canReview,
    )
  )
  return (
    <Screen
      kind="pushed"
      title={counter ? 'Swap' : d.side === 'buy' ? 'Buy ' + t.symbol : 'Sell ' + t.symbol}
      back="/explore"
      narrow
      actions={<ClusterChip cluster={cluster} short />}
      dock={cta}
      slotted
    >
      <div className="stack desk-narrow trade-ticket">
        {t.origin ? <p className="body-sm">{t.origin}</p> : null}
        {order ? (
          <div className="cluster">
            <Logo symbol={t.symbol} src={t.token?.image} size="lg" />
            <div className="row-main">
              <h2 className="row-title">{counter ? t.pay + ' → ' + t.receive : (t.token?.name ?? t.symbol)}</h2>
              <p className="row-sub">
                {counter
                  ? shortAddress(d.side === 'buy' ? counter : mint) +
                    ' → ' +
                    shortAddress(d.side === 'buy' ? mint : counter)
                  : 'Solana ' + network + ' · ' + shortAddress(mint)}
              </p>
            </div>
            {!counter ? <CopyButton text={mint} label="Copy mint" /> : null}
          </div>
        ) : null}
        {order && summary ? (
          <section className="stack-sm">
            <h2 className="title">{summary.title}</h2>
            <p className="trade-amount tnum">
              {order.receipt?.received ?? order.review.receive} {summary.receive}
            </p>
            <p className="body-sm">{summary.note}</p>
            {order.status === 'quoted' ? (
              <p className="row-title">{t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}</p>
            ) : (
              <p className="body-sm">{dateTime(summary.at, LOCALE)}</p>
            )}
            <Figures rows={summary.rows} />
            <button
              type="button"
              className="text-button"
              aria-expanded={showDetails}
              onClick={() => toggleDetails(!showDetails)}
            >
              {showDetails ? 'Hide details' : 'Details'}
            </button>
            {showDetails ? (
              <>
                <Figures rows={summary.details} />
                <p className="body-sm">
                  {summary.pay} · {network}
                </p>
                <p className="address-full mono">{summary.mints.pay}</p>
                <p className="body-sm">
                  {summary.receive} · {network}
                </p>
                <p className="address-full mono">{summary.mints.receive}</p>
                <p className="body-sm">Wallet · {network}</p>
                <p className="address-full mono">{address}</p>
              </>
            ) : null}
            {summary.url ? (
              <a className="button secondary" href={summary.url} target="_blank" rel="noopener noreferrer">
                Open Solana Explorer
              </a>
            ) : null}
            {order.status === 'quoted' ? (
              <button className="button secondary" disabled={t.busy} onClick={() => t.restart(true)}>
                Edit amount
              </button>
            ) : null}
          </section>
        ) : t.orderMissing ? (
          <p className="body-sm">Opening your saved order…</p>
        ) : (
          <>
            {picking ? (
              <SwapAssets
                picking={picking}
                source={picking === 'pay' ? t.receiveMint : t.payMint}
                currentMint={picking === 'pay' ? t.payMint : t.receiveMint}
                symbol={picking === 'pay' ? t.receive : t.pay}
                amount={null}
                close={() => pick(null)}
                select={(mint, side, counter) => {
                  t.changeAsset(mint, side, counter, picking === 'pay')
                  pick(null)
                  void navigate({ to: '/trade', search: { mint, side, counter }, replace: true })
                }}
              />
            ) : null}
            <div className="pair-ticket">
              {field(false)}
              <button
                className="pair-flip"
                aria-label={counter ? 'Reverse swap' : d.side === 'buy' ? 'Sell instead' : 'Buy instead'}
                disabled={t.busy}
                onClick={() =>
                  t.flip((next) => void navigate({ search: { mint, counter, side: next, alert }, replace: true }))
                }
              >
                <Icon name="arrows-down-up" />
              </button>
              {field(true)}
            </div>
            {t.error && !t.noRoute ? <Problem>{t.error}</Problem> : null}
            {t.noRoute ? (
              <p role="status">
                No route for {t.pay} to {t.receive} at this amount. Change the amount or choose another market.
              </p>
            ) : null}
            {cluster === 'devnet' ? (
              <p className="row-sub">Test swap at today’s real price. No real money moves.</p>
            ) : null}
            <div className="pair-info">
              <button
                type="button"
                className="pair-summary"
                aria-label={expanded ? 'Hide details' : 'Quote details'}
                aria-expanded={expanded}
                onClick={() => expand(!expanded)}
              >
                <span className="tnum">{t.unitRate ?? 'Swap details'}</span>
                <Icon name="caret-down" size="sm" />
              </button>
              {expanded ? (
                <div className="stack-sm">
                  {q ? <Figures rows={t.estimateRows} /> : null}
                  {hasFunds && t.reserve ? (
                    <p className="row-sub">{t.reserve} SOL set aside for fees and rent</p>
                  ) : null}
                  {[
                    { label: t.pay, key: t.payMint },
                    { label: t.receive, key: t.receiveMint },
                  ].map(({ label, key }) => (
                    <div className="spread" key={key}>
                      <span className="body-sm">
                        {label} · {shortAddress(key)}
                      </span>
                      <CopyButton text={key} label={'Copy ' + label + ' mint'} />
                    </div>
                  ))}
                  {address ? <p className="row-sub">From {shortAddress(address)}</p> : null}
                  {t.at ? <p className="row-sub">USD prices updated {ago(t.at, LOCALE)}</p> : null}
                </div>
              ) : null}
              <p className="pair-source">
                Prices by <GeckoLink />
              </p>
            </div>
            {open ? <p className="body-sm">Check your open order first.</p> : null}
            {t.history.length ? (
              <details className="pair-history">
                <summary>Recent swaps</summary>
                {t.history.slice(0, 5).map((r) => (
                  <button className="button secondary" key={r.id} onClick={() => t.reopen(r)}>
                    {r.review.counter ? 'Swap' : r.review.side === 'buy' ? 'Buy' : 'Sell'} · {r.status} ·{' '}
                    {dateTime(r.createdAt, LOCALE)}
                  </button>
                ))}
              </details>
            ) : null}
            {t.historyFailed ? <p className="body-sm">Your recent swaps didn’t load.</p> : null}
          </>
        )}
        {(order || t.orderMissing) && t.error ? <Problem>{t.error}</Problem> : null}
        <DockSlot />
      </div>
    </Screen>
  )
}
function Figures({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="trade-facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt className="body-sm">{label}</dt>
          <dd className="row-title tnum">
            <GeckoText text={value} />
          </dd>
        </div>
      ))}
    </dl>
  )
}
