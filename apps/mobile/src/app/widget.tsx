import { useNow } from '@/lib/view'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Platform, Pressable, View } from 'react-native'
import { Screen } from '@/ui/screen'
import { Button, TextButton, PriceCredit, Row, Switch } from '@/ui/parts'
import { T } from '@/ui/text'
import { mix, useEmber } from '@/lib/theme'
import { LOCALE, setPrefs, usePrefs } from '@/lib/prefs'
import { settings, useWidgetSettings, useWidgetCache, cached, type Snapshot } from '@/widgets/snapshot'
import { syncWidgets } from '@/widgets/sync'
import { pinWidget } from '@/widgets/bridge'

const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 }
function Preview({ s, wide = false, market = false, lock = false }: { s: Snapshot; wide?: boolean; market?: boolean; lock?: boolean }) {
  const p = useEmber()
  const stamp = market ? s.marketStamp : s.stamp,
    stale = market ? s.marketStale : s.stale
  const foot = stamp ? (stale ? 'Saved ' : '') + stamp : market || !s.line ? 'Open to refresh' : ''
  return (
    <View
      style={{
        width: wide ? '100%' : lock ? 200 : 176,
        alignSelf: 'flex-start',
        backgroundColor: p.raised,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: p.line,
        padding: 14,
        flexDirection: 'row',
        gap: 14,
        overflow: 'hidden',
      }}
    >
      <View
        style={{ position: 'absolute', bottom: -34, right: -18, width: 78, height: 78, borderRadius: 44, backgroundColor: mix(p.ember, 9) }}
      />
      <View style={{ flex: 1, gap: 5 }}>
        <View style={row}>
          <View style={{ backgroundColor: p.ember, width: 6, height: 6, borderRadius: 6 }} />
          <T role="action">{market ? s.market : s.network}</T>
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
          <T role="rowSub" style={{ fontSize: 12 }}>
            {market ? s.change : s.line}
          </T>
        ) : null}
        {wide && s.second ? (
          <T role="rowSub" style={{ fontSize: 12 }}>
            {s.second}
          </T>
        ) : null}
        {foot ? (
          <T role="rowSub" style={{ fontSize: 11 }}>
            {foot}
          </T>
        ) : null}
        <T role="rowSub" style={{ fontSize: 10 }}>
          Price data by CoinGecko
        </T>
      </View>
      {wide ? (
        <View style={{ flex: 0.86, gap: 7, paddingLeft: 10, borderLeftColor: p.line, borderLeftWidth: 1 }}>
          <T role="rowSub">{s.heading}</T>
          {[s.firstPrice, s.secondPrice, s.thirdPrice].map((v, i) => (
            <T key={i} role="action" tnum>
              {v}
            </T>
          ))}
          <TextButton onPress={() => router.push('/request')}>Request</TextButton>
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
      note(asked ? 'Confirm in your launcher to finish adding it.' : 'Touch and hold your Home Screen, choose Widgets, then Kanjo.')
    } catch {
      note('Touch and hold your Home Screen, choose Widgets, then Kanjo.')
    }
  }
  return (
    <Screen kind="pushed" title="Widgets" back="/you">
      <View style={{ gap: 18 }}>
        <View style={{ ...row, backgroundColor: p.inset, borderRadius: 28, padding: 4 }}>
          {['Portfolio', 'Watch a price'].map((label, i) => (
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
                backgroundColor: market === (i === 1) ? p.fg : p.inset,
              }}
              onPress={() => {
                select(i === 1)
                note('')
              }}
            >
              <T role="buttonSm" style={{ color: market === (i === 1) ? p.surface : p.fg }}>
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
                Impact estimates the last day’s price changes at your current quantities. Only holdings with change data count.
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
                  sub={pref.hidden ? 'Turn off Hide balances to show amounts' : 'Applies to widgets and Live Activities'}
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
                  end={<Switch label="Live Activities" on={opts.live} onChange={(live) => settings.set((v) => ({ ...v, live }))} />}
                />
              </>
            ) : null}
          </>
        )}
        {notice ? (
          <T accessibilityLiveRegion="polite" role="bodySm">
            {notice}
          </T>
        ) : null}
        {ios ? (
          <T role="bodySm">
            Touch and hold your Home Screen, tap Edit, then Add Widget and search for Kanjo. Open Kanjo to refresh saved prices. For the
            Lock Screen, choose Customize on the Lock Screen.
          </T>
        ) : null}
        <PriceCredit at={(market ? s.marketAt : s.at) || null} locale={LOCALE} stale={market ? s.marketStale : s.stale} />
      </View>
    </Screen>
  )
}
