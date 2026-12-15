import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useDiscovery } from '@kanjo/api-client'
import { CATEGORIES, primaryStockToken, price, searchCaption, type Category } from '@kanjo/domain'
import { Pressable, View, useWindowDimensions } from 'react-native'

import { queries } from '@/lib/api'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'

import { go, Logo, Inset, SkeletonRows, TextButton, IconButton, Spread, Row, SectionLink, Chip } from './parts'
import { MarketRow, Spark, type MarketCoin } from './rows'
import { SearchField } from './search'
import { T } from './text'
import { TokenCheck } from './token-check'

type Page = Category | 'watch'
const featured = ['nvidia', 'tesla', 'apple']
function featuredRank(id: string) {
  const rank = featured.indexOf(id)
  return rank < 0 ? featured.length : rank
}

/** Home shares the search and results, but supplies its own content below the field. */
export function Discover({
  children,
  page,
  openList,
  currency,
}: {
  children?: ReactNode
  page?: Page
  openList?: (page: Page) => void
  currency?: ReactNode
}) {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  const view = useView()
  const d = useDiscovery(queries, page === 'watch' ? 'Crypto' : page)
  const [checking, check] = useState(false)
  const overview = !children && !page && !d.query
  // The discovery hook only activates stocks for search and category lists.
  const stocks = useQuery({ ...queries.stocks(), enabled: overview || page === 'watch' })
  const watch = useQuery({ ...queries.watch([]), enabled: false })
  const watched = watch.data?.value ?? []
  const tiles = d.stockRows
    .filter((row) => row.assetType === 'stock')
    .sort((a, b) => featuredRank(a.id) - featuredRank(b.id))
    .slice(0, 3)
  // Each tile draws the series of the token it opens.
  const tileIds = tiles.flatMap((stock) => primaryStockToken(stock.solana)?.id ?? [])
  const series = useQuery({ ...queries.watch(tileIds), enabled: overview && tileIds.length > 0 })
  const seeker = d.assets.find((c) => c.id === 'seeker')
  const coins = d.assets.filter((c) => c !== seeker)
  const preview = [...(seeker ? [seeker] : []), ...coins].slice(0, 2)
  const watchPreview = watched.find((coin) => !preview.some((c) => c.id === coin.id)) ?? watched[0]
  const stockFor = (id: string) =>
    d.stockRows.find((s) => 'rwa-' + s.id === id || s.solana.some((t) => t.id === id || t.mint === id))
  const marketRow = (coin: MarketCoin) => {
    const stock = stockFor(coin.id)
    const token =
      stock?.solana.find((t) => t.id === coin.id || t.mint === coin.id) ?? (stock && primaryStockToken(stock.solana))
    const subtitle = token ? [token.symbol ?? coin.symbol, token.issuer].filter(Boolean).join(' · ') : undefined
    return (
      <MarketRow
        key={coin.id}
        coin={coin}
        fxRate={view.fxRate}
        currency={view.currency}
        locale={view.locale}
        subtitle={subtitle}
        preview={overview}
      />
    )
  }
  const watchStocks = watched.filter((c) => stockFor(c.id))
  const waiting = d.busy && !d.assets.length
  const incomplete =
    d.partial ||
    ((overview || page === 'watch') &&
      (stocks.isError || stocks.data?.value.some((stock) => 'error' in stock && !!stock.error)))
  return (
    <View style={{ gap: compact ? 12 : 16 }}>
      {!children && (
        <Spread>
          <T role="titleLg" accessibilityRole="header">
            {page === 'watch' ? 'Watchlist' : 'Markets'}
          </T>
          {page !== 'watch' && currency}
        </Spread>
      )}
      {page !== 'watch' && (
        <Spread style={{ gap: 10 }}>
          <SearchField
            accessibilityLabel="Search tokens, stocks or funds"
            placeholder="Tokens, stocks or funds"
            maxLength={80}
            value={d.input}
            onChangeText={d.setInput}
          />
          {children && (
            <IconButton
              glyph="wallet"
              label="You"
              onPress={() => go('/you')}
              style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: p.inset }}
            />
          )}
        </Spread>
      )}
      {d.query ? (
        <>
          <T role="title" accessibilityRole="header">
            Search results
          </T>
          {waiting && <SkeletonRows count={3} />}
          <View>{d.assets.map(marketRow)}</View>
          {!!d.hits.length && <T role="title">More results</T>}
          {d.hits.map((hit) => (
            <Row
              key={hit.pool ?? hit.ref}
              title={hit.name}
              sub={searchCaption(hit)}
              lead={<Logo src={hit.image} symbol={hit.symbol} />}
              onPress={() =>
                go({ pathname: '/token/[ref]', params: { ref: hit.ref, ...(hit.pool ? { pool: hit.pool } : {}) } })
              }
            />
          ))}
          {d.empty && !d.partial && (
            <T role="bodySm" accessibilityLiveRegion="polite">
              {d.query.length === 1
                ? 'Type another character to search more markets.'
                : 'No results. Try a ticker, company name or mint.'}
            </T>
          )}
        </>
      ) : (
        (children ??
        (overview ? (
          <>
            <SectionLink title="Stocks" onPress={() => openList?.('Stocks')} />
            {stocks.isLoading && !tiles.length ? (
              <SkeletonRows count={2} />
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {tiles.map((stock) => {
                  const token = primaryStockToken(stock.solana)
                  const points = token?.id ? series.data?.value.find((c) => c.id === token.id)?.sparkline : null
                  return (
                    <Pressable
                      key={stock.id}
                      accessibilityRole="button"
                      onPress={() => go({ pathname: '/token/[ref]', params: { ref: 'rwa-' + stock.id } })}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        gap: 8,
                        paddingHorizontal: compact ? 8 : 12,
                        paddingTop: compact ? 10 : 13,
                        paddingBottom: 8,
                        borderRadius: 18,
                        backgroundColor: p.inset,
                      }}
                    >
                      {stock.image ? (
                        <Logo src={stock.image} symbol={stock.symbol ?? stock.name} size={compact ? 30 : 32} />
                      ) : (
                        <T role="rowSub" numberOfLines={1} style={{ lineHeight: 32 }}>
                          {token?.symbol ?? stock.symbol}
                        </T>
                      )}
                      <View>
                        <T role="rowTitle" numberOfLines={1}>
                          {stock.name}
                        </T>
                        <T role="rowSub" tnum numberOfLines={1}>
                          {price(
                            stock.market.price == null || view.fxRate == null ? null : stock.market.price * view.fxRate,
                            view.currency,
                            view.locale,
                          )}
                        </T>
                      </View>
                      {points && points.length > 1 ? <Spark values={points} /> : null}
                    </Pressable>
                  )
                })}
              </View>
            )}
            <SectionLink title="Crypto" onPress={() => openList?.('Crypto')} />
            {waiting ? <SkeletonRows count={2} /> : <View>{preview.map(marketRow)}</View>}
            <SectionLink title="Watchlist" onPress={() => openList?.('watch')} />
            {watchPreview && marketRow(watchPreview)}
          </>
        ) : page === 'watch' ? (
          <>
            {watch.isLoading ? (
              <SkeletonRows count={3} />
            ) : (
              <View>{watched.filter((c) => !stockFor(c.id)).map(marketRow)}</View>
            )}
            {!!watchStocks.length && (
              <>
                <T role="title">Stocks</T>
                <View>{watchStocks.map(marketRow)}</View>
              </>
            )}
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', backgroundColor: p.inset, borderRadius: 32, padding: 4 }}>
              {CATEGORIES.map((category) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === page }}
                  key={category}
                  onPress={() => openList?.(category)}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 38,
                    backgroundColor: category === page ? p.raised : 'transparent',
                    borderRadius: 30,
                  }}
                >
                  <T role="label" tone={category === page ? 'fg' : 'fg3'}>
                    {category}
                  </T>
                </Pressable>
              ))}
            </View>
            {page === 'Crypto' && (
              <>
                {seeker && (
                  <>
                    <T role="title">Seeker</T>
                    {marketRow(seeker)}
                  </>
                )}
                <Spread>
                  <T role="title">Solana</T>
                  <Pressable accessibilityRole="button" hitSlop={6} onPress={() => check(true)}>
                    <Chip style={{ paddingVertical: 7 }}>Token check</Chip>
                  </Pressable>
                </Spread>
                {checking && <TokenCheck close={() => check(false)} />}
              </>
            )}
            {waiting ? (
              <SkeletonRows count={3} />
            ) : (
              <View>{(page === 'Crypto' ? coins : d.assets).map(marketRow)}</View>
            )}
            {page === 'Stocks' && (
              <Inset style={{ gap: 0 }}>
                <Row inset glyph="basket" title="Stock baskets" sub="Build a basket" href="/basket" />
                <Row inset glyph="lock-simple" title="Borrow USDC" sub="Against eligible stocks" href="/loan" />
              </Inset>
            )}
            {page === 'Funds' && <T role="bodySm">Prices are for fund tokens on Solana.</T>}
          </>
        )))
      )}
      {(!children || d.query) &&
      (d.stale || (overview && stocks.data?.stale) || (page === 'watch' && watch.data?.stale)) ? (
        <T role="rowSub">Showing saved prices. Pull to refresh.</T>
      ) : null}
      {(!children || d.query) && incomplete ? (
        <View>
          <T role="bodySm">Some markets couldn’t be loaded.</T>
          <TextButton
            onPress={() => {
              d.retry()
              if (overview || page === 'watch') void stocks.refetch()
            }}
          >
            Retry
          </TextButton>
        </View>
      ) : null}
    </View>
  )
}
