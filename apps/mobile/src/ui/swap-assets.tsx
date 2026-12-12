import { useSwapAssets } from '@kanjo/api-client'
import { TextInput, View } from 'react-native'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { Sheet, SheetRadioRow } from './sheet'
import { Logo, PriceCredit, TextButton } from './parts'
import { T, FACE } from './text'
type Props = {
  source: string
  symbol: string
  amount: string
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void
  close: () => void
}
export function SwapAssets({ source, symbol, amount, select, close }: Props) {
  const a = useSwapAssets(queries, source, select)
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
    <Sheet title={'Swap ' + symbol} open onClose={close} locked={a.busy}>
      <View style={{ gap: 10 }}>
        <T role="rowSub">
          Mainnet · Balance {amount} {symbol}
        </T>

        <TextInput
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
        <T role="rowTitle">You receive</T>
        {status ? (
          <T role="bodySm" accessibilityLiveRegion="polite">
            {status}
          </T>
        ) : null}
        {a.assets.map((item) => (
          <SheetRadioRow
            key={item.id}
            lead={<Logo src={item.image} symbol={item.symbol} size={34} />}
            title={item.symbol}
            sub={item.name}
            checked={false}
            onPress={() => void a.choose(item)}
          />
        ))}
        {a.more ? <TextButton onPress={a.more}>Show more</TextButton> : null}
        <PriceCredit at={null} locale={view.locale} />
      </View>
    </Sheet>
  )
}
