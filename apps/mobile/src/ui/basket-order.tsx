import { basketActions, useBasketOrder, type OrderProps } from '@kanjo/api-client'
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { useState } from 'react'
import { View, Linking, TextInput, useWindowDimensions, Pressable } from 'react-native'
import { api } from '@/lib/api'
import { useTransferWallet } from '@/lib/transfer-wallet'
import { useView, useNow } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { PriceCredit, amountSize, SkeletonRows, Button, TextButton } from './parts'
import { T, FACE } from './text'

export function BasketOrder(props: OrderProps) {
  const width = useWindowDimensions().width
  const w = useTransferWallet('mainnet', props.wallet),
    v = useView(),
    p = useEmber()
  const t = useBasketOrder(api, props, v.locale, useNow(1000), w.checkWallet)
  const { summary: q, order: o } = t
  const [details, expand] = useState(false),
    [past, show] = useState(false)
  const label = o?.groups.length === 1 ? 'Approve in wallet' : 'Approve ' + o?.groups.length + ' transactions'
  const tab = (name: string, on: boolean, press: () => void) => (
    <Pressable
      key={name}
      disabled={t.busy}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={press}
      style={{
        flexGrow: 1,
        minHeight: 48,
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 7,
        borderRadius: 24,
        backgroundColor: on ? p.fg : p.raised,
      }}
    >
      <T role="label" style={{ color: on ? p.surface : p.fg }}>
        {name}
      </T>
    </Pressable>
  )
  const row = { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 5, alignItems: 'center' as const }
  return (
    <View style={{ padding: 14, borderRadius: 18, backgroundColor: p.inset, gap: 12 }}>
      <View style={{ ...row, justifyContent: 'space-between' }}>
        <T role="title">{q?.title ?? 'Trade basket'}</T>
        <T role="rowSub">{shortAddress(props.wallet)} · Mainnet</T>
      </View>
      {q && o ? (
        <>
          <T role="rowTitle">{q.label} · xStocks</T>
          <T role="bodySm">{q.note}</T>
          <T role="bodySm">{q.progress}</T>
          {q.groups.map((g) => (
            <View style={{ gap: 12, backgroundColor: p.raised, padding: 14, borderRadius: 18 }} key={g.key}>
              {q.groups.length > 1 ? <T role="rowTitle">{g.title}</T> : null}
              {g.legs.map((l) => (
                <View style={{ gap: 5 }} key={l.mint}>
                  <T role="rowSub">{l.name}</T>
                  <T role="rowTitle" tnum>
                    {l.text}
                  </T>
                  <T role="bodySm">{l.floor}</T>
                  <T role="rowSub">{l.extra}</T>
                </View>
              ))}
              <T role="bodySm">{g.cost}</T>
              {g.result ? <T role="bodySm">{g.result}</T> : null}
              {g.signature ? (
                <TextButton onPress={() => void Linking.openURL(CLUSTERS.mainnet.explorerTx(g.signature!))}>
                  {'View on Solana ↗\uFE0E'}
                </TextButton>
              ) : null}
            </View>
          ))}
          {o.status === 'quoted' ? (
            <>
              <T role="bodySm">
                {q.cost} · Slippage limit {t.slippage}
              </T>
              <T role="rowTitle" tnum>
                {t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}
              </T>
              {t.seconds ? (
                <Button busy={t.busy} disabled={!!t.error} onPress={() => void t.approve(w.signMany)}>
                  {label}
                </Button>
              ) : null}
            </>
          ) : null}
          {t.canRetry ? (
            <Button disabled={t.disabled} onPress={() => void t.review(true)}>
              Review unfilled stocks
            </Button>
          ) : null}
          {q.closed || o.status === 'quoted' ? (
            <Button kind="secondary" disabled={t.busy} onPress={t.close}>
              Back to basket
            </Button>
          ) : null}
        </>
      ) : (
        <>
          {t.loading ? <SkeletonRows count={2} /> : null}
          {t.available ? (
            <>
              <T role="bodySm" tnum>
                {v.hidden ? 'Balances hidden' : t.available}
              </T>
              <TextButton onPress={() => expand(!details)}>
                {details ? 'Hide weights' : 'Current weights and targets'}
              </TextButton>
              {details ? (
                <>
                  {t.rows.map((item) => (
                    <View key={item.mint} style={{ ...row, justifyContent: 'space-between' }}>
                      <View>
                        <T role="rowTitle">{item.symbol}</T>
                        <T role="rowSub">{v.hidden ? '••••' : item.shown}</T>
                      </View>
                      <T role="bodySm">{v.hidden ? '••••' : item.weights}</T>
                    </View>
                  ))}
                  <PriceCredit locale={v.locale} at={t.at} />
                </>
              ) : null}
            </>
          ) : null}
          <View style={row}>
            {basketActions.map(([value, name]) => tab(name, t.action === value, () => t.mode(value)))}
          </View>
          {t.action === 'rebalance' ? (
            <T role="bodySm">
              Sell overweight stocks first and use the proceeds for underweight stocks. Each change needs a gap of at
              least 2 percentage points and US$1.
            </T>
          ) : (
            <>
              <T role="bodySm">{t.action === 'buy' ? 'Amount in USDC' : 'Percentage to sell'}</T>
              <TextInput
                value={t.amount}
                editable={!t.busy}
                onChangeText={t.edit}
                accessibilityLabel={t.action === 'buy' ? 'Amount in USDC' : 'Percentage to sell'}
                keyboardType={t.action === 'buy' ? 'decimal-pad' : 'number-pad'}
                placeholder={t.action === 'buy' ? t.min + ' minimum' : '25–100'}
                placeholderTextColor={p.fg2}
                style={{
                  letterSpacing: 0,
                  minHeight: 56,
                  fontSize: Math.min(width < 360 ? 26 : 30, amountSize(t.amount.length, width, 56)),
                  fontVariant: ['tabular-nums'],
                  fontFamily: FACE[500],
                  paddingHorizontal: 12,
                  borderRadius: 18,
                  backgroundColor: p.raised,
                  color: p.fg,
                }}
              />
              {t.action === 'sell' ? (
                <View style={row}>
                  {['25', '50', '75', '100'].map((n) => tab(n + '%', n === t.amount, () => t.edit(n)))}
                </View>
              ) : null}
            </>
          )}
          {t.action !== 'buy' ? (
            <T role="bodySm">
              Applies to all available units of these stocks in this wallet, including purchases outside Kanjo.
            </T>
          ) : null}
          {t.problem && !(t.action === 'buy' && !t.amount) ? <T role="bodySm">{t.problem}</T> : null}
          <Button disabled={t.disabled || !!t.problem} busy={t.busy} onPress={() => void t.review()}>
            {t.busy ? 'Checking routes…' : 'Review order'}
          </Button>
          {t.past.length ? (
            <>
              <TextButton onPress={() => show(!past)}>{past ? 'Hide orders' : 'Order history'}</TextButton>
              {past
                ? t.past.map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      onPress={item.show}
                      style={{ minHeight: 52, gap: 4 }}
                    >
                      <T role="rowTitle">{item.label}</T>
                      <T role="rowSub">{item.time}</T>
                    </Pressable>
                  ))
                : null}
            </>
          ) : null}
        </>
      )}
      {t.error ? <T role="bodySm">{t.error}</T> : null}
      {t.error || !q ? <TextButton onPress={t.refresh}>Refresh holdings and orders</TextButton> : null}
    </View>
  )
}
