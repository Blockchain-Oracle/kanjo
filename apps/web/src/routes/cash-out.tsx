import { useCashOut } from '@kanjo/api-client'
import { quotedFiat, FIAT_CURRENCIES, isFiatCurrency, PublicIdSchema } from '@kanjo/domain'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { api } from '@/lib/api'
import { useCashStore } from '@/lib/cash-out'
import { usePrefs, useActiveWallet } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { ClusterChip, Row } from '@/ui/parts'

export const Route = createFileRoute('/cash-out')({
  validateSearch: (s: Record<string, unknown>): { resume?: string; order?: string } => ({
    resume: PublicIdSchema.safeParse(s.resume).data,
    order: PublicIdSchema.safeParse(s.order).data,
  }),
  component: CashOut,
})
function CashOut() {
  const { resume, order } = Route.useSearch()
  const { cluster, currency } = usePrefs()
  const active = useActiveWallet(),
    session = useSession(),
    now = useNow(),
    navigate = useNavigate()
  const wallet =
    active?.cluster === cluster && isSignedIn(active.address, session) && Date.parse(session?.expiresAt ?? '') > now
      ? active.address
      : undefined
  const store = useCashStore(cluster, currency, wallet, resume)
  const f = useCashOut({
    api,
    cluster,
    wallet,
    returned: order,
    store,
    setup: () => void navigate({ to: '/connect', search: { then: '/cash-out?resume=' + store.get().key } }),
    review: (id) => void navigate({ to: '/r/$id', params: { id } }),
    open: async (url) => {
      window.location.assign(url)
    },
  })
  const { d, quote: q, row } = f,
    terms = f.terms.data
  return (
    <Screen
      kind="pushed"
      narrow
      title="Cash out"
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        d.order || (terms && !terms.methods.length) ? undefined : (
          <button className="button" disabled={f.disabled} onClick={() => void f.start()}>
            {f.busy ? 'Opening provider…' : f.action}
          </button>
        )
      }
    >
      <div className="stack-sm bill desk-narrow funding">
        <div className="spread">
          <strong>
            {f.provider} · {f.asset}
          </strong>
          <span className="mono">{f.account}</span>
        </div>
        {d.order ? (
          <>
            <div className="bill-card">
              <h2 role="status">{f.status?.[0] ?? 'Checking order…'}</h2>
              {row && (
                <p className="card-delivery">
                  {f.assetAmount(row.amount)} → {f.summary}
                </p>
              )}
              <p>{f.status?.[1]}</p>
              <span className="row-sub">Order ID</span>
              <span className="mono">{d.order}</span>
              {f.destination && (
                <>
                  <span className="row-sub">Deposit address</span>
                  <span className="mono">{f.destination}</span>
                </>
              )}
              {row?.signature && (
                <>
                  <span className="row-sub">Transaction</span>
                  <span className="mono">{row.signature}</span>
                </>
              )}
            </div>
            {f.canSend && (
              <button className="button" disabled={f.busy} onClick={() => void f.check(true)}>
                Review USDC deposit
              </button>
            )}
            {f.canCheck && (
              <button className="button secondary" disabled={f.busy} onClick={() => void f.check(false)}>
                Check status
              </button>
            )}
            <button
              className="button secondary"
              onClick={() => {
                f.reset()
                if (order) void navigate({ to: '/cash-out', replace: true })
              }}
            >
              View cash-outs
            </button>
          </>
        ) : (
          <>
            <div className="bill-card">
              <div className="spread">
                <label htmlFor="sell-amount" className="row-title">
                  You sell
                </label>
                <strong>{f.asset}</strong>
              </div>
              <input
                id="sell-amount"
                className="bill-amount"
                aria-label="Amount to sell"
                disabled={f.busy}
                data-long={d.amount.length > 8}
                inputMode="decimal"
                value={d.amount}
                maxLength={18}
                placeholder="0.00"
                onChange={(e) => f.edit({ amount: e.target.value })}
              />
              <div className="spread">
                <label htmlFor="sell-currency">Payout currency</label>
                <span className="bill-select">
                  <select
                    id="sell-currency"
                    value={d.currency}
                    onChange={(e) => {
                      const currency = e.target.value
                      if (isFiatCurrency(currency)) f.edit({ currency, method: undefined })
                    }}
                  >
                    {FIAT_CURRENCIES.map((code) => (
                      <option key={code}>{code}</option>
                    ))}
                  </select>
                </span>
              </div>
              {q && (
                <>
                  <div className="spread">
                    <span>Provider fee</span>
                    <strong>
                      {quotedFiat(q.fee)} {d.currency}
                    </strong>
                  </div>
                  {Number(q.extra) > 0 && (
                    <div className="spread">
                      <span>Other fees</span>
                      <strong>
                        {quotedFiat(q.extra)} {d.currency}
                      </strong>
                    </div>
                  )}
                  <div className="spread">
                    <span>Estimated payout</span>
                    <strong>
                      {quotedFiat(q.total)} {d.currency}
                    </strong>
                  </div>
                </>
              )}
            </div>
            <p className="body-sm">{f.warning}</p>
            <div className="spread">
              <label htmlFor="payout-country">Country</label>
              <span className="bill-select funding-country">
                <span aria-hidden="true">{terms?.countryName ?? 'Choose country'} ▾</span>
                <select
                  id="payout-country"
                  value={terms?.country ?? d.country ?? ''}
                  disabled={f.busy}
                  onChange={(e) => f.edit({ country: e.target.value, method: undefined })}
                >
                  <option value="" disabled>
                    Choose country
                  </option>
                  {f.countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </span>
            </div>
            {f.choice && (
              <div className="spread">
                <label htmlFor="payout-method">Payout method</label>
                <span className="bill-select">
                  <select id="payout-method" value={f.choice.id} disabled={f.busy} onChange={(e) => f.edit({ method: e.target.value })}>
                    {terms?.methods.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            )}
            {f.terms.isFetching && <p role="status">Checking {f.provider}…</p>}
          </>
        )}
        {f.problem && (
          <p className="body-sm" role="status">
            {f.problem}
          </p>
        )}
        {!d.order && f.terms.isError && (
          <button className="button secondary" onClick={() => void f.terms.refetch()}>
            Try again
          </button>
        )}
        {!d.order && (
          <>
            <Link className="button secondary" to="/send">
              Send USDC to a wallet
            </Link>
            {!!f.records.length && (
              <section>
                <h2 className="row-title">Recent cash-outs</h2>
                {f.records.map((r) => (
                  <Row
                    key={r.id}
                    glyph="wallet"
                    title={r.title}
                    sub={r.label + ' · ' + new Date(r.at).toLocaleDateString()}
                    onClick={() => f.edit({ order: r.id })}
                  />
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </Screen>
  )
}
