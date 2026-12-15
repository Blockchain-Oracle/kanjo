/**
 * List rows that show tokens and coins (S02 check 14): the holding row and the market row with its
 * sparkline. Values arrive already in the display currency; a missing price reads "No price".
 */
import { isBase58Address, holdingMoney, price, tokenAmount, type FiatCurrency, type HoldingLine } from '@kanjo/domain'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'

import { Icon, Logo } from './marks'
import { Change } from './parts'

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
  const amount = line.shown == null ? 'Amount unavailable' : `${tokenAmount(line.shown, locale)} ${line.symbol}`
  return (
    <Link className="row" to="/token/$ref" params={{ ref: line.coinId ?? line.mint }}>
      <Logo src={line.image} symbol={line.symbol} />
      <span className="row-main">
        <span className="row-title">{line.name}</span>
        <span className="row-sub tnum">
          {hidden ? `•••• ${line.symbol}` : amount}
          {line.rpcDisagrees && !hidden ? (
            <span className="warn-value" title="This amount differs from Solana RPC's own figure">
              {' '}
              <Icon name="warning-circle" size="sm" label="Differs from Solana RPC" />
            </span>
          ) : null}
        </span>
      </span>
      <span className="row-end">
        {hidden ? (
          <>
            <span className="row-title">••••</span>
            <span className="row-sub">{line.symbol}</span>
          </>
        ) : line.value == null ? (
          <>
            <span className="row-title muted">No price</span>
            <span className="row-sub">Value unavailable</span>
          </>
        ) : (
          <>
            <span className="row-title tnum">{holdingMoney(line.value, currency, locale)}</span>
            <span className="row-sub">{end ?? <Change value={change24h} locale={locale} />}</span>
          </>
        )}
      </span>
    </Link>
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
  const shown = coin.price == null || fxRate == null ? null : coin.price * fxRate
  return (
    <Link className="row market-row" to="/token/$ref" params={{ ref: coin.id }}>
      <Logo src={coin.image} symbol={coin.symbol} />
      <span className="row-main">
        <span className="row-title">{coin.name}</span>
        <span className="row-sub">{isBase58Address(coin.id) ? coin.symbol : coin.symbol.toUpperCase()}</span>
      </span>
      <span className="row-spark">{coin.sparkline?.length ? <Spark values={coin.sparkline} /> : null}</span>
      <span className="row-end">
        <span className="row-title tnum">{price(shown, currency, locale)}</span>
        <span className="row-sub">
          <Change value={coin.change24h} locale={locale} />
        </span>
      </span>
    </Link>
  )
}

/** A 7-day sparkline from CoinGecko's points; colour repeats the trend the change line states. */
export function Spark({ values }: { values: number[] }) {
  const width = 320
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
    .map((value, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${y(value).toFixed(1)}`)
    .join('')
  const trend = values.at(-1)! >= values[0]! ? 'up' : 'down'
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
      <path
        className={`line ${trend}`}
        style={{ stroke: `var(--${trend})`, fill: 'none' }}
        d={path}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/** One payment in Activity, also used by Home's Needs you and recent activity. */
export function ActivityRow({
  row,
  fallbackImage,
}: {
  row: {
    id: string
    name: string
    detail: string
    amount: string
    time: string
    value?: string | null
    positive?: boolean
    closed?: boolean
    symbol: string
    image?: string | null
  }
  fallbackImage?: string | null
}) {
  return (
    <Link className="row activity-payment" to="/r/$id" params={{ id: row.id }}>
      <Logo symbol={row.symbol} src={row.image !== undefined ? row.image : fallbackImage} />
      <span className="row-main">
        <span className="row-title">{row.name}</span>
        <span className="row-sub">{row.detail}</span>
      </span>
      <span className="row-end">
        <span className={'row-title tnum' + (row.positive ? ' up' : row.closed ? ' dim' : '')}>{row.amount}</span>
        <span className="row-sub">{row.time}</span>
        {row.value ? <span className="row-sub">{row.value}</span> : null}
      </span>
    </Link>
  )
}
