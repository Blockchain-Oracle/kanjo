import { useMemo, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { CLUSTERS, FIAT_CURRENCIES, shortAddress, lockedFiat, type FiatCurrency } from '@kanjo/domain'
import {
  useShop,
  useCheckout,
  SALES_FILTERS,
  saleFilterNames,
  counterPrice,
  counterCard,
  shopTitles,
  saleTime,
  sayProblem,
} from '@kanjo/api-client'
import { api } from '@/lib/api'
import { MainnetButton } from '@/ui/preferences'
import { usePrefs, useActiveWallet, LOCALE, setPrefs } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { stored } from '@/lib/stored'
import { useNow } from '@/lib/view'
import { GetPaidSwitch, Screen } from './screen'
import { Row, ClusterChip } from './parts'
import { QR } from './qr'
import { Icon } from './marks'

function usePending(key: string) {
  return useMemo(
    () =>
      stored<string | null>(
        'kanjo.shop.v1.' + key,
        () => null,
        (raw) => (typeof raw === 'string' ? raw : null),
      ),
    [key],
  )
}
function Input({
  label,
  value,
  change,
  placeholder,
  currency,
  search = false,
}: {
  label: string
  value: string
  change: (v: string) => void
  placeholder?: string
  currency?: FiatCurrency
  search?: boolean
}) {
  return (
    <label className="shop-input">
      {label}
      {currency ? ' · ' + currency : ''}
      <input
        className={currency ? 'bill-amount' : 'bill-note'}
        data-long={value.length >= 10}
        aria-label={label}
        value={value}
        onChange={(e) => change(e.currentTarget.value)}
        inputMode={currency ? 'decimal' : 'text'}
        type={search ? 'search' : 'text'}
        placeholder={currency ? '0.00' : placeholder}
        maxLength={currency ? 15 : search ? 80 : 32}
      />
    </label>
  )
}
function Choice({ name, active, choose }: { name: string; active: boolean; choose: () => void }) {
  return (
    <button className="shop-option" aria-pressed={active} onClick={choose}>
      {name}
    </button>
  )
}

export function Shop() {
  const { cluster } = usePrefs(),
    address = useActiveWallet()?.address
  const session = useSession(),
    now = useNow()
  if (!address || !isSignedIn(address, session) || Date.parse(session?.expiresAt ?? '') <= now)
    return (
      <Screen
        kind="root"
        tab="getpaid"
        narrow
        title="Get paid"
        pinned={<GetPaidSwitch current="shop" />}
        actions={<ClusterChip cluster={cluster} short />}
      >
        <div className="stack-sm desk-narrow">
          <h2 className="title">Take payments at your counter</h2>
          <p>
            Use one QR code for every customer. Each sale gets its own ticket and receipt. Sign in with the wallet that
            receives USDC.
          </p>
          <Link className="button" to="/connect" search={{ then: '/counters' }}>
            Choose a receiving wallet
          </Link>
          <Link className="button secondary" to="/charge">
            Make a one-off charge
          </Link>
        </div>
      </Screen>
    )
  return <Seller key={address + cluster} address={address} />
}
function Seller({ address }: { address: string }) {
  const { cluster, currency, hidden } = usePrefs()
  const navigate = useNavigate()
  const m = useShop(
    api,
    { address, cluster },
    currency,
    usePending(cluster + '.' + address),
    (id) => void navigate({ to: '/r/$id', params: { id } }),
  )
  const { mode, current: c } = m
  const card = c && counterCard(c, LOCALE)
  const url = location.origin + '/c/' + c?.id
  const [notice, setNotice] = useState('')
  async function share(copy = false) {
    if (!c || !card || c.paused) return
    setNotice('')
    try {
      if (!copy && navigator.share) {
        await navigator.share({ title: c.name, text: c.name + ' · ' + card.destination, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setNotice('Link copied')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        setNotice('Copy this link to share the counter. ' + url)
    }
  }
  return (
    <Screen
      key={mode}
      kind={mode === 'list' ? 'root' : 'pushed'}
      tab={mode === 'list' ? 'getpaid' : undefined}
      narrow
      title={mode === 'list' ? 'Get paid' : shopTitles[mode]}
      back={mode === 'list' ? undefined : m.back}
      pinned={mode === 'list' ? <GetPaidSwitch current="shop" /> : null}
      actions={<ClusterChip cluster={cluster} short />}
    >
      <div className="stack-sm desk-narrow bill shop-panel">
        {m.error && (
          <>
            <p role="alert">{m.error}</p>
            <button className="button secondary" onClick={() => void m.refresh()}>
              Refresh shop
            </button>
          </>
        )}
        {mode === 'list' && (
          <>
            <p className="shop-sub">Receiving USDC at {shortAddress(address)}</p>
            {m.list.isPending && <p>Checking counters…</p>}
            {m.list.data?.counters.length === 0 && (
              <>
                <h2 className="title">One code for every customer</h2>
                <p>Set a price or let the customer enter it. Every sale gets its own ticket.</p>
              </>
            )}
            {m.list.data?.counters.map((row) => (
              <Row
                key={row.id}
                glyph="storefront"
                title={row.name}
                sub={(row.paused ? 'Paused · ' : '') + counterPrice(row, LOCALE)}
                onClick={() => {
                  setNotice('')
                  m.show('detail', row.id)
                }}
              />
            ))}
            <div className="shop-actions">
              <button
                className="button"
                onClick={() => {
                  setNotice('')
                  m.show('create')
                }}
              >
                New counter
              </button>
              <Link className="button secondary" to="/charge">
                One-off charge
              </Link>
            </div>
          </>
        )}
        {mode === 'create' && (
          <>
            <Input label="Counter name" placeholder="Front till" value={m.name} change={m.setName} />
            <p>Who sets the price?</p>
            <div className="shop-options">
              <Choice name="Fixed price" active={m.fixed} choose={() => m.setFixed(true)} />
              <Choice name="Customer" active={!m.fixed} choose={() => m.setFixed(false)} />
            </div>
            <p>Currency</p>
            <div className="shop-options">
              {FIAT_CURRENCIES.map((code) => (
                <Choice key={code} name={code} active={m.currency === code} choose={() => m.setCurrency(code)} />
              ))}
            </div>
            {m.fixed && <Input label="Price" currency={m.currency} value={m.price} change={m.setPrice} />}
            <div className="bill-card">
              <p>
                Every checkout locks a fresh USDC amount. This counter will always pay this {CLUSTERS[cluster].label}{' '}
                wallet.
              </p>
              <p className="mono">{address}</p>
            </div>
            <button className="button" disabled={!m.canCreate} onClick={() => void m.create()}>
              {m.busy ? 'Creating…' : 'Create counter'}
            </button>
          </>
        )}
        {mode === 'detail' && card && c && (
          <>
            <div className="shop-station">
              <div className="shop-print">
                <h2 className="title">{c.name}</h2>
                {!c.paused && <QR url={url} label={'QR code for ' + c.name} />}
                <strong>{card.instruction}</strong>
                <small>{card.destination}</small>
                {!c.paused && <small className="shop-print-url">{url}</small>}
              </div>
              <div className="stack-sm">
                {!c.paused && (
                  <>
                    <button className="button" onClick={() => m.show('ring')}>
                      Ring up an order
                    </button>
                    <button className="button secondary" onClick={() => window.print()}>
                      Print QR
                    </button>
                    <button className="button secondary" onClick={() => void share(true)}>
                      <Icon name="copy" />
                      Copy counter link
                    </button>
                    {typeof navigator.share === 'function' && (
                      <button className="button secondary" onClick={() => void share()}>
                        Share link
                      </button>
                    )}
                    {notice && <p role="status">{notice}</p>}
                  </>
                )}
                <button
                  className={c.paused ? 'button' : 'button tonal'}
                  disabled={m.busy}
                  onClick={() => void m.pause()}
                >
                  {c.paused ? 'Resume counter' : 'Pause counter'}
                </button>
              </div>
            </div>
          </>
        )}
        {mode === 'ring' && c && (
          <>
            <h2 className="title">{c.name}</h2>
            <Input label="Order name" placeholder="Table 4" value={m.order} change={m.setOrder} />
            <p className="shop-sub">
              Anyone scanning this code can see open order names and prices. Leave out personal details.
            </p>
            <Input label="Order total" currency={c.currency} value={m.price} change={m.setPrice} />
            <p className="shop-sub">Customers choose an order instead of the usual price while any orders are open.</p>
            <button className="button" disabled={!m.canRing} onClick={() => void m.ring()}>
              {m.busy ? 'Creating…' : 'Create order'}
            </button>
          </>
        )}
        {['detail', 'ring'].includes(mode) && !c && !m.error && (
          <p>{m.list.isPending ? 'Loading counter…' : 'Counter unavailable. Check the selected wallet.'}</p>
        )}
        {mode === 'sales' && (
          <>
            <h2 className="title">{c?.name ?? 'All counters'}</h2>
            <Input
              label="Search charges"
              placeholder="Name or ticket number"
              search
              value={m.search}
              change={m.setSearch}
            />
            <div className="shop-options">
              {SALES_FILTERS.map((key) => (
                <Choice
                  key={key}
                  name={saleFilterNames[key]}
                  active={m.filter === key}
                  choose={() => m.setFilter(key)}
                />
              ))}
            </div>
          </>
        )}
        {mode !== 'ring' && mode !== 'create' && (
          <>
            {mode !== 'sales' && (
              <Row
                glyph="clock-counter-clockwise"
                title="Recent charges"
                sub="Search and filter all charges"
                onClick={() => m.show('sales')}
              />
            )}
            {!m.visible.length && !m.sales.isError && (
              <p className="shop-sub">
                {m.sales.isPending ? 'Loading charges…' : mode === 'sales' ? 'No matching charges.' : 'No charges yet.'}
              </p>
            )}
            {m.visible.slice(0, mode === 'sales' ? undefined : 3).map((row) => (
              <div key={row.id} className="shop-sale">
                <Link to="/r/$id" params={{ id: row.id }} className="shop-ticket">
                  <span>
                    <strong>{row.title}</strong>
                    <strong>{hidden ? '••••' : lockedFiat(row.fiatMinor, row.fiatCurrency, LOCALE)}</strong>
                  </span>
                  <span className="shop-sub">
                    {row.description} · {saleTime(row.createdAt, LOCALE)}
                  </span>
                  <span>{row.statusLabel}</span>
                </Link>
                {row.handover && (
                  <button
                    disabled={m.busy || m.sales.isError || m.sales.isPaused}
                    className={m.confirm === row.id ? 'button' : 'button secondary'}
                    onClick={() => void m.handover(row)}
                  >
                    {m.confirm === row.id ? 'Confirm handover' : 'Hand over'}
                  </button>
                )}
                {m.confirm === row.id && (
                  <button className="button tonal" onClick={() => m.setConfirm('')}>
                    Cancel
                  </button>
                )}
              </div>
            ))}
            {mode === 'sales' && m.sales.hasNextPage && (
              <button
                className="button secondary"
                disabled={m.sales.isFetchingNextPage}
                onClick={() => void m.sales.fetchNextPage()}
              >
                Load more
              </button>
            )}
          </>
        )}
      </div>
    </Screen>
  )
}
export function Checkout({ id }: { id: string }) {
  const { cluster } = usePrefs()
  const navigate = useNavigate()
  const review = (id: string) => void navigate({ to: '/r/$id', params: { id }, replace: true })
  const q = useCheckout(api, id, cluster, usePending('checkout.' + id), review)
  const c = q.data
  return (
    <Screen kind="pushed" narrow title="Checkout" actions={<ClusterChip cluster={c?.cluster ?? cluster} short />}>
      <div className="stack-sm desk-narrow bill shop-panel">
        {q.counter.isError || q.counter.isPaused ? (
          <>
            <p role="alert">
              {sayProblem(q.counter.error, 'Can’t check the counter. Confirm the link and connection.')}
            </p>
            <button className="button secondary" onClick={() => void q.counter.refetch()}>
              Try again
            </button>
          </>
        ) : !c ? (
          <p>Checking counter…</p>
        ) : (
          <>
            <h2 className="title">{c.name}</h2>
            <p className="shop-sub">
              Receiving USDC at {c.recipient} · {CLUSTERS[c.cluster].label}
            </p>
            {c.paused ? (
              <>
                <h3 className="title">Payments paused</h3>
                <p>Ask the seller to resume this counter.</p>
              </>
            ) : cluster !== c.cluster ? (
              <>
                <p>
                  You’re on {CLUSTERS[cluster].label}. This counter uses {CLUSTERS[c.cluster].label}.
                  {c.cluster === 'mainnet' ? ' Mainnet uses real funds.' : ''}
                </p>
                {c.cluster === 'mainnet' ? (
                  <MainnetButton />
                ) : (
                  <button className="button" onClick={() => setPrefs({ cluster: 'devnet' })}>
                    Switch to Devnet
                  </button>
                )}
              </>
            ) : c.orders.length ? (
              <>
                <h3 className="title">{c.orders.length === 1 ? 'Confirm your order' : 'Choose your order'}</h3>
                {c.orders.map((o) => (
                  <button
                    key={o.id}
                    className="shop-order bill-card"
                    disabled={o.status !== 'open'}
                    onClick={() => review(o.id)}
                  >
                    <span>
                      {o.order} · No. {o.ticket}
                    </span>
                    <strong>{lockedFiat(o.minor, c.currency, LOCALE)}</strong>
                    <span className="shop-sub">{o.status === 'open' ? 'Review order' : 'Payment in progress'}</span>
                  </button>
                ))}
                <p className="shop-sub">If your order is missing, check with the seller before paying.</p>
              </>
            ) : (
              <>
                {c.fixedMinor ? (
                  <p className="bill-total">{counterPrice(c, LOCALE)}</p>
                ) : (
                  <Input label="Amount" currency={c.currency} value={q.input} change={q.setInput} />
                )}
                <p className="shop-sub">
                  Continue to get a ticket and review the USDC amount before approving payment.
                </p>
                <button className="button" disabled={q.disabled} onClick={() => void q.create()}>
                  {q.busy ? 'Checking price…' : 'Continue to review'}
                </button>
              </>
            )}
            {q.message && <p role="alert">{q.message}</p>}
          </>
        )}
      </div>
    </Screen>
  )
}
