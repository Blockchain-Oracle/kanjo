import { useNow } from '@/lib/view'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import Svg, { Path } from 'react-native-svg'
import { KanjoMark } from '@/ui/marks'
import { Image, Platform, Pressable, View } from 'react-native'
import { Screen } from '@/ui/screen'
import { Button, TextButton, PriceCredit, Row, Switch } from '@/ui/parts'
import { T } from '@/ui/text'
import { useEmber } from '@/lib/theme'
import { LOCALE, setPrefs, usePrefs } from '@/lib/prefs'
import { settings, useWidgetSettings, useWidgetCache, cached, type Snapshot } from '@/widgets/snapshot'
import { syncWidgets } from '@/widgets/sync'
import { pinWidget } from '@/widgets/bridge'

const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 }
function Preview({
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
          <T role="action" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 12, flexShrink: 1 }}>
            {market ? s.market : s.network === 'Devnet' ? 'Test money' : s.network}
          </T>
          {!lock && !market && s.wallet ? (
            <T style={{ flex: 1, textAlign: 'right', fontSize: 11 }} numberOfLines={1} adjustsFontSizeToFit>
              {s.wallet}
            </T>
          ) : null}
        </View>
        {!lock ? (
          <T role="rowSub" style={{ fontSize: 12 }}>
            {market ? s.asset : s.label}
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
        <T role="rowSub" style={{ fontSize: 10 }}>
          Prices by CoinGecko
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
        </View>
      ) : null}
    </View>
  )
}
export default function Widget() {
  const p = useEmber(),
    pref = usePrefs(),
    opts = useWidgetSettings()
  const { price } = useLocalSearchParams<{ price?: string }>()
  const [market, select] = useState(price === '1')
  const [busy, setBusy] = useState(false),
    [notice, note] = useState('')
  const ios = Platform.OS === 'ios'
  const s = cached(useWidgetCache(), pref, opts, useNow())
  async function reload() {
    setBusy(true)
    try {
      await syncWidgets(true)
    } catch {
      note('Couldn’t update the home screen. Try again after opening Kanjo.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    let mounted = true
    void syncWidgets(true).catch(() => {
      if (mounted) note('Open Kanjo to refresh your saved prices.')
    })
    return () => {
      mounted = false
    }
  }, [opts.pin, pref.hidden, pref.active, pref.currency, pref.cluster, pref.theme, opts.lockValue])
  async function add(wide: boolean) {
    note('')
    try {
      await syncWidgets(true)
      const asked = await pinWidget(wide, market)
      note(
        asked
          ? 'Confirm in your launcher to finish adding it.'
          : 'Touch and hold your Home Screen, choose Widgets, then Kanjo.',
      )
    } catch {
      note('Touch and hold your Home Screen, choose Widgets, then Kanjo.')
    }
  }
  return (
    <Screen kind="pushed" title="Widgets" back="/you">
      <View style={{ gap: 16 }}>
        <View style={{ ...row, backgroundColor: p.inset, borderRadius: 28, padding: 4 }}>
          {['Portfolio', 'Pinned price'].map((label, i) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: market === (i === 1) }}
              key={label}
              style={{
                minHeight: 48,
                flex: 1,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 24,
                backgroundColor: market === (i === 1) ? p.raised : p.inset,
              }}
              onPress={() => {
                select(i === 1)
                note('')
              }}
            >
              <T role="buttonSm" style={{ color: market === (i === 1) ? p.fg : p.fg3 }}>
                {label}
              </T>
            </Pressable>
          ))}
        </View>
        <View style={{ ...row, justifyContent: 'space-between' }}>
          <T role="rowTitle">Preview · {pref.currency}</T>
          <TextButton onPress={() => void reload()}>{busy ? 'Refreshing…' : 'Refresh'}</TextButton>
        </View>
        {market ? (
          <>
            <Preview s={s} market />
            {!ios && s.spark ? <Preview s={s} market wide /> : null}
            <T role="bodySm">Only public market data appears here. Tap the widget to open this asset.</T>
            <Button kind="secondary" href="/explore">
              Choose another asset
            </Button>
            <T role="rowSub">Open a token or stock and choose “Pin price to widget”.</T>
            {!ios ? <Button onPress={() => void add(false)}>Add pinned price</Button> : null}
          </>
        ) : (
          <>
            <Row
              title="Hide balances"
              glyph="eye"
              sub="Applies in Kanjo and on widgets"
              end={<Switch label="Hide balances" on={pref.hidden} onChange={(hidden) => setPrefs({ hidden })} />}
            />
            <T role="rowTitle">Small · 2 × 2</T>
            <Preview s={s} />
            {!ios ? (
              <Button kind="secondary" onPress={() => void add(false)}>
                Add small widget
              </Button>
            ) : null}
            <T role="rowTitle">{ios ? 'Medium' : 'Wide'} · 4 × 2</T>
            <Preview s={s} wide />
            {s.heading.includes('Impact') || s.heading.includes('Partial') ? (
              <T role="rowSub">
                Impact estimates the last day’s price changes at your current quantities. Only holdings with change data
                count.
              </T>
            ) : null}
            {!ios ? <Button onPress={() => void add(true)}>Add wide widget</Button> : null}
            {ios ? (
              <>
                <T role="rowTitle">Lock Screen</T>
                <Preview s={s} lock />
                <Row
                  title="Show amounts on Lock Screen"
                  glyph="wallet"
                  sub={
                    pref.hidden ? 'Turn off Hide balances to show amounts' : 'Applies to widgets and Live Activities'
                  }
                  subLines={2}
                  end={
                    <Switch
                      label="Show amounts on Lock Screen"
                      disabled={pref.hidden}
                      on={opts.lockValue && !pref.hidden}
                      onChange={(lockValue) => settings.set((v) => ({ ...v, lockValue }))}
                    />
                  }
                />
                <Row
                  title="Live Activities"
                  glyph="clock-counter-clockwise"
                  sub="Offer tracking on waiting requests"
                  subLines={2}
                  end={
                    <Switch
                      label="Live Activities"
                      on={opts.live}
                      onChange={(live) => settings.set((v) => ({ ...v, live }))}
                    />
                  }
                />
              </>
            ) : null}
          </>
        )}
        <View style={{ ...row, flexWrap: 'wrap' }}>
          <Button kind="secondary" glyph="scan" href="/scan" small style={{ flexGrow: 1, minHeight: 48 }}>
            Pay
          </Button>
          <Button kind="secondary" href="/request" small style={{ flexGrow: 1, minHeight: 48 }}>
            Get paid
          </Button>
        </View>
        {notice ? (
          <T accessibilityLiveRegion="polite" role="bodySm">
            {notice}
          </T>
        ) : null}
        {ios ? (
          <T role="bodySm">
            Touch and hold your Home Screen, tap Edit, then Add Widget and search for Kanjo. Open Kanjo to refresh saved
            prices. For the Lock Screen, choose Customize on the Lock Screen.
          </T>
        ) : null}
        <PriceCredit
          at={(market ? s.marketAt : s.at) || null}
          locale={LOCALE}
          stale={market ? s.marketStale : s.stale}
        />
      </View>
    </Screen>
  )
}
