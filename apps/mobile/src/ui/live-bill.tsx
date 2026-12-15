import {
  type Bill,
  type RefundPart,
  TEST_PAYER_USDC,
  askTestPayer,
  receiptDetails,
  refundDetails,
  sayProblem,
  spent,
  useCredits,
  useLiveBill,
  usePayment,
  useReceipt,
  useRefund,
  useRefundReceipt,
  useSwapPayment,
  useSwapsHere,
} from '@kanjo/api-client'
import {
  CLUSTERS,
  blankDraft,
  formatUnits,
  isFiatCurrency,
  lockedFiat,
  money,
  rateProblem,
  shortAddress,
  solanaPayLink,
  splitOf,
  usdcAmount,
} from '@kanjo/domain'
import { CURRENCY_FLAG, type BillKind, type ClusterId } from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { useMutation, useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { router, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Alert, Pressable, TextInput, View } from 'react-native'

import { API_URL, api, queries, queryClient } from '@/lib/api'
import { billStore, useSplits } from '@/lib/bills'
import { LOCALE, setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { billUrl, canShare, openLink, shareText } from '@/lib/share'
import { useEmber } from '@/lib/theme'
import { useTransferWallet } from '@/lib/transfer-wallet'
import { useNow, useOnline } from '@/lib/view'
import { TrackRequest } from '@/widgets/live'

import { Flag, Icon, KanjoMark, type IconName } from './marks'
import {
  Amount,
  Avatar,
  Button,
  Card,
  Chip,
  ClusterChip,
  Facts,
  Inset,
  Logo,
  Moment,
  MoneyDisplay,
  PriceCredit,
  Radio,
  Row,
  SkeletonRows,
  Spread,
  TextButton,
} from './parts'
import { CurrencyChip, MainnetButton } from './preferences'
import { TestMoneyButton } from './test-money'
import { PartOfSplit } from './split'
import { QR } from './qr'
import { Screen } from './screen'
import { Sheet } from './sheet'
import { ShareRequest } from './tap'
import { FACE, T } from './text'

const toHome = () => router.replace('/')
const sol = (lamports: string) => formatUnits(BigInt(lamports), 9) + ' SOL'
const inFiat = (bill: Bill) =>
  isFiatCurrency(bill.fiatCurrency) && bill.fiatMinor.length <= 14
    ? money(Number(bill.fiatMinor) / 100, bill.fiatCurrency, LOCALE)
    : lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)
const typeName = (bill: Bill) =>
  bill.kind === 'send' ? 'Direct transfer' : bill.kind === 'charge' ? 'Shop ticket' : 'Bill'

/** Every state of a bill is one whole page: content, its pinned actions, then the price credit. */
function BillScreen({
  cluster,
  title = '',
  paper,
  dock,
  children,
}: {
  cluster?: ClusterId
  title?: string
  paper?: boolean
  dock?: ReactNode
  children: ReactNode
}) {
  return (
    <Screen
      kind="pushed"
      title={title}
      paper={paper}
      prices
      actions={cluster ? <ClusterChip cluster={cluster} short /> : undefined}
      dock={dock}
    >
      <View style={{ gap: 14, flexGrow: 1 }}>{children}</View>
    </Screen>
  )
}

function Hairline() {
  return <View style={{ height: 1, backgroundColor: useEmber().line }} />
}

function BillHead({ name, bill, end }: { name: string; bill: Bill; end?: ReactNode }) {
  return (
    <Spread>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
        <KanjoMark size={22} />
        <T role="rowTitle" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>
          {name}
        </T>
      </View>
      {end ?? (isFiatCurrency(bill.fiatCurrency) ? <CurrencyChip currency={bill.fiatCurrency} /> : null)}
    </Spread>
  )
}

function BillTotal({ bill, children }: { bill: Bill; children?: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      {isFiatCurrency(bill.fiatCurrency) && bill.fiatMinor.length <= 14 ? (
        <Amount value={Number(bill.fiatMinor) / 100} currency={bill.fiatCurrency} locale={LOCALE} />
      ) : (
        <MoneyDisplay text={lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)} />
      )}
      {children ? (
        <T role="body" tone="fg3" tnum>
          {children}
        </T>
      ) : null}
    </View>
  )
}

function RateBar({ progress }: { progress: number }) {
  const p = useEmber()
  return (
    <View style={{ height: 3, borderRadius: 4, backgroundColor: p.line, overflow: 'hidden' }}>
      <View
        style={{
          height: 3,
          borderRadius: 4,
          backgroundColor: p.ember,
          width: (progress * 100 + '%') as `${number}%`,
        }}
      />
    </View>
  )
}

function Closed({
  glyph,
  title,
  text,
  dock,
  bill,
}: {
  glyph: IconName
  title: string
  text: string
  dock: ReactNode
  bill?: Bill
}) {
  return (
    <BillScreen cluster={bill?.cluster} dock={dock}>
      {bill && bill.kind !== 'send' ? (
        <Card>
          <BillHead name={bill.label || typeName(bill)} bill={bill} />
          <BillTotal bill={bill} />
        </Card>
      ) : null}
      <Moment glyph={glyph} title={title}>
        {text}
      </Moment>
    </BillScreen>
  )
}

const HomeButton = ({ plain }: { plain?: boolean }) => (
  <Button kind={plain ? 'plain' : 'primary'} onPress={toHome}>
    Go to Home
  </Button>
)

