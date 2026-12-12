import { useInstrument } from '@kanjo/api-client'
import {
  chartShape,
  nearestPoint,
  periodChange,
  PERIOD_LABELS,
  PERIODS,
  dateTime,
  shortAddress,
  count,
  percent,
  compactMoney,
} from '@kanjo/domain'
import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Svg, { Path, Circle, Line, Defs, LinearGradient, Stop } from 'react-native-svg'

import { queries } from '@/lib/api'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import { CopyButton, Logo, PriceCredit, Row, SkeletonRows, StatusBlock, TextButton } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function AssetDetail() {
  const { ref, pool } = useLocalSearchParams<{ ref: string; pool?: string }>()
  const view = useView(),
    p = useEmber()
  const a = useInstrument(queries, ref, view)
  const [cursor, setCursor] = useState<number | null>(null)
  const [width, setWidth] = useState(300)
  const { coords, path, lo, hi, narrow } = chartShape(a.points, width, 164)
  const point = cursor == null ? null : coords[cursor]
  const shown = point?.price ?? a.price
  const time = point?.time ?? a.at
  const compact = (v: number | null | undefined) =>
    compactMoney(v == null || view.fxRate == null ? null : v * view.fxRate, view.currency, view.locale)
  const facts = a.facts
  return (
    <Screen kind="pushed" title={a.symbol || 'Market'} back="/explore" parent="Explore" refresh>
      {a.loading ? (
        <SkeletonRows count={4} />
      ) : a.unavailable ? (
        <View>
          <StatusBlock glyph="magnifying-glass" title="Asset unavailable">
            Check the mint or look up another asset.
          </StatusBlock>
          <TextButton onPress={a.retry}>Retry</TextButton>
        </View>
      ) : (
        <View style={{ gap: 18 }}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Logo src={a.image} symbol={a.symbol} size={48} />
            <View style={{ flex: 1 }}>
              <T role="title" accessibilityRole="header">
                {a.name}
              </T>
              <T role="rowSub">
                {a.security ? 'Tokenized asset · token average' : a.mint ? 'Solana Mainnet · ' + shortAddress(a.mint) : 'Global market'} ·{' '}
                {view.currency}
              </T>
            </View>
            {a.mint ? <CopyButton text={a.mint} label="Copy Solana mint" /> : null}
          </View>
          <View style={{ gap: 4 }}>
            <T role="titleLg" tnum selectable>
              {a.format(shown)}
            </T>
            <T role="rowSub">
              {a.points.length
                ? periodChange(a.points[0]?.[1], point?.price ?? a.points.at(-1)?.[1], view.locale) +
                  ' · ' +
                  PERIOD_LABELS[a.period] +
                  ' · '
                : ''}
              {time ? dateTime(time, view.locale) : ''}
            </T>
          </View>
          {a.security ? (
            <View style={{ gap: 8 }}>
              <T role="bodySm">This is the average price of tokens tracking this asset. Each issuer has its own market.</T>
              <PriceCredit at={a.at} locale={view.locale} stale={a.stale} />
              <T role="title">Solana issuers</T>
              {a.security.solana.length ? (
                a.security.solana.map((token) => (
                  <Row
                    key={token.mint}
                    glyph="chart-line-up"
                    title={token.issuer ?? token.name ?? 'Issuer unavailable'}
                    sub={(token.symbol ?? '') + ' · ' + shortAddress(token.mint)}
                    href={{ pathname: '/token/[ref]', params: { ref: token.mint } }}
                  />
                ))
              ) : (
                <T role="bodySm">No Solana issuer is listed for this asset.</T>
              )}
            </View>
          ) : (
            <>
              {a.historyBusy ? (
                <SkeletonRows count={2} />
              ) : coords.length > 1 ? (
                <View
                  accessibilityRole="adjustable"
                  accessibilityLabel="Inspect price history"
                  accessibilityValue={{
                    min: 1,
                    max: coords.length,
                    now: (point ? cursor! : coords.length - 1) + 1,
                    text: a.format(shown),
                  }}
                  accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
                  onAccessibilityAction={({ nativeEvent }) =>
                    setCursor(
                      Math.min(
                        coords.length - 1,
                        Math.max(0, (cursor ?? coords.length - 1) + (nativeEvent.actionName === 'increment' ? 1 : -1)),
                      ),
                    )
                  }
                  onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
                  onStartShouldSetResponder={() => true}
                  onResponderGrant={(e) => setCursor(nearestPoint(coords, e.nativeEvent.locationX))}
                  onResponderMove={(e) => setCursor(nearestPoint(coords, e.nativeEvent.locationX))}
                  onResponderRelease={() => setCursor(null)}
                  onResponderTerminate={() => setCursor(null)}
                >
                  <Svg width={width} height={164} pointerEvents="none">
                    <Defs>
                      <LinearGradient id="price" x1="0" x2="0" y1="0" y2="1">
                        <Stop offset="0" stopColor={p.ember} stopOpacity=".28" />
                        <Stop offset="1" stopColor={p.ember} stopOpacity="0" />
                      </LinearGradient>
                    </Defs>
                    <Path d={path + ' L' + width + ',164 L0,164 Z'} fill="url(#price)" />
                    <Path d={path} fill="none" stroke={p.ember} strokeWidth={2} strokeLinejoin="round" />
                    {point ? (
                      <>
                        <Line y1={0} y2={164} x1={point.x} x2={point.x} stroke={p.fg2} strokeDasharray="3 3" />
                        <Circle cx={point.x} cy={point.y} r={5} fill={p.ember} />
                      </>
                    ) : null}
                  </Svg>
                  <T role="credit">
                    Low {a.format(lo)} · High {a.format(hi)}
                  </T>
                  <T role="credit">{narrow ? 'Magnified scale · the move is below 1%.' : 'Drag to inspect prices'}</T>
                </View>
              ) : (
                <T role="bodySm">Price history unavailable for this market.</T>
              )}
              {a.listing ? (
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {PERIODS.map((id) => (
                    <Pressable
                      key={id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: a.period === id }}
                      style={{
                        flex: 1,
                        minHeight: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 24,
                        backgroundColor: a.period === id ? p.inset : p.surface,
                      }}
                      onPress={() => {
                        setCursor(null)
                        a.setPeriod(id)
                      }}
                    >
                      <T role="buttonSm">{PERIOD_LABELS[id]}</T>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <PriceCredit at={a.at} stale={a.stale} locale={view.locale} />
              {facts?.found ? (
                <View style={{ gap: 13 }}>
                  <T role="title">Solana markets</T>
                  {pool ? (
                    <T role="monoSm" selectable>
                      Selected pool · {pool}
                    </T>
                  ) : null}
                  <Figures
                    items={[
                      ['Pool liquidity', compact(facts.liquidity)],
                      ['Volume · 24h', compact(facts.volume24h)],
                      ['Holders', count(facts.holders, view.locale)],
                      ['Top 10 share', percent(facts.top10, view.locale)],
                    ]}
                  />
                  <PriceCredit at={a.tokenAt} stale={a.stale} locale={view.locale} />
                  {facts.pools?.map((item) => (
                    <View style={{ gap: 2 }} key={item.address ?? item.name}>
                      <T role="rowTitle">{item.name}</T>
                      <T role="rowSub">
                        {item.dex?.name} · {compact(item.liquidity)} liquidity · {shortAddress(item.address)}
                      </T>
                    </View>
                  ))}
                </View>
              ) : a.tokenFailed ? (
                <T role="bodySm">Solana market data unavailable.</T>
              ) : null}
              {a.listing ? (
                <View style={{ gap: 12 }}>
                  <T role="title">Global market</T>
                  <Figures
                    items={[
                      ['Market cap', compact(a.listing.marketCap)],
                      ['Volume · 24h', compact(a.listing.volume)],
                    ]}
                  />
                  <PriceCredit at={a.at} stale={a.stale} locale={view.locale} />
                </View>
              ) : null}
            </>
          )}
        </View>
      )}
    </Screen>
  )
}

function Figures({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16 }}>
      {items.map(([label, value]) => (
        <View style={{ width: '50%', paddingRight: 6 }} key={label}>
          <T role="rowSub">{label}</T>
          <T role="rowTitle" tnum>
            {value}
          </T>
        </View>
      ))}
    </View>
  )
}
