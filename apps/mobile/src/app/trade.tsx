import { CLUSTERS, AddressSchema, shortAddress, dateTime, usdcNetwork } from '@kanjo/domain'
import type { Side } from '@kanjo/api-client'
import { router, useLocalSearchParams } from 'expo-router'
import { View, Linking, TextInput } from 'react-native'
import { useTradeTicket, useTrader } from '@/lib/trade'
import { setPrefs, usePrefs, LOCALE } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { Screen } from '@/ui/screen'
import { Button, CopyButton, TextButton, Logo, PriceCredit, ClusterChip } from '@/ui/parts'
import { T, FACE } from '@/ui/text'

export default function Trade() {
  const { mint, side, resume, alert: rawAlert } = useLocalSearchParams<{ mint?: string; side?: string; resume?: string; alert?: string }>()
  const alert = typeof rawAlert === 'string' && /^[a-f0-9-]{36}$/i.test(rawAlert) ? rawAlert : undefined
  const { cluster } = usePrefs()
  const address = useTrader()
  if (!mint || !AddressSchema.safeParse(mint).success || usdcNetwork(mint))
    return (
      <Screen kind="pushed" title="Trade" back="/explore">
        <T>Choose a Solana market to trade against USDC.</T>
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
      key={mint + side + address + (alert ?? '')}
      mint={mint}
      side={side === 'sell' ? 'sell' : 'buy'}
      address={address}
      resume={resume}
      alert={alert}
    />
  )
}
function Ticket({ mint, side, address, resume, alert }: { mint: string; side: Side; address: string; resume?: string; alert?: string }) {
  const t = useTradeTicket(mint, side, address, resume, alert),
    p = useEmber()
  const { estimate: q, order, summary, d } = t
  const pending = t.open
  const switchOrder = () => {
    if (!pending) return
    if (pending.mint === mint) t.reopen(pending)
    else router.push({ pathname: '/trade', params: { mint: pending.mint, side: pending.review.side } })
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
  ) : !address ? (
    <Button href={{ pathname: '/connect', params: { then: t.then } }}>Set up wallet to trade</Button>
  ) : (
    <Button busy={t.busy} disabled={!t.valid} onPress={() => void t.review()}>
      Review {d.side === 'buy' ? 'buy' : 'sale'}
    </Button>
  )
  return (
    <Screen kind="pushed" title="Trade" parent="Market" back="/explore" actions={<ClusterChip cluster="mainnet" short />} dock={cta}>
      <View style={{ gap: 18 }}>
        {t.origin ? <T role="bodySm">{t.origin}</T> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Logo symbol={t.symbol} src={t.token?.image} size={44} />
          <View style={{ flex: 1 }}>
            <T role="rowTitle">{t.token?.name ?? t.symbol}</T>
            <T role="rowSub">Solana Mainnet · {shortAddress(mint)}</T>
          </View>
          <CopyButton text={mint} label="Copy mint" />
        </View>
        {order && summary ? (
          <View style={{ gap: 12 }}>
            <T role="title">{summary.title}</T>
            <T role="titleLg" tnum>
              {order.receipt?.received ?? order.review.receive} {t.receive}
            </T>
            <T role="bodySm">{summary.note}</T>
            {order.status === 'quoted' ? (
              <T role="rowTitle">{t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}</T>
            ) : (
              <T role="rowSub">{dateTime(summary.at, LOCALE)}</T>
            )}
            <Figures rows={summary.rows} />
            <T role="monoSm" selectable>
              {mint}
            </T>
            <T role="rowSub">Wallet · Mainnet</T>
            <T role="monoSm" selectable>
              {address}
            </T>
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
            <View style={{ backgroundColor: p.inset, borderRadius: 24, padding: 18, gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <T role="rowSub" style={{ flex: 1 }}>
                  You pay · {t.pay}
                </T>
                <TextButton onPress={() => t.flip((next) => router.replace({ pathname: '/trade', params: { mint, side: next, alert } }))}>
                  {d.side === 'buy' ? 'Sell instead' : 'Buy instead'}
                </TextButton>
              </View>
              <TextInput
                style={{ minHeight: 56, fontFamily: FACE[500], color: p.fg, fontSize: d.amount.length < 12 ? 42 : 24 }}
                editable={!t.busy}
                keyboardType="decimal-pad"
                accessibilityLabel={'Amount in ' + t.pay}
                value={d.amount}
                placeholder="0"
                placeholderTextColor={p.fg2}
                onChangeText={t.edit}
              />
              <View style={{ height: 1, backgroundColor: p.line, marginVertical: 10 }} />
              <T role="rowSub">You receive · estimated</T>
              <T role="title" tnum>
                {q && t.seconds ? q.receive + ' ' + t.receive : t.checking ? 'Getting a quote…' : '— ' + t.receive}
              </T>
            </View>
            {q && t.seconds ? (
              <>
                <T role="rowSub">Jupiter · expires in {t.seconds}s</T>
                <Figures rows={t.estimateRows} />
              </>
            ) : t.valid && !t.checking ? (
              <TextButton onPress={t.refresh}>Refresh quote</TextButton>
            ) : null}
            <T role="bodySm">
              {pending
                ? 'This wallet has an open trade. Check its status first.'
                : address
                  ? 'Using ' + shortAddress(address) + '. Review the network fee and account rent before approving.'
                  : 'You can check a quote before setting up a wallet. Trades use real assets on Mainnet.'}
            </T>
            {t.history.length ? <T role="title">Recent trades</T> : null}
            {t.history.slice(0, 5).map((r) => (
              <Button kind="secondary" key={r.id} onPress={() => t.reopen(r)}>
                {r.review.side === 'buy' ? 'Buy' : 'Sell'} · {r.status} · {dateTime(r.createdAt, LOCALE)}
              </Button>
            ))}
            {t.historyFailed ? <T role="rowSub">Trade history is unavailable.</T> : null}
          </>
        )}
        {t.error ? (
          <T role="bodySm" accessibilityLiveRegion="polite">
            {t.error}
          </T>
        ) : null}
        {t.token?.found ? <PriceCredit locale={LOCALE} at={t.at} /> : null}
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