function Checking({ bill, logo }: { bill: Bill; logo?: string | null }) {
  const send = bill.kind === 'send'
  return (
    <BillScreen cluster={bill.cluster} dock={<Button href="/activity">View Activity</Button>}>
      <Moment glyph="clock" title="Checking with Solana">
        Safe to close. Track it in Activity.
      </Moment>
      <Inset>
        <Row
          inset
          lead={
            !send && isFiatCurrency(bill.fiatCurrency) ? (
              <Flag code={CURRENCY_FLAG[bill.fiatCurrency] as FlagCode} size={40} />
            ) : (
              <Logo src={logo} symbol="USDC" size={40} />
            )
          }
          title={bill.label || typeName(bill)}
          sub={'To ' + bill.recipient}
          end={
            <T role="rowTitle" tnum>
              {send ? usdcAmount(bill.usdcBase) : inFiat(bill)}
            </T>
          }
        />
      </Inset>
    </BillScreen>
  )
}

/** The bill settled while this phone was watching it. The receipt is one tap away. */
function Settled({
  bill,
  owner,
  logo,
  onReceipt,
}: {
  bill: Bill
  owner: boolean
  logo?: string | null
  onReceipt: () => void
}) {
  const receipt = useReceipt(api, bill).data
  const usdc = usdcAmount(bill.usdcBase)
  const sol = useQuery(queries.rates()).data?.value.coins.solana?.image
  const moved = owner ? { symbol: 'USDC', amount: usdc } : spent(receipt, bill.usdcBase)
  return (
    <BillScreen
      cluster={bill.cluster}
      paper
      dock={
        <>
          <Button onPress={onReceipt}>See receipt</Button>
          <HomeButton plain />
        </>
      }
    >
      <Moment
        tone="paid"
        glyph="check"
        title={owner ? 'You got ' + inFiat(bill) : bill.kind === 'send' ? 'Sent ' + usdc : 'Paid ' + inFiat(bill)}
      >
        {owner
          ? usdc + (receipt ? ' from ' + shortAddress(receipt.payer) : '') + ' is in your wallet.'
          : bill.recipient + ' got ' + usdc + '.'}
      </Moment>
      <Card style={{ gap: 8 }}>
        <BillHead
          name={bill.label || typeName(bill)}
          bill={bill}
          end={
            <Chip tone="paid" glyph="check">
              {bill.kind === 'send' ? 'Sent' : 'Paid'}
            </Chip>
          }
        />
        <Row
          inset
          lead={
            <Logo
              src={moved.symbol === 'USDC' ? logo : moved.symbol === 'SOL' ? sol : undefined}
              symbol={moved.symbol}
              size={40}
            />
          }
          title={moved.symbol}
          sub={(owner ? 'Into ' : 'To ') + bill.recipient}
          end={
            <T role="rowTitle" tnum>
              {(owner ? '+' : '−') + moved.amount}
            </T>
          }
        />
      </Card>
    </BillScreen>
  )
}

