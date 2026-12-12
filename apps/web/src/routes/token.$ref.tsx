import { useActiveWallet, setPrefs } from '@/lib/prefs'
import { Sheet } from '@/ui/sheet'
import { AssetAlert } from '@/ui/asset-alert'
import { SwapAssets } from '@/ui/swap-assets'
import { StockLoan } from '@/ui/loans'
import { useInstrument, marketPanels, type ResearchSection } from '@kanjo/api-client'
import {
  chartShape,
  nearestPoint,
  periodChange,
  PERIOD_LABELS,
  PERIODS,
  dateTime,
  shortAddress,
  CLUSTERS,
  usdcNetwork,
} from '@kanjo/domain'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import { API_URL, queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Logo, Icon } from '@/ui/marks'
import { CopyButton, TerminalCredit, PriceCredit, SkeletonRows, StatusBlock } from '@/ui/parts'
import { DockSlot, Screen } from '@/ui/screen'

export const Route = createFileRoute('/token/$ref')({
  validateSearch: z.object({
    pool: z
      .string()
      .regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/)
      .optional()
      .catch(undefined),
  }),
  component: Detail,
})

function Detail() {
  const { ref } = Route.useParams()
  const { pool } = Route.useSearch()
  const view = useView()
  const wallet = useActiveWallet()
  const owner = !view.hidden && view.cluster === 'mainnet' && wallet?.cluster === 'mainnet' ? wallet.address : ''
  const a = useInstrument(queries, ref, view, API_URL, owner)
  const [sheet, show] = useState<null | 'swap' | 'token' | 'alert' | 'buy' | 'sell'>(null)
  const navigate = Route.useNavigate()
  const market = a.mint || a.id
  const trade = (side: 'buy' | 'sell', confirmed = false) => {
    if (!a.mint || usdcNetwork(a.mint)) return
    if (view.cluster === 'devnet' && !confirmed) {
      show(side)
      return
    }
    if (confirmed) setPrefs({ cluster: 'mainnet' })
    show(null)
    void navigate({ to: '/trade', search: { mint: a.mint, side } })
  }
  const hasFunds = !!a.mint && Number(a.balance.available) > 0
  const swap = hasFunds ? (
    <button className="icon-button" aria-label={'Swap ' + a.symbol} onClick={() => show('swap')}>
      <Icon name="arrows-left-right" />
    </button>
  ) : null
  const actions =
    a.mint && !a.unavailable && !usdcNetwork(a.mint) && (a.issuer || a.facts?.found) ? (
      <div className="trade-actions">
        <button className="button" onClick={() => trade('buy')}>
          Buy
        </button>
        <button className="button secondary" onClick={() => trade('sell')}>
          Sell
        </button>
        {swap}
      </div>
    ) : hasFunds ? (
      <button className="button" onClick={() => show('swap')}>
        <Icon name="arrows-left-right" />
        Swap {a.symbol}
      </button>
    ) : null
  const [cursor, setCursor] = useState<number | null>(null)
  const { coords, path, lo, hi, narrow } = chartShape(a.points, 500, 195)
  const point = cursor == null ? null : coords[cursor]
  const time = point?.time ?? a.at
  const [full, setFull] = useState(false)
  const sections = marketPanels(a, view, pool, full)
  const value = point?.price ?? a.price
  const peg =
    (a.id === 'usd-coin' || a.mint === CLUSTERS.mainnet.usdcMint) && value != null
      ? '1 USDC = ' + value.toLocaleString(view.locale, { minimumFractionDigits: 5, maximumFractionDigits: 6 }) + ' USD'
      : null
  const chartLabel = [
    a.mintChart ? 'Solana candle closes' : 'Market history',
    a.chartStale ? 'Last update' : null,
    a.chartAt ? dateTime(a.chartAt, view.locale) : null,
  ]
    .filter(Boolean)
    .join(' · ')
  const display = a.format(point?.price ?? a.price)
  return (
    <Screen kind="pushed" title={a.security?.symbol || a.symbol || 'Market'} back="/explore" dock={actions} slotted>
      {a.loading ? (
        <SkeletonRows count={4} />
      ) : a.unavailable ? (
        <div className="stack desk-narrow">
          <StatusBlock glyph="magnifying-glass" title="Asset unavailable">
            Check the mint or look up another asset.
          </StatusBlock>
          <button className="button secondary" onClick={a.retry}>
            Retry
          </button>
        </div>
      ) : (
        <div className="stack desk-split instrument" key={ref}>
          <section className="stack desk-left asset-page">
            <div className="cluster">
              <Logo src={a.image} symbol={a.symbol} size="lg" />
              <div className="row-main">
                <h2 className="title">{a.name}</h2>
                {a.options.length > 1 || (a.options.length && !a.issuer) ? (
                  <button className="asset-select" aria-label="Choose trading token" onClick={() => show('token')}>
                    {a.issuer?.symbol ?? 'Choose token'} · Mainnet <Icon name="caret-right" />
                  </button>
                ) : (
                  <p className="body-sm">
                    {a.issuer
                      ? a.issuer.symbol + ' · Mainnet'
                      : a.security
                        ? 'Average token price'
                        : a.mint
                          ? 'Solana · ' + shortAddress(a.mint)
                          : 'Global market'}
                  </p>
                )}
              </div>
              {a.mint && !a.stockToken ? <CopyButton text={a.mint} label="Copy Solana mint" /> : null}
            </div>
            <div>
              <p className="quote-price tnum">{a.pricing ? '…' : display}</p>
              {peg ? <p className="row-title tnum">{peg}</p> : null}
              <p className="body-sm">
                {a.points.length
                  ? periodChange(a.points[0]?.[1], point?.price ?? a.points.at(-1)?.[1], view.locale) +
                    ' · ' +
                    PERIOD_LABELS[a.period] +
                    ' · '
                  : ''}
                {!point && a.live ? 'Live · ' : ''}
                {time ? dateTime(time, view.locale) : ''}
              </p>
            </div>
            {a.security && !a.issuer ? (
              <p className="body-sm">{a.options.length ? 'Choose a trading token above.' : 'No Solana token is listed for this asset.'}</p>
            ) : (
              <>
                {a.historyBusy ? (
                  <SkeletonRows count={3} />
                ) : coords.length > 1 ? (
                  <div>
                    <svg
                      viewBox="0 0 500 195"
                      className="market-curve"
                      tabIndex={0}
                      role="slider"
                      aria-label="Inspect price history"
                      aria-valuemin={1}
                      aria-valuemax={coords.length}
                      aria-valuenow={(point ? cursor! : coords.length - 1) + 1}
                      aria-valuetext={display + ' · ' + (time ? dateTime(time, view.locale) : '')}
                      onPointerMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect()
                        setCursor(nearestPoint(coords, ((e.clientX - rect.left) / rect.width) * 500))
                      }}
                      onPointerLeave={() => setCursor(null)}
                      onBlur={() => setCursor(null)}
                      onKeyDown={(e) => {
                        if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(e.key)) {
                          e.preventDefault()
                          setCursor(
                            e.key === 'Home'
                              ? 0
                              : e.key === 'End'
                                ? coords.length - 1
                                : Math.min(
                                    coords.length - 1,
                                    Math.max(0, (cursor ?? coords.length - 1) + (e.key === 'ArrowRight' ? 1 : -1)),
                                  ),
                          )
                        }
                      }}
                    >
                      <defs>
                        <linearGradient id="price" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0" stopColor="currentColor" stopOpacity=".28" />
                          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      {[1, 97, 194].map((y) => (
                        <line key={y} y1={y} y2={y} x1={0} x2={500} stroke="var(--line)" strokeDasharray="4 5" />
                      ))}
                      {!point && coords.length ? (
                        <circle cx={coords.at(-1)?.x} cy={coords.at(-1)?.y} r={5} fill="currentColor" stroke="var(--bg)" strokeWidth={2} />
                      ) : null}
                      <path d={path + ' L500,195 L0,195 Z'} fill="url(#price)" />
                      <path
                        d={path}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                      />
                      {point ? (
                        <>
                          <line y1={0} y2={195} x1={point.x} x2={point.x} stroke="var(--text-2)" strokeDasharray="3 3" />
                          <circle cx={point.x} cy={point.y} r={5} fill="currentColor" />
                        </>
                      ) : null}
                    </svg>
                    <div className="spread credit">
                      <span>Low {a.format(lo)}</span>
                      <span>High {a.format(hi)}</span>
                    </div>
                    {narrow || a.chartStale ? (
                      <p className="credit">
                        {[narrow ? 'Magnified scale · move below 1%' : '', a.chartStale ? chartLabel : ''].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div>
                    <p className="body-sm">Price history unavailable for this market.</p>
                    {a.historyError ? (
                      <button className="button secondary" onClick={a.refreshChart}>
                        Retry history
                      </button>
                    ) : null}
                  </div>
                )}
                {a.listing || a.mint ? (
                  <div className="market-tabs" role="group" aria-label="Chart range">
                    {PERIODS.map((id) => (
                      <button
                        type="button"
                        key={id}
                        aria-pressed={a.period === id}
                        onClick={() => {
                          setCursor(null)
                          a.setPeriod(id)
                        }}
                      >
                        {PERIOD_LABELS[id]}
                      </button>
                    ))}
                  </div>
                ) : null}
              </>
            )}
            <PriceCredit at={a.at} stale={a.stale} locale={view.locale} />
            {a.mintChart && a.points.length ? <TerminalCredit at={a.chartAt} locale={view.locale} /> : null}
          </section>
          <aside className="stack desk-right asset-actions">
            {actions || market ? (
              <div className="stack-sm asset-orders">
                {actions ? (
                  <>
                    <h2 className="title asset-order-title">Trade {a.symbol}</h2>
                    <DockSlot />
                  </>
                ) : null}
                {market ? (
                  <button className="button secondary" onClick={() => show('alert')}>
                    <Icon name="bell" />
                    Set alert
                  </button>
                ) : null}
                {a.balance.amount != null ? (
                  <div className="spread">
                    <span className="body-sm">You own</span>
                    <strong>
                      {a.balance.amount} {a.symbol}
                    </strong>
                  </div>
                ) : a.balance.unavailable ? (
                  <button className="text-button" onClick={a.balance.retry}>
                    Retry balance
                  </button>
                ) : null}
                {a.held.map((t) => (
                  <button
                    key={t.mint}
                    className="row"
                    onClick={() => {
                      a.chooseIssuer(t.mint)
                      setCursor(null)
                    }}
                  >
                    You own {a.balance.find(t.mint)} {t.symbol}
                    <Icon name="caret-right" />
                  </button>
                ))}
                {a.mint ? <StockLoan mint={a.mint} /> : null}
              </div>
            ) : null}
            {a.stockToken ? null : (
              <Research
                key={market || ref}
                sections={sections}
                locale={view.locale}
                choice={a.choice}
                select={a.select}
                full={full}
                toggleValues={() => setFull((v) => !v)}
              />
            )}
          </aside>
          {sheet === 'swap' && hasFunds ? (
            <SwapAssets
              source={a.mint}
              amount={a.balance.amount ?? a.balance.available!}
              symbol={a.symbol}
              close={() => show(null)}
              select={(mint, side, counter) => {
                show(null)
                void navigate({ to: '/trade', search: { mint, side, counter } })
              }}
            />
          ) : null}
          {sheet === 'alert' ? <AssetAlert key={market} asset={market} symbol={a.symbol} image={a.image} close={() => show(null)} /> : null}
          <Sheet open={sheet === 'token'} title="Choose trading token" onClose={() => show(null)}>
            {a.options.map((t) => (
              <button
                className="row"
                key={t.mint}
                aria-pressed={t.mint === a.mint}
                onClick={() => {
                  a.chooseIssuer(t.mint)
                  setCursor(null)
                  show(null)
                }}
              >
                <Logo src={a.image} symbol={a.symbol} />
                <span className="row-main">
                  <span className="row-title">{t.symbol}</span>
                  <span className="row-sub">{[t.issuer, shortAddress(t.mint)].filter(Boolean).join(' · ')}</span>
                </span>
                {t.mint === a.mint ? <Icon name="check" /> : null}
              </button>
            ))}
          </Sheet>
          <Sheet
            open={sheet === 'buy' || sheet === 'sell'}
            title={(sheet === 'sell' ? 'Sell ' : 'Buy ') + a.symbol}
            onClose={() => show(null)}
          >
            <div className="stack">
              <div className="cluster">
                <Logo src={a.image} symbol={a.symbol} />
                <div>
                  <strong>{a.name}</strong>
                  <p className="body-sm">
                    {a.issuer?.issuer ?? 'Solana'} · {shortAddress(a.mint)}
                  </p>
                </div>
              </div>
              <p>Trading uses real funds on Mainnet. Your Devnet balance stays separate. You’ll review the quote before signing.</p>
              <button className="button" onClick={() => trade(sheet === 'sell' ? 'sell' : 'buy', true)}>
                Switch to Mainnet
              </button>
              <button className="button secondary" onClick={() => show(null)}>
                Stay on Devnet
              </button>
            </div>
          </Sheet>
        </div>
      )}
    </Screen>
  )
}

