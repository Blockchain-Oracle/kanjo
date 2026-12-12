import { QR } from './qr'
import { ShareRequest } from './tap'
import * as Clipboard from 'expo-clipboard'
import { platformWallets } from '@/wallets/platform'
import { useEmbeddedSolanaWallet } from '@privy-io/expo'
import { useQuery } from '@tanstack/react-query'
import {
  type Bill,
  type RefundPart,
  type SignPayment,
  useRefundReceipt,
  refundDetails,
  useRefund,
  useCredits,
  receiptDetails,
  usePayment,
  useSwapPayment,
  useReceipt,
  useBillEntry,
  useLiveBill,
  sayProblem,
} from '@kanjo/api-client'
import {
  CLUSTERS,
  shortAddress,
  WalletProblem,
  FIAT_CURRENCIES,
  lockedFiat,
  CURRENCY_FLAG,
  currencyName,
  formatUnits,
  isFiatCurrency,
  money,
  solanaPayLink,
  usdcAmount,
  statusText,
  timeOnly,
  blankDraft,
  type BillKind,
} from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { router, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { View, Linking, Pressable, TextInput, Share, Alert } from 'react-native'
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg'
import { api, queries, API_URL } from '@/lib/api'
import { APP_ORIGIN } from '@/lib/config'
import { billStore } from '@/lib/bills'
import { prefs, useActiveWallet, LOCALE, usePrefs, setPrefs } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useNow, useOnline } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { Flag, Icon } from './marks'
import { Button, Logo, ClusterChip, PriceCredit, TextButton, CopyButton } from './parts'
import { Screen } from './screen'
import { Sheet, SheetRadioRow } from './sheet'
import { T, FACE } from './text'

