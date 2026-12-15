import { useNow } from '@/lib/view'
import { WidgetPreview } from '@/ui/widget-card'
import { useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Platform, View } from 'react-native'
import { Screen } from '@/ui/screen'
import { Button, TextButton, PriceCredit, Row, Segments, Switch } from '@/ui/parts'
import { T } from '@/ui/text'
import { LOCALE, setPrefs, usePrefs } from '@/lib/prefs'
import { settings, useWidgetSettings, useWidgetCache, cached } from '@/widgets/snapshot'
import { syncWidgets } from '@/widgets/sync'
import { pinWidget } from '@/widgets/bridge'

const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 }
const TABS = ['Portfolio', 'Pinned price'] as const
export default function Widget() {
  const pref = usePrefs(),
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
        <Segments
          items={TABS}
          selected={TABS[market ? 1 : 0]}
          onChange={(tab) => {
            select(tab === TABS[1])
            note('')
          }}
        />
        {ios ? (
          <T role="bodySm">Touch and hold your Home Screen, tap Edit, then Add Widget and search for Kanjo.</T>
        ) : null}
        <View style={{ ...row, justifyContent: 'space-between' }}>
          <T role="rowTitle">Preview · {pref.currency}</T>
          <TextButton onPress={() => void reload()}>{busy ? 'Refreshing…' : 'Refresh'}</TextButton>
        </View>
        {market ? (
          <>
            <WidgetPreview s={s} market />
            {!ios && s.spark ? <WidgetPreview s={s} market wide /> : null}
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
            <T role="rowTitle">{ios ? 'Small' : 'Small · 2 × 2'}</T>
            <WidgetPreview s={s} />
            {!ios ? (
              <Button kind="secondary" onPress={() => void add(false)}>
                Add small widget
              </Button>
            ) : null}
            <T role="rowTitle">{ios ? 'Medium' : 'Wide · 4 × 2'}</T>
            <WidgetPreview s={s} wide />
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
                <T role="bodySm">Touch and hold the Lock Screen, then choose Customize.</T>
                <WidgetPreview s={s} lock />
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
          <Button kind="secondary" href="/get-paid?side=friend" small style={{ flexGrow: 1, minHeight: 48 }}>
            Get paid
          </Button>
        </View>
        {notice ? (
          <T accessibilityLiveRegion="polite" role="bodySm">
            {notice}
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
