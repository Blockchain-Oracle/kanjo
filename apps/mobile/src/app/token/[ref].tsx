import { SwapAssets } from '@/ui/swap-assets'
import { StockLoan } from '@/ui/loans'
import { AssetAlert } from '@/ui/asset-alert'
import { Sheet } from '@/ui/sheet'
import { setPrefs, useActiveWallet } from '@/lib/prefs'
import { useInstrument } from '@kanjo/api-client'
import { chartShape, nearestPoint, periodChange, PERIOD_LABELS, PERIODS, dateTime, shortAddress, CLUSTERS } from '@kanjo/domain'
import { pinMarket } from '@/widgets/snapshot'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import Svg, { Path, Circle, Line, Defs, LinearGradient, Stop } from 'react-native-svg'

import { API_URL, queries } from '@/lib/api'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import { Row, IconButton, Button, CopyButton, TerminalCredit, Logo, PriceCredit, SkeletonRows, StatusBlock, TextButton } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function AssetDetail() {
  const { ref, pool } = useLocalSearchParams<{ ref: string; pool?: string }>()
  const view = useView(),
    p = useEmber()
  const wallet = useActiveWallet()
  const owner = !view.hidden && view.cluster === 'mainnet' && wallet?.cluster === 'mainnet' ? wallet.address : ''
  const a = useInstrument(queries, ref, view, API_URL, owner)
  const [sheet, show] = useState<null | 'swap' | 'tools' | 'alert' | 'buy' | 'sell'>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [width, setWidth] = useState(300)
  const { coords, path, lo, hi, narrow } = chartShape(a.points, width, 164)
  const point = cursor == null ? null : coords[cursor]
  const shown = point?.price ?? a.price
  const time = point?.time ?? a.at
  const nowPoint = point ?? coords.at(-1)
  const diff = (nowPoint?.price ?? 0) - (coords[0]?.price ?? 0)
  const tone = diff > 0 ? p.up : diff < 0 ? p.down : p.fg2
  const market = a.mint || a.id
  function trade(side: 'buy' | 'sell', confirmed = false) {
    if (!a.canSwap) return
    if (view.cluster === 'devnet' && !confirmed) {
      show(side)
      return
    }
    if (confirmed) setPrefs({ cluster: 'mainnet' })
    show(null)
    if (a.cash) router.push(side === 'buy' ? '/card' : '/cash-out')
    else router.push({ pathname: '/trade', params: { mint: a.mint, side } })
  }
  const actionRow = { flexDirection: 'row' as const, gap: 10 }
  const actionSize = { flex: 1, paddingHorizontal: 6 }
  const tradeDock = a.canSwap ? (
    <View style={actionRow}>
      <Button style={actionSize} onPress={() => trade('buy')}>
        Buy
      </Button>
      <Button style={actionSize} kind="secondary" onPress={() => trade('sell')}>
        Sell
      </Button>
      <Button style={actionSize} kind="secondary" onPress={() => show('swap')}>
        Swap
      </Button>
    </View>
  ) : undefined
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
    <Screen
      kind="pushed"
      title={a.security?.symbol || a.symbol || 'Market'}
      back="/explore"
      parent="Explore"
      refresh
      actions={
        market ? (
          <View style={{ ...actionRow, gap: 0 }}>
            <IconButton glyph="dots-three" label="Asset options" onPress={() => show('tools')} />
          </View>
        ) : undefined
      }
      dock={tradeDock}
    >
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
              <T role="rowSub">{pool ? 'Pool · ' + shortAddress(pool) : a.subtitle}</T>
            </View>
            {market ? (
              <Button small kind="secondary" glyph="bell" style={{ minHeight: 48 }} onPress={() => show('alert')}>
                Set alert
              </Button>
            ) : null}
          </View>
          <View style={{ gap: 4 }}>
            <T
              role="titleLg"
              style={{ fontSize: 42, letterSpacing: -1.8, lineHeight: 50 }}
              tnum
              selectable
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {a.pricing ? '…' : a.format(shown)}
            </T>
            {peg ? (
              <T role="rowTitle" tnum>
                {peg}
              </T>
            ) : null}
            <T role="rowSub">
              {nowPoint ? (
                <T role="rowTitle" style={{ color: tone }}>
                  {periodChange(coords[0]?.price, nowPoint.price, view.locale)}{' '}
                </T>
              ) : null}
              {nowPoint ? PERIOD_LABELS[a.period] + ' · ' : ''}
              {!point && a.live ? 'Live · ' : ''}
              {time ? dateTime(time, view.locale) : ''}
            </T>
          </View>
          {a.security && !a.issuer ? (
            <View style={{ gap: 8 }}>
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
                  accessibilityValue={{ min: 1, max: coords.length, now: (point ? cursor! : coords.length - 1) + 1, text: a.format(shown) }}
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
                  <View style={{ ...actionRow, justifyContent: 'space-between' }}>
                    <T role="credit">Low {a.format(lo)}</T>
                    <T role="credit">High {a.format(hi)}</T>
                  </View>
                  <Svg width={width} height={164} pointerEvents="none">
                    <Defs>
                      <LinearGradient id="price" x1="0" x2="0" y1="0" y2="1">
                        <Stop offset="0" stopColor={p.ember} stopOpacity=".28" />
                        <Stop offset="1" stopColor={p.ember} stopOpacity="0" />
                      </LinearGradient>
                    </Defs>
                    {[6, 82, 158].map((y) => (
                      <Line key={y} y1={y} y2={y} x1={0} x2={width} stroke={p.line} strokeDasharray="3 4" />
                    ))}
                    <Path d={path + ' L' + width + ',164 L0,164 Z'} fill="url(#price)" />
                    <Path d={path} fill="none" stroke={p.ember} strokeWidth={2} strokeLinejoin="round" />
                    {point ? <Line y1={0} y2={164} x1={point.x} x2={point.x} stroke={p.fg2} strokeDasharray="3 3" /> : null}
                    {nowPoint ? (
                      <Circle
                        cx={Math.min(width - 5, Math.max(5, nowPoint.x))}
                        cy={nowPoint.y}
                        r={5}
                        fill={p.ember}
                        stroke={p.surface}
                        strokeWidth={2}
                      />
                    ) : null}
                  </Svg>
                  <T role="credit">{narrow ? 'Magnified scale · less than 1% between high and low' : chartLabel}</T>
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
          {a.balance.amount != null ? (
            <View
              style={{
                ...actionRow,
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                padding: 16,
                borderRadius: 20,
                backgroundColor: p.inset,
              }}
            >
              <T role="rowSub">You own</T>
              <T tnum role="rowTitle">
                {a.balance.amount} {a.symbol}
              </T>
            </View>
          ) : a.balance.unavailable ? (
            <TextButton onPress={a.balance.retry}>Retry balance</TextButton>
          ) : null}
          {a.held.map((t) => (
            <Row
              key={t.mint}
              title={'You own ' + a.balance.find(t.mint) + ' ' + t.symbol}
              sub="View this token"
              glyph="wallet"
              onPress={() => {
                router.push({ pathname: '/token/[ref]', params: { ref: t.mint } })
              }}
            />
          ))}
          {a.security && !a.issuer ? <T role="bodySm">No Solana token is available for this asset.</T> : null}
          {a.mint && a.stockToken ? <StockLoan mint={a.mint} /> : null}
          <Sheet open={sheet === 'tools'} title={a.symbol} onClose={() => show(null)}>
            {a.mint ? (
              <View style={{ ...actionRow, alignItems: 'center' }}>
                <T role="monoSm" style={{ flex: 1 }} selectable>
                  {a.mint}
                </T>
                <CopyButton text={a.mint} label="Copy Solana mint" />
              </View>
            ) : null}
            <Row
              glyph="chart-line-up"
              title="Pin price to widget"
              onPress={() => {
                show(null)
                pinMarket(a.issuer ? a.mint : ref)
                router.push({ pathname: '/widget', params: { price: '1' } })
              }}
            />
            <Row
              glyph="bell"
              title="Manage alerts"
              onPress={() => {
                show(null)
                router.push('/alerts')
              }}
            />
          </Sheet>
          <Sheet
            open={sheet === 'buy' || sheet === 'sell'}
            title={(sheet === 'sell' ? 'Sell ' : 'Buy ') + a.symbol}
            onClose={() => show(null)}
          >
            <View style={{ gap: 16 }}>
              <View style={{ ...actionRow, alignItems: 'center' }}>
                <Logo src={a.image} symbol={a.symbol} />
                <View style={{ flex: 1 }}>
                  <T role="rowTitle">{a.name}</T>
                  <T role="rowSub">
                    {a.issuer?.issuer ?? 'Solana'} · {shortAddress(a.mint)}
                  </T>
                </View>
              </View>
              <T role="bodySm">
                Trading uses real funds on Mainnet. Your Devnet balance stays separate. You’ll review the quote before signing.
              </T>
              <Button onPress={() => trade(sheet === 'sell' ? 'sell' : 'buy', true)}>Switch to Mainnet</Button>
              <Button kind="secondary" onPress={() => show(null)}>
                Stay on Devnet
              </Button>
            </View>
          </Sheet>
          {sheet === 'swap' && a.canSwap ? (
            <SwapAssets
              source={a.mint}
              amount={a.balance.amount}
              symbol={a.symbol}
              close={() => show(null)}
              select={(mint, side, counter) => {
                show(null)
                router.push({ pathname: '/trade', params: { mint, side, counter } })
              }}
            />
          ) : null}
          {sheet === 'alert' ? <AssetAlert key={market} asset={market} symbol={a.symbol} image={a.image} close={() => show(null)} /> : null}
        </View>
      )}
    </Screen>
  )
}