function useEntry(kind: BillKind) {
  const { cluster } = usePrefs(),
    address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow(5000)
  const verified = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  const b = useBillEntry({
    api,
    queries,
    store: billStore(cluster, kind),
    cluster,
    kind,
    address,
    verified,
    online: useOnline(),
    now,
  })
  return { ...b, cluster, address }
}
function Panel({ children }: { children: ReactNode }) {
  const p = useEmber()
  return (
    <View style={{ padding: 16, gap: 12, backgroundColor: p.raised, borderWidth: 1, borderColor: p.line, borderRadius: 22 }}>
      {children}
    </View>
  )
}
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, justifyContent: 'space-between' }}>
      <T role="rowSub" tone="fg2">
        {label}
      </T>
      <View style={{ flexDirection: 'row', gap: 5, marginLeft: 'auto', maxWidth: '100%', alignItems: 'center' }}>{children}</View>
    </View>
  )
}
export function ReceivingSummary({ kind }: { kind: BillKind }) {
  const b = useEntry(kind)
  return (
    <>
      <Panel>
        <Line label={kind === 'request' ? 'Request' : 'Charge'}>
          <Flag code={CURRENCY_FLAG[b.draft.currency] as FlagCode} size={18} />
          <T role="button" style={{ flexShrink: 1 }}>
            {money(Number(b.draft.amount.replace(',', '.')), b.draft.currency, LOCALE, { currencyDisplay: 'narrowSymbol' })}{' '}
            {b.draft.currency}
          </T>
        </Line>
        <Line label="Receive">
          <T role="button" style={{ flexShrink: 1 }}>
            {b.quote ? b.quote + ' USDC' : 'Estimate unavailable'}
          </T>
        </Line>
        <T role="credit" tone="fg2">
          Estimated amount
        </T>
        <PriceCredit at={b.at} locale={LOCALE} />
      </Panel>
      <T role="title">Choose a wallet</T>
      <T role="bodySm">Sign in with the wallet that will receive this payment. Connecting won’t send money.</T>
    </>
  )
}
export function BillEntry({ kind }: { kind: BillKind }) {
  const p = useEmber()
  const b = useEntry(kind)
  const [show, setShow] = useState(false)
  const charge = kind === 'charge',
    route = charge ? '/charge' : '/request'
  const open = (id: string) => router.push(('/r/' + id) as Href)
  const setup = () => router.push({ pathname: '/connect', params: { then: route } })
  const { amount, currency, label } = b.draft
  return (
    <Screen
      kind="pushed"
      title={b.ready ? 'Receiving wallet' : charge ? 'Charge' : 'Request'}
      actions={<ClusterChip cluster={b.cluster} short />}
      dock={
        <Button busy={b.busy} disabled={b.disabled} onPress={() => void b.submit(setup, open)}>
          {b.action}
        </Button>
      }
    >
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', borderRadius: 28, backgroundColor: p.inset, padding: 4 }}>
          {(['request', 'charge'] as const).map((k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityState={{ selected: k === kind }}
              onPress={() => {
                if (!b.busy && k !== kind) router.replace(k === 'request' ? '/request' : '/charge')
              }}
              style={{
                flex: 1,
                backgroundColor: k === kind ? p.raised : 'transparent',
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 24,
              }}
            >
              <T role="buttonSm" tone={k === kind ? 'fg' : 'fg2'}>
                {k === 'request' ? 'Request' : 'Charge'}
              </T>
            </Pressable>
          ))}
        </View>
        <Line label={charge ? 'Customer pays' : 'You ask for'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Request currency, ' + currency}
            onPress={() => setShow(true)}
            style={{
              gap: 8,
              paddingHorizontal: 16,
              backgroundColor: p.inset,
              minHeight: 48,
              borderRadius: 26,
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Flag code={CURRENCY_FLAG[currency] as FlagCode} />
            <T role="button">{currency} ⌄</T>
          </Pressable>
        </Line>
        <TextInput
          accessibilityLabel={charge ? 'Customer pays' : 'You ask for'}
          keyboardType="decimal-pad"
          showSoftInputOnFocus={false}
          editable={!b.busy}
          placeholder="0"
          placeholderTextColor={p.fg2}
          value={amount}
          onChangeText={(amount) => b.edit({ amount })}
          style={{
            color: p.fg,
            fontFamily: FACE[300],
            fontSize: amount.length > 10 ? 28 : amount.length > 7 ? 38 : 54,
            letterSpacing: -1,
            minHeight: 52,
            padding: 0,
          }}
        />
        <View accessibilityLiveRegion="polite" style={{ gap: 3 }}>
          {b.message ? (
            <>
              <T role="bodySm">{b.message}</T>
              {!b.price.isFetching ? <TextButton onPress={() => void b.price.refetch()}>Retry</TextButton> : null}
            </>
          ) : b.quote ? (
            <>
              <T role="button">≈ {b.quote} USDC</T>
              <T role="rowSub" tone="fg2">
                Fixed for 15 minutes once created
              </T>
            </>
          ) : (
            <T role="bodySm">1 USDC ≈ {b.rate ? money(Number(b.rate), currency, LOCALE) : '—'}</T>
          )}
          <PriceCredit at={b.at} stale={!b.available} locale={LOCALE} />
        </View>
        <TextInput
          accessibilityLabel={charge ? 'Order or table' : 'Add a note'}
          placeholder={charge ? 'Order or table (optional)' : 'Add a note (optional)'}
          returnKeyType="done"
          maxLength={100}
          value={label}
          editable={!b.busy}
          onChangeText={(label) => b.edit({ label })}
          placeholderTextColor={p.fg2}
          style={{
            borderRadius: 16,
            minHeight: 48,
            paddingHorizontal: 16,
            backgroundColor: p.inset,
            color: p.fg,
            fontSize: 16,
            fontFamily: FACE[400],
          }}
        />
        {label ? (
          <T role="rowSub" tone="fg2">
            Anyone with the link can read this note.
          </T>
        ) : null}
        {b.ready ? (
          <Panel>
            <T role="button">Receive USDC in this wallet</T>
            <T role="monoSm" selectable style={{ maxWidth: 255 }}>
              {b.address}
            </T>
            <TextButton onPress={setup}>Use another wallet</TextButton>
          </Panel>
        ) : (
          <>
            <T role="bodySm" tone="fg2">
              {b.address ? 'Pays into ' + b.destination : b.destination}
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {Array.from('123456789.0⌫').map((n) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={n === '⌫' ? 'Delete last digit' : n}
                  key={n}
                  disabled={b.busy}
                  onPress={() => b.digit(n)}
                  style={({ pressed }) => ({
                    minHeight: 50,
                    width: '33.33%',
                    borderRadius: 15,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: pressed ? p.inset : 'transparent',
                  })}
                >
                  <T style={{ fontFamily: FACE[300], fontSize: 27, lineHeight: 34 }}>{n}</T>
                </Pressable>
              ))}
            </View>
          </>
        )}
        {b.problem ? (
          <T accessibilityRole="alert" role="bodySm">
            {b.problem}
          </T>
        ) : null}
        {b.verified ? (
          <Button kind="secondary" disabled={b.busy} onPress={() => b.setShowRecent(true)}>
            Recent {kind}s
          </Button>
        ) : null}
        {charge && (
          <Button kind="tonal" href="/counters">
            Counters and open charges
          </Button>
        )}
        {b.previous ? <TextButton onPress={() => open(b.previous!)}>View last {kind}</TextButton> : null}
      </View>
      <Sheet open={show} title="Request currency" onClose={() => setShow(false)}>
        {FIAT_CURRENCIES.map((code) => (
          <SheetRadioRow
            key={code}
            checked={currency === code}
            title={currencyName(code, LOCALE)}
            sub={code}
            lead={<Flag code={CURRENCY_FLAG[code] as FlagCode} size={30} />}
            onPress={() => {
              b.edit({ currency: code })
              setShow(false)
            }}
          />
        ))}
      </Sheet>
      <Sheet open={b.showRecent} onClose={() => b.setShowRecent(false)} title={charge ? 'Recent charges' : 'Recent requests'}>
        <View style={{ gap: 12 }}>
          <T role="bodySm">Reuse the amount and note at a fresh rate. You’ll confirm the receiving wallet again.</T>
          {b.recent.isError ? (
            <Button kind="secondary" onPress={() => void b.recent.refetch()}>
              Retry recent {kind}s
            </Button>
          ) : b.recent.isPending ? (
            <T>Loading…</T>
          ) : !b.recent.data.items.length ? (
            <T>No {kind}s yet on this network.</T>
          ) : (
            b.recent.data.items.map((item) => (
              <Panel key={item.id}>
                <T role="title">{lockedFiat(item.fiatMinor, item.fiatCurrency, LOCALE)}</T>
                {item.label ? <T role="body">{item.label}</T> : null}
                <T role="rowSub">
                  {statusText[item.status]} · {new Date(item.createdAt).toLocaleString(LOCALE)}
                </T>
                <Button
                  kind="secondary"
                  onPress={() => {
                    b.setShowRecent(false)
                    open(item.id)
                  }}
                >
                  View
                </Button>
                <Button onPress={() => b.reuse(item)}>Use as template</Button>
              </Panel>
            ))
          )}
        </View>
      </Sheet>
    </Screen>
  )
}
export function LiveBill({ id }: { id: string }) {
  const p = useEmber()
  const device = useActiveWallet()
  const address = device?.address
  const rates = useQuery(queries.rates())
  const logo = rates.data?.value.coins['usd-coin']?.image
  const signed = isSignedIn(address, useSession())
  const live = useLiveBill(api, API_URL, id, useNow(1000), useOnline(), signed ? address : undefined)
  const { bill, query } = live
  const [external, setExternal] = useState(false)
  const payLink = solanaPayLink(API_URL, id)
  const { cluster } = usePrefs()
  const url = (process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN) + '/r/' + id
  const local = API_URL.startsWith('http://localhost') && !process.env.EXPO_PUBLIC_SHARE_ORIGIN
  if (!bill)
    return (
      <Screen kind="pushed" title="Request">
        <T role="body">
          {!live.valid
            ? 'This link is incomplete.'
            : query.isPending
              ? 'Opening request…'
              : sayProblem(query.error, 'Could not open this request.')}
        </T>
        {query.isError ? <Button onPress={() => void query.refetch()}>Retry</Button> : null}
      </Screen>
    )
  const kind = bill.kind === 'charge' ? 'charge' : 'request'
  const store = billStore(bill.cluster, kind)
  const last = store.get().last
  const qrLabel = 'Scan for ' + usdcAmount(bill.usdcBase) + ' on Solana ' + CLUSTERS[bill.cluster].label
  const owner = live.owner || (bill.kind !== 'send' && !!address && last?.address === address && last.id === bill.id)
  const checkingOwner = signed && live.ownership.isPending
  const settling = bill.status === 'checking' || (bill.status === 'paying' && bill.submitted)
  if (bill.kind === 'send' && bill.status !== 'paid') {
    const sending = bill.status === 'checking' || bill.submitted
    const review = live.open || (bill.status === 'paying' && !bill.submitted)
    return (
      <Screen kind="pushed" title={review ? 'Review send' : 'Transfer'} actions={<ClusterChip cluster={bill.cluster} short />}>
        <View style={{ gap: 16 }}>
          <T role="rowTitle">
            {sending
              ? 'Verifying the transfer'
              : review
                ? 'You send'
                : bill.status === 'expired'
                  ? 'Review expired'
                  : bill.status === 'cancelled'
                    ? 'Transfer cancelled'
                    : 'Checking transfer…'}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Logo src={logo} symbol="USDC" size={36} />
            <T role="titleLg" style={{ flexShrink: 1 }}>
              {usdcAmount(bill.usdcBase)}
            </T>
          </View>
          <T role="bodySm" tone="fg2">
            About {lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)} · {CLUSTERS[bill.cluster].label}
          </T>
          <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />
          {query.isError ? (
            <Button kind="secondary" onPress={() => void query.refetch()}>
              Retry transfer check
            </Button>
          ) : sending ? (
            <>
              <T>Check Activity for confirmation before starting another transfer.</T>
              <Button kind="secondary" href="/activity">
                View activity
              </Button>
            </>
          ) : review ? (
            cluster !== bill.cluster ? (
              <Button onPress={() => setPrefs({ cluster: bill.cluster })}>Switch to {CLUSTERS[bill.cluster].label}</Button>
            ) : checkingOwner ? (
              <T>Checking wallet…</T>
            ) : !owner || !address || !signed || device?.cluster !== cluster ? (
              <Button href={{ pathname: '/connect', params: { then: '/r/' + id } }}>Choose the sending wallet</Button>
            ) : (
              <>
                <T role="bodySm">Check the full address below. Only the recipient can return a completed transfer.</T>
                <ReviewCosts key={id + address + cluster} bill={bill} payer={address} />
                {live.open && (
                  <Button
                    kind="secondary"
                    busy={live.busy}
                    onPress={() =>
                      Alert.alert('Cancel this transfer?', 'The current review will close.', [
                        { text: 'Keep reviewing', style: 'cancel' },
                        { text: 'Cancel transfer', style: 'destructive', onPress: () => void live.cancel() },
                      ])
                    }
                  >
                    Cancel transfer
                  </Button>
                )}
              </>
            )
          ) : (
            <Button href="/send" kind="secondary">
              Return to Send
            </Button>
          )}
          {live.error ? <T role="bodySm">{live.error}</T> : null}
        </View>
      </Screen>
    )
  }
  const renew = () => {
    if (!isFiatCurrency(bill.fiatCurrency)) return
    store.set({ ...blankDraft(bill.fiatCurrency), amount: formatUnits(BigInt(bill.fiatMinor), 2), label: bill.label ?? '', last })
    setPrefs({ cluster: bill.cluster })
    router.replace(kind === 'charge' ? '/charge' : '/request')
  }
  return (
    <Screen
      kind="pushed"
      title={bill.status === 'paid' ? 'Receipt' : kind === 'charge' ? 'Charge' : 'Request'}
      actions={<ClusterChip cluster={bill.cluster} short />}
      dock={
        owner && live.open && !local ? (
          <Button
            onPress={() =>
              void Share.share({ message: url }).catch(() => Alert.alert('Could not share the link', 'Copy the link instead.'))
            }
          >
            Share link
          </Button>
        ) : null
      }
    >
      <View style={{ gap: 16 }}>
        {bill.status === 'paid' ? (
          <Receipt bill={bill} url={url} logo={logo} address={signed && device?.cluster === bill.cluster ? address : undefined} />
        ) : (
          <>
            <T role="title">
              {bill.status === 'paying' && bill.submitted
                ? 'Payment submitted'
                : live.open && !owner && !checkingOwner
                  ? 'Review payment'
                  : live.open || bill.status !== 'open'
                    ? bill.status === 'underpaid'
                      ? 'Partial payment · Amount requested'
                      : statusText[bill.status]
                    : 'Checking status…'}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Logo src={logo} symbol="USDC" size={36} />
              <T role="titleLg" style={{ flexShrink: 1 }}>
                {usdcAmount(bill.usdcBase)}
              </T>
            </View>
            <Line label={lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)}>
              <T role="bodySm">To {bill.recipient}</T>
            </Line>
            {bill.label ? <T role="body">{bill.label}</T> : null}
          </>
        )}
        {settling ? (
          <Panel>
            <T role="rowTitle">Verifying the transfer</T>
            <T role="bodySm">You can leave this screen. Open Activity to check the payment or view the receipt.</T>
            <Button kind="secondary" href="/activity">
              View activity
            </Button>
          </Panel>
        ) : null}

        {query.isError ? <T role="bodySm">Couldn’t refresh this request. Showing the last update.</T> : null}
        {live.open ? (
          <>
            {owner ? (
              local ? (
                <T role="bodySm">Local request. Set a reachable web preview address to share.</T>
              ) : (
                <>
                  <ShareRequest key={bill.id} url={url} label={qrLabel} expiresAt={bill.expiresAt} />
                  <CopyButton text={url} label="Copy link" />
                </>
              )
            ) : null}
            <Panel>
              <Line label={'Fixed until ' + timeOnly(bill.expiresAt, LOCALE)}>
                <T role="mono">{live.countdown}</T>
              </Line>
              <View style={{ backgroundColor: p.inset, height: 5, borderRadius: 3 }}>
                <View
                  style={{ backgroundColor: p.ember, width: (live.progress * 100 + '%') as `${number}%`, height: 5, borderRadius: 3 }}
                />
              </View>
            </Panel>
          </>
        ) : null}
        <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />
        {bill.kind !== 'send' && owner && signed && live.open ? (
          <Button
            kind="secondary"
            busy={live.busy}
            onPress={() =>
              Alert.alert('Cancel this ' + kind + '?', 'The link will no longer accept a payment.', [
                { text: 'Keep open', style: 'cancel' },
                { text: 'Cancel ' + kind, style: 'destructive', onPress: () => void live.cancel() },
              ])
            }
          >
            Cancel {kind}
          </Button>
        ) : null}
        {owner && ['expired', 'cancelled'].includes(bill.status) ? <Button onPress={renew}>New {kind} at today’s rate</Button> : null}
        {!owner &&
        !checkingOwner &&
        (live.open || (bill.status === 'paying' && !bill.submitted && !!address && signed && !query.isError)) ? (
          cluster !== bill.cluster ? (
            <Button onPress={() => setPrefs({ cluster: bill.cluster })}>
              Switch to {bill.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
            </Button>
          ) : !address || !signed || device?.cluster !== cluster ? (
            <Button href={{ pathname: '/connect', params: { then: '/r/' + id } }}>Choose a paying wallet</Button>
          ) : (
            <ReviewCosts key={id + address + cluster} bill={bill} payer={address} />
          )
        ) : null}
        {!owner && !checkingOwner && live.open && !query.isError && cluster === bill.cluster && (
          <>
            <Button kind="secondary" onPress={() => setExternal(true)}>
              {payLink ? 'Pay from another wallet' : 'Open on another device'}
            </Button>
            <Sheet
              open={external}
              title={payLink ? 'Pay from another wallet' : 'Open on another device'}
              onClose={() => setExternal(false)}
            >
              <View style={{ gap: 14 }}>
                <T role="title">
                  {usdcAmount(bill.usdcBase)} · {CLUSTERS[bill.cluster].label}
                </T>
                <QR url={payLink ?? url} label={qrLabel} />
                <T role="bodySm">
                  {payLink
                    ? 'Scan with a Solana Pay wallet. Confirm the recipient and network before approving.'
                    : 'Scan in Kanjo to open the request.'}
                </T>
                {payLink && (
                  <Button
                    onPress={() =>
                      void Linking.openURL(payLink).catch(() =>
                        Alert.alert('No compatible wallet opened', 'Scan the code from a Solana Pay wallet instead.'),
                      )
                    }
                  >
                    Open wallet
                  </Button>
                )}
              </View>
            </Sheet>
          </>
        )}
        {bill.kind !== 'send' && live.owner && address && signed && cluster === bill.cluster && (
          <PaymentReview key={id + address + cluster} bill={bill} address={address} />
        )}
        {live.error ? <T role="bodySm">{live.error}</T> : null}
      </View>
    </Screen>
  )
}

function useTransferWallet(cluster: Bill['cluster'], payer: string) {
  const device = useActiveWallet()
  const solana = useEmbeddedSolanaWallet()
  const checkWallet = () => {
    const state = prefs.get()
    if (
      !device ||
      device.cluster !== cluster ||
      state.cluster !== cluster ||
      state.active !== payer ||
      device.address !== payer ||
      !isSignedIn(payer)
    )
      throw new WalletProblem('Your wallet changed. Review the request again.')
  }

  const signTransfer: SignPayment = async (bytes) => {
    checkWallet()
    if (!device) throw new WalletProblem('Choose the paying wallet again.')
    if (device.via === 'privy') {
      const wallet = solana.status === 'connected' ? solana.wallets.find((w) => w.address === payer) : null
      if (!wallet) throw new WalletProblem('Sign in again with the account that owns this wallet.')
      const provider = await wallet.getProvider()
      checkWallet()
      return (await provider.request({ method: 'signTransaction', params: { transaction: bytes } })).signedTransaction
    }
    const result = await platformWallets.signTransaction(device, bytes)
    checkWallet()
    return result
  }
  return { device, checkWallet, signTransfer }
}

function ReviewCosts({ bill, payer }: { bill: Bill; payer: string }) {
  const { id, cluster } = bill
  const { hidden } = usePrefs()
  const label = bill.status === 'paying' ? 'Resume approval' : (bill.kind === 'send' ? 'Send ' : 'Pay ') + usdcAmount(bill.usdcBase)
  const { checkWallet, signTransfer } = useTransferWallet(cluster, payer)
  const { costs, approve, busy, message, submitted, options, short, needsSol, cover, refresh } = usePayment(
    api,
    bill,
    payer,
    hidden,
    checkWallet,
  )

  const palette = useEmber()
  const [expanded, setExpanded] = useState(false)
  const [swap, setSwap] = useState<string | null>(null)
  const then = '/r/' + id
  const say = (amount: string) => formatUnits(BigInt(amount), 9) + ' SOL'
  const quote = costs.data
  const error = costs.isError
    ? sayProblem(costs.error, 'Unable to check your balance and fees.')
    : quote && !options.length
      ? 'The payment details changed. Check the request again.'
      : 'Checking your balance and fees…'
  if (submitted)
    return (
      <Panel>
        <T role="bodySm">{message}</T>
      </Panel>
    )
  if (!quote || !options.length || costs.isError)
    return (
      <Panel>
        <T role="bodySm">{error}</T>
        {costs.isError || (quote && !options.length) ? (
          <Button kind="secondary" onPress={() => void costs.refetch()}>
            Retry
          </Button>
        ) : null}
      </Panel>
    )
  const input = quote.activeRoute === 'swap' ? quote.activeMint : quote.activeRoute ? null : swap
  if (input)
    return (
      <SwapReview
        key={input}
        mint={input}
        bill={bill}
        payer={payer}
        recipient={quote.recipient}
        back={quote.activeRoute ? null : () => setSwap(null)}
      />
    )
  return (
    <Panel>
      {bill.kind !== 'send' && !quote.activeRoute && (
        <>
          <T role="rowTitle">Pay with</T>
          <View accessibilityRole="radiogroup" accessibilityLabel="Payment asset" style={{ gap: 6 }}>
            {options.slice(0, expanded ? undefined : 2).map((o) => {
              const selected = o.method === 'direct'
              const disabled = busy || !o.enabled
              return (
                <Pressable
                  key={o.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected, disabled }}
                  disabled={disabled}
                  onPress={() => setSwap(o.method === 'direct' ? null : o.mint)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    padding: 10,
                    gap: 10,
                    borderWidth: 1,
                    borderRadius: 16,
                    borderColor: selected ? palette.ember : palette.line,
                    opacity: pressed ? 0.75 : 1,
                    minHeight: 64,
                  })}
                >
                  <Logo src={o.symbolImage} symbol={o.symbol} size={32} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <View
                      style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap', justifyContent: 'space-between' }}
                    >
                      <T role="buttonSm">{o.symbol}</T>
                      <T role="bodySm">{o.balance}</T>
                    </View>
                    <T role="rowSub" tone="fg2">
                      {o.label}
                    </T>
                  </View>
                  {selected && <Icon name="check-circle" size={21} color={palette.fg} />}
                </Pressable>
              )
            })}
          </View>
          {options.length > 2 && (
            <Button kind="secondary" onPress={() => setExpanded(!expanded)}>
              {expanded ? 'Show fewer assets' : 'All assets (' + options.length + ')'}
            </Button>
          )}
          <Button kind="secondary" disabled={busy} href={{ pathname: '/card', params: { request: id } }}>
            Add money by card
          </Button>
          <T role="rowSub">Fund this wallet first, then return to approve payment.</T>
          {quote.pricesAt && <PriceCredit at={quote.pricesAt} locale={LOCALE} />}
        </>
      )}
      {bill.kind === 'send' && (
        <>
          <Line label="Available">
            <T role="buttonSm">{hidden ? '••••' : usdcAmount(quote.directUnits)}</T>
          </Line>
          {quote.rentLamports !== '0' && <T role="bodySm">This send opens a USDC account for the recipient.</T>}
        </>
      )}
      <Line label="Network fee">
        <T role="buttonSm">{say(quote.feeLamports)}</T>
      </Line>
      <Line label="Account setup">
        <T role="buttonSm">{say(quote.rentLamports)}</T>
      </Line>
      {!!cover && <T role="bodySm">{cover}</T>}
      <Line label="Your network costs">
        <T role="buttonSm">{say(quote.sponsor ? '0' : quote.totalLamports)}</T>
      </Line>
      <T role="bodySm">
        Checked on Solana {cluster === 'devnet' ? 'Devnet' : 'Mainnet'} at {timeOnly(quote.checkedAt, LOCALE)}.
      </T>

      <Line label={bill.kind === 'send' ? 'Send from' : 'Pay from'}>
        <T role="mono">{shortAddress(payer)}</T>
      </Line>
      <T role="rowSub" selectable>
        Recipient · {quote.recipient}
      </T>
      {message ? (
        <T role="bodySm" accessibilityLiveRegion="polite">
          {message}
        </T>
      ) : null}
      {short ? (
        <>
          <T role="bodySm">{short}</T>
          {short && cluster === 'devnet' ? <Button href={{ pathname: '/test-funds', params: { then } }}>Get test funds</Button> : null}
          {needsSol && (
            <Button kind="secondary" href="/receive">
              Receive SOL
            </Button>
          )}
          <Button kind="secondary" onPress={refresh}>
            Check balance
          </Button>
          <Button
            kind={cluster === 'devnet' ? 'secondary' : 'primary'}
            href={{ pathname: '/connect', params: { then: bill.kind === 'send' ? '/send' : then } }}
          >
            Choose another wallet
          </Button>
        </>
      ) : null}
      {!short && (
        <Button busy={busy} onPress={() => void approve(signTransfer)}>
          {label}
        </Button>
      )}
    </Panel>
  )
}

