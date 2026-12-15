/** Kanjo's widgets inside the app: the preview both places draw, and Home's way to find them. */
import { useEffect } from 'react'
import { COINGECKO_CREDIT_URL } from '@kanjo/domain'
import { Image, Linking, View, useWindowDimensions } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { putAway, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow } from '@/lib/view'
import { KanjoMark } from '@/ui/marks'
import { Button, IconButton, Inset } from '@/ui/parts'
import { T } from '@/ui/text'
import { cached, useWidgetCache, useWidgetSettings, type Snapshot } from '@/widgets/snapshot'
import { syncWidgets } from '@/widgets/sync'

const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 }

/** A widget as the Home Screen draws it, from the same saved values. */
export function WidgetPreview({
  s,
  wide = false,
  market = false,
  lock = false,
}: {
  s: Snapshot
  wide?: boolean
  market?: boolean
  lock?: boolean
}) {
  const p = useEmber()
  const test = s.network === 'Devnet'
  const network = test ? 'Test money' : s.network
  const tone = (n: number) => (n > 0 ? p.up : n < 0 ? p.down : p.fg2)
  const stamp = market ? s.marketStamp : s.stamp,
    stale = market ? s.marketStale : s.stale
  const foot = stamp ? (stale ? 'Stale · ' : '') + stamp : market || !s.line ? 'Open to refresh' : ''
  return (
    <View
      style={{
        width: wide ? '100%' : lock ? 200 : 176,
        alignSelf: 'flex-start',
        backgroundColor: p.raised,
        borderRadius: 22,
        boxShadow: p.name === 'light' ? p.cardShadow : undefined,
        padding: 14,
        flexDirection: 'row',
        gap: 14,
        maxWidth: '100%',
      }}
    >
      <View style={{ flex: 1, gap: 5 }}>
        <View style={row}>
          {market && s.logo ? (
            <Image source={{ uri: s.logo }} style={{ width: 24, height: 24, borderRadius: 12 }} />
          ) : (
            <KanjoMark size={18} />
          )}
          <T role="action" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 12, flex: 1 }}>
            {market ? s.market : lock ? network : 'Kanjo'}
          </T>
          {!lock && !market && network ? (
            <T
              numberOfLines={1}
              style={{
                fontSize: 10,
                lineHeight: 14,
                color: test ? p.testInk : p.fg2,
                backgroundColor: test ? p.test : p.inset,
                borderRadius: 999,
                overflow: 'hidden',
                paddingHorizontal: 5,
                paddingVertical: 2,
              }}
            >
              {network}
            </T>
          ) : null}
        </View>
        {!lock ? (
          <T role="rowSub" style={{ fontSize: 12 }} numberOfLines={1} adjustsFontSizeToFit>
            {market ? s.asset : (s.wallet ? s.wallet + ' · ' : '') + s.label}
          </T>
        ) : null}
        <T tnum role="title" numberOfLines={1} adjustsFontSizeToFit>
          {market ? s.quote : lock && !s.lockValue ? 'Balances hidden' : wide ? s.wide : s.small}
        </T>
        {!lock ? (
          <T role="rowSub" style={{ fontSize: 12, color: tone(market ? s.trend : s.pnlDirection) }}>
            {market ? s.change : s.line}
          </T>
        ) : null}
        {wide && !market && s.second ? (
          <T role="rowSub" style={{ fontSize: 12, color: tone(s.realisedDirection) }}>
            {s.second}
          </T>
        ) : null}
        {foot ? (
          <T role="rowSub" style={{ fontSize: 11 }}>
            {foot}
          </T>
        ) : null}
        <T
          role="rowSub"
          accessibilityRole="link"
          onPress={() => void Linking.openURL(COINGECKO_CREDIT_URL)}
          style={{ fontSize: 10 }}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          <Image source={require('@kanjo/tokens/coingecko.png')} style={{ width: 11, height: 11 }} />
          {' Powered by CoinGecko API'}
        </T>
      </View>
      {wide && market && s.spark ? (
        <View style={{ flex: 0.8, justifyContent: 'center' }}>
          <Svg width="100%" height={60} viewBox="-2 0 124 48">
            <Path d={s.spark} stroke={tone(s.trend)} strokeWidth={2} fill="none" />
          </Svg>
        </View>
      ) : null}
      {wide && !market ? (
        <View
          style={{
            flex: 0.9,
            gap: 7,
            paddingLeft: 10,
            borderLeftColor: p.line,
            borderLeftWidth: 1,
            justifyContent: 'space-between',
          }}
        >
          <T role="rowSub" style={{ fontSize: 12 }}>
            {s.heading}
          </T>
          {s.rows.map((v, i) => (
            <View key={i} style={{ ...row, gap: 4 }}>
              {v.logo ? <Image source={{ uri: v.logo }} style={{ width: 18, height: 18, borderRadius: 9 }} /> : null}
              <T style={{ fontSize: 11, flex: 0.42 }} numberOfLines={1} adjustsFontSizeToFit>
                {v.symbol}
              </T>
              <T
                style={{ fontSize: 12, flex: 0.58, textAlign: 'right', color: v.direction ? tone(v.direction) : p.fg }}
                tnum
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {v.value}
              </T>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <T role="action" style={{ fontSize: 12 }}>
              Get paid
            </T>
            <T role="action" style={{ fontSize: 12 }}>
              Pay
            </T>
          </View>
        </View>
      ) : null}
    </View>
  )
}

/** On Home until it is opened or put away: the person's own widget, redrawn when their balance (`at`) is. */
export function WidgetCard({ at }: { at: number }) {
  const prefs = usePrefs()
  const opts = useWidgetSettings()
  const now = useNow()
  const s = cached(useWidgetCache(), prefs, opts, now)
  const narrow = useWindowDimensions().width < 360
  const shown = !prefs.putAway.includes('widget')
  useEffect(() => {
    if (shown) void syncWidgets(true).catch(() => {})
  }, [shown, at, prefs.active, prefs.cluster, prefs.currency, prefs.hidden])
  if (!shown) return null
  return (
    <Inset style={{ gap: 14, flexDirection: narrow ? 'column' : 'row', alignItems: narrow ? 'stretch' : 'center' }}>
      <View style={{ flex: narrow ? undefined : 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <T role="rowTitle" accessibilityRole="header" style={{ flex: 1 }}>
            Kanjo on your Home Screen
          </T>
          {narrow ? <PutAway /> : null}
        </View>
        <T role="rowSub">Your balance or a pinned price, without opening the app.</T>
        <Button small href="/widget" style={{ alignSelf: 'flex-start', marginTop: 4 }}>
          Add widget
        </Button>
      </View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <WidgetPreview s={s} />
      </View>
      {narrow ? null : (
        <View style={{ position: 'absolute', top: 2, right: 2 }}>
          <PutAway />
        </View>
      )}
    </Inset>
  )
}

const PutAway = () => <IconButton glyph="x" label="Put away the widget suggestion" onPress={() => putAway('widget')} />