export function LiveBill({ id }: { id: string }) {
  const device = useActiveWallet()
  const address = device?.address
  const rates = useQuery(queries.rates())
  const logo = rates.data?.value.coins['usd-coin']?.image
  const signed = isSignedIn(address, useSession())
  const live = useLiveBill(api, API_URL, id, useNow(1000), useOnline(), signed ? address : undefined)
  const { bill, query } = live
  const { cluster, currency } = usePrefs()
  const [waited, setWaited] = useState(false)
  const [seen, setSeen] = useState(false)
  if (bill && bill.status !== 'paid' && !waited) setWaited(true)
  const url = billUrl(id)
  const groups = useSplits()

  if (!bill) {
    if (live.valid && query.isPending)
      return (
        <BillScreen>
          <SkeletonRows />
        </BillScreen>
      )
    return (
      <Closed
        glyph="link-break"
        title={live.valid ? 'Couldn’t open this bill' : 'This link is incomplete'}
        text={
          live.valid
            ? sayProblem(query.error, 'Check your connection, then try again.')
            : 'Ask for the link again or scan the code.'
        }
        dock={
          live.valid ? (
            <>
              <Button onPress={() => void query.refetch()}>Retry</Button>
              <HomeButton plain />
            </>
          ) : (
            <HomeButton />
          )
        }
      />
    )
  }

  const kind: BillKind = bill.kind === 'charge' ? 'charge' : 'request'
  const send = bill.kind === 'send'
  const store = billStore(bill.cluster, kind)
  const last = store.get().last
  const owner = live.owner || (!send && !!address && last?.address === address && last.id === bill.id)
  const checkingOwner = signed && live.ownership.isPending && !owner
  const mine = signed && device?.cluster === bill.cluster ? address : undefined
  const group = splitOf(groups, bill.id)?.split
  const then = '/r/' + id

  if (bill.status === 'paid')
    return waited && !seen ? (
      <Settled bill={bill} owner={owner && !send} logo={logo} onReceipt={() => setSeen(true)} />
    ) : (
      <Receipt bill={bill} address={mine} url={canShare ? url : ''}>
        {!send && live.owner && mine && cluster === bill.cluster ? (
          <PaymentReview key={id + mine + cluster} bill={bill} address={mine} />
        ) : null}
        {live.owner && group ? <PartOfSplit split={group} /> : null}
      </Receipt>
    )
  if (bill.status === 'checking' || (bill.status === 'paying' && bill.submitted))
    return <Checking bill={bill} logo={logo} />

  const approving = bill.status === 'paying'
  const expired = bill.status === 'expired' || (bill.status === 'open' && live.progress === 0)
  if (bill.status === 'cancelled' || expired) {
    const renew = () => {
      if (!isFiatCurrency(bill.fiatCurrency)) return
      store.set({
        ...blankDraft(bill.fiatCurrency),
        amount: formatUnits(BigInt(bill.fiatMinor), 2),
        label: bill.label ?? '',
        last,
      })
      setPrefs({ cluster: bill.cluster })
      if (kind === 'charge') router.replace('/charge')
      else router.dismissTo('/get-paid?side=friend')
    }
    const name = send ? 'Transfer' : kind === 'charge' ? 'Ticket' : 'Bill'
    return (
      <Closed
        bill={bill}
        glyph={expired ? 'clock' : 'x'}
        title={name + (expired ? ' expired' : ' cancelled')}
        text={
          send
            ? 'Nothing was sent.'
            : owner
              ? expired
                ? group
                  ? 'Create this friend a new link from the split.'
                  : 'Create a new link at the latest rate.'
                : 'This link is closed.'
              : expired
                ? 'Ask for a new link before paying.'
                : 'This link is closed. Nothing was charged.'
        }
        dock={
          <>
            {send ? (
              <Button href="/send">Back to Send</Button>
            ) : owner && group ? (
              // Asking again here would make a bill the split knows nothing about.
              <Button onPress={() => router.dismissTo({ pathname: '/split/[id]', params: { id: group.id } })}>
                Back to the split
              </Button>
            ) : owner ? (
              <Button onPress={renew}>{kind === 'charge' ? 'Charge again' : 'Ask again'}</Button>
            ) : null}
            <HomeButton plain={send || owner} />
          </>
        }
      />
    )
  }

  const cancelling = (
    <CancelBill
      what={send ? 'transfer' : kind === 'charge' ? 'sale' : 'bill'}
      disabled={live.busy}
      cancel={() => void live.cancel()}
    />
  )
  const offline = query.isError || (bill.status === 'open' && !live.open)
  const retry = (
    <Button kind="secondary" onPress={() => void query.refetch()}>
      Retry
    </Button>
  )

  if (owner && !send) {
    const open = live.open && canShare
    return (
      <BillScreen
        cluster={bill.cluster}
        paper
        dock={
          <>
            {open ? (
              <Button onPress={() => shareText(url)}>{kind === 'charge' ? 'Share ticket' : 'Share link'}</Button>
            ) : offline ? (
              retry
            ) : approving ? (
              <Button href="/activity">View Activity</Button>
            ) : null}
            {live.open && signed ? cancelling : null}
          </>
        }
      >
        <Card style={{ gap: 12 }}>
          <BillHead name={bill.label || typeName(bill)} bill={bill} />
          <BillTotal bill={bill}>{'You get ' + usdcAmount(bill.usdcBase)}</BillTotal>
          {open ? (
            <ShareRequest
              key={bill.id}
              url={url}
              label={'Scan for ' + usdcAmount(bill.usdcBase) + ' on Solana ' + CLUSTERS[bill.cluster].label}
              expiresAt={bill.expiresAt}
            />
          ) : null}
          {live.open ? (
            <>
              {live.owner && signed && cluster === bill.cluster ? (
                <TrackRequest bill={bill}>
                  <T role="rowSub" tnum>
                    Rate fixed · {live.countdown} left
                  </T>
                </TrackRequest>
              ) : (
                <T role="rowSub" tnum>
                  Rate fixed · {live.countdown} left
                </T>
              )}
              <RateBar progress={live.progress} />
            </>
          ) : null}
        </Card>
        {live.open && live.owner && mine ? <TestPayer bill={bill} /> : null}
        {live.owner && group ? <PartOfSplit split={group} /> : null}
        {!canShare && live.open ? (
          <T role="rowSub">This bill lives on this computer only, so it has no link to share.</T>
        ) : null}
        <T role="rowSub">
          Paid into {device?.name && device.address === address ? device.name + ' · ' : ''}
          {bill.recipient}
        </T>
        {approving ? (
          <Moment glyph="wallet" title="Payment in progress">
            Someone is approving it in their wallet. Your bill is still open.
          </Moment>
        ) : null}
        {offline ? <T role="bodySm">Couldn’t refresh this bill. Showing the last update.</T> : null}
        {bill.status === 'underpaid' && live.owner && mine && cluster === bill.cluster ? (
          <PaymentReview key={id + mine + cluster} bill={bill} address={mine} />
        ) : null}
        {live.error ? <T role="bodySm">{live.error}</T> : null}
      </BillScreen>
    )
  }

  // ---------- paying it, or approving a transfer ----------
  const rate = rates.data?.value.usdc[currency]
  const estimate =
    live.open &&
    bill.fiatCurrency !== currency &&
    !rates.data?.stale &&
    !rateProblem({ value: rate, sourceAt: rates.data?.value.usdcUpdatedAt })
      ? money(Number(formatUnits(BigInt(bill.usdcBase), 6)) * Number(rate), currency, LOCALE)
      : null
  const request = (
    <View style={{ gap: 12 }}>
      <BillHead name={(send ? 'Send to ' : 'Pay ') + bill.recipient} bill={bill} />
      <BillTotal bill={bill}>
        {[bill.label, estimate && 'About ' + estimate + ' for you'].filter(Boolean).join(' · ')}
      </BillTotal>
      <Spread>
        <T role="rowSub" tnum style={{ flexShrink: 1 }}>
          Recipient gets {usdcAmount(bill.usdcBase)}
        </T>
        {live.open ? (
          <T role="rowSub" tnum>
            {live.countdown} left
          </T>
        ) : null}
      </Spread>
      {live.open ? <RateBar progress={live.progress} /> : null}
    </View>
  )
  const elsewhere = send ? cancelling : <PayElsewhere bill={bill} url={url} />
  if (checkingOwner)
    return (
      <BillScreen cluster={bill.cluster}>
        {request}
        <SkeletonRows />
      </BillScreen>
    )
  if (offline)
    return (
      <BillScreen cluster={bill.cluster} dock={retry}>
        {request}
        <T role="bodySm">Couldn’t refresh this bill. Reconnect before paying.</T>
      </BillScreen>
    )
  if (bill.status === 'underpaid')
    return (
      <Closed
        bill={bill}
        glyph="clock"
        title="Partly paid"
        text="A transfer arrived for less than the total. The person you’re paying can see it."
        dock={<HomeButton />}
      />
    )
  if (cluster !== bill.cluster)
    return (
      <BillScreen
        cluster={bill.cluster}
        dock={
          <>
            {bill.cluster === 'mainnet' ? (
              <MainnetButton />
            ) : (
              <Button onPress={() => setPrefs({ cluster: 'devnet' })}>Switch to Devnet</Button>
            )}
            {elsewhere}
          </>
        }
      >
        {request}
        <T role="bodySm">
          {bill.cluster === 'devnet'
            ? 'This bill uses test money, on Devnet.'
            : 'This bill uses real money, on Solana Mainnet.'}
        </T>
      </BillScreen>
    )
  if (!mine || (send && !live.owner))
    return (
      <BillScreen
        cluster={bill.cluster}
        dock={
          <>
            <Button href={{ pathname: '/connect', params: { then } }}>Connect wallet</Button>
            {elsewhere}
          </>
        }
      >
        {request}
        <T role="bodySm">
          {send ? 'Connect the wallet this transfer leaves from.' : 'Connect the wallet you want to pay with.'}
        </T>
      </BillScreen>
    )
  return (
    <Pay
      key={id + mine + cluster}
      bill={bill}
      payer={mine}
      logo={logo}
      request={request}
      elsewhere={approving ? null : elsewhere}
      problem={live.error}
      left={live.open ? live.countdown + ' left' : ''}
      progress={live.open ? live.progress : null}
    />
  )
}

