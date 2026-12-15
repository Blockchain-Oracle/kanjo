import { TrackRequest } from '@/widgets/live'
import { useTransferWallet } from '@/lib/transfer-wallet'
import { QR } from './qr'
import { ShareRequest } from './tap'
import * as Clipboard from 'expo-clipboard'
import { useQuery } from '@tanstack/react-query'
import {
  type Bill,
  type RefundPart,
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
  FIAT_CURRENCIES,
  lockedFiat,
  CURRENCY_FLAG,
  currencyName,
  amountParts,
  rateProblem,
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
import { View, Linking, Pressable, TextInput, Share, Alert, useWindowDimensions } from 'react-native'
import { api, queries, API_URL } from '@/lib/api'
import { APP_ORIGIN } from '@/lib/config'
import { billStore } from '@/lib/bills'
import { useActiveWallet, LOCALE, usePrefs, setPrefs } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useNow, useOnline } from '@/lib/view'
import { useEmber } from '@/lib/theme'
import { Flag, Icon, KanjoMark } from './marks'
import {
  Button,
  Logo,
  Card,
  Chip,
  MoneyDisplay,
  Amount,
  Keypad,
  PayeeTabs,
  amountSize,
  ClusterChip,
  PriceCredit,
  TextButton,
  CopyButton,
} from './parts'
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
  return <Card style={{ gap: 10 }}>{children}</Card>
}
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 6,
        minHeight: 34,
        paddingVertical: 4,
        justifyContent: 'space-between',
      }}
    >
      <T role="rowSub" tone="fg2">
        {label}
      </T>
      <View style={{ flexDirection: 'row', gap: 5, marginLeft: 'auto', maxWidth: '100%', alignItems: 'center' }}>
        {children}
      </View>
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
            {money(Number(b.draft.amount.replace(',', '.')), b.draft.currency, LOCALE, {
              currencyDisplay: 'narrowSymbol',
            })}{' '}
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
export function BillEntry({ kind, onShop }: { kind: BillKind; onShop?: () => void }) {
  const p = useEmber()
  const b = useEntry(kind)
  const [show, setShow] = useState(false)
  const charge = kind === 'charge',
    route = charge ? '/charge' : '/request'
  const open = (id: string) => router.push(('/r/' + id) as Href)
  const setup = () => router.push({ pathname: '/connect', params: { then: route } })
  const { amount, currency, label } = b.draft
  const symbol = amountParts(0, { currency, locale: LOCALE }).symbol
  const size = amountSize(symbol.length + Math.max(4, amount.length), useWindowDimensions().width)
  return (
    <Screen
      kind={onShop ? 'root' : 'pushed'}
      withNav={!!onShop}
      title=""
      actions={<ClusterChip cluster={b.cluster} short />}
      dock={
        <Button busy={b.busy} disabled={b.disabled} onPress={() => void b.submit(setup, open)}>
          {b.ready && !charge ? 'Create bill' : b.action}
        </Button>
      }
    >
      <View style={{ gap: 10 }}>
        {!charge && (
          <PayeeTabs shop={false} disabled={b.busy} onChange={onShop ?? (() => router.replace('/counters'))} />
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
          <T role={onShop ? 'titleLg' : 'page'} numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>
            {b.ready ? 'Receiving wallet' : charge ? 'One-off sale' : 'Get paid'}
          </T>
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
            <T role="rowTitle">{currency}</T>
            <Icon name="caret-down" size={14} />
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <T role="titleLg" style={{ fontSize: size, lineHeight: Math.ceil(size * 1.2), letterSpacing: -0.05 * size }}>
            {symbol}
          </T>
          <TextInput
            accessibilityLabel={charge ? 'Customer pays' : 'You ask for'}
            keyboardType="decimal-pad"
            showSoftInputOnFocus={false}
            editable={!b.busy}
            placeholder="0.00"
            placeholderTextColor={p.fg2}
            value={amount}
            onChangeText={(amount) => b.edit({ amount })}
            style={{
              color: p.fg,
              fontFamily: FACE[500],
              fontSize: size,
              flexShrink: 1,
              minWidth: size * 0.55,
              textAlign: 'center',
              fontVariant: ['tabular-nums'],
              letterSpacing: -0.05 * size,
              minHeight: 52,
              padding: 0,
            }}
          />
        </View>
        <View accessibilityLiveRegion="polite" style={{ gap: 3, alignItems: 'center' }}>
          {b.message ? (
            <>
              <T role="bodySm">{b.message}</T>
              {!b.price.isFetching ? <TextButton onPress={() => void b.price.refetch()}>Retry</TextButton> : null}
            </>
          ) : b.quote ? (
            <>
              <T role="rowTitle" tnum>
                You get about {b.quote} USDC
              </T>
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
          placeholder={charge ? 'Order or table (optional)' : 'Public note (optional)'}
          returnKeyType="done"
          maxLength={100}
          value={label}
          editable={!b.busy}
          onChangeText={(label) => b.edit({ label })}
          placeholderTextColor={p.fg2}
          style={{
            borderRadius: 18,
            minHeight: 48,
            paddingHorizontal: 16,
            backgroundColor: p.inset,
            color: p.fg,
            fontSize: 15,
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
            <Keypad disabled={b.busy} press={b.digit} />
          </>
        )}
        {b.problem ? (
          <T accessibilityRole="alert" role="bodySm">
            {b.problem}
          </T>
        ) : null}
        {b.verified ? (
          <Button kind="secondary" disabled={b.busy} onPress={() => b.setShowRecent(true)}>
            Recent {charge ? 'charges' : 'bills'}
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
      <Sheet
        open={b.showRecent}
        onClose={() => b.setShowRecent(false)}
        title={charge ? 'Recent charges' : 'Recent bills'}
      >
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
  const { cluster, currency } = usePrefs()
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
      <Screen
        kind="pushed"
        title={review ? 'Review send' : 'Transfer'}
        actions={<ClusterChip cluster={bill.cluster} short />}
      >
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
              <Button onPress={() => setPrefs({ cluster: bill.cluster })}>
                Switch to {CLUSTERS[bill.cluster].label}
              </Button>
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
  const rate = rates.data?.value.usdc[currency]
  const sourceAt = rates.data?.value.usdcUpdatedAt
  const displayEstimate =
    !owner &&
    live.open &&
    bill.fiatCurrency !== currency &&
    !rates.data?.stale &&
    !rateProblem({ value: rate, sourceAt })
      ? money(Number(formatUnits(BigInt(bill.usdcBase), 6)) * Number(rate), currency, LOCALE)
      : null
  const renew = () => {
    if (!isFiatCurrency(bill.fiatCurrency)) return
    store.set({
      ...blankDraft(bill.fiatCurrency),
      amount: formatUnits(BigInt(bill.fiatMinor), 2),
      label: bill.label ?? '',
      last,
    })
    setPrefs({ cluster: bill.cluster })
    router.replace(kind === 'charge' ? '/charge' : '/request')
  }
  return (
    <Screen
      kind="pushed"
      paper={owner || bill.status === 'paid'}
      title={
        bill.status === 'paid'
          ? 'Receipt'
          : owner
            ? kind === 'charge'
              ? 'Ticket'
              : 'Your bill'
            : kind === 'charge'
              ? 'Checkout'
              : 'Pay'
      }
      actions={<ClusterChip cluster={bill.cluster} short />}
      dock={
        owner && live.open && !local ? (
          <Button
            onPress={() =>
              void Share.share({ message: url }).catch(() =>
                Alert.alert('Could not share the link', 'Copy the link instead.'),
              )
            }
          >
            Share link
          </Button>
        ) : null
      }
    >
      <View style={{ gap: 16 }}>
        {bill.status === 'paid' ? (
          <Receipt
            bill={bill}
            url={url}
            logo={logo}
            address={signed && device?.cluster === bill.cluster ? address : undefined}
          />
        ) : (
          <>
            <Card
              style={
                !owner && live.open
                  ? { padding: 0, boxShadow: undefined, backgroundColor: 'transparent', gap: 8 }
                  : undefined
              }
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {owner ? <KanjoMark size={24} /> : <Logo src={logo} symbol="USDC" size={34} />}
                <View style={{ flex: 1, gap: 3 }}>
                  <T role="title">
                    {owner
                      ? bill.label || (kind === 'charge' ? 'Shop ticket' : 'Payment request')
                      : 'Pay ' + bill.recipient}
                  </T>
                  {owner ? (
                    <T role="monoSm">To {bill.recipient}</T>
                  ) : bill.label ? (
                    <T role="bodySm">{bill.label}</T>
                  ) : null}
                </View>
                {isFiatCurrency(bill.fiatCurrency) && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Flag code={CURRENCY_FLAG[bill.fiatCurrency] as FlagCode} />
                    <T role="label">{bill.fiatCurrency}</T>
                  </View>
                )}
              </View>
              <T role="label">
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
              {isFiatCurrency(bill.fiatCurrency) && bill.fiatMinor.length <= 14 ? (
                <Amount value={Number(bill.fiatMinor) / 100} currency={bill.fiatCurrency} locale={LOCALE} />
              ) : (
                <MoneyDisplay text={lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)} />
              )}
              {displayEstimate && (
                <>
                  <T role="bodySm" tnum>
                    About {displayEstimate} in your currency
                  </T>
                  <PriceCredit at={sourceAt} locale={LOCALE} />
                </>
              )}
              <T role="rowTitle" tnum>
                {owner ? 'You get ' : 'Recipient gets '}
                {usdcAmount(bill.usdcBase)}
              </T>
              {live.open &&
                owner &&
                (local ? (
                  <T role="bodySm">Local request. Set a reachable web preview address to share.</T>
                ) : (
                  <ShareRequest key={bill.id} url={url} label={qrLabel} expiresAt={bill.expiresAt} />
                ))}
              {live.open && (
                <>
                  <Line label={'Fixed until ' + timeOnly(bill.expiresAt, LOCALE)}>
                    <T role="rowTitle" tnum>
                      {live.countdown}
                    </T>
                    {owner && !local && <CopyButton text={url} label="Copy link" />}
                  </Line>
                  <View style={{ backgroundColor: p.inset, height: 4, borderRadius: 3 }}>
                    <View
                      style={{
                        backgroundColor: p.fg,
                        width: (live.progress * 100 + '%') as `${number}%`,
                        height: 4,
                        borderRadius: 3,
                      }}
                    />
                  </View>
                </>
              )}
            </Card>
          </>
        )}
        {settling ? (
          <Panel>
            <Icon name="spinner-gap" spin size={34} />
            <T role="title">Checking with Solana</T>
            <T role="bodySm">You can leave this screen. Open Activity to check the payment or view the receipt.</T>
            <Button kind="secondary" href="/activity">
              View activity
            </Button>
          </Panel>
        ) : null}

        {query.isError ? <T role="bodySm">Couldn’t refresh this request. Showing the last update.</T> : null}
        <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />
        {live.owner && signed && live.open && bill.kind !== 'send' && cluster === bill.cluster ? (
          <TrackRequest bill={bill} />
        ) : null}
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
        {owner && ['expired', 'cancelled'].includes(bill.status) ? (
          <Button onPress={renew}>New {kind} at today’s rate</Button>
        ) : null}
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

function ReviewCosts({ bill, payer }: { bill: Bill; payer: string }) {
  const { id, cluster } = bill
  const { hidden } = usePrefs()
  const label =
    bill.status === 'paying' ? 'Resume approval' : (bill.kind === 'send' ? 'Send ' : 'Pay ') + usdcAmount(bill.usdcBase)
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
  // A swap's cost only exists after selection. Keep the actual direct debit visible.
  const rank = (option: (typeof options)[number]) => (!option.enabled ? 2 : option.method === 'direct' && short ? 1 : 0)
  const ranked = [...options].sort((a, b) => rank(a) - rank(b))
  // Keep the selected USDC route in view even when several funded swaps rank above it.
  const direct = ranked.findIndex((option) => option.method === 'direct')
  const visible = expanded ? ranked : direct > 2 ? [...ranked.slice(0, 2), ranked[direct]!] : ranked.slice(0, 3)
  const input = quote.activeRoute === 'swap' ? quote.activeMint : quote.activeRoute ? null : swap
  if (input)
    return (
      <SwapReview
        key={input}
        mint={input}
        bill={bill}
        payer={payer}
        recipient={quote.recipient}
        balance={options.find((o) => o.mint === input && o.enabled)?.balance}
        back={quote.activeRoute ? null : () => setSwap(null)}
      />
    )
  return (
    <View style={{ gap: 12 }}>
      {bill.kind !== 'send' && !quote.activeRoute && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <T role="title">Pay with</T>
            {options.length > 3 && (
              <TextButton onPress={() => setExpanded(!expanded)}>
                {expanded ? 'Show fewer assets' : 'All assets (' + options.length + ')'}
              </TextButton>
            )}
          </View>
          <View accessibilityRole="radiogroup" accessibilityLabel="Payment asset" style={{ gap: 6 }}>
            {visible.map((o) => {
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
                    paddingVertical: 8,
                    paddingHorizontal: 6,
                    gap: 7,
                    borderWidth: 1,
                    borderRadius: 18,
                    borderColor: selected ? palette.ember : 'transparent',
                    backgroundColor: selected ? palette.inset : 'transparent',
                    opacity: pressed ? 0.75 : 1,
                    minHeight: 62,
                  })}
                >
                  <Logo src={o.symbolImage} symbol={o.symbol} size={32} />
                  <View style={{ flex: 1, gap: 3 }}>
                    <T role="rowTitle">{o.symbol}</T>
                    <T role="rowSub" tnum>
                      Balance {o.balance}
                    </T>
                  </View>
                  <View style={{ maxWidth: '43%', alignItems: 'flex-end' }}>
                    {selected && (
                      <T role="rowTitle" tnum numberOfLines={1} style={{ textAlign: 'right' }}>
                        {usdcAmount(quote.due)}
                      </T>
                    )}
                    <T role="rowSub" style={{ textAlign: 'right' }}>
                      {o.label}
                    </T>
                  </View>
                  {selected && <Icon name="check-circle" size={21} color={palette.fg} />}
                </Pressable>
              )
            })}
          </View>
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
          {short && cluster === 'devnet' ? (
            <Button href={{ pathname: '/test-funds', params: { then } }}>Get test funds</Button>
          ) : null}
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
    </View>
  )
}

function SwapReview({
  bill,
  payer,
  recipient,
  mint,
  balance,
  back,
}: {
  mint: string
  balance?: string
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
                  <T role="rowTitle">{swap.details.symbol}</T>
                  {!!balance && (
                    <T role="rowSub" tnum>
                      Balance {balance}
                    </T>
                  )}
                  <T role="monoSm" selectable>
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
                      {pool.liquidity != null
                        ? ' · $' + Math.round(pool.liquidity).toLocaleString(LOCALE) + ' liquidity'
                        : ''}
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
      fiat={
        r.kind !== 'send' && !r.acceptedByRecipient && isFiatCurrency(r.fiatCurrency) && r.fiatMinor.length <= 14 ? (
          <Amount value={Number(r.fiatMinor) / 100} currency={r.fiatCurrency} locale={LOCALE} />
        ) : undefined
      }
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
  fiat,
  url,
}: {
  logo?: string | null
  label?: string | null
  kind: BillKind | 'refund' | 'send'
  fiat?: ReactNode
  proof: ReturnType<typeof receiptDetails>
  url: string
}) {
  const p = useEmber()
  return (
    <>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <KanjoMark size={24} />
          <T role="rowTitle" style={{ flex: 1 }}>
            {kind === 'refund' ? 'Refund' : 'Kanjo'}
          </T>
          <Chip tone="paid" glyph="check">
            {kind === 'refund' ? 'Returned' : kind === 'send' ? 'Sent' : 'Paid'}
          </Chip>
        </View>
        <T role="bodySm">{proof.primary}</T>
        {fiat ?? <MoneyDisplay text={proof.amount} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Logo src={logo} symbol="USDC" size={24} />
          <T role="bodySm" tnum style={{ flex: 1 }}>
            {fiat ? proof.amount : proof.fiat}
          </T>
        </View>
        <Line label={proof.party}>
          <T role="mono">{shortAddress(proof.other)}</T>
          <CopyButton label="Copy counterparty address" text={proof.other} />
        </Line>
        <T role="rowSub">Finalized on Solana {proof.network}</T>
        <View style={{ borderTopWidth: 1, borderColor: p.line }} />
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
      </Card>
      <Button
        kind="secondary"
        onPress={() => void Linking.openURL(proof.explorer).catch(() => Alert.alert('Could not open Explorer'))}
      >
        View on Solana Explorer
      </Button>
      {!!url && (
        <Button
          onPress={() => void Share.share({ message: url }).catch(() => Alert.alert('Could not share the receipt'))}
        >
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
        <T role="mono" style={{ flexShrink: 1 }}>
          {copied ? 'Copied' : value}
        </T>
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
        <T role="title">Needs you</T>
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
                  <RefundAction
                    key={part.id}
                    part={part}
                    bill={bill}
                    address={address}
                    index={row.parts.length > 1 ? i + 1 : null}
                  />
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

function RefundAction({
  bill,
  address,
  part,
  index,
}: {
  bill: Bill
  address: string
  part: RefundPart
  index: number | null
}) {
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
        <Button
          kind="secondary"
          onPress={() => void Linking.openURL(url).catch(() => Alert.alert('Could not open Explorer'))}
        >
          View refund in Explorer ↗
        </Button>
        <Button
          href={{ pathname: '/r/[id]/refund/[refundId]', params: { id: bill.id, refundId: part.refundId } } as Href}
        >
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
          <MoneyDisplay text={part.amount} />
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
              borderRadius: 18,
              minHeight: 48,
              paddingHorizontal: 16,
              backgroundColor: p.inset,
              color: p.fg,
              fontSize: 15,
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
          <Button
            busy={refund.busy}
            disabled={refund.blocked}
            onPress={() => void refund.approve(signTransfer, checkWallet)}
          >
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
    <Screen paper kind="pushed" title="Refund receipt" actions={r ? <ClusterChip cluster={r.cluster} short /> : null}>
      {r ? (
        <View style={{ gap: 14 }}>
          <ReceiptCard logo={logo} kind="refund" proof={refundDetails(r, address, LOCALE)} url={url} />
          <Button
            kind="secondary"
            onPress={() =>
              void Linking.openURL(CLUSTERS[r.cluster].explorerTx(r.originalSignature)).catch(() =>
                Alert.alert('Could not open Explorer'),
              )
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
