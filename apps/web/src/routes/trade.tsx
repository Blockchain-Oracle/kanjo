import { lazy, Suspense } from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { CLUSTERS, AddressSchema, shortAddress, dateTime, usdcNetwork } from '@kanjo/domain'
import type { Side } from '@kanjo/api-client'
import { useTradeTicket, useTrader } from '@/lib/trade'
import { setPrefs, usePrefs, LOCALE } from '@/lib/prefs'
import { DockSlot, Screen } from '@/ui/screen'
import { CopyButton, PriceCredit, ClusterChip } from '@/ui/parts'
import { Logo } from '@/ui/marks'
import '@/styles/trade.css'

const PrivyPayment = lazy(() => import('@/wallets/privy').then((m) => ({ default: m.PrivyPayment })))
export const Route = createFileRoute('/trade')({
  validateSearch: z.object({
    mint: AddressSchema.optional().catch(undefined),
    side: z.enum(['buy', 'sell']).catch('buy'),
    alert: z.uuid().optional().catch(undefined),
    resume: z.string().optional().catch(undefined),
  }),
  component: Trade,
})
function Trade() {
  const { mint, side, resume, alert } = Route.useSearch(),
    { cluster } = usePrefs()
  const address = useTrader()
  if (!mint || usdcNetwork(mint))
    return (
      <Screen kind="pushed" title="Trade" back="/explore" narrow>
        <div className="stack desk-narrow">
          <p>Choose a Solana market to trade against USDC.</p>
          <Link className="button" to="/explore">
            Explore markets
          </Link>
        </div>
      </Screen>
    )
  if (cluster !== 'mainnet')
    return (
      <Screen kind="pushed" title="Trade" back="/explore" narrow actions={<ClusterChip cluster="devnet" short />}>
        <div className="stack desk-narrow">
          <h2 className="title">This market trades on Mainnet</h2>
          <p className="body-sm">
            Devnet test funds can’t buy this asset. Mainnet uses real money. Switching networks leaves both balances unchanged.
          </p>
          <p className="mono address-full">{mint}</p>
          <button className="button" onClick={() => setPrefs({ cluster: 'mainnet' })}>
            Switch to Mainnet
          </button>
          <Link className="button secondary" to="/token/$ref" params={{ ref: mint }}>
            Stay on Devnet
          </Link>
        </div>
      </Screen>
    )
  return <Ticket key={mint + side + address + (alert ?? '')} mint={mint} side={side} address={address} resume={resume} alert={alert} />
}

