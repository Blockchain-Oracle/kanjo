import { useInstrument } from '@kanjo/api-client'
import {
  chartShape,
  nearestPoint,
  periodChange,
  PERIOD_LABELS,
  PERIODS,
  dateTime,
  shortAddress,
  count,
  percent,
  compactMoney,
} from '@kanjo/domain'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Logo, Icon } from '@/ui/marks'
import { CopyButton, PriceCredit, SkeletonRows, StatusBlock } from '@/ui/parts'
import { Screen } from '@/ui/screen'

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
  const a = useInstrument(queries, ref, view)
  const [cursor, setCursor] = useState<number | null>(null)
  const { coords, path, lo, hi, narrow } = chartShape(a.points, 500, 195)
  const point = cursor == null ? null : coords[cursor]
  const time = point?.time ?? a.at
  const compact = (v: number | null | undefined) =>
    compactMoney(v == null || view.fxRate == null ? null : v * view.fxRate, view.currency, view.locale)
  const facts = a.facts
  const display = a.format(point?.price ?? a.price)
  return (
    <Screen kind="pushed" title={a.symbol || 'Market'} back="/explore">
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
        <div className="stack desk-split">
          <section className="stack desk-left asset-page">
            <div className="cluster">
              <Logo src={a.image} symbol={a.symbol} size="lg" />
              <div className="row-main">
                <h2 className="title">{a.name}</h2>
                <p className="body-sm">
                  {a.security ? 'Tokenized asset · token average' : a.mint ? 'Solana Mainnet · ' + shortAddress(a.mint) : 'Global market'} ·{' '}
                  {view.currency}
                </p>
              </div>
              {a.mint ? <CopyButton text={a.mint} label="Copy Solana mint" /> : null}
            </div>
            <div>
              <p className="quote-price tnum">{display}</p>
              <p className="body-sm">
                {a.points.length
                  ? periodChange(a.points[0]?.[1], point?.price ?? a.points.at(-1)?.[1], view.locale) +
                    ' · ' +
                    PERIOD_LABELS[a.period] +
                    ' · '
                  : ''}
                {time ? dateTime(time, view.locale) : ''}
              </p>
            </div>
            {a.security ? (
              <p className="body-sm">This is the average price of tokens tracking this asset. Each issuer has its own market.</p>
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
                    <p className="credit">
                      Low {a.format(lo)} · High {a.format(hi)}
                    </p>
                    <p className="credit">
                      {narrow ? 'Magnified scale · the move is below 1%.' : 'Drag or use the arrow keys to inspect prices'}
                    </p>
                  </div>
                ) : (
                  <p className="body-sm">Price history unavailable for this market.</p>
                )}
                {a.listing ? (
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
          </section>
          <div className="stack desk-right">
            {a.security ? (
              <section className="stack-sm">
                <h2 className="title">Solana issuers</h2>
                {a.security.solana.length ? (
                  a.security.solana.map((token) => (
                    <Link key={token.mint} className="row issuer" to="/token/$ref" params={{ ref: token.mint }}>
                      <span className="row-main">
                        <span className="row-title">{token.issuer ?? token.name ?? 'Issuer unavailable'}</span>
                        <span className="row-sub">
                          {token.symbol} · {shortAddress(token.mint)}
                        </span>
                      </span>
                      <Icon name="caret-right" />
                    </Link>
                  ))
                ) : (
                  <p className="body-sm">No Solana issuer is listed for this asset.</p>
                )}
                <PriceCredit at={a.at} stale={a.stale} locale={view.locale} />
              </section>
            ) : null}
            {facts?.found ? (
              <section className="stack-sm">
                <h2 className="title">Solana markets</h2>
                {pool ? <p className="mono address-full">Selected pool · {pool}</p> : null}
                <Figures
                  items={[
                    ['Pool liquidity', compact(facts.liquidity)],
                    ['Volume · 24h', compact(facts.volume24h)],
                    ['Holders', count(facts.holders, view.locale)],
                    ['Top 10 share', percent(facts.top10, view.locale)],
                  ]}
                />
                {facts.pools?.map((item) => (
                  <div key={item.address ?? item.name}>
                    <p className="row-title">{item.name}</p>
                    <p className="body-sm">
                      {item.dex?.name} · {compact(item.liquidity)} liquidity · {shortAddress(item.address)}
                    </p>
                  </div>
                ))}
                <PriceCredit at={a.tokenAt} stale={a.stale} locale={view.locale} />
              </section>
            ) : a.tokenFailed ? (
              <p className="body-sm">Solana market data unavailable.</p>
            ) : null}
            {a.listing ? (
              <section className="stack-sm">
                <h2 className="title">Global market</h2>
                <Figures
                  items={[
                    ['Market cap', compact(a.listing.marketCap)],
                    ['Volume · 24h', compact(a.listing.volume)],
                  ]}
                />
                <PriceCredit at={a.at} stale={a.stale} locale={view.locale} />
              </section>
            ) : null}
          </div>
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
