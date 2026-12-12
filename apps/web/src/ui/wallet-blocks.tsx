/**
 * Blocks Home and Portfolio share: the PnL strip (check 30) and the watchlist with its credit.
 */
import { pnlState, signedMoney, type FiatCurrency } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'

import { queries } from '@/lib/api'
import type { View } from '@/lib/view'

import { Icon } from './marks'
import { Banner, Credits, PriceCredit, SeeAll, SectionHead, SkeletonRows } from './parts'
import { MarketRow } from './rows'

type Pnl = Parameters<typeof pnlState>[0]

function Figure({
  usd,
  fxRate,
  currency,
  locale,
  hidden,
}: {
  usd: number | null
  fxRate: number | null
  currency: FiatCurrency
  locale: string
  hidden: boolean
}) {
  if (hidden) return <span className="value-sm tnum">••••</span>
  const value = usd == null || fxRate == null ? null : usd * fxRate
  const tone = value == null ? '' : value < 0 ? 'down' : value > 0 ? 'up' : ''
  return (
    <span className={`value-sm tnum nowrap ${tone}`.trim()}>
      {value != null && value !== 0 ? <Icon name={value > 0 ? 'trend-up' : 'trend-down'} size="sm" /> : null}
      {signedMoney(value, currency, locale)}
    </span>
  )
}

/** Profit and loss on Solana Mainnet, from CoinGecko's on-chain trades. Signs and arrows carry direction. */
export function PnlStrip({ pnl, failed, view }: { pnl: Pnl | undefined; failed: boolean; view: View }) {
  if (failed && !pnl) return <p className="body-sm dim">Profit and loss didn't load from CoinGecko.</p>
  if (!pnl) return null
  const state = pnlState(pnl)
  const figure = (usd: number | null) => (
    <Figure usd={usd} fxRate={view.fxRate} currency={view.currency} locale={view.locale} hidden={view.hidden} />
  )
  if (state.kind === 'none') return null
  if (state.kind === 'no-cost') {
    return (
      <p className="body-sm dim">
        Profit and loss: none of the {state.traded} tokens CoinGecko sees you trade has a buy on record, so their cost
        is unknown.
      </p>
    )
  }
  const partial = state.kind === 'partial'
  return (
    <>
      <div
        className="pnl-strip"
        role="group"
        aria-label={`Profit and loss on Solana Mainnet${partial ? ', partial' : ''}`}
      >
        <div className="stack-xs">
          <span className="label">/ Unrealised{partial ? ' · partial' : ''}</span>
          {figure(partial ? state.unrealizedKnownUsd : state.unrealizedUsd)}
        </div>
        <div className="stack-xs">
          <span className="label">/ Realised{partial ? ' · partial' : ''}</span>
          {figure(partial ? state.realizedKnownUsd : state.realizedUsd)}
        </div>
      </div>
      <p className="body-sm dim">
        {partial
          ? `At average cost, from Solana trades CoinGecko tracks. Counts ${state.counted} of the ${state.traded} tokens you traded; the rest have no buy on record.`
          : state.leftOut
            ? 'At average cost, from Solana trades CoinGecko tracks. Tokens that came in by transfer are left out: their cost is unknown.'
            : 'At average cost, from Solana trades CoinGecko tracks.'}
      </p>
    </>
  )
}

/** CoinGecko's watchlist with sparklines, credited right under it. */
/** `credit={false}` where the page's one credit block follows it and names CoinGecko already (connected Home). */
export function Watchlist({ view, credit = true }: { view: View; credit?: boolean }) {
  const watch = useQuery(queries.watch([]))
  return (
    <section>
      <SectionHead title="Watchlist" action={<SeeAll to="/explore" text="Explore" />} />
      {watch.data ? (
        <div className="list">
          {watch.data.value.map((coin) => (
            <MarketRow key={coin.id} coin={coin} fxRate={view.fxRate} currency={view.currency} locale={view.locale} />
          ))}
        </div>
      ) : watch.isError ? (
        <Banner
          glyph="wifi-slash"
          fail
          action={
            <button type="button" className="text-button" onClick={() => void watch.refetch()}>
              Retry
            </button>
          }
        >
          Prices didn't load from CoinGecko.
        </Banner>
      ) : (
        <SkeletonRows count={3} />
      )}
      {watch.data && credit ? (
        <Credits>
          <PriceCredit at={watch.data.sourceAt ?? watch.data.fetchedAt} stale={watch.data.stale} locale={view.locale} />
        </Credits>
      ) : null}
    </section>
  )
}
