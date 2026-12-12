import { useDiscovery } from '@kanjo/api-client'
import { CATEGORIES, searchCaption, type Category } from '@kanjo/domain'
import { Link } from '@tanstack/react-router'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Icon, Logo } from './marks'
import { PriceCredit, SkeletonRows } from './parts'
import { MarketRow } from './rows'

export function Discover({ children, category }: { children?: React.ReactNode; category?: Category }) {
  const d = useDiscovery(queries, category)
  const view = useView()
  const label = 'Search tokens, stocks or funds'
  return (
    <div className="explore-wrap">
      <div className="asset-search">
        <Icon name="magnifying-glass" />
        <input
          type="search"
          value={d.input}
          maxLength={80}
          placeholder={label}
          aria-label={label}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => d.setInput(e.currentTarget.value)}
        />
      </div>
      {!d.query && children ? (
        children
      ) : (
        <section className="asset-results">
          {d.query ? (
            <h2 className="title">Search results</h2>
          ) : (
            <div className="market-tabs" role="group" aria-label="Market">
              {CATEGORIES.map((item) => (
                <button key={item} type="button" aria-pressed={d.category === item} onClick={() => d.setCategory(item)}>
                  {item}
                </button>
              ))}
            </div>
          )}
          {!d.query && d.category === 'Stocks' ? (
            <>
              {' '}
              <Link className="button secondary" to="/basket">
                Stock baskets
              </Link>
              <Link className="button secondary" to="/loan">
                Stock loans
              </Link>
            </>
          ) : null}
          <div className="market-context">
            <p className="body-sm">
              {d.query
                ? 'Coins, issuers and Solana pools'
                : d.category === 'Crypto'
                  ? 'Crypto prices · 24h change'
                  : 'Token averages · 24h change'}
            </p>
            <PriceCredit at={d.at} locale={view.locale} stale={d.stale} />
          </div>
          <div className="list" aria-busy={d.busy}>
            {d.busy && !d.assets.length ? <SkeletonRows count={3} /> : null}
            {d.assets.map((coin) => (
              <MarketRow key={coin.id} coin={coin} fxRate={view.fxRate} currency={view.currency} locale={view.locale} />
            ))}
            {d.hits.map((hit) => (
              <Link className="row" key={hit.pool ?? hit.ref} to="/token/$ref" params={{ ref: hit.ref }} search={{ pool: hit.pool }}>
                <Logo src={hit.image} symbol={hit.symbol} />
                <span className="row-main">
                  <span className="row-title">{hit.name}</span>
                  <span className="row-sub">{searchCaption(hit)}</span>
                </span>
                <Icon name="caret-right" className="chev" />
              </Link>
            ))}
          </div>
          {d.empty && !d.partial ? (
            <p className="body-sm" role="status">
              {d.query.length === 1 ? 'Type another character to search more markets.' : 'No results. Try a ticker, company name or mint.'}
            </p>
          ) : null}
          {d.partial ? (
            <div className="spread">
              <p className="body-sm">Some markets couldn’t be loaded.</p>
              <button type="button" className="text-button" onClick={d.retry}>
                Retry
              </button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  )
}
