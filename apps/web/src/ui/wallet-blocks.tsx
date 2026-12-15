/**
 * Blocks Home and Portfolio share: the PnL strip (check 30) and the watchlist with its credit.
 */
import { useActivity } from '@kanjo/api-client'
import { pnlState, signedMoney, type ClusterId, type FiatCurrency } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'

import { api, queries } from '@/lib/api'
import { useSplits } from '@/lib/bills'
import { LOCALE } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useNow } from '@/lib/view'
import type { View } from '@/lib/view'

import { Banner, Credits, PriceCredit, SeeAll, SectionHead, SkeletonRows, GeckoText } from './parts'
import { ActivityRow, MarketRow } from './rows'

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
  return <span className={`value-sm tnum nowrap ${tone}`.trim()}>{signedMoney(value, currency, locale)}</span>
}

/** Profit and loss on Solana Mainnet, from CoinGecko's on-chain trades. The sign carries direction, as on the board. */
export function PnlStrip({ pnl, failed, view }: { pnl: Pnl | undefined; failed: boolean; view: View }) {
  if (failed && !pnl)
    return (
      <p className="body-sm dim">
        <GeckoText text={"Profit and loss didn't load from CoinGecko."} />
      </p>
    )
  if (!pnl) return null
  const state = pnlState(pnl)
  const figure = (usd: number | null) => (
    <Figure usd={usd} fxRate={view.fxRate} currency={view.currency} locale={view.locale} hidden={view.hidden} />
  )
  if (state.kind === 'none') return null
  if (state.kind === 'no-cost') {
    return (
      <p className="body-sm dim">
        <GeckoText
          text={`Profit and loss: none of the ${state.traded} tokens CoinGecko sees you trade has a buy on record, so their cost is unknown.`}
        />
      </p>
    )
  }
  // The board's strip: figures over the tokens with a buy on record; left-out tokens are said once in the note.
  const partial = state.kind === 'partial'
  return (
    <>
      <div className="pnl-strip" role="group" aria-label="Profit and loss on Solana Mainnet">
        <div className="stack-xs">
          <span className="label">Unrealised</span>
          {figure(partial ? state.unrealizedKnownUsd : state.unrealizedUsd)}
        </div>
        <div className="stack-xs">
          <span className="label">Realised</span>
          {figure(partial ? state.realizedKnownUsd : state.realizedUsd)}
        </div>
      </div>
      <p className="body-sm dim">
        {partial || state.leftOut ? (
          <GeckoText
            text={
              'At average cost, from Solana trades CoinGecko tracks. Tokens that came in by transfer are left out: their cost is unknown.'
            }
          />
        ) : (
          <GeckoText text={'At average cost, from Solana trades CoinGecko tracks.'} />
        )}
      </p>
    </>
  )
}

/** CoinGecko's watchlist with sparklines, credited right under it. */
/** `credit={false}` where the page's one credit block follows it and names CoinGecko already (connected Home). */
export function Watchlist({ view, credit = true, seeAll = true }: { view: View; credit?: boolean; seeAll?: boolean }) {
  const watch = useQuery(queries.watch([]))
  return (
    <section>
      <SectionHead title="Watchlist" action={seeAll ? <SeeAll to="/explore" text="Markets" /> : undefined} />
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
          <GeckoText text={"Prices didn't load from CoinGecko."} />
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

/**
 * Home's Needs you and recent activity, as on the v3 board: requests still waiting first, then the
 * last three payments. Shown only once this browser has signed in for the wallet, as Activity is.
 */
export function HomeActivity({ address, cluster, view }: { address: string; cluster: ClusterId; view: View }) {
  const session = useSession()
  const now = useNow(30000)
  const signed = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  return signed ? <HomeActivityRows key={cluster + address} address={address} cluster={cluster} view={view} /> : null
}
function HomeActivityRows({ address, cluster, view }: { address: string; cluster: ClusterId; view: View }) {
  const rates = useQuery(queries.rates())
  const a = useActivity(api, { cluster, address, currency: view.currency }, LOCALE, view.hidden, useSplits())
  const image = (symbol: string) => rates.data?.value.coins[symbol === 'SOL' ? 'solana' : 'usd-coin']?.image
  const waiting = a.groups.find(([day]) => day === 'Waiting')?.[1] ?? []
  const recent = a.groups
    .filter(([day]) => day !== 'Waiting')
    .flatMap(([, rows]) => rows)
    .slice(0, 3)
  if (a.feed.isPending) return <SkeletonRows count={2} />
  if (a.feed.isError || (!waiting.length && !recent.length)) return null
  return (
    <>
      {waiting.length ? (
        <section>
          <SectionHead title="Needs you" action={<SeeAll to="/activity" text="Activity" />} />
          <div className="list">
            {waiting.slice(0, 3).map((row) => (
              <ActivityRow key={row.id} row={row} fallbackImage={image(row.symbol)} />
            ))}
          </div>
        </section>
      ) : null}
      {recent.length ? (
        <section>
          <SectionHead
            title="Recent activity"
            action={waiting.length ? undefined : <SeeAll to="/activity" text="See all" />}
          />
          <div className="list">
            {recent.map((row) => (
              <ActivityRow key={row.id} row={row} fallbackImage={image(row.symbol)} />
            ))}
          </div>
        </section>
      ) : null}
    </>
  )
}
