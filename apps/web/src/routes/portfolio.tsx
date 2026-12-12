/**
 * Portfolio (S02 check 31): the total, the 24-hour move from price changes, the allocation bar with
 * a text legend, every holding with its share, and stats.
 */
import { CLUSTERS, money, percent, summarizeWallet, dayMove } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, redirect } from '@tanstack/react-router'

import { queries } from '@/lib/api'
import { prefs, setPrefs, useActiveWallet } from '@/lib/prefs'
import { useNow, useView } from '@/lib/view'
import { Icon } from '@/ui/marks'
import {
  Amount,
  Banner,
  Credits,
  Label,
  PriceCredit,
  RpcCredit,
  SectionHead,
  SkeletonRows,
  TerminalCredit,
} from '@/ui/parts'
import { HoldingRow } from '@/ui/rows'
import { Screen } from '@/ui/screen'

export const Route = createFileRoute('/portfolio')({
  beforeLoad: () => {
    if (!prefs.get().active) throw redirect({ to: '/connect', search: { then: '/portfolio' } })
  },
  component: Portfolio,
})

function Portfolio() {
  const view = useView()
  const wallet = useActiveWallet()
  const mainnet = view.cluster === 'mainnet'
  const holdings = useQuery({ ...queries.holdings(view.cluster, wallet?.address ?? ''), enabled: Boolean(wallet) })
  const rates = useQuery(queries.rates())
  const pnl = useQuery({ ...queries.pnl(wallet?.address ?? ''), enabled: mainnet && Boolean(wallet) })
  useNow()

  const eye = (
    <button
      type="button"
      className="icon-button"
      onClick={() => setPrefs({ hidden: !view.hidden })}
      aria-label={view.hidden ? 'Show balances' : 'Hide balances'}
    >
      <Icon name={view.hidden ? 'eye-slash' : 'eye'} />
    </button>
  )

  if (!holdings.data) {
    return (
      <Screen kind="pushed" title="Portfolio" back="/" actions={eye}>
        {holdings.isError ? (
          <Banner
            glyph="wifi-slash"
            fail
            action={
              <button type="button" className="text-button" onClick={() => void holdings.refetch()}>
                Retry
              </button>
            }
          >
            Solana {CLUSTERS[view.cluster].label} didn't answer, so your portfolio can't load. Your funds are safe on
            the network.
          </Banner>
        ) : (
          <SkeletonRows count={4} />
        )}
      </Screen>
    )
  }

  const answer = holdings.data
  const summary = summarizeWallet(answer.value.holdings, view.fxRate)
  const lines = summary.lines.filter((line) => line.shown !== '0')
  const move = dayMove(lines, (coinId) => rates.data?.value.coins[coinId]?.change24h)
  const priced = lines.filter((line) => line.share != null)
  // Three tones on the bar (DESIGN.md): the two largest, then everything else together.
  const parts =
    priced.length <= 3
      ? priced.map((line) => ({ key: line.mint, name: line.symbol, share: line.share! }))
      : [
          ...priced.slice(0, 2).map((line) => ({ key: line.mint, name: line.symbol, share: line.share! })),
          {
            key: 'other',
            name: `${priced.length - 2} others`,
            share: priced.slice(2).reduce((sum, line) => sum + line.share!, 0),
          },
        ]
  const pnlValue = pnl.data?.value
  const up = (move?.value ?? 0) >= 0

  return (
    <Screen kind="pushed" title="Portfolio" back="/" actions={eye} glow="soft">
      <div className="stack desk-split">
        <div className="stack desk-left">
          <section className="hero-block enter">
            <Label>{mainnet ? 'Balance · Mainnet' : 'Test value · Devnet'}</Label>
            <Amount
              value={summary.total}
              currency={view.currency}
              locale={view.locale}
              hidden={view.hidden}
              ariaPrefix={mainnet ? 'Balance ' : 'Test value '}
            />
            {move ? (
              <p className={`value-sm ${up ? 'up' : 'down'}`}>
                {/* As on the board, the arrow and the sign carry the direction; the word is for screen readers. */}
                <Icon name={up ? 'trend-up' : 'trend-down'} size="sm" /> <span className="sr-only">{up ? 'Up' : 'Down'} </span>
                {view.hidden ? '••••' : money(Math.abs(move.value), view.currency, view.locale)} ·{' '}
                {percent(Math.abs(move.percent), view.locale)}{' '}
                <span className="dim">in 24 hours, from price moves</span>
              </p>
            ) : (
              <p className="value-sm dim">No 24-hour change data for these tokens.</p>
            )}
          </section>
          {parts.length ? (
            <section className="stack-sm">
              <SectionHead title="Allocation" />
              <div
                className="alloc"
                role="img"
                aria-label={parts.map((part) => `${part.name} ${Math.round(part.share)}%`).join(', ')}
              >
                {parts.map((part, index) => (
                  <span key={part.key} style={{ flex: part.share }} data-i={index} />
                ))}
              </div>
              <div className="alloc-legend">
                {parts.map((part, index) => (
                  <span key={part.key}>
                    <i data-i={index} />
                    {part.name} <b className="tnum">{Math.round(part.share)}%</b>
                  </span>
                ))}
              </div>
            </section>
          ) : null}
        </div>
        <div className="stack desk-right">
          <section>
            <SectionHead title="Holdings" />
            <div className="list">
              {lines.map((line) => (
                <HoldingRow
                  key={line.mint}
                  line={line}
                  currency={view.currency}
                  locale={view.locale}
                  hidden={view.hidden}
                  end={line.share != null ? `${Math.round(line.share)}% of total` : undefined}
                />
              ))}
            </div>
            {summary.unnamed > 0 ? (
              <p className="row-sub" style={{ padding: '8px 10px 0', textWrap: 'pretty' }}>
                {summary.unnamed === 1 ? '1 other token' : `${summary.unnamed} other tokens`} with no name or price{' '}
                {summary.unnamed === 1 ? "isn't" : "aren't"} shown.
              </p>
            ) : null}
          </section>
          <section className="stats">
            {mainnet && pnlValue && pnlValue.counted ? (
              <div className="stat">
                <span className="label">/ Cost basis</span>
                <span className="stat-value">{pnlValue.complete ? 'Tracked' : 'Partial'}</span>
                <span className="stat-meaning">
                  CoinGecko has buys for {pnlValue.counted} of {pnlValue.traded} traded tokens. Profit and loss is on
                  Home.
                </span>
              </div>
            ) : (
              <div className="stat unavailable">
                <span className="label">/ Cost basis</span>
                <span className="stat-value">Unavailable</span>
                <span className="stat-meaning">
                  {mainnet
                    ? 'CoinGecko has no buys on record for these tokens.'
                    : 'Devnet test tokens have no purchase price.'}
                </span>
              </div>
            )}
            <div className="stat">
              <span className="label">/ Tokens</span>
              <span className="stat-value">{lines.length}</span>
              <span className="stat-meaning">With a balance on {CLUSTERS[view.cluster].label}.</span>
            </div>
          </section>
          <Credits>
            <PriceCredit at={answer.value.prices.fetchedAt} stale={answer.value.prices.stale} locale={view.locale} />
            {summary.usesOnchainPrices ? <TerminalCredit at={answer.fetchedAt} locale={view.locale} /> : null}
            <RpcCredit cluster={view.cluster} at={answer.fetchedAt} locale={view.locale} />
          </Credits>
        </div>
      </div>
    </Screen>
  )
}
