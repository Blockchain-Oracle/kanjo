import { setPrefs } from '@/lib/prefs'
import { useSwapAssets } from '@kanjo/api-client'
import { TextInput, View } from 'react-native'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { Sheet, SheetRadioRow } from './sheet'
import { Button, Logo, PriceCredit, TextButton } from './parts'
import { T, FACE } from './text'
type Props = {
  picking?: 'pay' | 'receive'
  exclude?: string
  source: string
  symbol: string
  amount: string | null
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void
  close: () => void
}
export function SwapAssets({ source, symbol, amount, select, close, picking, exclude }: Props) {
  const a = useSwapAssets(queries, source, select, picking === 'pay', exclude)
  const view = useView()
  const status =
    a.error ||
    (a.busy
      ? 'Checking market…'
      : a.loading
        ? 'Loading markets…'
        : a.partial
          ? 'Some markets are unavailable.'
          : !a.assets.length
            ? 'No matching assets.'
            : '')

  const p = useEmber()
  return (
    <Sheet title={picking ? (picking === 'pay' ? 'You pay' : 'You receive') : 'Swap ' + symbol} open onClose={close} locked={a.busy}>
      {view.cluster === 'devnet' ? (
        <View style={{ gap: 14 }}>
          <T role="bodySm">Swaps use real funds on Mainnet. Your Devnet balance stays separate.</T>
          <Button onPress={() => setPrefs({ cluster: 'mainnet' })}>Switch to Mainnet</Button>
          <Button kind="secondary" onPress={close}>
            Stay on Devnet
          </Button>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {amount != null ? (
            <T role="rowSub">
              Mainnet · Balance {amount} {symbol}
            </T>
          ) : null}
          <TextInput
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search assets"
            placeholder="Search tokens, stocks or funds"
            placeholderTextColor={p.fg2}
            value={a.text}
            onChangeText={a.setText}
            style={{
              minHeight: 52,
              borderRadius: 18,
              paddingHorizontal: 16,
              backgroundColor: p.inset,
              color: p.fg,
              fontFamily: FACE[400],
              fontSize: 16,
            }}
          />
          <T role="rowTitle">
            {picking
              ? 'Mainnet · ' + (picking === 'pay' ? 'Receive ' : 'Pay ') + symbol
              : amount == null
                ? 'You receive · Mainnet'
                : 'You receive'}
          </T>
          {status ? (
            <T role="bodySm" accessibilityLiveRegion="polite">
              {status}
            </T>
          ) : null}
          {a.assets.map((item) => (
            <SheetRadioRow
              key={item.id}
              lead={<Logo src={item.image} symbol={item.symbol} size={34} />}
              title={item.name}
              sub={[item.symbol, item.issuer].filter(Boolean).join(' · ')}
              checked={false}
              onPress={() => void a.choose(item)}
            />
          ))}
          {a.more ? <TextButton onPress={a.more}>Show more</TextButton> : null}
          <PriceCredit at={null} locale={view.locale} />
        </View>
      )}
    </Sheet>
  )
}
