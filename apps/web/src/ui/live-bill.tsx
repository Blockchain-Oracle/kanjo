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
  splitTotal,
  usdcAmount,
  type BillKind,
  type ClusterId,
  type Split,
} from '@kanjo/domain'
import type { IconName } from '@kanjo/tokens'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useState, type ComponentProps, type ReactNode } from 'react'

import { API_URL, api, queries, queryClient } from '@/lib/api'
import { billStore, useSplits } from '@/lib/bills'
import { LOCALE, setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { billUrl, useShare } from '@/lib/share'
import { useTransferWallet } from '@/lib/transfer-wallet'
import { useDesktop, useNow, useOnline, useWidth } from '@/lib/view'

import { Flag, Icon, KanjoMark, Logo } from './marks'
import { Amount, ClusterChip, CopyButton, Figure, PriceCredit, Row, SkeletonRows } from './parts'
import { QR } from './qr'
import { Screen } from './screen'
import { MainnetButton } from './preferences'
import { Sheet } from './sheet'
import { TestMoneyButton } from './test-money'

const PrivyPayment = lazy(() => import('@/wallets/privy').then((m) => ({ default: m.PrivyPayment })))

const sol = (lamports: string) => formatUnits(BigInt(lamports), 9) + ' SOL'
const inFiat = (bill: Bill) =>
  isFiatCurrency(bill.fiatCurrency) && bill.fiatMinor.length <= 14
    ? money(Number(bill.fiatMinor) / 100, bill.fiatCurrency, LOCALE)
    : lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)
const typeName = (bill: Bill) =>
  bill.kind === 'send' ? 'Direct transfer' : bill.kind === 'charge' ? 'Shop ticket' : 'Bill'

/** From 1200 px the bill and its review sit side by side, as on the design's web Pay. */
const useWide = () => useWidth() >= 1200

// ---------- pieces ----------

/**
 * Every state of a bill is one page: content, its actions, then the price credit. The actions are
 * docked on phones and follow the content on wider screens, and are mounted in one place only.
 */
function BillPage({
  cluster,
  title,
  named = false,
  tab,
  paper = false,
  dock,
  side,
  at,
  children,
}: {
  cluster?: ClusterId
  title: string
  /** Show the title at the top of the page on phones too. */
  named?: boolean
  tab?: ComponentProps<typeof Screen>['tab']
  paper?: boolean
  dock?: ReactNode
  side?: ReactNode
  at?: string
  children: ReactNode
}) {
  const desktop = useDesktop()
  const actions = desktop && dock ? <div className="bill-dock">{dock}</div> : null
  return (
    <Screen
      kind="pushed"
      title={title}
      quiet={!named}
      paper={paper}
      tab={tab}
      narrow={!side}
      actions={cluster ? <ClusterChip cluster={cluster} short /> : undefined}
      dock={desktop ? null : dock}
    >
      <div className={'bill-page ' + (side ? 'with-side' : 'desk-narrow') + (paper ? ' well' : '')}>
        <div className="bill-main">{children}</div>
        {side ? (
          <aside className="bill-side well">
            <div className="paper">{side}</div>
            {actions}
          </aside>
        ) : (
          actions
        )}
      </div>
      <p className="credit bill-credit">
        <PriceCredit at={at} locale={LOCALE} />
      </p>
    </Screen>
  )
}

