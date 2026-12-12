import { useState } from 'react'
import { Icon } from './marks'
import { Pressable, TextInput, View } from 'react-native'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import type { useTradeTicket } from '@/lib/trade'
import { T, FACE } from './text'
import { IconButton, Logo } from './parts'

type Ticket = ReturnType<typeof useTradeTicket>
export function Pair({ t, flip, pick }: { t: Ticket; flip: () => void; pick: (asset: 'pay' | 'receive') => void }) {
  const p = useEmber(),
    view = useView()
  const [fiat, toggle] = useState(false)
  const [widths, measure] = useState([155, 155])
  const local = t.balanceValue(view.fxRate, view.currency)
  function panel(out: boolean) {
    const active = !!t.d.target === out
    const amount = out ? t.receiveValue : t.payValue
    const symbol = out ? t.receive : t.pay
    const image = out ? t.receiveImage : t.payImage
    const label = out ? (t.d.target ? 'Receive at least' : 'You receive') : 'You pay'
    return (
      <View
        style={{
          backgroundColor: p.inset,
          borderRadius: 24,
          paddingHorizontal: 18,
          paddingTop: out ? 22 : 4,
          paddingBottom: out ? 14 : 22,
        }}
      >
        <View style={{ flexDirection: 'row', minHeight: 48, gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <T role="rowSub">{label}</T>
          {!out && !view.hidden && t.available != null ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Available balance"
              disabled={!local}
              style={{ minHeight: 48, maxWidth: '70%', justifyContent: 'center' }}
              onPress={() => toggle(!fiat)}
            >
              <T role="rowSub" numberOfLines={1} adjustsFontSizeToFit>
                {fiat && local ? '≈ ' + local : t.available + ' ' + t.pay} available
              </T>
            </Pressable>
          ) : null}
          {out && t.checking ? (
            <T role="rowSub" accessibilityLiveRegion="polite">
              Quoting…
            </T>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <TextInput
            onLayout={({ nativeEvent: { layout } }) =>
              measure((values) =>
                values[Number(out)] === layout.width ? values : out ? [values[0]!, layout.width] : [layout.width, values[1]!],
              )
            }
            style={{
              flex: 1,
              minHeight: 52,
              fontFamily: FACE[500],
              color: p.fg,
              fontSize: Math.max(14, Math.min(37, Math.floor(((widths[Number(out)]! - 4) * 1.5) / Math.max(amount.length, 1)))),
              padding: 0,
            }}
            editable={!t.busy}
            keyboardType="decimal-pad"
            returnKeyType="done"
            accessibilityLabel={out ? 'Receive in ' + symbol : 'Amount in ' + symbol}
            value={amount}
            selectTextOnFocus={!active}
            placeholder={!active && t.checking ? '…' : '0'}
            placeholderTextColor={p.fg2}
            onChangeText={(v) => t.edit(v, out)}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Change ' + (out ? 'receive' : 'pay') + ' asset, ' + symbol}
            disabled={t.busy}
            onPress={() => pick(out ? 'receive' : 'pay')}
            style={{
              backgroundColor: p.raised,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              minHeight: 48,
              borderRadius: 24,
              padding: 8,
              maxWidth: '54%',
            }}
          >
            <Logo symbol={symbol} src={image} size={26} />
            <T role="rowTitle" style={{ flexShrink: 1 }} numberOfLines={1}>
              {symbol}
            </T>
            <Icon name="caret-down" size={14} color={p.fg2} />
          </Pressable>
        </View>
        <T role="bodySm" tnum accessibilityLiveRegion="polite" style={{ color: p.fg2 }}>
          {out ? t.receiveUsd : t.payUsd}
        </T>
      </View>
    )
  }
  return (
    <View style={{ gap: 6 }}>
      <View>
        {panel(false)}
        <IconButton
          glyph="arrows-down-up"
          label={t.counter ? 'Reverse swap' : t.d.side === 'buy' ? 'Sell instead' : 'Buy instead'}
          style={{
            alignSelf: 'center',
            zIndex: 1,
            marginVertical: -21,
            backgroundColor: p.raised,
            borderRadius: 26,
            borderWidth: 3,
            borderColor: p.surface,
          }}
          onPress={flip}
        />
        {panel(true)}
      </View>
      {!view.hidden && Number(t.available) > 0 ? (
        <>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[25, 50, 75, 100].map((n) => (
              <Pressable
                key={n}
                accessibilityRole="button"
                disabled={t.busy}
                onPress={() => t.usePortion(n)}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: p.inset,
                  borderRadius: 24,
                  minHeight: 48,
                }}
              >
                <T role="buttonSm">{n === 100 ? 'Max' : n + '%'}</T>
              </Pressable>
            ))}
          </View>
          {t.reserve ? <T role="rowSub">{t.reserve} SOL set aside for fees and rent</T> : null}
        </>
      ) : null}
    </View>
  )
}
