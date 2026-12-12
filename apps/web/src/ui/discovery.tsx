import { useState } from 'react'
import { TokenCheck } from './token-check'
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
  const [checking, check] = useState(false)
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
            <aside className="stock-tools">
              <Link to="/basket">
                <span className="stock-pile">
                  {d.assets.length ? (
                    d.assets.slice(0, 3).map((asset) => <Logo key={asset.id} src={asset.image} symbol={asset.symbol} />)
                  ) : (
                    <Icon name="basket" />
                  )}
                </span>
                <span>
                  <strong>Build a basket</strong>
                  <small>Choose stocks and weights</small>
                </span>
                <Icon name="caret-right" />
              </Link>
              <Link to="/loan">
                <span className="stock-pile">
                  <Icon name="wallet" />
                </span>
                <span>
                  <strong>Borrow USDC</strong>
                  <small>Use stock tokens as collateral</small>
                </span>
                <Icon name="caret-right" />
              </Link>
            </aside>
          ) : null}
          <div className="market-context">
            {!d.query ? (
              <div className="spread">
                <h2 className="title">{d.category === 'Crypto' ? 'Crypto' : 'Tokenized ' + d.category.toLowerCase()}</h2>
                {d.category === 'Crypto' ? (
                  <button className="text-button" onClick={() => check(true)}>
                    Token check
                  </button>
                ) : null}
              </div>
            ) : null}
            {checking ? <TokenCheck close={() => check(false)} /> : null}
            <p className="body-sm">
              {d.query
                ? 'Tokens, stocks, funds and pools'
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
