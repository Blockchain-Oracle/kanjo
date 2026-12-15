import { useState } from 'react'
import { Icon } from './marks'
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native'
import { mix, useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import type { useTradeTicket } from '@/lib/trade'
import { T, FACE } from './text'
import { IconButton, Logo } from './parts'

type Ticket = ReturnType<typeof useTradeTicket>
export function Pair({ t, flip, pick }: { t: Ticket; flip: () => void; pick: (asset: 'pay' | 'receive') => void }) {
  const p = useEmber(),
    view = useView()
  const compact = useWindowDimensions().width < 360
  const [fiat, toggle] = useState(false)
  const [focused, focus] = useState<boolean | null>(null)
  const [widths, measure] = useState([155, 155])
  const local = t.balanceValue(view.fxRate, view.currency)
  const balance = view.hidden || t.available == null ? null : fiat && local ? '≈ ' + local : t.compactBalance
  const hasFunds = !!balance && Number(t.available) > 0

  function portion(percent: number) {
    const max = percent === 100
    return (
      <Pressable
        key={percent}
        accessibilityRole="button"
        accessibilityHint={`Use ${percent}% of your available ${t.pay} balance`}
        disabled={t.busy}
        onPress={() => t.usePortion(percent)}
        style={({ pressed }) => ({
          minWidth: 48,
          flex: 1,
          minHeight: 48,
          justifyContent: 'center',
          opacity: pressed || t.busy ? 0.6 : 1,
        })}
      >
        <View
          style={{
            backgroundColor: max ? mix(p.ember, 14) : p.inset,
            borderRadius: 18,
            paddingVertical: 10,
            paddingHorizontal: 8,
          }}
        >
          <T role="rowSub" tone="fg" style={{ textAlign: 'center' }}>
            {max ? 'Max' : percent + '%'}
          </T>
        </View>
      </Pressable>
    )
  }

  function panel(out: boolean) {
    const active = !!t.d.target === out
    const exact = out ? t.receiveValue : t.payValue
    const amount = focused === out ? exact : out ? t.compactReceive : t.compactPay
    const symbol = out ? t.receive : t.pay
    const image = out ? t.receiveImage : t.payImage
    const label = out ? (t.d.target ? 'Receive at least' : 'You receive') : 'You pay'
    return (
      <View
        style={{
          backgroundColor: p.inset,
          borderRadius: 18,
          paddingHorizontal: compact ? 12 : 16,
          paddingTop: out ? 12 : 4,
          paddingBottom: out ? 12 : 18,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            minHeight: 48,
            columnGap: 8,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <T role="rowSub">{label}</T>
          {!out && balance ? (
            <View style={{ flexDirection: 'row', flexShrink: 1, marginLeft: 'auto', alignItems: 'center', gap: 6 }}>
              <Pressable
                accessibilityRole={local ? 'button' : 'text'}
                accessibilityLabel="Available balance"
                accessibilityValue={{ text: fiat && local ? local : t.available + ' ' + t.pay }}
                accessibilityHint={local ? 'Show balance in ' + (fiat ? t.pay : view.currency) : undefined}
                disabled={!local}
                style={{ minHeight: 48, flexDirection: 'row', flexShrink: 1, gap: 4, alignItems: 'center' }}
                onPress={() => toggle(!fiat)}
              >
                <Icon name="wallet" size={16} color={p.fg2} />
                <T role="rowSub" tnum style={{ flexShrink: 1 }}>
                  {balance}
                </T>
              </Pressable>
            </View>
          ) : null}
          {out && t.checking ? (
            <T role="rowSub" accessibilityLiveRegion="polite">
              Quoting…
            </T>
          ) : null}
        </View>
        <View
          style={
            amount.length > 12
              ? { gap: 4, alignItems: 'stretch' }
              : { flexDirection: 'row', gap: 8, alignItems: 'center' }
          }
        >
          <TextInput
            onLayout={({ nativeEvent: { layout } }) =>
              measure((values) =>
                values[Number(out)] === layout.width
                  ? values
                  : out
                    ? [values[0]!, layout.width]
                    : [layout.width, values[1]!],
              )
            }
            style={{
              flex: amount.length > 12 ? undefined : 1,
              minHeight: 50,
              fontFamily: FACE[500],
              color: p.fg,
              fontVariant: ['tabular-nums'],
              letterSpacing: -0.7,
              fontSize: Math.max(
                14,
                Math.min(
                  compact ? 26 : 30,
                  Math.floor(((widths[Number(out)]! - 4) * 1.5) / Math.max(amount.length, 1)),
                ),
              ),
              padding: 0,
            }}
            editable={!t.busy}
            keyboardType="decimal-pad"
            returnKeyType="done"
            accessibilityLabel={out ? 'Receive in ' + symbol : 'Amount in ' + symbol}
            value={amount}
            onFocus={() => focus(out)}
            onBlur={() => focus((side) => (side === out ? null : side))}
            selectTextOnFocus={!active || amount !== exact}
            placeholder={active ? '0' : t.calculatedPlaceholder}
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
        <View style={{ minHeight: 30, justifyContent: 'center' }}>
          <T role="bodySm" tnum accessibilityLiveRegion="polite" style={{ color: p.fg2 }}>
            {out ? t.receiveUsd : t.payUsd}
          </T>
        </View>
      </View>
    )
  }
  return (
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
          borderRadius: 999,
          borderWidth: 4,
          borderColor: p.surface,
        }}
        onPress={flip}
      />
      {panel(true)}
      {hasFunds && (
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
          {t.presets && [25, 50, 75].map(portion)}
          {portion(100)}
        </View>
      )}
    </View>
  )
}