function Ticket({ mint, side, address, resume, alert }: { mint: string; side: Side; address: string; resume?: string; alert?: string }) {
  const navigate = Route.useNavigate()
  const t = useTradeTicket(mint, side, address, resume, alert)
  const { estimate: q, order, summary, d, open } = t
  const action = (label: string, click: () => void, disabled = false) => (
    <button type="button" className="button" disabled={t.busy || disabled} onClick={click}>
      {t.busy ? 'Checking trade…' : label}
    </button>
  )
  const cta = t.orderMissing ? (
    action('Check status', t.refresh)
  ) : order && summary ? (
    summary.closed ? (
      action('New trade', () => t.restart())
    ) : order.status !== 'quoted' ? (
      action('Check status', t.refresh)
    ) : !t.seconds ? (
      action('Refresh quote', () => void t.review())
    ) : t.device?.via === 'privy' ? (
      <Suspense fallback={<p>Opening wallet…</p>}>
        <PrivyPayment payer={address} cluster="mainnet" label={t.approveLabel} busy={t.busy || !!t.error} approve={t.approve} />
      </Suspense>
    ) : (
      action(t.approveLabel, () => void t.approve(t.signTransfer), !!t.error)
    )
  ) : open ? (
    open.mint === mint ? (
      action('Check open trade', () => t.reopen(open))
    ) : (
      <Link className="button" to="/trade" search={{ mint: open.mint, side: open.review.side }}>
        Check open trade
      </Link>
    )
  ) : !address ? (
    <Link className="button" to="/connect" search={{ then: t.then }}>
      Set up wallet to trade
    </Link>
  ) : (
    action(d.side === 'buy' ? 'Review buy' : 'Review sale', () => void t.review(), !t.valid)
  )
  return (
    <Screen kind="pushed" title="Trade" back="/explore" narrow actions={<ClusterChip cluster="mainnet" short />} dock={cta} slotted>
      <div className="stack desk-narrow trade-ticket">
        {t.origin ? <p className="body-sm">{t.origin}</p> : null}
        <div className="cluster">
          <Logo symbol={t.symbol} src={t.token?.image} size="lg" />
          <div className="row-main">
            <h2 className="row-title">{t.token?.name ?? t.symbol}</h2>
            <p className="row-sub">Solana Mainnet · {shortAddress(mint)}</p>
          </div>
          <CopyButton text={mint} label="Copy mint" />
        </div>
        {order && summary ? (
          <section className="stack-sm">
            <h2 className="title">{summary.title}</h2>
            <p className="trade-amount tnum">
              {order.receipt?.received ?? order.review.receive} {t.receive}
            </p>
            <p className="body-sm">{summary.note}</p>
            {order.status === 'quoted' ? (
              <p className="row-title">{t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}</p>
            ) : (
              <p className="body-sm">{dateTime(summary.at, LOCALE)}</p>
            )}
            <Figures rows={summary.rows} />
            <p className="body-sm">Mint · Mainnet</p>
            <p className="address-full mono">{mint}</p>
            <p className="body-sm">Wallet · Mainnet</p>
            <p className="address-full mono">{address}</p>
            {summary.signature ? (
              <a
                className="button secondary"
                href={CLUSTERS.mainnet.explorerTx(summary.signature)}
                target="_blank"
                rel="noopener noreferrer"
              >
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
          <p className="body-sm">Checking the saved trade for this wallet…</p>
        ) : (
          <>
            <div className="trade-box">
              <div className="spread">
                <label className="body-sm" htmlFor="trade-size">
                  You pay · {t.pay}
                </label>
                <button
                  type="button"
                  className="amount-mode"
                  disabled={t.busy}
                  onClick={() => t.flip((next) => void navigate({ search: { mint, side: next, alert }, replace: true }))}
                >
                  {d.side === 'buy' ? 'Sell instead' : 'Buy instead'}
                </button>
              </div>
              <input
                id="trade-size"
                className="tnum trade-amount"
                disabled={t.busy}
                inputMode="decimal"
                autoComplete="off"
                aria-label={'Amount in ' + t.pay}
                value={d.amount}
                placeholder="0"
                onChange={(e) => t.edit(e.target.value)}
              />
              <p className="body-sm">You receive · estimated</p>
              <p className="title tnum" role="status">
                {q && t.seconds ? q.receive + ' ' + t.receive : t.checking ? 'Getting a quote…' : '— ' + t.receive}
              </p>
            </div>
            {q && t.seconds ? (
              <div className="stack-sm">
                <p className="body-sm">Jupiter · expires in {t.seconds}s</p>
                <Figures rows={t.estimateRows} />
              </div>
            ) : t.valid && !t.checking ? (
              <button className="button secondary" onClick={t.refresh}>
                Refresh quote
              </button>
            ) : null}
            <p className="body-sm">
              {open
                ? 'This wallet has an open trade. Check its status first.'
                : address
                  ? 'Using ' + shortAddress(address) + '. Review the network fee and account rent before approving.'
                  : 'You can check a quote before setting up a wallet. Trades use real assets on Mainnet.'}
            </p>
            {t.history.length ? <h2 className="title">Recent trades</h2> : null}
            {t.history.slice(0, 5).map((r) => (
              <button className="button secondary" key={r.id} onClick={() => t.reopen(r)}>
                {r.review.side === 'buy' ? 'Buy' : 'Sell'} · {r.status} · {dateTime(r.createdAt, LOCALE)}
              </button>
            ))}
            {t.historyFailed ? <p className="body-sm">Trade history is unavailable.</p> : null}
          </>
        )}
        {t.error ? (
          <p className="body-sm" role="alert">
            {t.error}
          </p>
        ) : null}
        <DockSlot />
        {t.token?.found ? <PriceCredit locale={LOCALE} at={t.at} /> : null}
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
          <dd className="row-title tnum">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
