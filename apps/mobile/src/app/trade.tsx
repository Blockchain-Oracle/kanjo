import {
  CLUSTERS,
  AddressSchema,
  shortAddress,
  dateTime,
  usdcNetwork,
  ago,
  COINGECKO_CREDIT_URL,
  type ClusterId,
} from '@kanjo/domain'
import { useSwapsHere, useTradeAssets, type Side } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { SwapAssets } from '@/ui/swap-assets'
import { Pair } from '@/ui/trade-pair'
import { View, Linking, Image, Pressable } from 'react-native'
import { useTradeTicket, useTrader } from '@/lib/trade'
import { usePrefs, LOCALE } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { Screen } from '@/ui/screen'
import {
  Button,
  MoneyDisplay,
  CopyButton,
  TextButton,
  Logo,
  ClusterChip,
  Problem,
  SkeletonRows,
  gecko,
} from '@/ui/parts'
import { MainnetButton } from '@/ui/preferences'
import { T } from '@/ui/text'
import { Icon } from '@/ui/marks'
import { useView } from '@/lib/view'

function PairHeading({ mint, counter, side }: { mint: string; counter?: string; side: Side }) {
  const { from, to } = useTradeAssets(queries, 'mainnet', mint, side, counter)
  if (!from.identified || !to.identified) return <T role="title">Swap on Mainnet</T>
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <Logo symbol={from.symbol} src={from.image} size={32} />
      <T role="title" style={{ flexShrink: 1 }}>
        {from.symbol}
      </T>
      <T role="bodySm">→</T>
      <Logo symbol={to.symbol} src={to.image} size={32} />
      <T role="title" style={{ flexShrink: 1 }}>
        {to.symbol}
      </T>
    </View>
  )
}

