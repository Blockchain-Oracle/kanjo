import { SwapAssets } from '@/ui/swap-assets'
import { StockLoan } from '@/ui/loans'
import { AssetAlert } from '@/ui/asset-alert'
import { Icon } from '@/ui/marks'
import { Sheet, SheetRadioRow } from '@/ui/sheet'
import { setPrefs, useActiveWallet } from '@/lib/prefs'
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
  const [details, openDetails] = useState(false)
  const [sheet, show] = useState<null | 'swap' | 'issuer' | 'tools' | 'alert' | 'buy' | 'sell'>(null)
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
  const canTrade = !!a.mint && !usdcNetwork(a.mint) && (!!a.issuer || !!a.facts?.found)
  function trade(side: 'buy' | 'sell', confirmed = false) {
    if (!canTrade) return
    if (view.cluster === 'devnet' && !confirmed) {
      show(side)
      return
    }
    if (confirmed) setPrefs({ cluster: 'mainnet' })
    show(null)
    router.push({ pathname: '/trade', params: { mint: a.mint, side } })
  }

  const actionRow = { flexDirection: 'row' as const, gap: 10 }
  const hasFunds = !!a.mint && Number(a.balance.available) > 0
  const swap = hasFunds ? (
    <IconButton
      label={'Swap ' + a.symbol}
      glyph="arrows-left-right"
      onPress={() => show('swap')}
      style={{ backgroundColor: p.inset, borderRadius: 28, alignSelf: 'center' }}
    />
  ) : null
  const tradeDock = canTrade ? (
    <View style={actionRow}>
      <Button style={{ flex: 1 }} onPress={() => trade('buy')}>
        Buy
      </Button>
      <Button kind="secondary" style={{ flex: 1 }} onPress={() => trade('sell')}>
        Sell
      </Button>
      {swap}
    </View>
  ) : hasFunds ? (
    <Button glyph="arrows-left-right" onPress={() => show('swap')}>
      Swap {a.symbol}
    </Button>
  ) : undefined
  const [full, setFull] = useState(false)
  const sections = !a.stockToken && (details || pool) ? marketPanels(a, view, pool, full) : []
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
              {a.options.length && (a.options.length > 1 || !a.issuer) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Choose trading token"
                  onPress={() => show('issuer')}
                  style={{ flexDirection: 'row', gap: 5, minHeight: 48, alignItems: 'center' }}
                >
                  <T role="rowSub">{a.issuer?.symbol ?? 'Choose token'} · Mainnet</T>
                  <View style={{ transform: [{ rotate: '90deg' }] }}>
                    <Icon name="caret-right" size={14} />
                  </View>
                </Pressable>
              ) : (
                <T role="rowSub">
                  {a.issuer
                    ? a.issuer.symbol + ' · Mainnet'
                    : a.security
                      ? 'Average token price'
                      : a.mint
                        ? 'Solana · ' + shortAddress(a.mint)
                        : 'Global market'}
                </T>
              )}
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
                a.chooseIssuer(t.mint)
                setCursor(null)
              }}
            />
          ))}
          {a.security && !a.issuer ? (
            <T role="bodySm">{a.options.length ? 'Choose a trading token above.' : 'No Solana token is listed for this asset.'}</T>
          ) : null}
          {a.mint ? <StockLoan mint={a.mint} /> : null}
          <Sheet open={sheet === 'issuer'} title="Choose trading token" onClose={() => show(null)}>
            {a.options.map((t) => (
              <SheetRadioRow
                key={t.mint}
                checked={a.mint === t.mint}
                lead={<Logo src={a.image} symbol={a.symbol} size={32} />}
                title={t.symbol ?? a.name ?? 'Token'}
                sub={[t.issuer, shortAddress(t.mint)].filter(Boolean).join(' · ')}
                onPress={() => {
                  a.chooseIssuer(t.mint)
                  setCursor(null)
                  show(null)
                }}
              />
            ))}
          </Sheet>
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
          {sheet === 'swap' && hasFunds ? (
            <SwapAssets
              source={a.mint}
              amount={a.balance.amount ?? a.balance.available!}
              symbol={a.symbol}
              close={() => show(null)}
              select={(mint, side, counter) => {
                show(null)
                router.push({ pathname: '/trade', params: { mint, side, counter } })
              }}
            />
          ) : null}
          {sheet === 'alert' ? <AssetAlert key={market} asset={market} symbol={a.symbol} image={a.image} close={() => show(null)} /> : null}
          {!a.stockToken && !pool ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: details }}
              style={{ ...actionRow, alignItems: 'center', minHeight: 52, borderTopWidth: 1, borderColor: p.line }}
              onPress={() => openDetails(!details)}
            >
              <T role="rowTitle" style={{ flex: 1 }}>
                Market details
              </T>
              <View style={{ transform: [{ rotate: details ? '90deg' : '0deg' }] }}>
                <Icon name="caret-right" size={18} />
              </View>
            </Pressable>
          ) : null}
          {!a.stockToken && (details || pool) ? (
            <Research
              key={market || ref}
              sections={sections}
              locale={view.locale}
              choice={a.choice}
              select={a.select}
              full={full}
              toggleValues={() => setFull((v) => !v)}
            />
          ) : null}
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
  sections,
  locale,
  choice,
  select,
  full,
  toggleValues,
}: {
  sections: ResearchSection[]
  locale: string
  choice: string
  select: (name: string) => void
  full: boolean
  toggleValues: () => void
}) {
  const p = useEmber()
  const [more, expand] = useState<string[]>([])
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
          {item.rows && item.rows.length > 3 ? (
            <TextButton onPress={() => expand((v) => (v.includes(item.title) ? v.filter((k) => k !== item.title) : [...v, item.title]))}>
              {more.includes(item.title)
                ? 'Show less'
                : item.title === 'Token check'
                  ? 'Token controls and checks'
                  : 'Show all ' + item.rows.length}
            </TextButton>
          ) : null}
          {item.rows?.slice(0, more.includes(item.title) ? undefined : item.title === 'Token check' ? 0 : 3).map((r, j) => {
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