function SwapReview({
  bill,
  payer,
  recipient,
  mint,
  back,
}: {
  mint: string
  bill: Bill
  payer: string
  recipient: string
  back: (() => void) | null
}) {
  const { checkWallet, signTransfer } = useTransferWallet(bill.cluster, payer)
  const swap = useSwapPayment(api, bill, payer, recipient, mint, queries, useNow(1000), checkWallet)

  return (
    <Panel>
      {back && (
        <Button kind="secondary" onPress={back} disabled={swap.busy || swap.submitted}>
          Change payment asset
        </Button>
      )}
      {swap.quote && (
        <>
          <T role="rowTitle">{swap.route}</T>
          <T role="rowSub">{swap.countdown}</T>
          {swap.details && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Logo src={swap.details.image} symbol={swap.details.symbol} size={32} />
                <View style={{ flex: 1 }}>
                  <T role="buttonSm">{swap.details.symbol}</T>
                  <T role="rowSub" selectable>
                    {swap.details.input}
                  </T>
                </View>
              </View>
              {swap.details.issuer && <T role="bodySm">Tokenized asset · Issued by {swap.details.issuer}</T>}
              <T role="rowSub">{swap.details.venues.join(' · ')}</T>
              {swap.details.marks.map((pool, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Logo src={pool.base} symbol={pool.name} size={22} />
                  <Logo src={pool.quote} symbol="USDC" size={22} />
                  <View style={{ flex: 1 }}>
                    <T role="rowSub">
                      {pool.name}
                      {pool.liquidity != null ? ' · $' + Math.round(pool.liquidity).toLocaleString(LOCALE) + ' liquidity' : ''}
                    </T>
                  </View>
                </View>
              ))}
            </>
          )}
          {swap.lines.map(([label, value]) => (
            <Line key={label} label={label}>
              <T role="buttonSm">{value}</T>
            </Line>
          ))}
          {swap.impact ? <T role="bodySm">{swap.impact}</T> : null}
          {swap.comparison || swap.details ? (
            <>
              <T role="bodySm">
                {bill.cluster === 'devnet' ? 'Test rate · ' : ''}
                {swap.comparison}
              </T>
              <PriceCredit at={swap.at} locale={LOCALE} />
            </>
          ) : null}
          <T role="rowSub">Pay from · {shortAddress(payer)}</T>
          <T role="rowSub" selectable>
            Recipient · {swap.recipient}
          </T>
        </>
      )}
      {!!swap.message && (
        <T role="bodySm" accessibilityLiveRegion="polite">
          {swap.message}
        </T>
      )}
      {swap.canRefresh && (
        <Button kind="secondary" onPress={swap.refresh}>
          Refresh quote
        </Button>
      )}
      {swap.quote && (
        <Button busy={swap.busy} disabled={swap.blocked} onPress={() => void swap.approve(signTransfer)}>
          {swap.label}
        </Button>
      )}
    </Panel>
  )
}

