import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { TokenCheck } from './token-check'
import { useDiscovery } from '@kanjo/api-client'
import { CATEGORIES, price, searchCaption } from '@kanjo/domain'
import { Pressable, TextInput, View } from 'react-native'

import { queries } from '@/lib/api'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'

import { Icon } from './marks'
import { go, Logo, Inset, PriceCredit, SkeletonRows, TextButton, IconButton } from './parts'
import { MarketRow } from './rows'
import { T, FACE } from './text'

export function Discover({ children }: { children?: React.ReactNode }) {
  const p = useEmber()
  const view = useView()
  const d = useDiscovery(queries)
  const [checking, check] = useState(false)
  // useDiscovery owns these requests. Read the cached watchlist to label its rows.
  const watch = useQuery({ ...queries.watch([]), enabled: false })
  const stocks = useQuery({ ...queries.stocks(), enabled: false })
  const crypto = !d.query && d.category === 'Crypto'
  const tiles = crypto ? d.stockRows.filter((row) => row.assetType === 'stock').slice(0, 3) : []
  const watched = new Set(crypto ? watch.data?.value.map((c) => c.id) : [])
  const seeker = crypto ? d.assets.find((c) => c.id === 'seeker') : undefined
  const coins = d.assets.filter((c) => c !== seeker)
  const watchlist = coins.filter((c) => watched.has(c.id))
  const markets = coins.filter((c) => !watched.has(c.id))
  const marketRow = (coin: (typeof d.assets)[number]) => (
    <MarketRow key={coin.id} coin={coin} fxRate={view.fxRate} currency={view.currency} locale={view.locale} />
  )
  const label = 'Search tokens, stocks or funds'
  return (
    <View style={{ gap: 16 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          paddingLeft: 14,
          borderRadius: 18,
          backgroundColor: p.inset,
          minHeight: 50,
        }}
      >
        <Icon name="magnifying-glass" color={p.fg2} />
        <TextInput
          style={{ flex: 1, color: p.fg, fontFamily: FACE[400], fontSize: 15, paddingVertical: 12, minHeight: 48 }}
          maxLength={80}
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel={label}
          placeholder="Tokens, stocks or funds"
          placeholderTextColor={p.fg2}
          value={d.input}
          onChangeText={d.setInput}
          returnKeyType="search"
        />
        {d.input ? <IconButton glyph="x" label="Clear search" onPress={() => d.setInput('')} /> : null}
      </View>
      {!d.query && children ? (
        children
      ) : (
        <View style={{ gap: 10 }}>
          {d.query ? (
            <T role="title" accessibilityRole="header">
              Search results
            </T>
          ) : (
            <View style={{ flexDirection: 'row', backgroundColor: p.inset, borderRadius: 28, padding: 4 }}>
              {CATEGORIES.map((category) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: category === d.category }}
                  key={category}
                  onPress={() => d.setCategory(category)}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 44,
                    backgroundColor: category === d.category ? p.raised : 'transparent',
                    borderRadius: 24,
                  }}
                >
                  <T role="buttonSm" style={{ color: category === d.category ? p.fg : p.fg3 }}>
                    {category}
                  </T>
                </Pressable>
              ))}
            </View>
          )}
          {tiles.length > 0 && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <T role="title">Stocks</T>
                <TextButton onPress={() => d.setCategory('Stocks')}>See all</TextButton>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {tiles.map((stock) => (
                  <Pressable
                    accessibilityRole="button"
                    key={stock.id}
                    onPress={() => go({ pathname: '/token/[ref]', params: { ref: 'rwa-' + stock.id } })}
                    style={{ flex: 1, minWidth: 0, padding: 10, borderRadius: 18, gap: 6, backgroundColor: p.inset }}
                  >
                    <Logo src={stock.image} symbol={stock.symbol ?? stock.name} size={30} />
                    <T role="rowTitle" numberOfLines={1}>
                      {stock.symbol ?? stock.name}
                    </T>
                    <T role="rowSub" numberOfLines={1} tnum>
                      {price(
                        stock.market?.price == null || view.fxRate == null ? null : stock.market.price * view.fxRate,
                        view.currency,
                        view.locale,
                      )}
                    </T>
                  </Pressable>
                ))}
              </View>
              <PriceCredit
                at={stocks.data?.sourceAt ?? stocks.data?.fetchedAt}
                stale={stocks.data?.stale}
                locale={view.locale}
              />
            </View>
          )}
          {seeker && (
            <View>
              <T role="title">Seeker</T>
              {marketRow(seeker)}
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
            <T role="title" style={{ flex: 1 }}>
              {d.query
                ? 'Markets'
                : d.category === 'Crypto'
                  ? 'Crypto'
                  : d.category === 'Stocks'
                    ? 'Tokenized stocks'
                    : 'Tokenized funds'}
            </T>
            {!d.query && d.category === 'Crypto' ? (
              <TextButton onPress={() => check(true)}>Token check</TextButton>
            ) : (
              <T role="credit">{view.currency} · 24h</T>
            )}
          </View>
          {checking ? <TokenCheck close={() => check(false)} /> : null}
          {!d.query && d.category !== 'Crypto' ? <T role="credit">Average token prices</T> : null}
          <PriceCredit at={d.at} stale={d.stale} locale={view.locale} />
          {d.busy && !d.assets.length ? <SkeletonRows count={3} /> : null}
          <View>{markets.map(marketRow)}</View>
          {watchlist.length > 0 && (
            <View>
              <T role="title">Watchlist</T>
              {watchlist.map(marketRow)}
              <PriceCredit
                at={watch.data?.sourceAt ?? watch.data?.fetchedAt}
                stale={watch.data?.stale}
                locale={view.locale}
              />
            </View>
          )}
          {!d.query && d.category === 'Stocks' ? (
            <Inset style={{ gap: 4, paddingVertical: 4 }}>
              {(['basket', 'loan'] as const).map((kind) => (
                <Pressable
                  key={kind}
                  accessibilityRole="button"
                  onPress={() => go(kind === 'basket' ? '/basket' : '/loan')}
                  style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 62 }}
                >
                  <View style={{ flexDirection: 'row', paddingLeft: 8, width: 60, justifyContent: 'center' }}>
                    {kind === 'basket' && d.assets.length ? (
                      d.assets.slice(0, 3).map((asset) => (
                        <View
                          key={asset.id}
                          style={{ marginLeft: -9, borderRadius: 15, borderColor: p.surface, borderWidth: 1 }}
                        >
                          <Logo src={asset.image} symbol={asset.symbol} size={24} />
                        </View>
                      ))
                    ) : (
                      <View style={{ padding: 10, backgroundColor: p.inset, borderRadius: 22 }}>
                        <Icon name={kind === 'loan' ? 'wallet' : 'basket'} />
                      </View>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <T role="rowTitle">{kind === 'basket' ? 'Build a basket' : 'Borrow USDC'}</T>
                    <T role="rowSub">
                      {kind === 'basket' ? 'Choose stocks and weights' : 'Use stock tokens as collateral'}
                    </T>
                  </View>
                  <Icon name="caret-right" size={16} color={p.fg2} />
                </Pressable>
              ))}
            </Inset>
          ) : null}
          {!!d.hits.length && <T role="title">More results</T>}
          {d.hits.map((hit) => (
            <Pressable
              accessibilityRole="button"
              key={hit.pool ?? hit.ref}
              onPress={() =>
                go({ pathname: '/token/[ref]', params: { ref: hit.ref, ...(hit.pool ? { pool: hit.pool } : {}) } })
              }
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 }}
            >
              <Logo src={hit.image} symbol={hit.symbol} />
              <View style={{ flex: 1 }}>
                <T role="rowTitle">{hit.name}</T>
                <T role="rowSub">{searchCaption(hit)}</T>
              </View>
              <Icon name="caret-right" color={p.fg2} />
            </Pressable>
          ))}
          {d.empty && !d.partial ? (
            <T role="bodySm" accessibilityLiveRegion="polite">
              {d.query.length === 1
                ? 'Type another character to search more markets.'
                : 'No results. Try a ticker, company name or mint.'}
            </T>
          ) : null}
          {d.partial ? (
            <View>
              <T role="bodySm">Some markets couldn’t be loaded.</T>
              <TextButton onPress={d.retry}>Retry</TextButton>
            </View>
          ) : null}
        </View>
      )}
    </View>
  )
}
