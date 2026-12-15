import { BasketOrder } from './basket-order'
import { useBaskets } from '@kanjo/api-client'
import { chartShape, shortAddress, price } from '@kanjo/domain'
import { router } from 'expo-router'
import { View, TextInput, Pressable, Share } from 'react-native'
import Svg, { Path } from 'react-native-svg'
import { api } from '@/lib/api'
import { APP_ORIGIN } from '@/lib/config'
import { stored } from '@/lib/stored'
import { setPrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useTrader } from '@/lib/trade'
import { useView } from '@/lib/view'
import { Button, ClusterChip, TextButton, Logo, PriceCredit, CopyButton, SkeletonRows } from './parts'
import { Screen } from './screen'
import { T, FACE } from './text'
type Props = { sharedId?: string; resume?: string }
export function Basket(props: Props) {
  const address = useTrader()
  return <Builder key={(props.sharedId ?? '') + address} wallet={address} {...props} />
}
function Builder({ wallet, sharedId, resume }: Props & { wallet: string }) {
  const v = useView(),
    p = useEmber()
  const b = useBaskets(api, stored, wallet, v.locale, sharedId, resume)
  const url = b.opened?.share ? (process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN) + '/b/' + b.opened.share : ''
  const box = { backgroundColor: p.inset, borderRadius: 18, padding: 16, gap: 10 }
  const field = {
    minHeight: 52,
    color: p.fg,
    backgroundColor: p.inset,
    fontFamily: FACE[400],
    fontSize: 15,
    paddingHorizontal: 14,
    borderRadius: 18,
  }
  const row = { flexDirection: 'row' as const, gap: 12, alignItems: 'center' as const, minHeight: 62 }
  const title =
    b.mode === 'pick' ? 'Stock baskets' : b.mode === 'edit' ? 'Set weights' : sharedId ? 'Shared basket' : 'Basket'
  const cta =
    b.mode === 'pick' ? (
      <Button disabled={!b.rows.length} onPress={() => b.show('edit')}>
        Set weights · {b.rows.length} of 5
      </Button>
    ) : b.mode === 'edit' ? (
      <Button disabled={!!b.problem} onPress={() => b.show('preview')}>
        Preview basket
      </Button>
    ) : sharedId ? (
      <Button
        onPress={() => {
          const next = b.copy()
          if (next) router.push({ pathname: '/basket', params: { resume: next } })
        }}
      >
        Copy to my drafts
      </Button>
    ) : b.opened ? (
      <Button kind="secondary" onPress={b.home}>
        My baskets
      </Button>
    ) : v.cluster !== 'mainnet' ? (
      <Button onPress={() => setPrefs({ cluster: 'mainnet' })}>Switch to Mainnet</Button>
    ) : !wallet ? (
      <Button href={{ pathname: '/connect', params: { then: b.then } }}>Set up wallet to save</Button>
    ) : (
      <Button disabled={!!b.problem} busy={b.busy} onPress={() => void b.save()}>
        Save basket
      </Button>
    )
  const blocked = b.loading || b.unavailable || !b.market.data
  const goBack = () => {
    if (!sharedId && b.mode !== 'pick') {
      if (b.mode === 'preview' && !b.opened) b.show('edit')
      else b.home()
    } else if (router.canGoBack()) router.back()
    else router.replace('/explore')
  }
  return (
    <Screen
      kind="pushed"
      title={title}
      actions={<ClusterChip cluster={v.cluster} short />}
      back={goBack}
      dock={blocked ? undefined : cta}
    >
      {b.loading ? (
        <SkeletonRows count={4} />
      ) : b.unavailable ? (
        <View style={{ gap: 14 }}>
          <T role="title">Basket unavailable</T>
          <T role="bodySm">Check the link or ask the owner to share it again.</T>
        </View>
      ) : !b.market.data ? (
        <Button onPress={() => void b.market.refetch()}>Retry stock list</Button>
      ) : (
        <View style={{ gap: 16 }}>
          {b.mode === 'pick' ? (
            <>
              {b.saved.map((s) => (
                <Button kind="secondary" key={s.id} onPress={() => b.open(s)}>
                  {s.name} · {s.legs.length}
                </Button>
              ))}
              {b.saveFailed ? <T role="bodySm">Saved baskets unavailable. Your draft is on this device.</T> : null}
              <T role="title">Choose up to five xStocks</T>
              <T role="bodySm">Each token stays in your wallet. Weights tell Kanjo how to split your USDC.</T>
              <TextInput
                style={field}
                value={b.search}
                placeholder="Search stocks or paste a mint"
                accessibilityLabel="Search stocks or paste a mint"
                placeholderTextColor={p.fg2}
                onChangeText={b.filter}
                autoCorrect={false}
              />
              {b.rows.length ? (
                <View style={{ ...row, flexWrap: 'wrap' }}>
                  {b.rows.map((l) => (
                    <TextButton key={l.mint} onPress={() => b.remove(l)}>
                      {l.stock?.symbol ?? shortAddress(l.mint)} ×
                    </TextButton>
                  ))}
                </View>
              ) : null}
              <View>
                {b.stockRows.map((c) => {
                  const selected = b.rows.some((l) => l.mint === c.mint),
                    disabled = !selected && !b.canAdd
                  return (
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected, disabled }}
                      disabled={disabled}
                      key={c.mint}
                      onPress={() => b.toggle(c)}
                      style={{
                        ...row,
                        backgroundColor: selected ? p.inset : 'transparent',
                        borderRadius: 18,
                        paddingHorizontal: 6,
                        paddingVertical: 7,
                        opacity: disabled ? 0.65 : 1,
                      }}
                    >
                      <Logo symbol={c.symbol} src={c.image} size={38} />
                      <View style={{ flex: 1 }}>
                        <T role="rowTitle">{c.symbol}</T>
                        <T role="rowSub">{c.name}</T>
                        {c.route === false ? <T role="rowSub">No route at last check</T> : null}
                      </View>
                      <T role="rowTitle" style={{ maxWidth: '39%', textAlign: 'right' }} tnum>
                        {price(c.price == null || v.fxRate == null ? null : c.price * v.fxRate, v.currency, v.locale)}
                      </T>
                      <T role="title">{selected ? '✓' : '+'}</T>
                    </Pressable>
                  )
                })}
              </View>
              {!b.stockRows.length ? <T role="bodySm">No matching xStocks.</T> : null}
              {b.more ? (
                <Button kind="secondary" onPress={b.more}>
                  Show more
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {b.mode === 'edit' ? (
                <>
                  <T role="rowSub">Basket name</T>
                  <TextInput
                    style={field}
                    value={b.d.name}
                    maxLength={48}
                    accessibilityLabel="Basket name"
                    onChangeText={b.name}
                    placeholder={b.title}
                    placeholderTextColor={p.fg2}
                  />
                  <View style={{ ...row, justifyContent: 'space-between' }}>
                    <T role="title" tnum>
                      {b.total}%
                    </T>
                    <TextButton onPress={b.split}>Split equally</TextButton>
                  </View>
                </>
              ) : (
                <>
                  <T role="rowSub">Solana Mainnet · xStocks</T>
                  <T role="title">{b.title}</T>
                  {sharedId ? <T role="bodySm">This link only shares the stocks and their weights.</T> : null}
                </>
              )}
              <View
                style={{
                  height: 10,
                  borderRadius: 8,
                  overflow: 'hidden',
                  flexDirection: 'row',
                  backgroundColor: p.inset,
                }}
              >
                {b.rows.map((l, i) => (
                  <View
                    key={l.mint}
                    style={{
                      width: ((l.weight / Math.max(100, b.total)) * 100 + '%') as `${number}%`,
                      backgroundColor: p.fg,
                      opacity: 1 - i * 0.16,
                      borderRightWidth: 2,
                      borderColor: p.surface,
                    }}
                  />
                ))}
              </View>
              {b.rows.map((l) => (
                <View key={l.mint} style={row}>
                  <Logo symbol={l.stock?.symbol ?? '?'} src={l.stock?.image} size={38} />
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => router.push({ pathname: '/token/[ref]', params: { ref: l.mint } })}
                    style={{ flex: 1, justifyContent: 'center', minHeight: 48 }}
                  >
                    <T role="rowTitle">{l.stock?.symbol ?? 'Unavailable'} ›</T>
                    <T role="rowSub">{shortAddress(l.mint)}</T>
                  </Pressable>
                  {b.mode === 'edit' ? (
                    <>
                      <TextInput
                        style={{
                          ...field,
                          fontFamily: FACE[500],
                          fontVariant: ['tabular-nums'],
                          width: 68,
                          textAlign: 'right',
                        }}
                        keyboardType="number-pad"
                        accessibilityLabel={(l.stock?.symbol ?? 'Stock') + ' weight'}
                        value={l.weight ? String(l.weight) : ''}
                        onChangeText={(value) => b.weight(l.mint, value)}
                        maxLength={3}
                        selectTextOnFocus
                      />
                      <T>%</T>
                    </>
                  ) : (
                    <T role="rowTitle" tnum>
                      {l.weight}%
                    </T>
                  )}
                </View>
              ))}
              {b.opened && wallet && !sharedId ? (
                <BasketOrder key={b.opened.id} wallet={wallet} basket={b.opened} />
              ) : null}
              {b.problem ? <T role="bodySm">{b.problem}</T> : null}
              {b.mode === 'edit' ? (
                <TextButton onPress={() => b.show('pick')}>Change stocks</TextButton>
              ) : (
                <>
                  {!b.problem ? (
                    <View style={box}>
                      <T role="title">Hypothetical return</T>
                      {b.change ? (
                        <>
                          <T role="title" tnum>
                            {b.change}
                          </T>
                          <Svg width="100%" height={110} viewBox="0 0 300 110" preserveAspectRatio="none">
                            <Path
                              d={chartShape(b.points, 300, 110).path}
                              fill="none"
                              stroke={p.ember}
                              strokeWidth={2}
                            />
                          </Svg>
                          <T role="rowSub">{b.span}</T>
                          <T role="bodySm">
                            US$100 held at the starting weights. Excludes fees, slippage and dividends.
                          </T>
                          <PriceCredit locale={v.locale} at={b.history.data?.fetchedAt} stale={b.history.data?.stale} />
                        </>
                      ) : b.history.isLoading ? (
                        <SkeletonRows count={2} />
                      ) : (
                        <TextButton onPress={() => void b.history.refetch()}>Retry history</TextButton>
                      )}
                      <View style={row}>
                        {(['30', '365'] as const).map((n) => (
                          <Button
                            key={n}
                            style={{ flex: 1 }}
                            kind={b.days === n ? 'primary' : 'secondary'}
                            onPress={() => b.range(n)}
                          >
                            {n === '30' ? '1 month' : '1 year'}
                          </Button>
                        ))}
                      </View>
                    </View>
                  ) : null}
                  {!sharedId ? (
                    <TextButton onPress={() => (b.opened ? b.copy() : b.show('edit'))}>
                      {b.opened ? 'Edit a copy' : 'Edit weights'}
                    </TextButton>
                  ) : null}
                  {b.opened ? (
                    <View style={box}>
                      <T role="title">Share basket</T>
                      <T role="bodySm">
                        Anyone with the link can see the name, stocks and weights. Your balances stay private.
                      </T>
                      {url ? (
                        <>
                          <View style={row}>
                            <T role="monoSm" style={{ flex: 1 }} selectable>
                              {url}
                            </T>
                            <CopyButton text={url} label="Copy basket link" />
                          </View>
                          <Button onPress={() => void Share.share({ message: url })}>Share link</Button>
                          <TextButton onPress={() => void b.share(false)}>Stop sharing</TextButton>
                        </>
                      ) : (
                        <Button kind="secondary" busy={b.busy} onPress={() => void b.share(true)}>
                          Create link
                        </Button>
                      )}
                    </View>
                  ) : null}
                  {v.cluster !== 'mainnet' && !sharedId ? (
                    <T role="bodySm">Baskets use Mainnet. Switching won’t trade or move funds.</T>
                  ) : null}
                </>
              )}
            </>
          )}
          {b.error ? <T role="bodySm">{b.error}</T> : null}
          <PriceCredit at={b.market.data.fetchedAt} stale={b.market.data.stale} locale={v.locale} />
        </View>
      )}
    </Screen>
  )
}