function Receipt({ logo, address, bill, url }: { logo?: string | null; address?: string; bill: Bill; url: string }) {
  const receipt = useReceipt(api, bill)
  const r = receipt.data
  if (!r)
    return (
      <Panel>
        <T role="bodySm">{receipt.isPending ? 'Loading your receipt…' : 'This receipt is unavailable.'}</T>
        {receipt.isError ? <Button onPress={() => void receipt.refetch()}>Retry</Button> : null}
      </Panel>
    )
  return (
    <ReceiptCard
      logo={logo}
      label={bill.label}
      kind={r.kind === 'send' ? 'send' : r.kind === 'charge' ? 'charge' : 'request'}
      proof={receiptDetails(r, address, LOCALE)}
      url={API_URL.startsWith('http://localhost') && !process.env.EXPO_PUBLIC_SHARE_ORIGIN ? '' : url}
    />
  )
}

function ReceiptCard({
  logo,
  label,
  kind,
  proof,
  url,
}: {
  logo?: string | null
  label?: string | null
  kind: BillKind | 'refund' | 'send'
  proof: ReturnType<typeof receiptDetails>
  url: string
}) {
  const p = useEmber()
  return (
    <>
      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
        <View pointerEvents="none" style={{ position: 'absolute', top: -67, height: 186, width: '100%' }}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="settled" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor={p.volt} stopOpacity={p.name === 'light' ? 0.68 : 0.38} />
                <Stop offset="1" stopColor={p.volt} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#settled)" />
          </Svg>
        </View>
        <Logo src={logo} symbol="USDC" size={56} />
        <T role="rowTitle">{proof.primary}</T>
        <T role="titleLg" style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>
          {proof.amount}
        </T>
        <T role="bodySm" tone="fg2">
          {proof.fiat}
        </T>
        <View style={{ flexDirection: 'row', gap: 7, alignItems: 'center' }}>
          <T role="bodySm">{proof.party}</T>
          <T role="mono">{shortAddress(proof.other)}</T>
          <CopyButton label="Copy counterparty address" text={proof.other} />
        </View>
        <View
          style={{
            backgroundColor: p.volt,
            paddingHorizontal: 14,
            paddingVertical: 8,
            gap: 6,
            flexDirection: 'row',
            alignItems: 'center',
            borderRadius: 24,
            marginTop: 6,
          }}
        >
          <Icon name="seal-check" color={p.voltInk} size={18} />
          <T role="action" tone="voltInk" style={{ flexShrink: 1 }}>
            Finalized on Solana {proof.network}
          </T>
        </View>
      </View>
      <Panel>
        {label ? <T role="rowTitle">{label}</T> : null}
        {proof.rows.map((row) => (
          <Line key={row.label} label={row.label}>
            <T role={row.copy ? 'mono' : 'bodySm'} style={{ flexShrink: 1 }}>
              {row.value}
            </T>
            {row.copy ? <CopyButton text={row.copy} label={'Copy ' + row.label.toLowerCase() + ' address'} /> : null}
          </Line>
        ))}
        <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderColor: p.line }} />
        <View>
          {proof.parts.length > 1 &&
            proof.parts.map((part, i) => (
              <Button
                kind="secondary"
                key={part.signature}
                onPress={() => void Linking.openURL(part.link).catch(() => Alert.alert('Could not open Explorer'))}
              >
                Transfer {i + 1} · {part.amount}
              </Button>
            ))}
          {proof.proof.map((row) => (
            <CopyProof key={row.label} {...row} />
          ))}
        </View>
      </Panel>
      <Button kind="secondary" onPress={() => void Linking.openURL(proof.explorer).catch(() => Alert.alert('Could not open Explorer'))}>
        View on Solana Explorer
      </Button>
      {!!url && (
        <Button onPress={() => void Share.share({ message: url }).catch(() => Alert.alert('Could not share the receipt'))}>
          Share receipt
        </Button>
      )}
      {proof.incoming && kind !== 'send' && kind !== 'refund' && (
        <Button kind="tonal" href={kind === 'charge' ? '/charge' : '/request'}>
          {kind === 'charge' ? 'New charge' : 'New request'}
        </Button>
      )}
    </>
  )
}
function CopyProof({ label, value, copy }: { label: string; value: string; copy: string }) {
  const [copied, setCopied] = useState(false)
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Copy ' + label.toLowerCase()}
      style={{ minHeight: 48, justifyContent: 'center' }}
      onPress={() =>
        void Clipboard.setStringAsync(copy)
          .then(() => setCopied(true))
          .catch(() => Alert.alert('Could not copy', copy))
      }
    >
      <Line label={label}>
        <T role="mono">{copied ? 'Copied' : value}</T>
        <Icon name={copied ? 'check' : 'copy'} size={16} color={p.fg2} />
      </Line>
    </Pressable>
  )
}