/** On test money there may be nobody else to pay this, so Kanjo's test payer can. */
function TestPayer({ bill }: { bill: Bill }) {
  const devnet = bill.cluster === 'devnet'
  const desk = useSwapsHere(queries.desk(), bill.cluster)
  const ask = useMutation({
    mutationFn: () => askTestPayer(api, bill.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['request', bill.id] }),
  })
  if (!devnet || desk.checking || !desk.open) return null
  const big = BigInt(bill.usdcBase) > TEST_PAYER_USDC
  return (
    <Inset style={{ paddingVertical: 4 }}>
      <Row
        inset
        glyph="hand-coins"
        title="Pay it with the test payer"
        sub={
          big
            ? 'It covers bills up to 2 test USDC.'
            : ask.isPending
              ? 'Paying…'
              : ask.isSuccess
                ? 'Paid. It lands in a few seconds.'
                : ask.isError
                  ? sayProblem(ask.error, 'The test payer didn’t answer. Try again.')
                  : 'Watch a test payment arrive'
        }
        subLines={3}
        busy={ask.isPending}
        disabled={big || ask.isSuccess}
        onPress={() => ask.mutate()}
      />
    </Inset>
  )
}

function CancelBill({
  what,
  disabled,
  cancel,
}: {
  what: 'transfer' | 'sale' | 'bill'
  disabled: boolean
  cancel: () => void
}) {
  const [open, setOpen] = useState(false)
  const transfer = what === 'transfer'
  return (
    <>
      <Button kind="plain" disabled={disabled} onPress={() => setOpen(true)}>
        {'Cancel ' + what}
      </Button>
      <Sheet open={open} title={'Cancel this ' + what + '?'} onClose={() => setOpen(false)}>
        <View style={{ gap: 14 }}>
          <T role="bodySm">
            {transfer ? 'Nothing has been sent. This review will close.' : 'The link will stop accepting payments.'}
          </T>
          <View>
            <Button onPress={() => setOpen(false)}>{transfer ? 'Keep reviewing' : 'Keep open'}</Button>
            <Button
              kind="plain"
              onPress={() => {
                setOpen(false)
                cancel()
              }}
            >
              {'Cancel ' + what}
            </Button>
          </View>
        </View>
      </Sheet>
    </>
  )
}

function PayElsewhere({ bill, url }: { bill: Bill; url: string }) {
  const [open, setOpen] = useState(false)
  const link = solanaPayLink(API_URL, bill.id)
  const title = link ? 'Pay from another wallet' : 'Open on another device'
  const label = 'Scan for ' + usdcAmount(bill.usdcBase) + ' on Solana ' + CLUSTERS[bill.cluster].label
  return (
    <>
      <Button kind="plain" onPress={() => setOpen(true)}>
        {title}
      </Button>
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        <View style={{ gap: 14 }}>
          <T role="rowTitle" tnum>
            {usdcAmount(bill.usdcBase)} · {CLUSTERS[bill.cluster].label}
          </T>
          <QR url={link ?? url} label={label} />
          <T role="bodySm">
            {link
              ? 'Scan with a Solana Pay wallet. Confirm the recipient and network before approving.'
              : 'Scan in Kanjo to open the request.'}
          </T>
          {link ? <Button onPress={() => openLink(link)}>Open wallet</Button> : null}
        </View>
      </Sheet>
    </>
  )
}