export function Moment({
  glyph,
  title,
  tone = '',
  children,
}: {
  glyph: IconName
  title: string
  tone?: '' | 'paid'
  children: ReactNode
}) {
  return (
    <div className="moment">
      <span className={'moment-disc ' + tone}>
        <Icon name={glyph} size="lg" />
      </span>
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

export function Facts({ rows }: { rows: readonly { label: string; value: string; copy?: string }[] }) {
  return (
    <dl className="bill-facts">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>
            {row.value}
            {row.copy ? <CopyButton text={row.copy} label={'Copy ' + row.label.toLowerCase()} /> : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}

export function Line({
  lead,
  title,
  sub,
  end,
}: {
  lead: ReactNode
  title: ReactNode
  sub?: ReactNode
  end?: ReactNode
}) {
  return (
    <div className="bill-line">
      {lead}
      <span className="row-main">
        <span className="row-title">{title}</span>
        {sub ? <span className="row-sub">{sub}</span> : null}
      </span>
      {end ? <strong className="row-title tnum">{end}</strong> : null}
    </div>
  )
}

const FullAddress = ({ label, address }: { label: string; address: string }) => (
  <div>
    <p className="row-sub">{label}</p>
    <p className="mono bill-address">{address}</p>
  </div>
)

function BillHead({ name, bill, end }: { name: string; bill: Bill; end?: ReactNode }) {
  return (
    <div className="bill-head">
      <KanjoMark />
      <h2 className="row-title">{name}</h2>
      {end ??
        (isFiatCurrency(bill.fiatCurrency) ? (
          <span className="currency-chip">
            <Flag currency={bill.fiatCurrency} size={22} />
            {bill.fiatCurrency}
          </span>
        ) : null)}
    </div>
  )
}

function BillTotal({ bill, children }: { bill: Bill; children?: ReactNode }) {
  return (
    <div className="bill-figure">
      {isFiatCurrency(bill.fiatCurrency) && bill.fiatMinor.length <= 14 ? (
        <Amount value={Number(bill.fiatMinor) / 100} currency={bill.fiatCurrency} locale={LOCALE} />
      ) : (
        <Figure text={lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)} />
      )}
      {children ? <p>{children}</p> : null}
    </div>
  )
}

/** The last line of the review card on wide screens, right above the button that spends it. */
const Spend = ({ amount }: { amount: ReactNode }) => (
  <div className="spread bill-spend">
    <span>You spend</span>
    <strong className="row-title tnum">{amount}</strong>
  </div>
)

const RateBar = ({ progress }: { progress: number }) => (
  <progress className="rate-bar" aria-label="Rate lock remaining" max={1} value={progress} />
)

const PaidChip = ({ children }: { children: string }) => (
  <span className="chip chip-paid">
    <Icon name="check" size="sm" />
    {children}
  </span>
)

/** The payment button. A wallet made with Google signs through Privy, which draws its own. */
function Approve({
  payer,
  cluster,
  busy,
  disabled = busy,
  label,
  approve,
}: {
  payer: string
  cluster: ClusterId
  busy: boolean
  disabled?: boolean
  label: string
  approve: ComponentProps<typeof PrivyPayment>['approve']
}) {
  const { signTransfer, device } = useTransferWallet(cluster, payer)
  if (device?.via === 'privy')
    return (
      <Suspense fallback={<p className="body-sm">Opening your wallet…</p>}>
        <PrivyPayment payer={payer} cluster={cluster} busy={disabled} label={label} approve={approve} />
      </Suspense>
    )
  return (
    <button className="button" disabled={disabled} onClick={() => void approve?.(signTransfer)}>
      {busy ? <Icon name="spinner-gap" className="spin" /> : null}
      {label}
    </button>
  )
}

const HomeLink = ({ plain }: { plain?: boolean }) => (
  <Link className={plain ? 'button plain' : 'button'} to="/">
    Go to Home
  </Link>
)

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
    <BillPage cluster={bill?.cluster} title={bill ? typeName(bill) : 'Bill'} at={bill?.rateSourceAt} dock={dock}>
      {bill && bill.kind !== 'send' ? (
        <div className="paper">
          <BillHead name={bill.label || typeName(bill)} bill={bill} />
          <BillTotal bill={bill} />
        </div>
      ) : null}
      <Moment glyph={glyph} title={title}>
        {text}
      </Moment>
    </BillPage>
  )
}

function Checking({ bill, logo }: { bill: Bill; logo?: string | null }) {
  const send = bill.kind === 'send'
  return (
    <BillPage
      cluster={bill.cluster}
      tab={send ? undefined : 'pay'}
      title={typeName(bill)}
      at={bill.rateSourceAt}
      dock={
        <Link className="button" to="/activity">
          View Activity
        </Link>
      }
    >
      <Moment glyph="clock" title="Checking with Solana">
        Safe to close. Track it in Activity.
      </Moment>
      <div className="bill-inset">
        <Line
          lead={
            !send && isFiatCurrency(bill.fiatCurrency) ? (
              <Flag currency={bill.fiatCurrency} size={40} className="flag big" />
            ) : (
              <Logo src={logo} symbol="USDC" />
            )
          }
          title={bill.label || typeName(bill)}
          sub={'To ' + bill.recipient}
          end={send ? usdcAmount(bill.usdcBase) : inFiat(bill)}
        />
      </div>
    </BillPage>
  )
}

/** The bill settled while this page was watching it. The receipt is one click away. */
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
    <BillPage
      cluster={bill.cluster}
      paper
      tab={owner ? 'getpaid' : bill.kind === 'send' ? undefined : 'pay'}
      title={typeName(bill)}
      at={bill.rateSourceAt}
      dock={
        <>
          <button className="button" onClick={onReceipt}>
            See receipt
          </button>
          <HomeLink plain />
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
      <div className="paper snug">
        <BillHead
          name={bill.label || typeName(bill)}
          bill={bill}
          end={<PaidChip>{bill.kind === 'send' ? 'Sent' : 'Paid'}</PaidChip>}
        />
        <Line
          lead={
            <Logo
              src={moved.symbol === 'USDC' ? logo : moved.symbol === 'SOL' ? sol : undefined}
              symbol={moved.symbol}
            />
          }
          title={moved.symbol}
          sub={(owner ? 'Into ' : 'To ') + bill.recipient}
          end={(owner ? '+' : '−') + moved.amount}
        />
      </div>
    </BillPage>
  )
}

// ---------- the bill ----------