function PaymentReview({ bill, address }: { bill: Bill; address: string }) {
  const review = useCredits(api, bill, address, LOCALE)
  const [show, setShow] = useState(false)
  if (review.loading || bill.status === 'paying' || bill.status === 'checking') return null
  const hasRefund = review.rows.some((row) => row.parts.some((part) => part.confirmed))
  const visible = review.held > 0 || show
  return (
    <View style={{ gap: 12 }}>
      {review.held > 0 ? (
        <T role="title">Needs a look</T>
      ) : (
        <Button kind="secondary" small onPress={() => setShow(!show)}>
          {show
            ? 'Hide transfer checks'
            : hasRefund
              ? 'View refund history'
              : review.rows.length
                ? 'Transfer history'
                : 'Check for another transfer'}
        </Button>
      )}
      {visible && (
        <>
          <Panel>
            <Line label="Requested">
              <T role="rowTitle">{review.requested}</T>
            </Line>
            {review.extra ? (
              <Line label={bill.status === 'paid' ? 'Extra received' : 'To review'}>
                <T role="rowTitle">{review.extra}</T>
              </Line>
            ) : null}
            <T role="rowSub">
              {review.network} · {review.checked ? 'Checked ' + review.checked : 'Awaiting the first check'}
            </T>
            {!!review.error && (
              <T tone="fail" accessibilityLiveRegion="polite">
                {review.error}
              </T>
            )}
            <Button kind="secondary" busy={review.refreshing} disabled={review.waiting} onPress={review.refresh}>
              Check now
            </Button>
          </Panel>
          {review.rows.map((row) => (
            <Panel key={row.id}>
              <T role="title">{row.amount}</T>
              <T role="rowTitle">{row.text}</T>
              <Line label="From">
                <T role="mono">{row.from}</T>
              </Line>
              {row.parts.map((part, i) => (
                <Pressable
                  key={part.id}
                  accessibilityRole="link"
                  accessibilityLabel={'View transfer ' + (i + 1) + ' in Explorer'}
                  onPress={() => void Linking.openURL(part.link).catch(() => Alert.alert('Could not open Explorer'))}
                  style={{ minHeight: 48, justifyContent: 'center' }}
                >
                  <Line label={part.date}>
                    <T role="buttonSm">{part.amount} ↗</T>
                  </Line>
                </Pressable>
              ))}
              {row.status !== 'kept' &&
                !row.selected &&
                row.parts.map((part, i) => (
                  <RefundAction key={part.id} part={part} bill={bill} address={address} index={row.parts.length > 1 ? i + 1 : null} />
                ))}
              {row.status === 'held' ? (
                <>
                  {row.selected && <T role="bodySm">{row.note}</T>}
                  <Button busy={row.busy} disabled={row.disabled} onPress={row.select}>
                    {row.selected ? 'Confirm decision' : row.action}
                  </Button>
                  {row.selected && (
                    <Button kind="secondary" onPress={row.cancel}>
                      Cancel
                    </Button>
                  )}
                </>
              ) : row.status === 'kept' ? (
                <T role="rowTitle">Kept by recipient</T>
              ) : null}
            </Panel>
          ))}
        </>
      )}
      {!visible && review.error ? <T role="bodySm">{review.error}</T> : null}
    </View>
  )
}