function Pay({
  bill,
  payer,
  logo,
  request,
  elsewhere,
  problem,
  left,
  progress,
}: {
  bill: Bill
  payer: string
  logo?: string | null
  request: ReactNode
  elsewhere: ReactNode
  problem: string
  left: string
  progress: number | null
}) {
  const { id, cluster } = bill
  const send = bill.kind === 'send'
  const { hidden } = usePrefs()
  const { checkWallet, signTransfer } = useTransferWallet(cluster, payer)
  const { costs, approve, busy, message, submitted, options, short, needsSol, cover, refresh } = usePayment(
    api,
    bill,
    payer,
    hidden,
    checkWallet,
  )
  const [reviewing, setReviewing] = useState(send || bill.status === 'paying')
  const [expanded, setExpanded] = useState(false)
  const [swap, setSwap] = useState<string | null>(null)
  const p = useEmber()
  const quote = costs.data
  const changed = !!quote && !options.length

  if (submitted) return <Checking bill={bill} logo={logo} />
  if (!quote || changed || costs.isError) {
    const failed = costs.isError || changed
    return (
      <BillScreen
        cluster={cluster}
        dock={
          <>
            {failed ? <Button onPress={() => void costs.refetch()}>Retry</Button> : null}
            {elsewhere}
          </>
        }
      >
        {request}
        {failed ? (
          <T role="bodySm">
            {changed
              ? 'The payment details changed. Check the bill again.'
              : sayProblem(costs.error, 'Unable to check your balance and fees.')}
          </T>
        ) : (
          <SkeletonRows />
        )}
      </BillScreen>
    )
  }
  const input = quote.activeRoute === 'swap' ? quote.activeMint : quote.activeRoute ? null : swap
  if (input)
    return (
      <SwapReview
        key={input}
        mint={input}
        bill={bill}
        payer={payer}
        logo={logo}
        recipient={quote.recipient}
        balance={options.find((o) => o.mint === input && o.enabled)?.balance}
        back={quote.activeRoute ? null : () => setSwap(null)}
      />
    )

  const due = usdcAmount(quote.due)
  const direct = options.find((o) => o.method === 'direct')
  const notes = (
    <>
      {short ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T role="bodySm" style={{ flex: 1 }}>
            {short}
          </T>
          <TextButton onPress={refresh}>Check again</TextButton>
        </View>
      ) : null}
      {message || problem ? (
        <T role="bodySm" accessibilityLiveRegion="polite">
          {message || problem}
        </T>
      ) : null}
    </>
  )
  // What a short wallet can do next: test money on Devnet, SOL or a card on Mainnet.
  const top = !short ? null : cluster === 'devnet' ? (
    <TestMoneyButton then={'/r/' + id} />
  ) : needsSol ? (
    <Button href="/receive">Receive SOL</Button>
  ) : send ? (
    <Button href="/receive">Receive USDC</Button>
  ) : (
    <Button href={{ pathname: '/card', params: { request: id } }}>Add money by card</Button>
  )

  if (!reviewing) {
    // A swap's cost only exists after selection, so what can pay now comes first.
    const rank = (option: (typeof options)[number]) =>
      !option.enabled ? 2 : option.method === 'direct' && short ? 1 : 0
    const ranked = [...options].sort((a, b) => rank(a) - rank(b))
    // Keep the USDC route in view even when several funded swaps rank above it.
    const at = ranked.findIndex((option) => option.method === 'direct')
    const visible = expanded ? ranked : at > 2 ? [...ranked.slice(0, 2), ranked[at]!] : ranked.slice(0, 3)
    return (
      <BillScreen
        cluster={cluster}
        dock={
          <>
            {top ?? <Button onPress={() => setReviewing(true)}>Review {due}</Button>}
            {elsewhere}
          </>
        }
      >
        {request}
        <Spread>
          <T role="rowTitle">Pay with</T>
          {options.length > 3 ? (
            <TextButton onPress={() => setExpanded(!expanded)} style={{ minHeight: 32, paddingVertical: 4 }}>
              <T role="rowSub">{expanded ? 'Show fewer' : 'All assets (' + options.length + ')'}</T>
            </TextButton>
          ) : null}
        </Spread>
        <View accessibilityRole="radiogroup" accessibilityLabel="Pay with">
          {visible.map((o) => {
            const selected = o.method === 'direct'
            const unable = !o.enabled || (selected && !!short)
            return (
              <Pressable
                key={o.key}
                accessibilityRole="radio"
                accessibilityLabel={[o.symbol, 'Balance ' + o.balance, selected ? due : o.label].join(', ')}
                accessibilityState={{ checked: selected, disabled: !o.enabled }}
                disabled={!o.enabled || selected}
                onPress={() => setSwap(o.mint)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 61,
                  paddingVertical: 6,
                  borderRadius: 14,
                  opacity: unable ? 0.6 : 1,
                  backgroundColor: pressed ? p.state : 'transparent',
                })}
              >
                <Logo src={o.symbolImage} symbol={o.symbol} size={36} />
                <View style={{ flex: 1, gap: 2 }}>
                  <T role="rowTitle">{o.symbol}</T>
                  <T role="rowSub" tnum>
                    Balance {o.balance}
                  </T>
                </View>
                <View style={{ maxWidth: '46%', alignItems: 'flex-end', gap: 2 }}>
                  {selected ? (
                    <T role="rowTitle" tnum numberOfLines={1}>
                      {due}
                    </T>
                  ) : null}
                  {!selected || short ? (
                    <T role="rowSub" style={{ textAlign: 'right' }}>
                      {o.label}
                    </T>
                  ) : null}
                </View>
                <Radio checked={selected && !short} />
              </Pressable>
            )
          })}
        </View>
        <T role="rowSub" tnum>
          Network fee · {sol(quote.sponsor ? '0' : quote.totalLamports)}
        </T>
        {cover ? <T role="rowSub">{cover}</T> : null}
        {notes}
      </BillScreen>
    )
  }

  const label = bill.status === 'paying' ? 'Resume approval' : (send ? 'Send ' : 'Pay ') + usdcAmount(bill.usdcBase)
  return (
    <BillScreen
      cluster={cluster}
      title={send ? 'Review send' : 'Review payment'}
      dock={
        <>
          {top ?? (
            <Button busy={busy} onPress={() => void approve(signTransfer)}>
              {label}
            </Button>
          )}
          {send ? (
            elsewhere
          ) : bill.status === 'paying' || quote.activeRoute ? null : (
            <Button kind="plain" disabled={busy} onPress={() => setReviewing(false)}>
              Change token
            </Button>
          )}
        </>
      }
    >
      {send ? (
        <View style={{ gap: 8 }}>
          <MoneyDisplay text={usdcAmount(bill.usdcBase)} />
          <T role="body" tone="fg3" tnum>
            About {inFiat(bill)}
          </T>
        </View>
      ) : (
        <BillTotal bill={bill}>{'Recipient gets ' + usdcAmount(bill.usdcBase)}</BillTotal>
      )}
      <Inset>
        {send ? (
          <Row
            inset
            lead={<Avatar address={quote.recipient.slice(0, 1)} size={40} />}
            title={bill.recipient}
            sub="Recipient"
          />
        ) : (
          <Row
            inset
            lead={<Logo src={logo} symbol="USDC" size={40} />}
            title="You spend"
            sub={'Balance ' + (direct?.balance ?? '')}
            end={
              <T role="rowTitle" tnum>
                {due}
              </T>
            }
          />
        )}
      </Inset>
      <Facts
        rows={[
          { label: 'From', value: shortAddress(payer) },
          { label: 'Network', value: 'Solana ' + CLUSTERS[cluster].label },
          { label: 'Network fee', value: sol(quote.feeLamports) },
          { label: 'New USDC account', value: sol(quote.rentLamports) },
          { label: 'Your network costs', value: sol(quote.sponsor ? '0' : quote.totalLamports) },
        ]}
      />
      {cover ? <T role="rowSub">{cover}</T> : null}
      <View style={{ gap: 4 }}>
        <T role="rowSub">Full recipient address</T>
        <T role="mono" selectable>
          {quote.recipient}
        </T>
      </View>
      {send ? <T role="rowSub">Only the recipient can return a completed transfer.</T> : null}
      {progress == null ? null : (
        <>
          <T role="rowSub" tnum>
            Direct transfer · {left}
          </T>
          <RateBar progress={progress} />
        </>
      )}
      {notes}
    </BillScreen>
  )
}

