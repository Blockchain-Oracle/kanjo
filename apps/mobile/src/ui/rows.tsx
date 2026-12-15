/**
 * Rows that show tokens and coins (S02 check 14) and the blocks Home and Portfolio share: the
 * holding row, the market row with its sparkline, the PnL strip (check 30) and the watchlist.
 * Values arrive already in the display currency; a missing price reads "No price".
 */
import {
  isBase58Address,
  ago,
  type FiatCurrency,
  type HoldingLine,
  holdingMoney,
  pnlState,
  price,
  signedMoney,
  tokenAmount,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import type { Href } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, View, useWindowDimensions } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { queries } from '@/lib/api'
import { mix, useEmber } from '@/lib/theme'
import type { View as ViewState } from '@/lib/view'

import { Icon } from './marks'
import { Banner, Change, Credits, Logo, PriceCredit, SectionHead, SeeAll, SkeletonRows, go } from './parts'
import { T } from './text'

function RowPress({ href, children }: { href: Href; children: ReactNode }) {
  const p = useEmber()
  const { width } = useWindowDimensions()
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => go(href)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: width < 360 ? 7 : 12,
        minHeight: 62,
        paddingVertical: 7,
        borderRadius: 18,
        backgroundColor: pressed ? mix(p.inset, 70) : 'transparent',
      })}
    >
      {children}
    </Pressable>
  )
}

export function HoldingRow({
  line,
  currency,
  locale,
  hidden,
  change24h,
  end,
}: {
  line: HoldingLine
  currency: FiatCurrency
  locale: string
  hidden: boolean
  change24h?: number | null
  /** Replaces the change line under the value (Portfolio's share). */
  end?: ReactNode
}) {
  const p = useEmber()
  const { width } = useWindowDimensions()
  const amount = line.shown == null ? 'Amount unavailable' : `${tokenAmount(line.shown, locale)} ${line.symbol}`
  return (
    <RowPress href={`/token/${encodeURIComponent(line.coinId ?? line.mint)}`}>
      <Logo src={line.image} symbol={line.symbol} size={width < 360 ? 34 : 40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role="rowTitle" numberOfLines={1}>
          {line.name}
        </T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T role="rowSub" tnum style={{ flexShrink: 1 }}>
            {hidden ? `•••• ${line.symbol}` : amount}
          </T>
          {line.rpcDisagrees && !hidden ? (
            <Icon name="warning-circle" size={14} color={p.fg2} label="Differs from Solana RPC" />
          ) : null}
        </View>
      </View>
      <View style={{ alignItems: 'flex-end', maxWidth: '53%' }}>
        {hidden ? (
          <>
            <T role="rowTitle">••••</T>
            <T role="rowSub">{line.symbol}</T>
          </>
        ) : line.value == null ? (
          <>
            <T role="rowTitle" tone="fg3">
              No price
            </T>
            <T role="rowSub">Value unavailable</T>
          </>
        ) : (
          <>
            <T role="rowTitle" tnum style={{ textAlign: 'right' }}>
              {holdingMoney(line.value, currency, locale)}
            </T>
            {end ?? <Change value={change24h} locale={locale} />}
          </>
        )}
      </View>
    </RowPress>
  )
}

export interface MarketCoin {
  id: string
  symbol: string
  name: string
  image: string | null
  price: number | null
  change24h: number | null
  sparkline: number[] | null
}

export function MarketRow({
  coin,
  fxRate,
  currency,
  locale,
}: {
  coin: MarketCoin
  fxRate: number | null
  currency: FiatCurrency
  locale: string
}) {
  const { width } = useWindowDimensions()
  const shown = coin.price == null || fxRate == null ? null : coin.price * fxRate
  return (
    <RowPress href={`/token/${encodeURIComponent(coin.id)}`}>
      <Logo src={coin.image} symbol={coin.symbol} size={width < 360 ? 34 : 40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role="rowTitle" numberOfLines={2}>
          {coin.name}
        </T>
        <T role="rowSub">{isBase58Address(coin.id) ? coin.symbol : coin.symbol.toUpperCase()}</T>
      </View>
      {width >= 360 && coin.sparkline?.length ? <Spark values={coin.sparkline} /> : null}
      <View style={{ alignItems: 'flex-end', minWidth: 72, maxWidth: width < 360 ? '53%' : '40%' }}>
        <T role="rowTitle" tnum style={{ textAlign: 'right' }}>
          {price(shown, currency, locale)}
        </T>
        <Change value={coin.change24h} locale={locale} />
      </View>
    </RowPress>
  )
}

/** A 7-day sparkline from CoinGecko's points; colour repeats the trend the change line states. */
export function Spark({ values }: { values: number[] }) {
  const p = useEmber()
  const width = 56
  const height = 24
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) {
    min -= 1
    max += 1
  }
  const x = (index: number) => (index / Math.max(values.length - 1, 1)) * width
  const y = (value: number) => 2 + (1 - (value - min) / (max - min)) * (height - 4)
  const path = values
    .map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(2)},${y(value).toFixed(2)}`)
    .join('')
  const up = values.at(-1)! >= values[0]!
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Path
        d={path}
        stroke={up ? p.up : p.down}
        strokeWidth={1.5}
        fill="none"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </Svg>
  )
}

// ---------- PnL ----------

type Pnl = Parameters<typeof pnlState>[0]

function Figure({ usd, view }: { usd: number | null; view: ViewState }) {
  const p = useEmber()
  if (view.hidden) return <T role="valueSm">••••</T>
  const value = usd == null || view.fxRate == null ? null : usd * view.fxRate
  const color = value == null || value === 0 ? p.fg : value < 0 ? p.down : p.up
  return (
    <T role="valueSm" tnum numberOfLines={1} style={{ color }}>
      {signedMoney(value, view.currency, view.locale)}
    </T>
  )
}

/** Profit and loss on Solana Mainnet, from CoinGecko's on-chain trades. The sign carries direction, as on the board. */
export function PnlStrip({ pnl, failed, view }: { pnl: Pnl | undefined; failed: boolean; view: ViewState }) {
  const p = useEmber()
  if (failed && !pnl) return <T role="bodySm">{`Profit and loss didn't load from CoinGecko.`}</T>
  if (!pnl) return null
  const state = pnlState(pnl)
  if (state.kind === 'none') return null
  if (state.kind === 'no-cost') {
    return (
      <T role="bodySm">
        Profit and loss: none of the {state.traded} tokens CoinGecko sees you trade has a buy on record, so their cost
        is unknown.
      </T>
    )
  }
  // The board's strip: figures over the tokens with a buy on record; left-out tokens are said once in the note.
  const partial = state.kind === 'partial'
  return (
    <>
      <View
        accessibilityLabel="Profit and loss on Solana Mainnet"
        style={{ flexDirection: 'row', gap: 12, paddingTop: 14, borderTopWidth: 1, borderTopColor: p.line }}
      >
        <View style={{ flex: 1, gap: 6 }}>
          <T role="label">Unrealised</T>
          <Figure usd={partial ? state.unrealizedKnownUsd : state.unrealizedUsd} view={view} />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <T role="label">Realised</T>
          <Figure usd={partial ? state.realizedKnownUsd : state.realizedUsd} view={view} />
        </View>
      </View>
      <T role="bodySm">
        {partial || state.leftOut
          ? 'At average cost, from Solana trades CoinGecko tracks. Tokens that came in by transfer are left out: their cost is unknown.'
          : 'At average cost, from Solana trades CoinGecko tracks.'}
      </T>
    </>
  )
}

