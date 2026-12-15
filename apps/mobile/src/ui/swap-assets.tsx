import { Fragment } from 'react'
import { useActiveWallet } from '@/lib/prefs'
import { useSwapAssets } from '@kanjo/api-client'
import { CLUSTERS } from '@kanjo/domain'
import { Pressable, TextInput, View } from 'react-native'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { Icon } from './marks'
import { Sheet } from './sheet'
import { Button, Logo, PriceCredit, TextButton } from './parts'
import { MainnetButton } from './preferences'
import { T, FACE } from './text'
type Props = {
  picking?: 'pay' | 'receive'
  currentMint?: string
  source: string
  symbol: string
  amount: string | null
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void
  close: () => void
}
export function SwapAssets({ source, symbol, amount, select, close, picking, currentMint }: Props) {
  const view = useView()
  const wallet = useActiveWallet()
  const owner = !view.hidden && wallet?.cluster === view.cluster ? wallet.address : ''
  const a = useSwapAssets(queries, view.cluster, source, select, picking === 'pay', currentMint, owner, view.locale)
  const balance = owner ? amount : null
  const network = CLUSTERS[view.cluster].label
  const grouped = !!owner && a.assets[0]?.balance != null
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
    <Sheet
      title={picking ? (picking === 'pay' ? 'You pay' : 'You receive') : 'Swap ' + symbol}
      open
      onClose={close}
      locked={a.busy}
    >
      {!a.open ? (
        <View style={{ gap: 14 }}>
          <T role="bodySm">Swaps use real funds on Mainnet. Your Devnet balance stays separate.</T>
          <MainnetButton leave={close} />
          <Button kind="secondary" onPress={close}>
            Stay on Devnet
          </Button>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {balance != null ? (
            <T role="rowSub">
              {network} · Balance {balance} {symbol}
            </T>
          ) : null}
          <TextInput
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            accessibilityLabel="Search assets"
            placeholder="Search tokens, stocks or funds"
            placeholderTextColor={p.fg2}
            value={a.text}
            onChangeText={a.setText}
            style={{
              letterSpacing: 0,
              minHeight: 50,
              borderRadius: 18,
              paddingHorizontal: 16,
              backgroundColor: p.inset,
              color: p.fg,
              fontFamily: FACE[400],
              fontSize: 15,
            }}
          />
          <T role={grouped ? 'rowSub' : 'rowTitle'}>
            {picking
              ? network + ' · ' + (picking === 'pay' ? 'Receive ' : 'Pay ') + symbol
              : balance == null
                ? 'You receive · ' + network
                : 'You receive'}
          </T>
          {status ? (
            <T role="bodySm" accessibilityLiveRegion="polite">
              {status}
            </T>
          ) : null}
          {owner && a.balanceError ? <TextButton onPress={a.retryBalances}>Retry balances</TextButton> : null}
          {a.assets.map((item, index) => {
            const held = !!owner && item.balance != null
            const selected = !!currentMint && item.mint === currentMint
            return (
              <Fragment key={item.id}>
                {grouped && index === 0 ? (
                  <T role="title" accessibilityRole="header">
                    Your assets
                  </T>
                ) : null}
                {grouped && !held && a.assets[index - 1]?.balance != null ? (
                  <T role="title" accessibilityRole="header">
                    More assets
                  </T>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  disabled={a.busy}
                  onPress={selected ? close : () => void a.choose(item)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 62,
                    paddingHorizontal: 6,
                    paddingVertical: 8,
                    borderRadius: 18,
                    backgroundColor: selected || pressed ? p.inset : 'transparent',
                  })}
                >
                  <Logo src={item.image} symbol={item.symbol} size={34} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <T role="rowTitle" numberOfLines={2} style={{ flexShrink: 1 }}>
                        {item.name}
                      </T>
                      {selected ? <Icon name="check" size={16} color={p.fg} /> : null}
                    </View>
                    <T role="rowSub">{[item.symbol, item.issuer].filter(Boolean).join(' · ')}</T>
                  </View>
                  {held ? (
                    <View style={{ maxWidth: '45%', alignItems: 'flex-end' }}>
                      <T role="rowTitle" tnum style={{ textAlign: 'right' }}>
                        {item.balance}
                      </T>
                      {item.usd ? (
                        <T role="rowSub" tnum style={{ textAlign: 'right' }}>
                          {item.usd}
                        </T>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>
              </Fragment>
            )
          })}
          {a.more ? <TextButton onPress={a.more}>Show more</TextButton> : null}
          <PriceCredit at={null} locale={view.locale} />
        </View>
      )}
    </Sheet>
  )
}
