import { CLUSTERS, AddressSchema, shortAddress, dateTime, usdcNetwork } from '@kanjo/domain'
import type { Side } from '@kanjo/api-client'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { SwapAssets } from '@/ui/swap-assets'
import { Pair } from '@/ui/trade-pair'
import { View, Linking } from 'react-native'
import { useTradeTicket, useTrader } from '@/lib/trade'
import { setPrefs, usePrefs, LOCALE } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { Screen } from '@/ui/screen'
import { Button, CopyButton, TextButton, Logo, PriceCredit, ClusterChip } from '@/ui/parts'
import { T } from '@/ui/text'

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
  const address = useTrader()
  if (
    !mint ||
    !AddressSchema.safeParse(mint).success ||
    usdcNetwork(mint) ||
    (counter !== undefined && (!AddressSchema.safeParse(counter).success || usdcNetwork(counter) || counter === mint))
  )
    return (
      <Screen kind="pushed" title="Trade" back="/explore">
        <T>Choose two different Solana assets.</T>
        <Button href="/explore">Explore markets</Button>
      </Screen>
    )
  if (cluster !== 'mainnet')
    return (
      <Screen kind="pushed" title="Trade" back="/explore" actions={<ClusterChip cluster="devnet" short />}>
        <View style={{ gap: 20 }}>
          <T role="title">This market trades on Mainnet</T>
          <T role="bodySm">
            Devnet test funds can’t buy this asset. Mainnet uses real money. Switching networks leaves both balances unchanged.
          </T>
          <T role="monoSm" selectable>
            {mint}
          </T>
          <Button onPress={() => setPrefs({ cluster: 'mainnet' })}>Switch to Mainnet</Button>
          <Button kind="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))}>
            Stay on Devnet
          </Button>
        </View>
      </Screen>
    )
  return (
    <Ticket
      key={[mint, counter, side, address].join('.') + (alert ?? '')}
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
  mint,
  counter,
  side,
  address,
  resume,
  alert,
}: {
  mint: string
  counter?: string
  side: Side
  address: string
  resume?: string
  alert?: string
}) {
  const t = useTradeTicket(mint, side, address, resume, alert, counter)

  const { estimate: q, order, summary, d } = t
  const [picking, pick] = useState<'pay' | 'receive' | null>(null)
  const [expanded, expand] = useState(false)
  const [showDetails, toggleDetails] = useState(false)
  const pending = t.open
  const switchOrder = () => {
    if (!pending) return
    if (pending.mint === mint && pending.review.counter === counter) t.reopen(pending)
    else router.push({ pathname: '/trade', params: { mint: pending.mint, counter: pending.review.counter, side: pending.review.side } })
  }
  const cta = t.orderMissing ? (
    <Button onPress={t.refresh}>Check status</Button>
  ) : order && summary ? (
    summary.closed ? (
      <Button onPress={() => t.restart()}>New trade</Button>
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
    <Button onPress={switchOrder}>Check open trade</Button>
  ) : t.noRoute ? (
    <Button onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))}>Back to markets</Button>
  ) : t.refreshNeeded ? (
    <Button onPress={t.refresh}>Refresh quote</Button>
  ) : !address ? (
    <Button href={{ pathname: '/connect', params: { then: t.then } }}>Set up wallet to trade</Button>
  ) : (
    <Button busy={t.busy} disabled={!t.canReview} onPress={() => void t.review()}>
      Review {counter ? 'swap' : d.side === 'buy' ? 'buy' : 'sale'}
    </Button>
  )
  return (
    <Screen kind="pushed" title="Trade" parent="Market" back="/explore" actions={<ClusterChip cluster="mainnet" short />} dock={cta}>
      <View style={{ gap: 18 }}>
        {t.origin ? <T role="bodySm">{t.origin}</T> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Logo symbol={t.symbol} src={t.token?.image} size={44} />
          <View style={{ flex: 1 }}>
            <T role="rowTitle">{counter ? t.pay + ' → ' + t.receive : (t.token?.name ?? t.symbol)}</T>
            <T role="rowSub">
              {counter
                ? shortAddress(d.side === 'buy' ? counter : mint) + ' → ' + shortAddress(d.side === 'buy' ? mint : counter)
                : 'Solana Mainnet · ' + shortAddress(mint)}
            </T>
          </View>
          {!counter ? <CopyButton text={mint} label="Copy mint" /> : null}
        </View>
        {order && summary ? (
          <View style={{ gap: 12 }}>
            <T role="title">{summary.title}</T>
            <T role="titleLg" tnum>
              {order.receipt?.received ?? order.review.receive} {summary.receive}
            </T>
            <T role="bodySm">{summary.note}</T>
            {order.status === 'quoted' ? (
              <T role="rowTitle">{t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}</T>
            ) : (
              <T role="rowSub">{dateTime(summary.at, LOCALE)}</T>
            )}
            <Figures rows={summary.rows} />
            <TextButton onPress={() => toggleDetails(!showDetails)}>{showDetails ? 'Hide details' : 'Trade details'}</TextButton>
            {showDetails ? (
              <>
                <Figures rows={summary.details} />
                <T role="rowSub">{summary.pay} · Mainnet</T>
                <T role="monoSm" selectable>
                  {order.review.input}
                </T>
                <T role="rowSub">{summary.receive} · Mainnet</T>
                <T role="monoSm" selectable>
                  {order.review.output}
                </T>
                <T role="rowSub">Wallet · Mainnet</T>
                <T role="monoSm" selectable>
                  {address}
                </T>
              </>
            ) : null}
            {summary.signature ? (
              <Button kind="secondary" onPress={() => void Linking.openURL(CLUSTERS.mainnet.explorerTx(summary.signature!))}>
                Open Solana Explorer
              </Button>
            ) : null}
            {order.status === 'quoted' ? <TextButton onPress={() => t.restart(true)}>Edit amount</TextButton> : null}
          </View>
        ) : t.orderMissing ? (
          <T role="rowSub">Checking the saved trade for this wallet…</T>
        ) : (
          <>
            {picking ? (
              <SwapAssets
                picking={picking}
                source={picking === 'pay' ? t.receiveMint : t.payMint}
                exclude={picking === 'pay' ? t.payMint : t.receiveMint}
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
              flip={() => t.flip((next) => router.replace({ pathname: '/trade', params: { mint, counter, side: next, alert } }))}
            />
            {t.noRoute ? (
              <T role="bodySm" accessibilityLiveRegion="polite">
                No route for {t.pay} to {t.receive} at this amount. Change the amount or choose another market.
              </T>
            ) : null}
            {q && t.seconds ? (
              <>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <T role="rowTitle" tnum>
                      {d.target ? 'Est. ' + q.receive : 'Min. ' + q.minimum} {t.receive}
                    </T>
                    <T role="rowSub">{t.unitRate}</T>
                    <T role="rowSub">Jupiter · {t.seconds}s</T>
                  </View>
                  <TextButton onPress={() => expand(!expanded)}>{expanded ? 'Hide details' : 'Quote details'}</TextButton>
                </View>
                {expanded ? <Figures rows={t.estimateRows} /> : null}
              </>
            ) : null}
            {pending ? (
              <T role="bodySm">Check your open trade first.</T>
            ) : address ? (
              <T role="rowSub">From {shortAddress(address)}</T>
            ) : null}
            {t.history.length ? <T role="title">Recent trades</T> : null}
            {t.history.slice(0, 5).map((r) => (
              <Button kind="secondary" key={r.id} onPress={() => t.reopen(r)}>
                {r.review.counter ? 'Swap' : r.review.side === 'buy' ? 'Buy' : 'Sell'} · {r.status} · {dateTime(r.createdAt, LOCALE)}
              </Button>
            ))}
            {t.historyFailed ? <T role="rowSub">Trade history is unavailable.</T> : null}
          </>
        )}
        {t.error && !t.noRoute ? (
          <T role="bodySm" accessibilityLiveRegion="polite">
            {t.error}
          </T>
        ) : null}
        <PriceCredit locale={LOCALE} at={t.at} />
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
          style={{ flexDirection: 'row', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: p.line, alignItems: 'center' }}
        >
          <T role="rowSub" style={{ flex: 1 }}>
            {label}
          </T>
          <T role="rowTitle" tnum style={{ maxWidth: '58%', textAlign: 'right' }} selectable>
            {value}
          </T>
        </View>
      ))}
    </View>
  )
}