// ---------- watchlist ----------

/** CoinGecko's watchlist with sparklines; `credit={false}` where the page's credit block follows it (connected Home). */
export function Watchlist({ view, credit = true }: { view: ViewState; credit?: boolean }) {
  const watch = useQuery(queries.watch([]))
  return (
    <View>
      <SectionHead title="Watchlist" action={<SeeAll href="/explore" text="Markets" />} />
      {watch.data ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingVertical: 8,
          }}
        >
          {credit ? <PriceCredit at={null} locale={view.locale} /> : null}
          <T role="credit">{view.currency} · 24h</T>
        </View>
      ) : null}
      {watch.data ? (
        <View style={{ gap: 2 }}>
          {watch.data.value.map((coin) => (
            <MarketRow key={coin.id} coin={coin} fxRate={view.fxRate} currency={view.currency} locale={view.locale} />
          ))}
        </View>
      ) : watch.isError ? (
        <Banner glyph="wifi-slash" fail>
          {`Prices didn't load from CoinGecko.`}
        </Banner>
      ) : (
        <SkeletonRows count={3} />
      )}
      {watch.data && credit ? (
        <Credits>
          <T role="credit">
            {watch.data.stale ? 'Prices saved' : 'Prices updated'}{' '}
            {ago(watch.data.sourceAt ?? watch.data.fetchedAt, view.locale)}
          </T>
        </Credits>
      ) : null}
    </View>
  )
}