function SwapReview({
  bill,
  payer,
  logo,
  recipient,
  mint,
  balance,
  back,
}: {
  mint: string
  balance?: string
  bill: Bill
  payer: string
  logo?: string | null
  recipient: string
  back: (() => void) | null
}) {
  const { checkWallet, signTransfer } = useTransferWallet(bill.cluster, payer)
  const swap = useSwapPayment(api, bill, payer, recipient, mint, queries, useNow(1000), checkWallet)
  const [route, setRoute] = useState(false)
  const coins = useQuery(queries.rates()).data?.value.coins
  const symbol = swap.details?.symbol ?? 'SOL'
  if (swap.submitted) return <Checking bill={bill} logo={logo} />
  return (
    <BillScreen
      cluster={bill.cluster}
      title="Review payment"
      dock={
        <>
          {swap.needsSol && bill.cluster === 'devnet' ? (
            <TestMoneyButton then={'/r/' + bill.id} />
          ) : swap.canRefresh && (swap.blocked || !swap.quote) ? (
            <Button onPress={swap.refresh}>Refresh quote</Button>
          ) : swap.quote ? (
            <Button busy={swap.busy} disabled={swap.blocked} onPress={() => void swap.approve(signTransfer)}>
              {swap.label}
            </Button>
          ) : null}
          {back ? (
            <Button kind="plain" onPress={back} disabled={swap.busy}>
              Change token
            </Button>
          ) : null}
        </>
      }
    >
      <BillTotal bill={bill}>{'Recipient gets ' + usdcAmount(bill.usdcBase)}</BillTotal>
      {swap.quote ? (
        <>
          <Inset>
            <Row
              inset
              lead={<Logo src={swap.details?.image ?? coins?.solana?.image} symbol={symbol} size={40} />}
              title="You spend"
              sub={balance ? 'Balance ' + balance : symbol}
              end={
                <T role="rowTitle" tnum>
                  {swap.lines[1]?.[1]}
                </T>
              }
            />
          </Inset>
          <Facts rows={swap.lines.slice(2).map(([label, value]) => ({ label, value }))} />
          <View style={{ gap: 4 }}>
            <T role="rowSub">Full recipient address</T>
            <T role="mono" selectable>
              {swap.recipient}
            </T>
          </View>
          <Row title="Route and price" sub={swap.route} onPress={() => setRoute(true)} />
          <T role="rowSub" tnum>
            {swap.countdown}
          </T>
        </>
      ) : swap.message ? null : (
        <SkeletonRows />
      )}
      {swap.message ? (
        <T role="bodySm" accessibilityLiveRegion="polite">
          {swap.message}
        </T>
      ) : null}
      <Sheet open={route} title={symbol + ' to USDC'} onClose={() => setRoute(false)}>
        <View style={{ gap: 12 }}>
          <T role="rowTitle">{swap.route}</T>
          {swap.details ? (
            <>
              {swap.details.issuer ? <T role="bodySm">Tokenized asset · Issued by {swap.details.issuer}</T> : null}
              <T role="monoSm" selectable>
                {swap.details.input}
              </T>
              <T role="rowSub">{swap.details.venues.join(' · ')}</T>
              {swap.details.marks.map((pool, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Logo src={pool.base} symbol={pool.name} size={22} />
                  <Logo src={pool.quote} symbol="USDC" size={22} />
                  <T role="rowSub" style={{ flex: 1 }}>
                    {pool.name}
                    {pool.liquidity != null
                      ? ' · $' + Math.round(pool.liquidity).toLocaleString(LOCALE) + ' liquidity'
                      : ''}
                  </T>
                </View>
              ))}
            </>
          ) : null}
          {swap.impact ? <T role="bodySm">{swap.impact}</T> : null}
          {swap.comparison ? (
            <T role="bodySm">
              {bill.cluster === 'devnet' ? 'Test rate · ' : ''}
              {swap.comparison}
            </T>
          ) : null}
          <PriceCredit at={swap.at} locale={LOCALE} />
          <Button onPress={() => setRoute(false)}>Back to review</Button>
        </View>
      </Sheet>
    </BillScreen>
  )
}