function RefundAction({ bill, address, part, index }: { bill: Bill; address: string; part: RefundPart; index: number | null }) {
  const { cluster } = bill
  const refund = useRefund(api, bill, address, part)
  const { hidden } = usePrefs()
  const { checkWallet, signTransfer } = useTransferWallet(cluster, address)
  const label = (part.pending ? 'Resume refund' : 'Review refund') + (index ? ' · ' + index + ' · ' + part.amount : '')
  const lines = [
    ['Network fee', refund.fees],
    ['Account setup', refund.rent],
    ['Available USDC', hidden ? '••••' : refund.available],
    ['Available SOL', hidden ? '••••' : refund.sol],
  ] as const
  const p = useEmber()
  if (part.confirmed && part.refundLink && part.refundId) {
    const url = part.refundLink
    return (
      <View style={{ gap: 8 }}>
        <T role="rowTitle">Refund finalized</T>
        <T role="bodySm">
          {refund.network} · Fee {part.refundFee}
        </T>
        {part.note ? <T role="bodySm">Private note · {part.note}</T> : null}
        <Button kind="secondary" onPress={() => void Linking.openURL(url).catch(() => Alert.alert('Could not open Explorer'))}>
          View refund in Explorer ↗
        </Button>
        <Button href={{ pathname: '/r/[id]/refund/[refundId]', params: { id: bill.id, refundId: part.refundId } } as Href}>
          View refund receipt
        </Button>
      </View>
    )
  }
  if (part.sent)
    return (
      <T accessibilityLiveRegion="polite" role="bodySm">
        Checking the {part.amount} refund on {refund.network}…
      </T>
    )
  return (
    <>
      <Button kind="secondary" onPress={refund.show}>
        {label}
      </Button>
      <Sheet open={refund.open} locked={refund.busy} onClose={refund.close} title="Review refund">
        <View style={{ gap: 14 }}>
          <T role="title">{part.amount}</T>
          <T role="bodySm">{refund.network} · Return this transfer to the original sender. This can’t be undone.</T>
          <Panel>
            <T role="rowSub">To · Original sender</T>
            <T role="mono" selectable>
              {part.payer}
            </T>
            <T role="rowSub">From · Your wallet</T>
            <T role="mono" selectable>
              {address}
            </T>
            {refund.fees
              ? lines.map(([name, value]) => (
                  <Line key={name} label={name}>
                    <T role="bodySm">{value}</T>
                  </Line>
                ))
              : null}
          </Panel>
          {refund.loading ? <T role="bodySm">Checking costs…</T> : null}
          <TextInput
            accessibilityLabel="Private note"
            placeholder="Private note (optional)"
            returnKeyType="done"
            maxLength={120}
            value={refund.note}
            editable={!refund.locked}
            onChangeText={refund.setNote}
            placeholderTextColor={p.fg2}
            style={{
              borderRadius: 16,
              minHeight: 48,
              paddingHorizontal: 16,
              backgroundColor: p.inset,
              color: p.fg,
              fontSize: 16,
              fontFamily: FACE[400],
            }}
          />
          {refund.problem ? (
            <>
              <T role="bodySm" tone="fail" accessibilityLiveRegion="polite">
                {refund.problem}
              </T>
              <Button kind="secondary" onPress={refund.refresh}>
                Check again
              </Button>
            </>
          ) : null}
          <Button busy={refund.busy} disabled={refund.blocked} onPress={() => void refund.approve(signTransfer, checkWallet)}>
            {refund.label}
          </Button>
        </View>
      </Sheet>
    </>
  )
}

