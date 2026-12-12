import { useDiscovery } from '@kanjo/api-client'
import { CATEGORIES, searchCaption } from '@kanjo/domain'
import { Pressable, TextInput, View } from 'react-native'

import { queries } from '@/lib/api'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'

import { Icon } from './marks'
import { Button, go, Logo, PriceCredit, SkeletonRows, TextButton, IconButton } from './parts'
import { MarketRow } from './rows'
import { T, FACE } from './text'

export function Discover({ children }: { children?: React.ReactNode }) {
  const p = useEmber()
  const view = useView()
  const d = useDiscovery(queries)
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
          minHeight: 52,
        }}
      >
        <Icon name="magnifying-glass" color={p.fg2} />
        <TextInput
          style={{ flex: 1, color: p.fg, fontFamily: FACE[400], fontSize: 15, paddingVertical: 12, minHeight: 48 }}
          maxLength={80}
          autoCorrect={false}
          autoCapitalize="none"
          accessibilityLabel={label}
          placeholder={label}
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
            <View style={{ flexDirection: 'row', gap: 6 }}>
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
                    minHeight: 48,
                    backgroundColor: category === d.category ? p.fg : p.inset,
                    borderRadius: 24,
                  }}
                >
                  <T role="buttonSm" style={{ color: category === d.category ? p.surface : p.fg }}>
                    {category}
                  </T>
                </Pressable>
              ))}
            </View>
          )}
          {!d.query && d.category === 'Stocks' ? (
            <>
              {' '}
              <Button kind="secondary" href="/basket">
                Stock baskets
              </Button>
              <Button kind="secondary" href="/loan">
                Stock loans
              </Button>
            </>
          ) : null}
          <T role="bodySm">
            {d.query
              ? 'Coins, issuers and Solana pools'
              : d.category === 'Crypto'
                ? 'Crypto prices · 24h change'
                : 'Token averages · 24h change'}
          </T>
          <PriceCredit at={d.at} stale={d.stale} locale={view.locale} />
          {d.busy && !d.assets.length ? <SkeletonRows count={3} /> : null}
          {d.assets.map((coin) => (
            <MarketRow key={coin.id} coin={coin} fxRate={view.fxRate} currency={view.currency} locale={view.locale} />
          ))}
          {d.hits.map((hit) => (
            <Pressable
              accessibilityRole="button"
              key={hit.pool ?? hit.ref}
              onPress={() => go({ pathname: '/token/[ref]', params: { ref: hit.ref, ...(hit.pool ? { pool: hit.pool } : {}) } })}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 }}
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
              {d.query.length === 1 ? 'Type another character to search more markets.' : 'No results. Try a ticker, company name or mint.'}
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