// ---------- receipts ----------

function ReceiptDock({ url, explorer, what = 'receipt' }: { url: string; explorer: string; what?: string }) {
  return (
    <>
      {url ? <Button onPress={() => shareText(url)}>Share {what}</Button> : null}
      <Button kind={url ? 'plain' : 'primary'} trailing="arrow-up-right" onPress={() => openLink(explorer)}>
        View on Solana
      </Button>
    </>
  )
}

function Receipt({
  address,
  bill,
  url,
  children,
}: {
  address?: string
  bill: Bill
  url: string
  children?: ReactNode
}) {
  const receipt = useReceipt(api, bill)
  const r = receipt.data
  if (!r)
    return receipt.isPending ? (
      <BillScreen cluster={bill.cluster} paper>
        <SkeletonRows />
      </BillScreen>
    ) : (
      <Closed
        bill={bill}
        glyph="receipt"
        title="Receipt unavailable"
        text="The payment is complete. We couldn’t load its details."
        dock={<Button onPress={() => void receipt.refetch()}>Retry</Button>}
      />
    )
  const proof = receiptDetails(r, address, LOCALE)
  const inBillMoney =
    r.kind !== 'send' && !r.acceptedByRecipient && isFiatCurrency(r.fiatCurrency) && r.fiatMinor.length <= 14
  return (
    <BillScreen cluster={bill.cluster} paper dock={<ReceiptDock url={url} explorer={proof.explorer} />}>
      <ReceiptCard label={bill.label} proof={proof} total={inBillMoney ? <BillTotal bill={bill} /> : undefined} />
      {children}
    </BillScreen>
  )
}

function ReceiptCard({
  label,
  proof,
  total,
}: {
  label?: string | null
  proof: ReturnType<typeof receiptDetails>
  total?: ReactNode
}) {
  const refund = proof.type === 'Refund'
  const own = proof.primary.startsWith('You')
  return (
    <Card>
      <Spread>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <KanjoMark size={22} />
          <T role="rowTitle" accessibilityRole="header">
            {refund ? 'Refund' : own ? 'Your copy' : 'Receipt'}
          </T>
        </View>
        <Chip tone="paid" glyph="check">
          {refund ? 'Returned' : proof.type === 'Direct transfer' ? 'Sent' : 'Paid'}
        </Chip>
      </Spread>
      <Hairline />
      <View style={{ gap: 8 }}>
        {total ?? <MoneyDisplay text={proof.amount} />}
        <T role="body" tone="fg3">
          {[label, total ? proof.type : proof.fiat].filter(Boolean).join(' · ')}
        </T>
      </View>
      <Facts
        rows={[
          { label: own ? proof.primary : 'Recipient got', value: proof.amount },
          { label: proof.party, value: shortAddress(proof.other), copy: proof.other },
          ...proof.rows,
        ]}
      />
      <Hairline />
      <View>
        {proof.parts.length > 1
          ? proof.parts.map((part, i) => (
              <TextButton key={part.signature} onPress={() => openLink(part.link)}>
                {'Transfer ' + (i + 1) + ' · ' + part.amount + ' ↗\uFE0E'}
              </TextButton>
            ))
          : null}
        {proof.proof.map((row) => (
          <CopyProof key={row.label} {...row} />
        ))}
      </View>
    </Card>
  )
}

function CopyProof({ label, value, copy }: { label: string; value: string; copy: string }) {
  const [copied, setCopied] = useState(false)
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={'Copy ' + label.toLowerCase()}
      style={{ minHeight: 38, justifyContent: 'center' }}
      hitSlop={{ top: 5, bottom: 5 }}
      onPress={() =>
        void Clipboard.setStringAsync(copy)
          .then(() => setCopied(true))
          .catch(() => Alert.alert('Could not copy', copy))
      }
    >
      <Spread>
        <T role="rowSub">
          {label} · {copied ? 'Copied' : value}
        </T>
        <Icon name={copied ? 'check' : 'copy'} size={18} color={p.fg} />
      </Spread>
    </Pressable>
  )
}