export default function Trade() {
  const {
    mint,
    counter,
    side,
    resume,
    alert: rawAlert,
  } = useLocalSearchParams<{ mint?: string; counter?: string; side?: string; resume?: string; alert?: string }>()
  const alert = typeof rawAlert === 'string' && /^[a-f0-9-]{36}$/i.test(rawAlert) ? rawAlert : undefined
  const { cluster } = usePrefs()
  const address = useTrader(cluster)
  const here = useSwapsHere(queries.desk(), cluster)
  if (
    !mint ||
    !AddressSchema.safeParse(mint).success ||
    usdcNetwork(mint) ||
    (counter !== undefined && (!AddressSchema.safeParse(counter).success || usdcNetwork(counter) || counter === mint))
  )
    return (
      <Screen kind="pushed" title="Swap" back="/explore">
        <View style={{ gap: 16 }}>
          <T>Choose two different tokens.</T>
          <Button href="/explore">Open Markets</Button>
        </View>
      </Screen>
    )
  if (here.checking)
    return (
      <Screen kind="pushed" title="Swap" back="/explore" actions={<ClusterChip cluster="devnet" short />}>
        <SkeletonRows count={3} />
      </Screen>
    )
  if (!here.has(mint) || (counter && !here.has(counter)))
    return (
      <Screen kind="pushed" title="Swap" back="/explore" actions={<ClusterChip cluster="devnet" short />}>
        <View style={{ gap: 16 }}>
          <PairHeading mint={mint} counter={counter} side={side === 'sell' ? 'sell' : 'buy'} />
          <T role="bodySm">
            {here.open ? 'Kanjo’s test swaps don’t cover this pair. ' : ''}It trades on Mainnet with real money.
            Switching networks won’t move your funds.
          </T>
          <MainnetButton />
          <Button kind="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))}>
            Stay on Devnet
          </Button>
        </View>
      </Screen>
    )
  return (
    <Ticket
      key={[cluster, mint, counter, side, address].join('.') + (alert ?? '')}
      cluster={cluster}
      mint={mint}
      counter={counter}
      side={side === 'sell' ? 'sell' : 'buy'}
      address={address}
      resume={resume}
      alert={alert}
    />
  )
}
function Ticket({
  cluster,
  mint,
  counter,
  side,
  address,
  resume,
  alert,
}: {
  cluster: ClusterId
  mint: string
  counter?: string
  side: Side
  address: string
  resume?: string
  alert?: string
}) {
  const t = useTradeTicket(cluster, mint, side, address, resume, alert, counter)
  const network = CLUSTERS[cluster].label

  const { estimate: q, order, summary, d } = t
  const [picking, pick] = useState<'pay' | 'receive' | null>(null)
  const [expanded, expand] = useState(false)
  const [showDetails, toggleDetails] = useState(false)
  const [recent, showRecent] = useState(false)
  const { hidden } = useView()
  const pending = t.open
  const switchOrder = () => {
    if (!pending) return
    if (pending.mint === mint && pending.review.counter === counter) t.reopen(pending)
    else
      router.push({
        pathname: '/trade',
        params: { mint: pending.mint, counter: pending.review.counter, side: pending.review.side },
      })
  }
  const cta = t.orderMissing ? (
    <Button onPress={t.refresh}>Check status</Button>
  ) : order && summary ? (
    summary.closed ? (
      <Button onPress={() => t.restart()}>{counter ? 'New swap' : 'New order'}</Button>
    ) : order.status !== 'quoted' ? (
      <Button kind="secondary" onPress={t.refresh}>
        Check status
      </Button>
    ) : !t.seconds ? (
      <Button busy={t.busy} onPress={() => void t.review()}>
        Refresh quote
      </Button>
    ) : (
      <Button busy={t.busy} disabled={!!t.error} onPress={() => void t.approve(t.signTransfer)}>
        {t.approveLabel}
      </Button>
    )
  ) : pending ? (
    <Button onPress={switchOrder}>Check open order</Button>
  ) : t.noRoute ? (
    <Button onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))}>Back to markets</Button>
  ) : t.refreshNeeded ? (
    <Button onPress={t.refresh}>Refresh quote</Button>
  ) : !address ? (
    <Button href={{ pathname: '/connect', params: { then: t.then } }}>Connect wallet</Button>
  ) : (
    <Button busy={t.busy} disabled={!t.canReview} onPress={() => void t.review()}>
      Review {counter ? 'swap' : d.side === 'buy' ? 'buy' : 'sale'}
    </Button>
  )
  return (
    <Screen
      kind="pushed"
      title={counter ? 'Swap' : d.side === 'buy' ? 'Buy ' + t.symbol : 'Sell ' + t.symbol}
      back="/explore"
      actions={<ClusterChip cluster={cluster} short />}
      dock={cta}
    >
      <View style={{ gap: 16 }}>
        {t.origin ? <T role="bodySm">{t.origin}</T> : null}
        {order ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Logo symbol={t.symbol} src={t.token?.image} size={44} />
            <View style={{ flex: 1 }}>
              <T role="rowTitle">{counter ? t.pay + ' → ' + t.receive : (t.token?.name ?? t.symbol)}</T>
              <T role="rowSub">
                {counter
                  ? shortAddress(d.side === 'buy' ? counter : mint) +
                    ' → ' +
                    shortAddress(d.side === 'buy' ? mint : counter)
                  : 'Solana ' + network + ' · ' + shortAddress(mint)}
              </T>
            </View>
            {!counter ? <CopyButton text={mint} label="Copy mint" /> : null}
          </View>
        ) : null}
        {order && summary ? (
          <View style={{ gap: 12 }}>
            <T role="title">{summary.title}</T>
            <MoneyDisplay text={(order.receipt?.received ?? order.review.receive) + ' ' + summary.receive} />
            <T role="bodySm">{summary.note}</T>
            {order.status === 'quoted' ? (
              <T role="rowTitle">{t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}</T>
            ) : (
              <T role="rowSub">{dateTime(summary.at, LOCALE)}</T>
            )}
            <Figures rows={summary.rows} />
            <TextButton onPress={() => toggleDetails(!showDetails)}>
              {showDetails ? 'Hide details' : 'Details'}
            </TextButton>
            {showDetails ? (
              <>
                <Figures rows={summary.details} />
                <T role="rowSub">
                  {summary.pay} · {network}
                </T>
                <T role="monoSm" selectable>
                  {summary.mints.pay}
                </T>
                <T role="rowSub">
                  {summary.receive} · {network}
                </T>
                <T role="monoSm" selectable>
                  {summary.mints.receive}
                </T>
                <T role="rowSub">Wallet · {network}</T>
                <T role="monoSm" selectable>
                  {address}
                </T>
              </>
            ) : null}
            {summary.url ? (
              <Button kind="secondary" onPress={() => void Linking.openURL(summary.url!)}>
                Open Solana Explorer
              </Button>
            ) : null}
            {order.status === 'quoted' ? <TextButton onPress={() => t.restart(true)}>Edit amount</TextButton> : null}
          </View>
        ) : t.orderMissing ? (
          <T role="rowSub">Opening your saved order…</T>
        ) : (
          <>
            {picking ? (
              <SwapAssets
                picking={picking}
                source={picking === 'pay' ? t.receiveMint : t.payMint}
                currentMint={picking === 'pay' ? t.payMint : t.receiveMint}
                symbol={picking === 'pay' ? t.receive : t.pay}
                amount={null}
                close={() => pick(null)}
                select={(mint, side, counter) => {
                  t.changeAsset(mint, side, counter, picking === 'pay')
                  pick(null)
                  router.replace({ pathname: '/trade', params: { mint, side, counter } })
                }}
              />
            ) : null}
            <Pair
              t={t}
              pick={pick}
              flip={() =>
                t.flip((next) => router.replace({ pathname: '/trade', params: { mint, counter, side: next, alert } }))
              }
            />
            {t.error && !t.noRoute ? <Problem>{t.error}</Problem> : null}
            {t.noRoute ? (
              <T role="bodySm" accessibilityLiveRegion="polite">
                No route for {t.pay} to {t.receive} at this amount. Change the amount or choose another market.
              </T>
            ) : null}
            {cluster === 'devnet' ? <T role="rowSub">Test swap at today’s real price. No real money moves.</T> : null}
            <View style={{ marginTop: -10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={expanded ? 'Hide details' : 'Quote details'}
                accessibilityState={{ expanded }}
                onPress={() => expand(!expanded)}
                style={{ flexDirection: 'row', minHeight: 48, gap: 8, paddingHorizontal: 8, alignItems: 'center' }}
              >
                <T role="rowTitle" tnum style={{ flex: 1 }}>
                  {t.unitRate ?? 'Swap details'}
                </T>
                <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
                  <Icon name="caret-down" size={17} />
                </View>
              </Pressable>
              {!expanded && q && <Figures rows={t.estimateRows.filter(([label]) => label === 'Minimum received')} />}
              {expanded ? (
                <View style={{ gap: 8 }}>
                  {q ? <Figures rows={t.estimateRows} /> : null}
                  {!hidden && Number(t.available) > 0 && t.reserve ? (
                    <T role="rowSub">{t.reserve} SOL set aside for fees and rent</T>
                  ) : null}
                  {[
                    { label: t.pay, key: t.payMint },
                    { label: t.receive, key: t.receiveMint },
                  ].map(({ label, key }) => (
                    <View key={key} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                      <T role="bodySm" style={{ flex: 1 }}>
                        {label} · {shortAddress(key)}
                      </T>
                      <CopyButton text={key} label={'Copy ' + label + ' mint'} />
                    </View>
                  ))}
                  {address ? <T role="rowSub">From {shortAddress(address)}</T> : null}
                  {t.at ? <T role="rowSub">USD prices updated {ago(t.at, LOCALE)}</T> : null}
                </View>
              ) : null}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel="Price data provided by CoinGecko"
                onPress={() => void Linking.openURL(COINGECKO_CREDIT_URL)}
                style={{ minHeight: 48, flexDirection: 'row', alignSelf: 'center', alignItems: 'center', gap: 5 }}
              >
                <T role="rowSub">Price data provided by</T>
                <Image
                  source={require('@kanjo/tokens/coingecko.png')}
                  style={{ width: 18, height: 18 }}
                  resizeMode="contain"
                />
                <T role="rowSub">CoinGecko</T>
              </Pressable>
            </View>
            {pending ? <T role="bodySm">Check your open order first.</T> : null}
            {t.history.length ? (
              <TextButton onPress={() => showRecent(!recent)}>
                {recent ? 'Hide recent swaps' : 'Recent swaps'}
              </TextButton>
            ) : null}
            {recent
              ? t.history.slice(0, 5).map((r) => (
                  <Button kind="secondary" key={r.id} onPress={() => t.reopen(r)}>
                    {r.review.counter ? 'Swap' : r.review.side === 'buy' ? 'Buy' : 'Sell'} · {r.status} ·{' '}
                    {dateTime(r.createdAt, LOCALE)}
                  </Button>
                ))
              : null}
            {t.historyFailed ? <T role="rowSub">Your recent swaps didn’t load.</T> : null}
          </>
        )}
        {(order || t.orderMissing) && t.error ? <Problem>{t.error}</Problem> : null}
      </View>
    </Screen>
  )
}
function Figures({ rows }: { rows: [string, string][] }) {
  const p = useEmber()
  return (
    <View>
      {rows.map(([label, value]) => (
        <View
          key={label}
          style={{
            flexDirection: 'row',
            gap: 12,
            minHeight: 37,
            paddingVertical: 7,
            borderBottomWidth: 1,
            borderColor: p.line,
            alignItems: 'center',
          }}
        >
          <T role="rowSub" style={{ flex: 1 }}>
            {label}
          </T>
          <T role="rowTitle" tnum style={{ maxWidth: '58%', textAlign: 'right' }} selectable>
            {gecko(value)}
          </T>
        </View>
      ))}
    </View>
  )
}