export function RefundReceipt({ id, refundId }: { id: string; refundId: string }) {
  const receipt = useRefundReceipt(api, id, refundId)
  const r = receipt.data
  const wallet = useActiveWallet()
  const logo = useQuery(queries.rates()).data?.value.coins['usd-coin']?.image
  const address = wallet?.cluster === r?.cluster ? wallet?.address : undefined
  const route = '/r/' + id + '/refund/' + refundId
  const message = receipt.isPending ? 'Loading your refund receipt…' : 'This refund receipt is unavailable.'

  const url =
    API_URL.startsWith('http://localhost') && !process.env.EXPO_PUBLIC_SHARE_ORIGIN
      ? ''
      : (process.env.EXPO_PUBLIC_SHARE_ORIGIN ?? APP_ORIGIN) + route
  return (
    <Screen kind="pushed" title="Refund receipt" actions={r ? <ClusterChip cluster={r.cluster} short /> : null}>
      {r ? (
        <View style={{ gap: 14 }}>
          <ReceiptCard logo={logo} kind="refund" proof={refundDetails(r, address, LOCALE)} url={url} />
          <Button
            kind="secondary"
            onPress={() =>
              void Linking.openURL(CLUSTERS[r.cluster].explorerTx(r.originalSignature)).catch(() => Alert.alert('Could not open Explorer'))
            }
          >
            View original transfer ↗
          </Button>
          <Button kind="tonal" href={{ pathname: '/r/[id]', params: { id } }}>
            Open original request
          </Button>
        </View>
      ) : (
        <Panel>
          <T role="bodySm">{message}</T>
          {receipt.isError ? <Button onPress={() => void receipt.refetch()}>Retry</Button> : null}
        </Panel>
      )}
    </Screen>
  )
}