export function LiveBill({ id }: { id: string }) {
  const navigate = useNavigate()
  const device = useActiveWallet()
  const address = device?.address
  const rates = useQuery(queries.rates())
  const groups = useSplits()
  const logo = rates.data?.value.coins['usd-coin']?.image
  const signed = isSignedIn(address, useSession())
  const live = useLiveBill(api, API_URL, id, useNow(1000), useOnline(), signed ? address : undefined)
  const { bill, query } = live
  const { cluster, currency } = usePrefs()
  const [waited, setWaited] = useState(false)
  const [seen, setSeen] = useState(false)
  if (bill && bill.status !== 'paid' && !waited) setWaited(true)
  const url = billUrl(id)
  const sharing = useShare(
    bill?.kind === 'charge' ? 'Share ticket' : 'Share link',
    bill?.kind === 'charge' ? 'Copy ticket link' : 'Copy link',
  )

  if (!bill) {
    if (live.valid && query.isPending)
      return (
        <BillPage title="Bill">
          <SkeletonRows />
        </BillPage>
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
              <button className="button" onClick={() => void query.refetch()}>
                Retry
              </button>
              <HomeLink plain />
            </>
          ) : (
            <HomeLink />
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

  if (bill.status === 'paid')
    return waited && !seen ? (
      <Settled bill={bill} owner={owner && !send} logo={logo} onReceipt={() => setSeen(true)} />
    ) : (
      <Receipt bill={bill} address={mine} url={url}>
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
      void navigate({ to: kind === 'charge' ? '/charge' : '/request' })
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
              <Link className="button" to="/send">
                Back to Send
              </Link>
            ) : owner && group ? (
              // Asking again here would make a bill the split knows nothing about.
              <Link className="button" to="/split/$id" params={{ id: group.id }}>
                Back to the split
              </Link>
            ) : owner ? (
              <button className="button" onClick={renew}>
                {kind === 'charge' ? 'Charge again' : 'Ask again'}
              </button>
            ) : null}
            <HomeLink plain={send || owner} />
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
    <button className="button tonal" onClick={() => void query.refetch()}>
      Retry
    </button>
  )

  if (owner && !send)
    return (
      <BillPage
        cluster={bill.cluster}
        paper
        tab="getpaid"
        title={kind === 'charge' ? 'Your ticket' : 'Your bill'}
        at={bill.rateSourceAt}
        dock={
          <>
            {live.open ? (
              <button className="button" onClick={() => sharing.share(url)}>
                {sharing.label}
              </button>
            ) : offline ? (
              retry
            ) : approving ? (
              <Link className="button" to="/activity">
                View Activity
              </Link>
            ) : null}
            {live.open && signed ? cancelling : null}
          </>
        }
      >
        <div className="paper">
          <BillHead name={bill.label || typeName(bill)} bill={bill} />
          <BillTotal bill={bill}>{'You get ' + usdcAmount(bill.usdcBase)}</BillTotal>
          {live.open ? (
            <>
              <QR
                url={url}
                label={'Scan for ' + usdcAmount(bill.usdcBase) + ' on Solana ' + CLUSTERS[bill.cluster].label}
              />
              <div className="stack-xs">
                <p className="row-sub tnum">Rate fixed · {live.countdown} left</p>
                <RateBar progress={live.progress} />
              </div>
            </>
          ) : null}
        </div>
        {sharing.manual ? <p className="mono bill-address">{sharing.manual}</p> : null}
        <p className="row-sub">
          Paid into {device?.name && device.address === address ? device.name + ' · ' : ''}
          {bill.recipient}
        </p>
        {live.open && live.owner && mine ? <TestPayer bill={bill} /> : null}
        {live.owner && group ? <PartOfSplit split={group} /> : null}
        {approving ? (
          <Moment glyph="wallet" title="Payment in progress">
            Someone is approving it in their wallet. Your bill is still open.
          </Moment>
        ) : null}
        {offline ? <p className="body-sm">Couldn’t refresh this bill. Showing the last update.</p> : null}
        {bill.status === 'underpaid' && live.owner && mine && cluster === bill.cluster ? (
          <PaymentReview key={id + mine + cluster} bill={bill} address={mine} />
        ) : null}
        {live.error ? (
          <p className="body-sm" role="alert">
            {live.error}
          </p>
        ) : null}
      </BillPage>
    )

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
    <div className="bill-request">
      <BillHead name={(send ? 'Send to ' : 'Pay ') + bill.recipient} bill={bill} />
      <BillTotal bill={bill}>
        {[bill.label, estimate && 'About ' + estimate + ' for you'].filter(Boolean).join(' · ')}
      </BillTotal>
      <div className="spread row-sub tnum">
        <span>Recipient gets {usdcAmount(bill.usdcBase)}</span>
        {live.open ? <span className="nowrap">{live.countdown} left</span> : null}
      </div>
      {live.open ? <RateBar progress={live.progress} /> : null}
    </div>
  )
  const elsewhere = send ? cancelling : <PayElsewhere bill={bill} url={url} />
  if (checkingOwner)
    return (
      <PayerPage bill={bill} request={request}>
        <SkeletonRows count={2} />
      </PayerPage>
    )
  if (offline)
    return (
      <PayerPage bill={bill} request={request} dock={retry}>
        <p className="body-sm">Couldn’t refresh this bill. Reconnect before paying.</p>
      </PayerPage>
    )
  if (bill.status === 'underpaid')
    return (
      <Closed
        bill={bill}
        glyph="clock"
        title="Partly paid"
        text="A transfer arrived for less than the total. The person you’re paying can see it."
        dock={<HomeLink />}
      />
    )
  if (cluster !== bill.cluster)
    return (
      <PayerPage
        bill={bill}
        request={request}
        dock={
          bill.cluster === 'mainnet' ? (
            <MainnetButton />
          ) : (
            <button className="button" onClick={() => setPrefs({ cluster: 'devnet' })}>
              Switch to Devnet
            </button>
          )
        }
        more={elsewhere}
      >
        <p className="body-sm">
          {bill.cluster === 'devnet'
            ? 'This bill uses test money, on Devnet.'
            : 'This bill uses real money, on Solana Mainnet.'}
        </p>
      </PayerPage>
    )
  if (!mine || (send && !live.owner))
    return (
      <PayerPage
        bill={bill}
        head={send ? 'Connect to send' : 'Connect to pay'}
        request={request}
        dock={
          <Link className="button" to="/connect" search={{ then: '/r/' + id }}>
            Connect wallet
          </Link>
        }
        more={elsewhere}
      >
        <p className="body-sm">
          {send ? 'Connect the wallet this transfer leaves from.' : 'Connect the wallet you want to pay with.'}
          {!send && bill.cluster === 'devnet' ? ' You can use a free test wallet.' : ''}
        </p>
      </PayerPage>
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

/** The payer's side: the bill, then what to do about it. Wide screens put the second part beside it. */
function PayerPage({
  bill,
  head = bill.kind === 'send' ? 'Review send' : 'Review payment',
  request,
  main,
  dock,
  more,
  children,
}: {
  bill: Bill
  /** Names the panel on wide screens. */
  head?: string
  request: ReactNode
  /** Stays with the bill on wide screens (the Pay with list). */
  main?: ReactNode
  /** The main action: inside the review card on wide screens, docked on phones. */
  dock?: ReactNode
  /** The quiet action under it. */
  more?: ReactNode
  children?: ReactNode
}) {
  const wide = useWide()
  const send = bill.kind === 'send'
  return (
    <BillPage
      cluster={bill.cluster}
      tab={send ? undefined : 'pay'}
      title={send ? 'Send' : 'Pay a bill'}
      at={bill.rateSourceAt}
      dock={
        wide ? (
          more
        ) : (
          <>
            {dock}
            {more}
          </>
        )
      }
      side={
        wide ? (
          <>
            <h2 className="title">{head}</h2>
            <BillTotal bill={bill}>{bill.label}</BillTotal>
            {children}
            {dock}
          </>
        ) : undefined
      }
    >
      {request}
      {main}
      {wide ? null : children}
    </BillPage>
  )
}

/** On a bill that belongs to a split: the way back to everyone else's share. */
function PartOfSplit({ split }: { split: Split }) {
  return (
    <Row
      glyph="users-three"
      title="Part of a split"
      sub={[split.label, money(splitTotal(split) / 100, split.currency, LOCALE) + ' in all']
        .filter(Boolean)
        .join(' · ')}
      link={{ to: '/split/$id', params: { id: split.id } }}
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
    <div className="test-payer">
      <Row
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
        busy={ask.isPending}
        disabled={big || ask.isSuccess}
        onClick={() => ask.mutate()}
      />
    </div>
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
      <button className="button plain" disabled={disabled} onClick={() => setOpen(true)}>
        Cancel {what}
      </button>
      <Sheet open={open} title={'Cancel this ' + what + '?'} onClose={() => setOpen(false)}>
        <div className="bill-sheet">
          <p className="body-sm">
            {transfer ? 'Nothing has been sent. This review will close.' : 'The link will stop accepting payments.'}
          </p>
          <div>
            <button className="button" onClick={() => setOpen(false)}>
              {transfer ? 'Keep reviewing' : 'Keep open'}
            </button>
            <button
              className="button plain"
              onClick={() => {
                setOpen(false)
                cancel()
              }}
            >
              Cancel {what}
            </button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

function PayElsewhere({ bill, url }: { bill: Bill; url: string }) {
  const [open, setOpen] = useState(false)
  const link = solanaPayLink(API_URL, bill.id)
  const title = link ? 'Pay from another wallet' : 'Open on another device'
  return (
    <>
      <button className="button plain" onClick={() => setOpen(true)}>
        {title}
      </button>
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        <div className="bill-sheet">
          <p className="row-title tnum">
            {usdcAmount(bill.usdcBase)} · {CLUSTERS[bill.cluster].label}
          </p>
          <QR
            url={link ?? url}
            label={'Scan for ' + usdcAmount(bill.usdcBase) + ' on Solana ' + CLUSTERS[bill.cluster].label}
          />
          <p className="body-sm">
            {link
              ? 'Scan with a Solana Pay wallet. Confirm the recipient and network before approving.'
              : 'Scan in Kanjo to open the request.'}
          </p>
          {link ? (
            <a className="button" href={link}>
              Open wallet
            </a>
          ) : null}
        </div>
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
  const wide = useWide()
  const { hidden } = usePrefs()
  const { checkWallet } = useTransferWallet(cluster, payer)
  const { costs, approve, busy, message, submitted, options, short, needsSol, cover, refresh } = usePayment(
    api,
    bill,
    payer,
    hidden,
    checkWallet,
  )
  const [picked, setPicked] = useState(send || bill.status === 'paying')
  const [expanded, setExpanded] = useState(false)
  const [swap, setSwap] = useState<string | null>(null)
  const quote = costs.data
  const changed = !!quote && !options.length

  if (submitted) return <Checking bill={bill} logo={logo} />
  if (!quote || changed || costs.isError) {
    const failed = costs.isError || changed
    return (
      <PayerPage
        bill={bill}
        request={request}
        dock={
          failed ? (
            <button className="button" onClick={() => void costs.refetch()}>
              Retry
            </button>
          ) : null
        }
        more={elsewhere}
      >
        {failed ? (
          <p className="body-sm">
            {changed
              ? 'The payment details changed. Check the bill again.'
              : sayProblem(costs.error, 'Unable to check your balance and fees.')}
          </p>
        ) : (
          <SkeletonRows count={2} />
        )}
      </PayerPage>
    )
  }

  const then = '/r/' + id
  const due = usdcAmount(quote.due)
  const direct = options.find((o) => o.method === 'direct')
  const input = quote.activeRoute === 'swap' ? quote.activeMint : quote.activeRoute ? null : swap
  const notes = (
    <>
      {short ? (
        <p className="body-sm">
          {short}{' '}
          <button className="link" onClick={refresh}>
            Check again
          </button>
        </p>
      ) : null}
      {message || problem ? (
        <p className="body-sm" role="status">
          {message || problem}
        </p>
      ) : null}
    </>
  )
  // What a short wallet can do next: test money on Devnet, SOL or a card on Mainnet.
  const top = !short ? null : cluster === 'devnet' ? (
    <TestMoneyButton then={then} />
  ) : needsSol || send ? (
    <Link className="button" to="/receive">
      {needsSol ? 'Receive SOL' : 'Receive USDC'}
    </Link>
  ) : (
    <Link className="button" to="/card" search={{ request: id }}>
      Add money by card
    </Link>
  )

  // A swap's cost only exists after selection, so what can pay now comes first.
  const rank = (option: (typeof options)[number]) => (!option.enabled ? 2 : option.method === 'direct' && short ? 1 : 0)
  const ranked = [...options].sort((a, b) => rank(a) - rank(b))
  // Keep the USDC route in view even when several funded swaps rank above it.
  const at = ranked.findIndex((option) => option.method === 'direct')
  const count = wide ? 6 : 3
  const visible =
    expanded || ranked.length <= count
      ? ranked
      : at >= count
        ? [...ranked.slice(0, count - 1), ranked[at]!]
        : ranked.slice(0, count)
  const list =
    send || quote.activeRoute ? null : (
      <section>
        <div className="spread pay-with">
          <h2 className="title">Pay with</h2>
          {options.length > count ? (
            <button className="text-button" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show fewer' : 'All assets (' + options.length + ')'}
            </button>
          ) : wide ? (
            <span className="row-sub">Balance and cost</span>
          ) : null}
        </div>
        <div role="radiogroup" aria-label="Pay with">
          {visible.map((o) => {
            const usdc = o.method === 'direct'
            const selected = usdc ? !input && !short : o.mint === input
            return (
              <button
                key={o.key}
                type="button"
                className="pay-option"
                role="radio"
                aria-checked={selected}
                data-unable={!o.enabled || (usdc && !!short)}
                disabled={busy || !o.enabled}
                onClick={() => setSwap(usdc ? null : o.mint)}
              >
                <Logo src={o.symbolImage} symbol={o.symbol} />
                <span className="row-main">
                  <span className="row-title">{o.symbol}</span>
                  <span className="row-sub tnum">Balance {o.balance}</span>
                </span>
                <span className="row-end">
                  {usdc ? <span className="row-title tnum">{due}</span> : null}
                  {!usdc || short ? <span className="row-sub">{o.label}</span> : null}
                </span>
                <span className="radio">
                  <Icon name="check" />
                </span>
              </button>
            )
          })}
        </div>
      </section>
    )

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
        back={quote.activeRoute || wide ? null : () => setSwap(null)}
        frame={(review, dock) =>
          wide ? (
            <PayerPage bill={bill} request={request} main={list} dock={dock} more={elsewhere}>
              {review}
            </PayerPage>
          ) : (
            <BillPage cluster={cluster} named tab="pay" title="Review payment" at={bill.rateSourceAt} dock={dock}>
              <BillTotal bill={bill}>{'Recipient gets ' + usdcAmount(bill.usdcBase)}</BillTotal>
              {review}
            </BillPage>
          )
        }
      />
    )

  const approveButton = (
    <Approve
      payer={payer}
      cluster={cluster}
      busy={busy}
      label={bill.status === 'paying' ? 'Resume approval' : (send ? 'Send ' : 'Pay ') + usdcAmount(bill.usdcBase)}
      approve={(sign) =>
        approve((bytes) => {
          checkWallet()
          return sign(bytes)
        })
      }
    />
  )
  const review = (
    <>
      {wide ? null : (
        <div className="bill-inset">
          {send ? (
            <Line
              lead={<span className="avatar">{quote.recipient.slice(0, 1)}</span>}
              title={bill.recipient}
              sub="Recipient"
            />
          ) : (
            <Line
              lead={<Logo src={logo} symbol="USDC" />}
              title="You spend"
              sub={'Balance ' + (direct?.balance ?? '')}
              end={due}
            />
          )}
        </div>
      )}
      <Facts
        rows={[
          { label: 'From', value: shortAddress(payer) },
          { label: 'Network', value: 'Solana ' + CLUSTERS[cluster].label },
          { label: 'Network fee', value: sol(quote.feeLamports) },
          { label: 'New USDC account', value: sol(quote.rentLamports) },
          { label: 'Your network costs', value: sol(quote.sponsor ? '0' : quote.totalLamports) },
        ]}
      />
      {cover ? <p className="row-sub">{cover}</p> : null}
      <FullAddress label="Full recipient address" address={quote.recipient} />
      {send ? <p className="row-sub">Only the recipient can return a completed transfer.</p> : null}
      {wide ? <Spend amount={due} /> : null}
    </>
  )

  if (wide)
    return (
      <PayerPage bill={bill} request={request} main={list} dock={top ?? approveButton} more={elsewhere}>
        {review}
        {notes}
      </PayerPage>
    )
  if (!picked)
    return (
      <PayerPage
        bill={bill}
        request={request}
        main={list}
        dock={
          top ?? (
            <button className="button" onClick={() => setPicked(true)}>
              Review {due}
            </button>
          )
        }
        more={elsewhere}
      >
        <p className="row-sub tnum">Network fee · {sol(quote.sponsor ? '0' : quote.totalLamports)}</p>
        {cover ? <p className="row-sub">{cover}</p> : null}
        {notes}
      </PayerPage>
    )
  return (
    <BillPage
      cluster={cluster}
      named
      tab={send ? undefined : 'pay'}
      title={send ? 'Review send' : 'Review payment'}
      at={bill.rateSourceAt}
      dock={
        <>
          {top ?? approveButton}
          {send ? (
            elsewhere
          ) : bill.status === 'paying' || quote.activeRoute ? null : (
            <button className="button plain" disabled={busy} onClick={() => setPicked(false)}>
              Change token
            </button>
          )}
        </>
      }
    >
      {send ? (
        <div className="bill-figure">
          <Figure text={usdcAmount(bill.usdcBase)} />
          <p>About {inFiat(bill)}</p>
        </div>
      ) : (
        <BillTotal bill={bill}>{'Recipient gets ' + usdcAmount(bill.usdcBase)}</BillTotal>
      )}
      {review}
      {progress == null ? null : (
        <div className="stack-xs">
          <p className="row-sub tnum">Direct transfer · {left}</p>
          <RateBar progress={progress} />
        </div>
      )}
      {notes}
    </BillPage>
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
  frame,
}: {
  mint: string
  balance?: string
  bill: Bill
  payer: string
  logo?: string | null
  recipient: string
  back: (() => void) | null
  frame: (review: ReactNode, dock: ReactNode) => ReactNode
}) {
  const { checkWallet } = useTransferWallet(bill.cluster, payer)
  const swap = useSwapPayment(api, bill, payer, recipient, mint, queries, useNow(1000), checkWallet)
  const wide = useWide()
  const [route, setRoute] = useState(false)
  const coins = useQuery(queries.rates()).data?.value.coins
  const symbol = swap.details?.symbol ?? 'SOL'
  if (swap.submitted) return <Checking bill={bill} logo={logo} />
  return frame(
    <>
      {swap.quote ? (
        <>
          {wide ? null : (
            <div className="bill-inset">
              <Line
                lead={<Logo src={swap.details?.image ?? coins?.solana?.image} symbol={symbol} />}
                title="You spend"
                sub={balance ? 'Balance ' + balance : symbol}
                end={swap.lines[1]?.[1]}
              />
            </div>
          )}
          <Facts rows={swap.lines.slice(2).map(([label, value]) => ({ label, value }))} />
          {swap.recipient ? <FullAddress label="Full recipient address" address={swap.recipient} /> : null}
          <button type="button" className="row flush" onClick={() => setRoute(true)}>
            <span className="row-main">
              <span className="row-title">Route and price</span>
              <span className="row-sub">{swap.route}</span>
            </span>
            <span />
            <Icon name="caret-right" className="chev" />
          </button>
          <p className="row-sub tnum">{swap.countdown}</p>
          {wide ? <Spend amount={swap.lines[1]?.[1]} /> : null}
        </>
      ) : swap.message ? null : (
        <SkeletonRows count={2} />
      )}
      {swap.message ? (
        <p className="body-sm" role="status">
          {swap.message}
        </p>
      ) : null}
      <Sheet open={route} title={symbol + ' to USDC'} onClose={() => setRoute(false)}>
        <div className="bill-sheet">
          <p className="row-title">{swap.route}</p>
          {swap.details ? (
            <>
              {swap.details.issuer ? (
                <p className="body-sm">Tokenized asset · Issued by {swap.details.issuer}</p>
              ) : null}
              <p className="mono-sm bill-address">{swap.details.input}</p>
              <p className="row-sub">{swap.details.venues.join(' · ')}</p>
              {swap.details.marks.map((pool, i) => (
                <p className="row-sub pool-line" key={i}>
                  <Logo src={pool.base} symbol={pool.name} size="xs" />
                  <Logo src={pool.quote} symbol="USDC" size="xs" />
                  {pool.name}
                  {pool.liquidity != null
                    ? ' · $' + Math.round(pool.liquidity).toLocaleString(LOCALE) + ' liquidity'
                    : ''}
                </p>
              ))}
            </>
          ) : null}
          {swap.impact ? <p className="body-sm">{swap.impact}</p> : null}
          {swap.comparison ? (
            <p className="body-sm">
              {bill.cluster === 'devnet' ? 'Test rate · ' : ''}
              {swap.comparison}
            </p>
          ) : null}
          <p className="credit">
            <PriceCredit at={swap.at} locale={LOCALE} />
          </p>
          <button className="button" onClick={() => setRoute(false)}>
            Back to review
          </button>
        </div>
      </Sheet>
    </>,
    <>
      {swap.needsSol && bill.cluster === 'devnet' ? (
        <TestMoneyButton then={'/r/' + bill.id} />
      ) : swap.canRefresh && (swap.blocked || !swap.quote) ? (
        <button className="button" onClick={swap.refresh}>
          Refresh quote
        </button>
      ) : swap.quote ? (
        <Approve
          payer={payer}
          cluster={bill.cluster}
          busy={swap.busy}
          disabled={swap.blocked}
          label={swap.label}
          approve={swap.approve}
        />
      ) : null}
      {back ? (
        <button className="button plain" onClick={back} disabled={swap.busy}>
          Change token
        </button>
      ) : null}
    </>,
  )
}

// ---------- receipts ----------

function ReceiptDock({ url, explorer, what = 'receipt' }: { url: string; explorer: string; what?: string }) {
  const { share, label, manual } = useShare('Share ' + what, 'Copy ' + what + ' link')
  return (
    <>
      <button className="button" onClick={() => share(url)}>
        {label}
      </button>
      {manual ? <p className="mono bill-address">{manual}</p> : null}
      <a className="button plain" href={explorer} target="_blank" rel="noreferrer">
        View on Solana
        <Icon name="arrow-up-right" />
      </a>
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
      <BillPage cluster={bill.cluster} paper title="Receipt">
        <SkeletonRows />
      </BillPage>
    ) : (
      <Closed
        bill={bill}
        glyph="receipt"
        title="Receipt unavailable"
        text="The payment is complete. We couldn’t load its details."
        dock={
          <button className="button" onClick={() => void receipt.refetch()}>
            Retry
          </button>
        }
      />
    )
  const proof = receiptDetails(r, address, LOCALE)
  const inBillMoney =
    r.kind !== 'send' && !r.acceptedByRecipient && isFiatCurrency(r.fiatCurrency) && r.fiatMinor.length <= 14
  return (
    <BillPage
      cluster={bill.cluster}
      paper
      tab="activity"
      title="Receipt"
      at={bill.rateSourceAt}
      dock={<ReceiptDock url={url} explorer={proof.explorer} />}
    >
      <ReceiptCard label={bill.label} proof={proof} total={inBillMoney ? <BillTotal bill={bill} /> : undefined} />
      {children}
    </BillPage>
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
    <div className="paper">
      <div className="bill-head ruled">
        <KanjoMark />
        <h2 className="row-title">{refund ? 'Refund' : own ? 'Your copy' : 'Receipt'}</h2>
        <PaidChip>{refund ? 'Returned' : proof.type === 'Direct transfer' ? 'Sent' : 'Paid'}</PaidChip>
      </div>
      <div className="bill-figure">
        {total ?? <Figure text={proof.amount} />}
        <p>{[label, total ? proof.type : proof.fiat].filter(Boolean).join(' · ')}</p>
      </div>
      <Facts
        rows={[
          { label: own ? proof.primary : 'Recipient got', value: proof.amount },
          { label: proof.party, value: shortAddress(proof.other), copy: proof.other },
          ...proof.rows,
        ]}
      />
      <div className="receipt-proof">
        {proof.parts.length > 1
          ? proof.parts.map((part, i) => (
              <a key={part.signature} href={part.link} target="_blank" rel="noreferrer">
                Transfer {i + 1} · {part.amount}
                <Icon name="arrow-up-right" />
              </a>
            ))
          : null}
        {proof.proof.map((row) => (
          <CopyProof key={row.label} {...row} />
        ))}
      </div>
    </div>
  )
}

function CopyProof({ label, value, copy }: { label: string; value: string; copy: string }) {
  const [state, setState] = useState<'copied' | 'manual' | null>(null)
  if (state === 'manual')
    return (
      <input
        aria-label={label}
        className="mono"
        value={copy}
        readOnly
        autoFocus
        onFocus={(event) => event.target.select()}
      />
    )
  return (
    <button
      type="button"
      aria-label={'Copy ' + label.toLowerCase()}
      title={copy}
      onClick={() =>
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(copy))
          .then(
            () => setState('copied'),
            () => setState('manual'),
          )
      }
    >
      {label} · {state === 'copied' ? 'Copied' : value}
      <Icon name={state === 'copied' ? 'check' : 'copy'} />
    </button>
  )
}

function PaymentReview({ bill, address }: { bill: Bill; address: string }) {
  const review = useCredits(api, bill, address, LOCALE)
  const [show, setShow] = useState(false)
  if (review.loading || bill.status === 'paying' || bill.status === 'checking') return null
  const hasRefund = review.rows.some((row) => row.parts.some((part) => part.confirmed))
  if (!review.held && !show)
    return (
      <div className="bill-more">
        <button className="text-button" onClick={() => setShow(true)}>
          {hasRefund ? 'Refund history' : review.rows.length ? 'Transfer history' : 'Check for another transfer'}
        </button>
        {review.error ? <p className="body-sm">{review.error}</p> : null}
      </div>
    )
  return (
    <section className="bill-main">
      <div className="spread">
        <h2 className="title">{review.held ? 'Review transfers' : 'Transfers'}</h2>
        <button className="text-button" disabled={review.refreshing || review.waiting} onClick={review.refresh}>
          {review.refreshing ? 'Checking…' : 'Check now'}
        </button>
      </div>
      <Facts
        rows={[
          { label: 'Requested', value: review.requested },
          ...(review.extra
            ? [{ label: bill.status === 'paid' ? 'Extra received' : 'To review', value: review.extra }]
            : []),
        ]}
      />
      <p className="row-sub">
        {review.network} · {review.checked ? 'Checked ' + review.checked : 'Waiting for the first check'}
      </p>
      {review.error ? (
        <p className="body-sm" role="alert">
          {review.error}
        </p>
      ) : null}
      {review.rows.map((row) => (
        <div className="bill-inset held" key={row.id}>
          <div className="spread">
            <strong className="row-title tnum">{row.amount}</strong>
            <span className="row-sub">{row.status === 'kept' ? 'Kept by you' : row.text}</span>
          </div>
          <p className="row-sub">From {row.from}</p>
          {row.parts.map((part, i) => (
            <a
              className="held-part"
              key={part.id}
              href={part.link}
              target="_blank"
              rel="noreferrer"
              aria-label={'View transfer ' + (i + 1) + ' on Solana'}
            >
              {part.date + ' · ' + part.amount}
              <Icon name="arrow-up-right" />
            </a>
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
            <div>
              {row.selected ? <p className="body-sm">{row.note}</p> : null}
              <button className={row.selected ? 'button' : 'button plain'} disabled={row.disabled} onClick={row.select}>
                {row.busy ? 'Saving…' : row.selected ? 'Confirm' : row.action}
              </button>
              {row.selected ? (
                <button className="button plain" onClick={row.cancel}>
                  Go back
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
    </section>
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
  const { checkWallet } = useTransferWallet(cluster, address)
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
  if (part.confirmed && part.refundLink && part.refundId)
    return (
      <div>
        <p className="row-sub">
          Returned on {refund.network} · Fee {part.refundFee}
        </p>
        {part.note ? <p className="row-sub bill-address">Private note · {part.note}</p> : null}
        <Link
          className="button secondary"
          to="/r/$id/refund/$refundId"
          params={{ id: bill.id, refundId: part.refundId }}
        >
          Refund receipt
        </Link>
        <a className="button plain" href={part.refundLink} target="_blank" rel="noreferrer">
          View refund on Solana
          <Icon name="arrow-up-right" />
        </a>
      </div>
    )
  if (part.sent)
    return (
      <p className="body-sm" role="status">
        Checking the {part.amount} refund on {refund.network}…
      </p>
    )
  return (
    <>
      <button className="button secondary" onClick={refund.show}>
        {label}
      </button>
      <Sheet open={refund.open} locked={refund.busy} onClose={refund.close} title="Review refund">
        <div className="bill-sheet">
          <Figure text={part.amount} />
          <p className="body-sm">{refund.network} · Goes back to the original sender. This can’t be undone.</p>
          <FullAddress label="Original sender" address={part.payer} />
          <Facts rows={lines} />
          {refund.loading ? (
            <p className="body-sm" role="status">
              Checking costs…
            </p>
          ) : null}
          <input
            className="bill-field"
            aria-label="Private note"
            placeholder="Private note (optional)"
            value={refund.note}
            maxLength={120}
            disabled={refund.locked}
            onChange={(event) => refund.setNote(event.target.value)}
          />
          {refund.problem ? (
            <>
              <p className="body-sm" role="alert">
                {refund.problem}
              </p>
              <button className="button secondary" onClick={refund.refresh}>
                Check again
              </button>
            </>
          ) : null}
          <Approve
            payer={address}
            cluster={cluster}
            busy={refund.busy}
            disabled={refund.blocked}
            label={refund.label}
            approve={(sign) => refund.approve(sign, checkWallet)}
          />
        </div>
      </Sheet>
    </>
  )
}

export function RefundReceipt({ id, refundId }: { id: string; refundId: string }) {
  const receipt = useRefundReceipt(api, id, refundId)
  const r = receipt.data
  const wallet = useActiveWallet()
  const original = (
    <Link className="button plain" to="/r/$id" params={{ id }}>
      Open original bill
    </Link>
  )
  if (!r)
    return receipt.isPending ? (
      <BillPage paper title="Refund receipt">
        <SkeletonRows />
      </BillPage>
    ) : (
      <Closed
        glyph="receipt"
        title="Refund unavailable"
        text="We couldn’t load this refund receipt."
        dock={
          <>
            <button className="button" onClick={() => void receipt.refetch()}>
              Retry
            </button>
            {original}
          </>
        }
      />
    )
  const proof = refundDetails(r, wallet?.cluster === r.cluster ? wallet.address : undefined, LOCALE)
  return (
    <BillPage
      cluster={r.cluster}
      paper
      tab="activity"
      title="Refund receipt"
      dock={
        <>
          <ReceiptDock url={billUrl(id) + '/refund/' + refundId} explorer={proof.explorer} what="refund receipt" />
          {original}
        </>
      }
    >
      <ReceiptCard proof={proof} />
    </BillPage>
  )
}