function Figures({ items }: { items: [string, string][] }) {
  return (
    <dl className="asset-figures">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="body-sm">{label}</dt>
          <dd className="row-title tnum">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
function Research({
  sections,
  locale,
  choice,
  select,
  full,
  toggleValues,
}: {
  sections: ResearchSection[]
  locale: string
  choice: string
  select: (name: string) => void
  full: boolean
  toggleValues: () => void
}) {
  const selected = sections.find((t) => t.name === choice) ?? sections[0]
  if (!selected) return null
  const meter = (n: number, split = false) => (
    <span className={'share-line' + (split ? ' split' : '')}>
      <span style={{ width: Math.max(0, Math.min(n, 100)) + '%' }} />
    </span>
  )
  return (
    <div className="stack research">
      {sections.length > 1 ? (
        <div className="research-picks" role="group" aria-label="Market details">
          {sections.map((t) => (
            <button type="button" key={t.name} aria-pressed={t === selected} onClick={() => select(t.name)}>
              {t.name}
            </button>
          ))}
        </div>
      ) : null}
      {selected.panels.map((item, i) => (
        <section className="stack-sm" key={item.title + i}>
          <div className="spread">
            <h2 className="title">{item.title}</h2>
            {i === 0 && item.figures && selected.name !== 'Holders' ? (
              <button className="amount-mode" onClick={toggleValues}>
                {full ? 'Compact' : 'Full figures'}
              </button>
            ) : null}
          </div>
          {item.figures ? <Figures items={item.figures} /> : null}
          {item.split ? meter((100 * item.split.buys) / (item.split.buys + item.split.sells), true) : null}
          {item.points && item.points.length > 1 ? (
            <svg viewBox="0 0 320 76" className="market-curve" aria-hidden="true">
              <path
                d={chartShape(item.points, 320, 76).path}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : null}
          {item.note ? <p className="body-sm">{item.note}</p> : null}
          {item.rows?.length ? (
            <div>
              {item.rows.map((r, j) => {
                const details = (
                  <span className="research-info">
                    {r.logo ? <Logo src={r.logo} symbol={r.label} size="sm" /> : null}
                    <span className="row-main">
                      <span className="row-title">{r.label}</span>
                      {r.sub ? <span className="row-sub">{r.sub}</span> : null}
                    </span>
                    {r.value ? <span className="row-title tnum">{r.value}</span> : null}
                    {r.mint ? <Icon name="caret-right" /> : r.href ? <span aria-hidden="true">↗</span> : null}
                  </span>
                )
                return (
                  <div key={j} className="research-row">
                    {r.mint ? (
                      <Link to="/token/$ref" params={{ ref: r.mint }}>
                        {details}
                      </Link>
                    ) : r.href ? (
                      <a href={r.href} target="_blank" rel="noopener noreferrer">
                        {details}
                      </a>
                    ) : r.address ? (
                      <details>
                        <summary>{details}</summary>
                        <div className="cluster">
                          <span className="mono address-full">{r.address}</span>
                          <CopyButton text={r.address} label="Copy address" />
                        </div>
                      </details>
                    ) : (
                      details
                    )}
                    {r.share != null ? meter(r.share) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
          {item.retry ? (
            <button className="button secondary" onClick={item.retry}>
              Retry
            </button>
          ) : null}
          {item.credit ? (
            <div className="market-context">
              <PriceCredit at={item.credit.at} locale={locale} stale={item.credit.stale} />
              {item.credit.chain ? <TerminalCredit at={item.credit.at} locale={locale} /> : null}
            </div>
          ) : null}
        </section>
      ))}
    </div>
  )
}