function PaymentReview({ bill, address }: { bill: Bill; address: string }) {
  const review = useCredits(api, bill, address, LOCALE)
  const [show, setShow] = useState(false)
  if (review.loading || bill.status === 'paying' || bill.status === 'checking') return null
  const hasRefund = review.rows.some((row) => row.parts.some((part) => part.confirmed))
  const facts = [
    { label: 'Requested', value: review.requested },
    ...(review.extra ? [{ label: bill.status === 'paid' ? 'Extra received' : 'To review', value: review.extra }] : []),
  ]
  if (!review.held && !show)
    return (
      <View style={{ alignItems: 'center' }}>
        <TextButton onPress={() => setShow(true)}>
          {hasRefund ? 'Refund history' : review.rows.length ? 'Transfer history' : 'Check for another transfer'}
        </TextButton>
        {review.error ? <T role="bodySm">{review.error}</T> : null}
      </View>
    )
  return (
    <View style={{ gap: 14 }}>
      <Spread>
        <T role="title" accessibilityRole="header">
          {review.held ? 'Review transfers' : 'Transfers'}
        </T>
        <TextButton disabled={review.refreshing || review.waiting} onPress={review.refresh}>
          {review.refreshing ? 'Checking…' : 'Check now'}
        </TextButton>
      </Spread>
      <Facts rows={facts} />
      <T role="rowSub">
        {review.network} · {review.checked ? 'Checked ' + review.checked : 'Waiting for the first check'}
      </T>
      {review.error ? (
        <T role="bodySm" accessibilityLiveRegion="polite">
          {review.error}
        </T>
      ) : null}
      {review.rows.map((row) => (
        <Inset key={row.id} style={{ gap: 10 }}>
          <Spread>
            <T role="rowTitle" tnum>
              {row.amount}
            </T>
            <T role="rowSub" style={{ flexShrink: 1, textAlign: 'right' }}>
              {row.status === 'kept' ? 'Kept by you' : row.text}
            </T>
          </Spread>
          <T role="rowSub">From {row.from}</T>
          {row.parts.map((part, i) => (
            <TextButton
              key={part.id}
              label={'View transfer ' + (i + 1) + ' on Solana'}
              onPress={() => openLink(part.link)}
              style={{ paddingLeft: 0, minHeight: 40 }}
            >
              {part.date + ' · ' + part.amount + ' ↗\uFE0E'}
            </TextButton>
          ))}
          {row.status !== 'kept' && !row.selected
            ? row.parts.map((part, i) => (
                <RefundAction
                  key={part.id}
                  part={part}
                  bill={bill}
                  address={address}
                  index={row.parts.length > 1 ? i + 1 : null}
                />
              ))
            : null}
          {row.status === 'held' ? (
            <View style={{ gap: 4 }}>
              {row.selected ? <T role="bodySm">{row.note}</T> : null}
              <Button
                kind={row.selected ? 'primary' : 'plain'}
                busy={row.busy}
                disabled={row.disabled}
                onPress={row.select}
              >
                {row.selected ? 'Confirm' : row.action}
              </Button>
              {row.selected ? (
                <Button kind="plain" onPress={row.cancel}>
                  Go back
                </Button>
              ) : null}
            </View>
          ) : null}
        </Inset>
      ))}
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
    { label: 'Refund from', value: shortAddress(address) },
    ...(refund.fees
      ? [
          { label: 'Available', value: (hidden ? '••••' : refund.available) ?? '' },
          { label: 'Available for fees', value: (hidden ? '••••' : refund.sol) ?? '' },
          { label: 'Network fee', value: refund.fees },
          { label: 'Account setup', value: refund.rent ?? '' },
        ]
      : []),
  ]
  const p = useEmber()
  if (part.confirmed && part.refundLink && part.refundId) {
    const url = part.refundLink
    return (
      <View style={{ gap: 4 }}>
        <T role="rowSub">
          Returned on {refund.network} · Fee {part.refundFee}
        </T>
        {part.note ? <T role="rowSub">Private note · {part.note}</T> : null}
        <Button
          kind="secondary"
          href={{ pathname: '/r/[id]/refund/[refundId]', params: { id: bill.id, refundId: part.refundId } } as Href}
        >
          Refund receipt
        </Button>
        <Button kind="plain" trailing="arrow-up-right" onPress={() => openLink(url)}>
          View refund on Solana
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
          <T role="bodySm">{refund.network} · Goes back to the original sender. This can’t be undone.</T>
          <View style={{ gap: 4 }}>
            <T role="rowSub">Original sender</T>
            <T role="mono" selectable>
              {part.payer}
            </T>
          </View>
          <Facts rows={lines} />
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
              letterSpacing: 0,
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
  if (!r)
    return receipt.isPending ? (
      <BillScreen paper>
        <SkeletonRows />
      </BillScreen>
    ) : (
      <Closed
        glyph="receipt"
        title="Refund unavailable"
        text="We couldn’t load this refund receipt."
        dock={
          <>
            <Button onPress={() => void receipt.refetch()}>Retry</Button>
            <Button kind="plain" href={{ pathname: '/r/[id]', params: { id } }}>
              Open original bill
            </Button>
          </>
        }
      />
    )
  const proof = refundDetails(r, wallet?.cluster === r.cluster ? wallet.address : undefined, LOCALE)
  const url = canShare ? billUrl(id) + '/refund/' + refundId : ''
  return (
    <BillScreen
      cluster={r.cluster}
      paper
      dock={
        <>
          <ReceiptDock url={url} explorer={proof.explorer} what="refund receipt" />
          <Button kind="plain" href={{ pathname: '/r/[id]', params: { id } }}>
            Open original bill
          </Button>
        </>
      }
    >
      <ReceiptCard proof={proof} />
    </BillScreen>
  )
}
