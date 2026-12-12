import { StockLoan } from '@/ui/loans'
import { useInstrument, marketPanels, type ResearchSection } from '@kanjo/api-client'
import {
  chartShape,
  nearestPoint,
  periodChange,
  PERIOD_LABELS,
  PERIODS,
  dateTime,
  shortAddress,
  CLUSTERS,
  usdcNetwork,
} from '@kanjo/domain'
import { pinMarket } from '@/widgets/snapshot'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, Pressable, View } from 'react-native'
import Svg, { Path, Circle, Line, Defs, LinearGradient, Stop } from 'react-native-svg'

import { API_URL, queries } from '@/lib/api'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import { Button, CopyButton, TerminalCredit, Logo, PriceCredit, SkeletonRows, StatusBlock, TextButton } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function AssetDetail() {
  const { ref, pool } = useLocalSearchParams<{ ref: string; pool?: string }>()
  const view = useView(),
    p = useEmber()
  const a = useInstrument(queries, ref, view, API_URL)
  const [cursor, setCursor] = useState<number | null>(null)
  const [width, setWidth] = useState(300)
  const { coords, path, lo, hi, narrow } = chartShape(a.points, width, 164)
  const point = cursor == null ? null : coords[cursor]
  const shown = point?.price ?? a.price
  const time = point?.time ?? a.at
  const [full, setFull] = useState(false)
  const [order, setOrder] = useState<'price' | 'liquidity'>('liquidity')
  const sections = marketPanels(a, view, pool, full, order)
  const value = point?.price ?? a.price
  const peg =
    (a.id === 'usd-coin' || a.mint === CLUSTERS.mainnet.usdcMint) && value != null
      ? '1 USDC = ' + value.toLocaleString(view.locale, { minimumFractionDigits: 5, maximumFractionDigits: 6 }) + ' USD'
      : null
  const chartLabel = [
    a.mintChart ? 'Solana candle closes' : 'Market history',
    a.chartStale ? 'Last update' : null,
    a.chartAt ? dateTime(a.chartAt, view.locale) : null,
  ]
    .filter(Boolean)
    .join(' · ')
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
            {peg ? (
              <T role="rowTitle" tnum>
                {peg}
              </T>
            ) : null}
            <T role="rowSub">
              {a.points.length
                ? periodChange(a.points[0]?.[1], point?.price ?? a.points.at(-1)?.[1], view.locale) +
                  ' · ' +
                  PERIOD_LABELS[a.period] +
                  ' · '
                : ''}
              {!point && a.live ? 'Live · ' : ''}
              {time ? dateTime(time, view.locale) : ''}
            </T>
          </View>
          {a.security ? (
            <View style={{ gap: 8 }}>
              <T role="bodySm">This is the average price of tokens tracking this asset. Each issuer has its own market.</T>
              <PriceCredit at={a.at} locale={view.locale} stale={a.stale} />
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
                  <T role="credit">{chartLabel}</T>
                  <T role="credit">{narrow ? 'Magnified scale · the move is below 1%.' : 'Drag to inspect prices'}</T>
                </View>
              ) : (
                <View>
                  <T role="bodySm">Price history unavailable for this market.</T>
                  {a.historyError ? <TextButton onPress={a.refreshChart}>Retry history</TextButton> : null}
                </View>
              )}
              {a.listing || a.mint ? (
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
              {a.mintChart && a.points.length ? <TerminalCredit at={a.chartAt} locale={view.locale} /> : null}
            </>
          )}
          {a.mint && !usdcNetwork(a.mint) && a.facts?.found ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Button style={{ flex: 1 }} href={{ pathname: '/trade', params: { mint: a.mint, side: 'buy' } }}>
                Buy
              </Button>
              <Button kind="secondary" style={{ flex: 1 }} href={{ pathname: '/trade', params: { mint: a.mint, side: 'sell' } }}>
                Sell
              </Button>
            </View>
          ) : null}
          {a.mint || a.id ? (
            <Button kind="secondary" href={{ pathname: '/alerts', params: { asset: a.mint || a.id } }}>
              Set alert
            </Button>
          ) : null}
          {a.mint || a.id || a.security ? (
            <Button
              kind="secondary"
              onPress={() => {
                pinMarket(ref)
                router.push({ pathname: '/widget', params: { price: '1' } })
              }}
            >
              Pin price to widget
            </Button>
          ) : null}
          {a.mint ? <StockLoan mint={a.mint} /> : null}
          <Research
            key={ref}
            sections={sections}
            order={order}
            setOrder={setOrder}
            locale={view.locale}
            choice={a.choice}
            select={a.select}
            full={full}
            toggleValues={() => setFull((v) => !v)}
          />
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
function Research({
  order,
  setOrder,
  sections,
  locale,
  choice,
  select,
  full,
  toggleValues,
}: {
  order: 'price' | 'liquidity'
  setOrder: (order: 'price' | 'liquidity') => void
  sections: ResearchSection[]
  locale: string
  choice: string
  select: (name: string) => void
  full: boolean
  toggleValues: () => void
}) {
  const p = useEmber()
  const [expanded, toggle] = useState('')
  const selected = sections.find((t) => t.name === choice) ?? sections[0]
  if (!selected) return null
  const meter = (value: number, split = false) => (
    <View style={{ height: 6, backgroundColor: split ? p.fg2 : p.inset, borderRadius: 4, overflow: 'hidden' }}>
      <View style={{ height: 6, width: (Math.max(0, Math.min(100, value)) + '%') as `${number}%`, backgroundColor: p.ember }} />
    </View>
  )
  return (
    <View style={{ gap: 22 }}>
      {sections.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {sections.map((t) => (
            <Pressable
              key={t.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: t === selected }}
              onPress={() => select(t.name)}
              style={{
                minHeight: 48,
                flexGrow: 1,
                paddingHorizontal: 7,
                alignItems: 'center',
                justifyContent: 'center',
                borderBottomWidth: 2,
                borderColor: t === selected ? p.ember : p.line,
              }}
            >
              <T role="buttonSm" style={{ color: t === selected ? p.fg : p.fg2 }}>
                {t.name}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
      {selected.name === 'Issuers' && selected.panels.length > 2 ? (
        <View style={{ gap: 6 }}>
          <T role="rowTitle">Compare issuers</T>
          <View style={{ flexDirection: 'row', borderRadius: 24, backgroundColor: p.inset, padding: 3 }}>
            {(['liquidity', 'price'] as const).map((name) => (
              <Pressable
                key={name}
                accessibilityRole="button"
                accessibilityState={{ selected: name === order }}
                onPress={() => setOrder(name)}
                style={{
                  flex: 1,
                  minHeight: 48,
                  borderRadius: 23,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: name === order ? p.fg : p.inset,
                }}
              >
                <T role="buttonSm" style={{ color: name === order ? p.surface : p.fg }}>
                  {name === 'liquidity' ? 'Most liquid' : 'Lowest price'}
                </T>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {selected.panels.map((item, i) => (
        <View key={item.title + i} style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <T role="title" style={{ flex: 1 }} accessibilityRole="header">
              {item.title}
            </T>
            {i === 0 && item.figures && selected.name !== 'Holders' ? (
              <TextButton onPress={toggleValues}>{full ? 'Compact' : 'Full figures'}</TextButton>
            ) : null}
          </View>
          {item.figures ? <Figures items={item.figures} /> : null}
          {item.split ? meter((100 * item.split.buys) / (item.split.buys + item.split.sells), true) : null}
          {item.points && item.points.length > 1 ? (
            <Svg width="100%" height={76} viewBox="0 0 320 76" preserveAspectRatio="none" accessible={false}>
              <Path d={chartShape(item.points, 320, 76).path} fill="none" stroke={p.ember} strokeWidth={2} />
            </Svg>
          ) : null}
          {item.note ? <T role="rowSub">{item.note}</T> : null}
          {item.rows?.map((r, j) => {
            const active = !!r.address && expanded === r.address
            const action = r.mint || r.href || r.address
            const details = (
              <View
                style={{ gap: 7, paddingVertical: 10, minHeight: 48, justifyContent: 'center', borderTopWidth: 1, borderColor: p.line }}
              >
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  {r.logo ? <Logo src={r.logo} symbol={r.label} size={32} /> : null}
                  <View style={{ flex: 1, gap: 3 }}>
                    <T role="rowTitle">
                      {r.label}
                      {r.href ? ' ↗' : r.mint ? ' ›' : ''}
                    </T>
                    {r.sub ? <T role="rowSub">{r.sub}</T> : null}
                  </View>
                  {r.value ? (
                    <T role="rowTitle" tnum style={{ maxWidth: '48%', textAlign: 'right' }}>
                      {r.value}
                    </T>
                  ) : null}
                  {r.address ? <T role="rowSub">{active ? '−' : '+'}</T> : null}
                </View>
                {r.share != null ? meter(r.share) : null}
              </View>
            )
            return (
              <View key={j}>
                {action ? (
                  <Pressable
                    accessibilityRole={r.address ? 'button' : 'link'}
                    accessibilityState={r.address ? { expanded: active } : undefined}
                    onPress={() => {
                      if (r.mint) router.push({ pathname: '/token/[ref]', params: { ref: r.mint } })
                      else if (r.href) void Linking.openURL(r.href)
                      else toggle(active ? '' : (r.address ?? ''))
                    }}
                  >
                    {details}
                  </Pressable>
                ) : (
                  details
                )}
                {active && r.address ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <T role="monoSm" selectable style={{ flex: 1 }}>
                      {r.address}
                    </T>
                    <CopyButton text={r.address} label="Copy address" />
                  </View>
                ) : null}
              </View>
            )
          })}
          {item.retry ? <TextButton onPress={item.retry}>Retry</TextButton> : null}
          {item.credit ? (
            <View>
              <PriceCredit at={item.credit.at} locale={locale} stale={item.credit.stale} />
              {item.credit.chain ? <TerminalCredit at={item.credit.at} locale={locale} /> : null}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  )
}
