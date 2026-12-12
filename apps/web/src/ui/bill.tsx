import { QR } from './qr'
import { findWallet, standardWallet } from '@/wallets/standard'
import { useQuery } from '@tanstack/react-query'
import { Sheet } from './sheet'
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
import { Link, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useState } from 'react'
import { api, queries, API_URL } from '@/lib/api'
import { billStore } from '@/lib/bills'
import { prefs, useActiveWallet, LOCALE, usePrefs, setPrefs } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useNow, useOnline } from '@/lib/view'
import { Logo, Flag, Icon } from './marks'
import { ClusterChip, PriceCredit } from './parts'
import { Screen } from './screen'

const PrivyPayment = lazy(() => import('@/wallets/privy').then((m) => ({ default: m.PrivyPayment })))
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
export function ReceivingSummary({ kind }: { kind: BillKind }) {
  const b = useEntry(kind)
  return (
    <>
      <div className="bill-card">
        <div className="spread">
          <span>{kind === 'request' ? 'Request' : 'Charge'}</span>
          <strong>
            <Flag currency={b.draft.currency} size={18} />{' '}
            {money(Number(b.draft.amount.replace(',', '.')), b.draft.currency, LOCALE, { currencyDisplay: 'narrowSymbol' })}{' '}
            {b.draft.currency}
          </strong>
        </div>
        <div className="spread">
          <span>Receive</span>
          <strong>{b.quote ? b.quote + ' USDC' : 'Estimate unavailable'}</strong>
        </div>
        <div className="credit">
          Estimated amount
          <PriceCredit at={b.at} locale={LOCALE} />
        </div>
      </div>
      <h2 className="title">Choose a wallet</h2>
      <p className="body-sm">Sign in with the wallet that will receive this payment. Connecting won’t send money.</p>
    </>
  )
}
export function BillEntry({ kind }: { kind: BillKind }) {
  const navigate = useNavigate()
  const b = useEntry(kind)
  const charge = kind === 'charge',
    route = charge ? '/charge' : '/request'
  const open = (id: string) => void navigate({ to: '/r/$id', params: { id } })
  const setup = () => void navigate({ to: '/connect', search: { then: route } })
  const { amount, currency, label } = b.draft
  return (
    <Screen
      kind="pushed"
      title={b.ready ? 'Receiving wallet' : charge ? 'Charge' : 'Request'}
      actions={<ClusterChip cluster={b.cluster} short />}
      narrow
      dock={
        <button className="button" disabled={b.disabled} onClick={() => void b.submit(setup, open)}>
          {b.busy ? 'Creating…' : b.action}
        </button>
      }
    >
      <div className="stack-sm desk-narrow bill">
        <div className="segmented">
          {(['request', 'charge'] as const).map((k) => (
            <Link key={k} className="segment" aria-pressed={k === kind} to={k === 'request' ? '/request' : '/charge'} replace>
              {k === 'request' ? 'Request' : 'Charge'}
            </Link>
          ))}
        </div>
        <div className="spread">
          <label className="body-sm" htmlFor="bill-amount">
            {charge ? 'Customer pays' : 'You ask for'}
          </label>
          <label className="bill-select">
            <Flag currency={currency} size={22} />
            <select
              aria-label="Request currency"
              value={currency}
              disabled={b.busy}
              onChange={(e) => {
                const c = e.target.value
                if (isFiatCurrency(c)) b.edit({ currency: c })
              }}
            >
              {FIAT_CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <input
          id="bill-amount"
          className="bill-amount"
          data-long={amount.length > 8}
          placeholder="0"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          disabled={b.busy}
          onChange={(e) => b.edit({ amount: e.target.value })}
        />
        <div aria-live="polite" className="bill-rate">
          {b.message ? (
            <div>
              {b.message}{' '}
              {!b.price.isFetching ? (
                <button className="text-button" onClick={() => void b.price.refetch()}>
                  Retry
                </button>
              ) : null}
            </div>
          ) : b.quote ? (
            <>
              <strong>≈ {b.quote} USDC</strong>
              <p>Fixed for 15 minutes once created</p>
            </>
          ) : (
            <span>1 USDC ≈ {b.rate ? money(Number(b.rate), currency, LOCALE) : '—'}</span>
          )}
          <div className="credit">
            <PriceCredit at={b.at} stale={!b.available} locale={LOCALE} />
          </div>
        </div>
        <input
          className="bill-note"
          aria-label={charge ? 'Order or table' : 'Add a note'}
          placeholder={charge ? 'Order or table (optional)' : 'Add a note (optional)'}
          maxLength={100}
          value={label}
          disabled={b.busy}
          onChange={(e) => b.edit({ label: e.target.value })}
        />
        {label ? <p className="body-sm">This note is public.</p> : null}
        {b.ready ? (
          <div className="bill-card">
            <strong>Receive USDC in this wallet</strong>
            <span className="bill-address">{b.address}</span>
            <Link className="text-button" to="/connect" search={{ then: route }}>
              Use another wallet
            </Link>
          </div>
        ) : (
          <>
            <div className="spread body-sm">{b.address ? 'Pays into ' + b.destination : b.destination}</div>
            <div className="keypad">
              {Array.from('123456789.0⌫').map((n) => (
                <button
                  key={n}
                  type="button"
                  className="key"
                  aria-label={n === '⌫' ? 'Delete last digit' : n}
                  disabled={b.busy}
                  onClick={() => b.digit(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </>
        )}
        {b.problem ? <p role="alert">{b.problem}</p> : null}
        {b.verified ? (
          <button className="button secondary" disabled={b.busy} onClick={() => b.setShowRecent(true)}>
            Recent {kind}s
          </button>
        ) : null}
        {charge && (
          <Link className="button tonal" to="/counters">
            Counters and open charges
          </Link>
        )}
        {b.previous ? (
          <Link className="text-button" to="/r/$id" params={{ id: b.previous }}>
            View last {kind}
          </Link>
        ) : null}
      </div>
      <Sheet open={b.showRecent} onClose={() => b.setShowRecent(false)} title={charge ? 'Recent charges' : 'Recent requests'}>
        <div className="stack-sm">
          <p className="body-sm">Reuse the amount and note at a fresh rate. You’ll confirm the receiving wallet again.</p>
          {b.recent.isError ? (
            <button type="button" className="button secondary" onClick={() => void b.recent.refetch()}>
              Retry recent {kind}s
            </button>
          ) : b.recent.isPending ? (
            <p>Loading…</p>
          ) : !b.recent.data.items.length ? (
            <p>No {kind}s yet on this network.</p>
          ) : (
            b.recent.data.items.map((item) => (
              <div className="bill-card" key={item.id}>
                <strong>{lockedFiat(item.fiatMinor, item.fiatCurrency, LOCALE)}</strong>
                {item.label ? <p className="bill-address">{item.label}</p> : null}
                <p className="body-sm">
                  {statusText[item.status]} · {new Date(item.createdAt).toLocaleString(LOCALE)}
                </p>
                <div className="spread wrap">
                  <button
                    className="button secondary small"
                    onClick={() => {
                      b.setShowRecent(false)
                      open(item.id)
                    }}
                  >
                    View
                  </button>
                  <button className="button small" onClick={() => b.reuse(item)}>
                    Use as template
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Sheet>
    </Screen>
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
  const [external, setExternal] = useState(false)
  const payLink = solanaPayLink(API_URL, id)
  const navigate = useNavigate()
  const [shareText, setShareText] = useState('')
  const [confirm, setConfirm] = useState(false)
  const { cluster } = usePrefs()
  const url = location.origin + '/r/' + id
  if (!bill)
    return (
      <Screen kind="pushed" title="Request" narrow>
        <div className="stack-sm desk-narrow">
          <p>
            {!live.valid
              ? 'This link is incomplete.'
              : query.isPending
                ? 'Opening request…'
                : sayProblem(query.error, 'Could not open this request.')}
          </p>
          {query.isError ? (
            <button className="button" onClick={() => void query.refetch()}>
              Retry
            </button>
          ) : null}
        </div>
      </Screen>
    )
  const kind = bill.kind === 'charge' ? 'charge' : 'request'
  const store = billStore(bill.cluster, kind)
  const last = store.get().last
  const qrLabel = 'Scan for ' + usdcAmount(bill.usdcBase) + ' on Solana ' + CLUSTERS[bill.cluster].label
  const owner = live.owner || (bill.kind !== 'send' && !!address && last?.address === address && last.id === bill.id)
  const checkingOwner = signed && live.ownership.isPending
  const checkout =
    !owner &&
    !checkingOwner &&
    !!address &&
    signed &&
    device?.cluster === cluster &&
    cluster === bill.cluster &&
    !query.isError &&
    (live.open || (bill.status === 'paying' && !bill.submitted))
  const settling = bill.status === 'checking' || (bill.status === 'paying' && bill.submitted)
  if (bill.kind === 'send' && bill.status !== 'paid') {
    const sending = bill.status === 'checking' || bill.submitted
    const review = live.open || (bill.status === 'paying' && !bill.submitted)
    const show =
      review && !query.isError && !sending && owner && address && signed && device?.cluster === cluster && cluster === bill.cluster
    return (
      <Screen
        kind="pushed"
        title={review ? 'Review send' : 'Transfer'}
        narrow={!show}
        actions={<ClusterChip cluster={bill.cluster} short />}
      >
        <div className={show ? 'checkout-layout bill' : 'stack-sm desk-narrow bill'}>
          <div className="stack-sm checkout-summary">
            <h2 className="title">
              {sending
                ? 'Verifying the transfer'
                : review
                  ? 'You send'
                  : bill.status === 'expired'
                    ? 'Review expired'
                    : bill.status === 'cancelled'
                      ? 'Transfer cancelled'
                      : 'Checking transfer…'}
            </h2>
            <div className="bill-transfer">
              <Logo src={logo} symbol="USDC" />
              <div className="bill-total">{usdcAmount(bill.usdcBase)}</div>
            </div>
            <p className="body-sm">
              About {lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)} · {CLUSTERS[bill.cluster].label}
            </p>
            <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />
            {show && <p>Check the full address before approving. Only the recipient can return a completed transfer.</p>}
          </div>
          <div className="stack-sm checkout-method">
            {query.isError ? (
              <button className="button secondary" onClick={() => void query.refetch()}>
                Retry transfer check
              </button>
            ) : sending ? (
              <>
                <p>Check Activity for confirmation before starting another transfer.</p>
                <Link className="button secondary" to="/activity">
                  View activity
                </Link>
              </>
            ) : review ? (
              cluster !== bill.cluster ? (
                <button className="button" onClick={() => setPrefs({ cluster: bill.cluster })}>
                  Switch to {CLUSTERS[bill.cluster].label}
                </button>
              ) : checkingOwner ? (
                <p>Checking wallet…</p>
              ) : !show || !address ? (
                <Link className="button" to="/connect" search={{ then: '/r/' + id }}>
                  Choose the sending wallet
                </Link>
              ) : (
                <>
                  <ReviewCosts key={id + address + cluster} bill={bill} payer={address} />
                  {live.open && (
                    <button
                      className="button secondary"
                      disabled={live.busy}
                      onClick={() => (confirm ? void live.cancel() : setConfirm(true))}
                    >
                      {confirm ? 'Confirm cancellation' : 'Cancel transfer'}
                    </button>
                  )}
                  {confirm && live.open && (
                    <button className="button tonal" onClick={() => setConfirm(false)}>
                      Keep reviewing
                    </button>
                  )}
                </>
              )
            ) : (
              <Link className="button secondary" to="/send">
                Return to Send
              </Link>
            )}
            {live.error && <p role="alert">{live.error}</p>}
          </div>
        </div>
      </Screen>
    )
  }
  const renew = () => {
    if (!isFiatCurrency(bill.fiatCurrency)) return
    store.set({ ...blankDraft(bill.fiatCurrency), amount: formatUnits(BigInt(bill.fiatMinor), 2), label: bill.label ?? '', last })
    setPrefs({ cluster: bill.cluster })
    void navigate({ to: kind === 'charge' ? '/charge' : '/request' })
  }
  async function share() {
    try {
      if (navigator.share) await navigator.share({ url })
      else {
        await navigator.clipboard.writeText(url)
        setShareText('Link copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setShareText(url)
    }
  }
  return (
    <Screen
      kind="pushed"
      title={bill.status === 'paid' ? 'Receipt' : kind === 'charge' ? 'Charge' : 'Request'}
      narrow={!checkout}
      actions={<ClusterChip cluster={bill.cluster} short />}
      dock={
        owner && live.open ? (
          <button className="button" onClick={() => void share()}>
            {typeof navigator.share === 'function' ? 'Share link' : 'Copy link'}
          </button>
        ) : null
      }
    >
      <div className={checkout ? 'checkout-layout bill' : 'stack-sm desk-narrow bill'}>
        <div className={checkout ? 'stack-sm checkout-summary' : 'bill-contents'}>
          {bill.status === 'paid' ? (
            <Receipt bill={bill} share={share} logo={logo} address={signed && device?.cluster === bill.cluster ? address : undefined} />
          ) : (
            <>
              <h2 className="title">
                {bill.status === 'paying' && bill.submitted
                  ? 'Payment submitted'
                  : live.open && !owner && !checkingOwner
                    ? 'Review payment'
                    : live.open || bill.status !== 'open'
                      ? bill.status === 'underpaid'
                        ? 'Partial payment · Amount requested'
                        : statusText[bill.status]
                      : 'Checking status…'}
              </h2>
              <div className="bill-transfer">
                <Logo src={logo} symbol="USDC" />
                <div className="bill-total">{usdcAmount(bill.usdcBase)}</div>
              </div>
              <div className="spread body-sm">
                <span>{lockedFiat(bill.fiatMinor, bill.fiatCurrency, LOCALE)}</span>
                <span>To {bill.recipient}</span>
              </div>
              {bill.label ? <p className="bill-address">{bill.label}</p> : null}
            </>
          )}
          {settling ? (
            <div className="bill-card">
              <h3 className="row-title">Verifying the transfer</h3>
              <p className="body-sm">You can leave this screen. Open Activity to check the payment or view the receipt.</p>
              <Link className="button secondary" to="/activity">
                View activity
              </Link>
            </div>
          ) : null}

          {query.isError ? <p role="alert">Couldn’t refresh this request. Showing the last update.</p> : null}
          {live.open ? (
            <>
              {owner ? <QR url={url} label={qrLabel} /> : null}
              <div className="bill-card">
                <div className="spread">
                  <span>Fixed until {timeOnly(bill.expiresAt, LOCALE)}</span>
                  <strong>{live.countdown}</strong>
                </div>
                <progress aria-label="Rate lock remaining" max={1} value={live.progress} />
              </div>
            </>
          ) : null}
          <div className="credit">
            <PriceCredit at={bill.rateSourceAt} locale={LOCALE} />
          </div>
          {bill.kind !== 'send' && owner && signed && live.open ? (
            <button className="button secondary" disabled={live.busy} onClick={() => (confirm ? void live.cancel() : setConfirm(true))}>
              {confirm ? 'Confirm cancellation' : 'Cancel ' + kind}
            </button>
          ) : null}
          {confirm && live.open ? (
            <button className="button secondary" onClick={() => setConfirm(false)}>
              Keep open
            </button>
          ) : null}
          {owner && ['expired', 'cancelled'].includes(bill.status) ? (
            <button className="button" onClick={renew}>
              New {kind} at today’s rate
            </button>
          ) : null}
        </div>
        <div className={checkout ? 'stack-sm checkout-method' : 'bill-contents'}>
          {!owner &&
          !checkingOwner &&
          (live.open || (bill.status === 'paying' && !bill.submitted && !!address && signed && !query.isError)) ? (
            cluster !== bill.cluster ? (
              <button className="button" onClick={() => setPrefs({ cluster: bill.cluster })}>
                Switch to {bill.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
              </button>
            ) : !address || !signed || device?.cluster !== cluster ? (
              <Link className="button" to="/connect" search={{ then: '/r/' + id }}>
                Choose a paying wallet
              </Link>
            ) : (
              <ReviewCosts key={id + address + cluster} bill={bill} payer={address} />
            )
          ) : null}
          {!owner && !checkingOwner && live.open && !query.isError && cluster === bill.cluster && (
            <>
              <button className="button secondary" onClick={() => setExternal(true)}>
                {payLink ? 'Pay from another wallet' : 'Open on another device'}
              </button>
              <Sheet
                open={external}
                title={payLink ? 'Pay from another wallet' : 'Open on another device'}
                onClose={() => setExternal(false)}
              >
                <div className="stack-sm bill">
                  <h3 className="title">
                    {usdcAmount(bill.usdcBase)} · {CLUSTERS[bill.cluster].label}
                  </h3>
                  <QR url={payLink ?? url} label={qrLabel} />
                  <p className="body-sm">
                    {payLink
                      ? 'Scan with a Solana Pay wallet. Confirm the recipient and network before approving.'
                      : 'Scan in Kanjo to open the request.'}
                  </p>
                  {payLink && (
                    <a className="button" href={payLink}>
                      Open wallet
                    </a>
                  )}
                </div>
              </Sheet>
            </>
          )}
          {bill.kind !== 'send' && live.owner && address && signed && cluster === bill.cluster && (
            <PaymentReview key={id + address + cluster} bill={bill} address={address} />
          )}
          {live.error ? <p role="alert">{live.error}</p> : null}
          <span className="bill-address" role="status">
            {shareText}
          </span>
        </div>
      </div>
    </Screen>
  )
}

function useTransferWallet(cluster: Bill['cluster'], payer: string) {
  const device = useActiveWallet()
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
    const wallet = device?.name ? findWallet(device.name) : null
    const account = wallet?.accounts.find((a) => a.address === payer)
    if (!wallet || !account) throw new WalletProblem('Reconnect the paying wallet in this browser.')
    const signed = await standardWallet(wallet, account, cluster).signTransaction(bytes)
    checkWallet()
    return signed
  }
  return { device, checkWallet, signTransfer }
}

function ReviewCosts({ bill, payer }: { bill: Bill; payer: string }) {
  const { id, cluster } = bill
  const { hidden } = usePrefs()
  const label = bill.status === 'paying' ? 'Resume approval' : (bill.kind === 'send' ? 'Send ' : 'Pay ') + usdcAmount(bill.usdcBase)
  const { checkWallet, signTransfer, device } = useTransferWallet(cluster, payer)
  const { costs, approve, busy, message, submitted, options, short, needsSol, cover, refresh } = usePayment(
    api,
    bill,
    payer,
    hidden,
    checkWallet,
  )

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
  if (submitted) return <p role="status">{message}</p>
  if (!quote || !options.length || costs.isError)
    return (
      <div className="bill-card">
        <p>{error}</p>
        {costs.isError || (quote && !options.length) ? (
          <button className="button secondary" onClick={() => void costs.refetch()}>
            Retry
          </button>
        ) : null}
      </div>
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
    <div className="bill-card">
      {bill.kind !== 'send' && !quote.activeRoute && (
        <>
          <h3 className="row-title">Pay with</h3>
          <div className="payment-assets" role="radiogroup" aria-label="Payment asset">
            {options.slice(0, expanded ? undefined : 2).map((o) => {
              const selected = o.method === 'direct'
              return (
                <button
                  key={o.key}
                  type="button"
                  className="payment-asset"
                  role="radio"
                  aria-checked={selected}
                  disabled={busy || !o.enabled}
                  onClick={() => setSwap(o.method === 'direct' ? null : o.mint)}
                >
                  <Logo src={o.symbolImage} symbol={o.symbol} size="sm" />
                  <span className="payment-asset-content">
                    <span className="asset-balance">
                      <strong>{o.symbol}</strong>
                      <span>{o.balance}</span>
                    </span>
                    <span className="row-sub">{o.label}</span>
                  </span>
                  {selected && <Icon name="check-circle" />}
                </button>
              )
            })}
          </div>
          {options.length > 2 && (
            <button className="button secondary" onClick={() => setExpanded(!expanded)}>
              {expanded ? 'Show fewer assets' : 'All assets (' + options.length + ')'}
            </button>
          )}
          {!busy && (
            <Link className="button secondary" to="/card" search={{ request: id }}>
              Add money by card
            </Link>
          )}
          <p className="row-sub">Fund this wallet first, then return to approve payment.</p>
          {quote.pricesAt && (
            <div className="credit">
              <PriceCredit at={quote.pricesAt} locale={LOCALE} />
            </div>
          )}
        </>
      )}
      {bill.kind === 'send' && (
        <>
          <div className="spread">
            <span>Available</span>
            <strong>{hidden ? '••••' : usdcAmount(quote.directUnits)}</strong>
          </div>
          {quote.rentLamports !== '0' && <p className="body-sm">This send opens a USDC account for the recipient.</p>}
        </>
      )}
      <div className="spread">
        <span>Network fee</span>
        <strong>{say(quote.feeLamports)}</strong>
      </div>
      <div className="spread">
        <span>Account setup</span>
        <strong>{say(quote.rentLamports)}</strong>
      </div>
      {cover && <p className="body-sm">{cover}</p>}
      <div className="spread">
        <span>Your network costs</span>
        <strong>{say(quote.sponsor ? '0' : quote.totalLamports)}</strong>
      </div>
      <p className="body-sm">
        Checked on Solana {cluster === 'devnet' ? 'Devnet' : 'Mainnet'} at {timeOnly(quote.checkedAt, LOCALE)}.
      </p>

      <div className="spread">
        <span>{bill.kind === 'send' ? 'Send from' : 'Pay from'}</span>
        <strong>{shortAddress(payer)}</strong>
      </div>
      <p className="body-sm">Recipient · {quote.recipient}</p>
      {message ? <p role="status">{message}</p> : null}
      {short ? (
        <>
          <p role="status">{short}</p>
          {short && cluster === 'devnet' ? (
            <Link className="button" to="/test-funds" search={{ then }}>
              Get test funds
            </Link>
          ) : null}
          {needsSol && (
            <Link className="button secondary" to="/receive">
              Receive SOL
            </Link>
          )}
          <button className="button secondary" onClick={refresh}>
            Check balance
          </button>
          <Link
            className={cluster === 'devnet' ? 'button secondary' : 'button'}
            to="/connect"
            search={{ then: bill.kind === 'send' ? '/send' : then }}
          >
            Choose another wallet
          </Link>
        </>
      ) : device?.via === 'privy' ? (
        <Suspense fallback={<p>Opening your wallet…</p>}>
          <PrivyPayment
            payer={payer}
            cluster={cluster}
            busy={busy}
            label={label}
            approve={(sign) =>
              approve((bytes) => {
                checkWallet()
                return sign(bytes)
              })
            }
          />
        </Suspense>
      ) : (
        <button className="button" disabled={busy} onClick={() => void approve(signTransfer)}>
          {label}
        </button>
      )}
    </div>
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
  const { checkWallet, signTransfer, device } = useTransferWallet(bill.cluster, payer)
  const swap = useSwapPayment(api, bill, payer, recipient, mint, queries, useNow(1000), checkWallet)

  return (
    <div className="bill-card">
      {back && (
        <button className="button secondary" disabled={swap.busy || swap.submitted} onClick={back}>
          Change payment asset
        </button>
      )}
      {swap.quote && (
        <>
          <p className="row-title">{swap.route}</p>
          <p className="row-sub">{swap.countdown}</p>
          {swap.details && (
            <>
              <div className="spread">
                <Logo src={swap.details.image} symbol={swap.details.symbol} size="sm" />
                <strong>{swap.details.symbol}</strong>
              </div>
              <p className="row-sub">{swap.details.input}</p>
              {swap.details.issuer && <p className="body-sm">Tokenized asset · Issued by {swap.details.issuer}</p>}
              <p className="row-sub">{swap.details.venues.join(' · ')}</p>
              {swap.details.marks.map((pool, i) => (
                <div className="spread" key={i}>
                  <Logo src={pool.base} symbol={pool.name} size="xs" />
                  <Logo src={pool.quote} symbol="USDC" size="xs" />
                  <span className="row-sub">
                    {pool.name}
                    {pool.liquidity != null ? ' · $' + Math.round(pool.liquidity).toLocaleString(LOCALE) + ' liquidity' : ''}
                  </span>
                </div>
              ))}
            </>
          )}
          {swap.lines.map(([label, value]) => (
            <div className="spread" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
          {swap.impact && <p className="body-sm">{swap.impact}</p>}
          {(swap.comparison || swap.details) && (
            <>
              <p className="body-sm">
                {bill.cluster === 'devnet' ? 'Test rate · ' : ''}
                {swap.comparison}
              </p>
              <div className="credit">
                <PriceCredit at={swap.at} locale={LOCALE} />
              </div>
            </>
          )}
          <p className="body-sm">Pay from · {shortAddress(payer)}</p>
          <p className="body-sm">Recipient · {swap.recipient}</p>
        </>
      )}
      {swap.message && <p role="status">{swap.message}</p>}
      {swap.canRefresh && (
        <button className="button secondary" onClick={swap.refresh}>
          Refresh quote
        </button>
      )}
      {swap.quote &&
        (device?.via === 'privy' ? (
          <Suspense fallback={<p>Opening your wallet…</p>}>
            <PrivyPayment payer={payer} cluster={bill.cluster} busy={swap.blocked} label={swap.label} approve={swap.approve} />
          </Suspense>
        ) : (
          <button className="button" disabled={swap.blocked} onClick={() => void swap.approve(signTransfer)}>
            {swap.label}
          </button>
        ))}
    </div>
  )
}

function Receipt({ logo, address, bill, share }: { logo?: string | null; address?: string; bill: Bill; share: () => Promise<void> }) {
  const receipt = useReceipt(api, bill)
  const r = receipt.data
  if (!r)
    return (
      <div className="bill-card">
        <p>{receipt.isPending ? 'Loading your receipt…' : 'This receipt is unavailable.'}</p>
        {receipt.isError ? (
          <button className="button" onClick={() => void receipt.refetch()}>
            Retry
          </button>
        ) : null}
      </div>
    )
  return (
    <ReceiptCard
      logo={logo}
      label={bill.label}
      kind={r.kind === 'send' ? 'send' : r.kind === 'charge' ? 'charge' : 'request'}
      proof={receiptDetails(r, address, LOCALE)}
      share={share}
    />
  )
}

function ReceiptCard({
  logo,
  label,
  kind,
  proof,
  share,
}: {
  logo?: string | null
  label?: string | null
  kind: BillKind | 'refund' | 'send'
  proof: ReturnType<typeof receiptDetails>
  share: () => Promise<void>
}) {
  return (
    <div className="receipt-layout">
      <div className="receipt-head">
        <Logo src={logo} symbol="USDC" size="lg" />
        <h2>{proof.primary}</h2>
        <div className="bill-total">{proof.amount}</div>
        <span className="body-sm">{proof.fiat}</span>
        <div className="receipt-party">
          {proof.party}
          <CopyProof label="counterparty address" value={shortAddress(proof.other)} copy={proof.other} />
        </div>
        <div className="receipt-seal">
          <Icon name="seal-check" />
          Finalized on Solana {proof.network}
        </div>
      </div>
      <div className="bill-card receipt-info">
        {label ? <p className="row-title">{label}</p> : null}
        {proof.rows.map((row) => (
          <div className="spread" key={row.label}>
            <span>{row.label}</span>
            {row.copy ? (
              <CopyProof label={row.label.toLowerCase() + ' address'} value={row.value} copy={row.copy} />
            ) : (
              <strong>{row.value}</strong>
            )}
          </div>
        ))}
        <div className="receipt-cut" />
        {proof.parts.length > 1 &&
          proof.parts.map((part, i) => (
            <a className="button secondary" key={part.signature} href={part.link} target="_blank" rel="noreferrer">
              Transfer {i + 1} · {part.amount}
            </a>
          ))}
        {proof.proof.map((row) => (
          <div key={row.label} className="spread">
            <span>{row.label}</span>
            <CopyProof {...row} />
          </div>
        ))}
      </div>
      <div className="receipt-actions">
        <a className="button secondary" href={proof.explorer} target="_blank" rel="noreferrer">
          View on Solana Explorer
        </a>
        <button className="button" onClick={() => void share()}>
          {typeof navigator.share === 'function' ? 'Share receipt' : 'Copy receipt link'}
        </button>
        {proof.incoming && kind !== 'send' && kind !== 'refund' && (
          <Link className="button tonal" to={kind === 'charge' ? '/charge' : '/request'}>
            {kind === 'charge' ? 'New charge' : 'New request'}
          </Link>
        )}
      </div>
    </div>
  )
}
function CopyProof({ label, value, copy }: { label: string; value: string; copy: string }) {
  const [copied, setCopied] = useState(false)
  const [manual, setManual] = useState(false)
  if (manual) return <input aria-label={label} className="mono" value={copy} readOnly onFocus={(e) => e.target.select()} />
  return (
    <button
      type="button"
      className="receipt-copy mono"
      aria-label={'Copy ' + label.toLowerCase()}
      title={copy}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(copy)
          setCopied(true)
        } catch {
          setManual(true)
        }
      }}
    >
      {copied ? 'Copied' : value}
      <Icon name={copied ? 'check' : 'copy'} />
    </button>
  )
}

function PaymentReview({ bill, address }: { bill: Bill; address: string }) {
  const review = useCredits(api, bill, address, LOCALE)
  const [show, setShow] = useState(false)
  if (review.loading || bill.status === 'paying' || bill.status === 'checking') return null
  const hasRefund = review.rows.some((row) => row.parts.some((part) => part.confirmed))
  const visible = review.held > 0 || show
  return (
    <section className="stack-sm payment-review">
      {review.held > 0 ? (
        <h2 className="title">Needs a look</h2>
      ) : (
        <button className="button secondary" aria-expanded={visible} onClick={() => setShow(!show)}>
          {show
            ? 'Hide transfer checks'
            : hasRefund
              ? 'View refund history'
              : review.rows.length
                ? 'Transfer history'
                : 'Check for another transfer'}
        </button>
      )}
      {visible && (
        <>
          <div className="bill-card">
            <div className="spread">
              <span>Requested</span>
              <strong>{review.requested}</strong>
            </div>
            {review.extra && (
              <div className="spread">
                <span>{bill.status === 'paid' ? 'Extra received' : 'To review'}</span>
                <strong>{review.extra}</strong>
              </div>
            )}
            <span className="body-sm">
              {review.network} · {review.checked ? 'Checked ' + review.checked : 'Awaiting the first check'}
            </span>
            <button className="button secondary" disabled={review.waiting} onClick={review.refresh}>
              {review.refreshing ? 'Checking…' : 'Check now'}
            </button>
          </div>
          {review.rows.map((row) => (
            <div className="bill-card" key={row.id}>
              <h3 className="title">{row.amount}</h3>
              <span className="row-title">{row.text}</span>
              <div className="spread">
                <span>From</span>
                <span className="mono">{row.from}</span>
              </div>
              {row.parts.map((part, i) => (
                <a
                  className="spread"
                  key={part.id}
                  href={part.link}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={'View transfer ' + (i + 1) + ' in Explorer'}
                >
                  <span>{part.date}</span>
                  <strong>{part.amount} ↗</strong>
                </a>
              ))}
              {row.status !== 'kept' &&
                !row.selected &&
                row.parts.map((part, i) => (
                  <RefundAction key={part.id} part={part} bill={bill} address={address} index={row.parts.length > 1 ? i + 1 : null} />
                ))}
              {row.status === 'held' ? (
                <>
                  {row.selected && <p>{row.note}</p>}
                  <button className="button" disabled={row.disabled} onClick={row.select}>
                    {row.busy ? 'Saving…' : row.selected ? 'Confirm decision' : row.action}
                  </button>
                  {row.selected && (
                    <button className="button secondary" onClick={row.cancel}>
                      Cancel
                    </button>
                  )}
                </>
              ) : row.status === 'kept' ? (
                <span className="row-title">Kept by recipient</span>
              ) : null}
            </div>
          ))}
        </>
      )}
      {review.error && <p role="alert">{review.error}</p>}
    </section>
  )
}

function RefundAction({ bill, address, part, index }: { bill: Bill; address: string; part: RefundPart; index: number | null }) {
  const { cluster } = bill
  const refund = useRefund(api, bill, address, part)
  const { hidden } = usePrefs()
  const { checkWallet, signTransfer, device } = useTransferWallet(cluster, address)
  const label = (part.pending ? 'Resume refund' : 'Review refund') + (index ? ' · ' + index + ' · ' + part.amount : '')
  const lines = [
    ['Network fee', refund.fees],
    ['Account setup', refund.rent],
    ['Available USDC', hidden ? '••••' : refund.available],
    ['Available SOL', hidden ? '••••' : refund.sol],
  ] as const
  if (part.confirmed && part.refundLink && part.refundId)
    return (
      <div className="stack-sm">
        <strong>Refund finalized</strong>
        <p className="body-sm">
          {refund.network} · Fee {part.refundFee}
        </p>
        {part.note && <p className="body-sm bill-address">Private note · {part.note}</p>}
        <a className="button secondary" href={part.refundLink} target="_blank" rel="noreferrer">
          View refund in Explorer ↗
        </a>
        <Link className="button" to="/r/$id/refund/$refundId" params={{ id: bill.id, refundId: part.refundId }}>
          View refund receipt
        </Link>
      </div>
    )
  if (part.sent)
    return (
      <p role="status">
        Checking the {part.amount} refund on {refund.network}…
      </p>
    )
  return (
    <>
      <button className="button secondary" onClick={refund.show}>
        {label}
      </button>
      <Sheet open={refund.open} locked={refund.busy} onClose={refund.close} title="Review refund">
        <div className="bill stack-sm">
          <strong className="title">{part.amount}</strong>
          <p className="body-sm">{refund.network} · Return this transfer to the original sender. This can’t be undone.</p>
          <div className="bill-card">
            <span className="row-sub">To · Original sender</span>
            <span className="mono bill-address">{part.payer}</span>
            <span className="row-sub">From · Your wallet</span>
            <span className="mono bill-address">{address}</span>
            {refund.fees &&
              lines.map(([name, value]) => (
                <div key={name} className="spread body-sm">
                  <span>{name}</span>
                  <strong>{value}</strong>
                </div>
              ))}
          </div>
          {refund.loading && <p role="status">Checking costs…</p>}
          <input
            className="bill-note"
            aria-label="Private note"
            placeholder="Private note (optional)"
            value={refund.note}
            maxLength={120}
            disabled={refund.locked}
            onChange={(e) => refund.setNote(e.target.value)}
          />
          {refund.problem && (
            <>
              <p role="alert">{refund.problem}</p>
              <button className="button secondary" onClick={refund.refresh}>
                Check again
              </button>
            </>
          )}
          {device?.via === 'privy' ? (
            <Suspense fallback={<p>Opening your wallet…</p>}>
              <PrivyPayment
                payer={address}
                cluster={cluster}
                busy={refund.blocked}
                label={refund.label}
                approve={(sign) => refund.approve(sign, checkWallet)}
              />
            </Suspense>
          ) : (
            <button className="button" disabled={refund.blocked} onClick={() => void refund.approve(signTransfer, checkWallet)}>
              {refund.label}
            </button>
          )}
        </div>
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

  const [shareText, setShareText] = useState('')
  const url = location.origin + route
  async function share() {
    try {
      if (navigator.share) await navigator.share({ url })
      else {
        await navigator.clipboard.writeText(url)
        setShareText('Refund link copied')
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setShareText(url)
    }
  }
  return (
    <Screen kind="pushed" title="Refund receipt" narrow actions={r ? <ClusterChip cluster={r.cluster} short /> : null}>
      <div className="stack-sm desk-narrow bill">
        {r ? (
          <>
            <ReceiptCard logo={logo} kind="refund" proof={refundDetails(r, address, LOCALE)} share={share} />
            {shareText && (
              <p role="status" className="bill-address">
                {shareText}
              </p>
            )}
            <a className="button secondary" href={CLUSTERS[r.cluster].explorerTx(r.originalSignature)} target="_blank" rel="noreferrer">
              View original transfer ↗
            </a>
            <Link className="button tonal" to="/r/$id" params={{ id }}>
              Open original request
            </Link>
          </>
        ) : (
          <div className="bill-card">
            <p>{message}</p>
            {receipt.isError && (
              <button className="button" onClick={() => void receipt.refetch()}>
                Retry
              </button>
            )}
          </div>
        )}
      </div>
    </Screen>
  )
}
