import { useFunding } from '@kanjo/api-client'
import { cardMethods, CLUSTERS, FIAT_CURRENCIES, isFiatCurrency, lockedFiat, PublicIdSchema } from '@kanjo/domain'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { api } from '@/lib/api'
import { useCardStore } from '@/lib/funding'
import { usePrefs, useActiveWallet, resolveTheme } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { ClusterChip, Row } from '@/ui/parts'
import { PayMarks } from '@/ui/marks'

export const Route = createFileRoute('/card')({
  validateSearch: (s: Record<string, unknown>): { request?: string; resume?: string; order?: string } => ({
    request: PublicIdSchema.safeParse(s.request).data,
    resume: PublicIdSchema.safeParse(s.resume).data,
    order: PublicIdSchema.safeParse(s.order).data,
  }),
  component: Card,
})
function Card() {
  const { request, resume, order } = Route.useSearch()
  const { cluster, currency, theme } = usePrefs()
  const active = useActiveWallet(),
    session = useSession(),
    now = useNow(),
    navigate = useNavigate()
  const wallet =
    active?.cluster === cluster && isSignedIn(active.address, session) && Date.parse(session?.expiresAt ?? '') > now
      ? active.address
      : undefined
  const store = useCardStore(cluster, currency, wallet, request, resume)
  const f = useFunding({
    api,
    cluster,
    wallet,
    request,
    returned: order,
    store,
    platform: 'web',
    theme: resolveTheme(theme),
    setup: () =>
      void navigate({ to: '/connect', search: { then: '/card?resume=' + store.get().key + (request ? '&request=' + request : '') } }),
    open: async (url) => {
      window.location.assign(url)
    },
  })
  const d = f.draft,
    terms = f.terms.data
  return (
    <Screen
      kind="pushed"
      narrow
      title="Card top-up"
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        d.order ? undefined : (
          <button className="button" disabled={f.disabled} onClick={() => void f.launch()}>
            {f.busy ? 'Opening checkout…' : f.action}
          </button>
        )
      }
    >
      <div className="stack-sm bill desk-narrow funding">
        <div className="spread">
          <strong>
            {f.provider} · {f.asset}
          </strong>
          <span className="mono">{f.scope}</span>
        </div>
        {d.order ? (
          <>
            <div className="bill-card">
              <h2 role="status">{f.label}</h2>
              {f.delivery && <strong className="card-delivery">{f.delivery}</strong>}
              {f.orderText && <p>{f.orderText}</p>}
              {f.row?.currency && (
                <strong>
                  {lockedFiat(f.row.minor, f.row.currency, 'en-US')} · {CLUSTERS[cluster].label}
                </strong>
              )}
              <span className="row-sub">Order ID</span>
              <span className="mono">{d.order}</span>
              {f.row?.signature && (
                <>
                  <span className="row-sub">Transaction</span>
                  <span className="mono">{f.row.signature}</span>
                </>
              )}
            </div>
            {f.row?.requestId && (
              <>
                <p>Funding and paying are separate. Review the current amount and approve payment in your wallet.</p>
                <Link className="button" to="/r/$id" params={{ id: f.row.requestId }}>
                  Return to request
                </Link>
              </>
            )}
            {f.canRefresh && (
              <button className="button" disabled={f.busy} onClick={() => void f.refresh()}>
                Check status
              </button>
            )}
            <button
              className="button secondary"
              onClick={() => {
                f.select(null)
                if (order) void navigate({ to: '/card', search: { request }, replace: true })
              }}
            >
              {f.active ? 'View all top-ups' : 'Back to card funding'}
            </button>
          </>
        ) : (
          <>
            <div className="bill-card">
              <div className="spread">
                <label className="row-title" htmlFor="card-amount">
                  You pay
                </label>
                <label className="bill-select">
                  <select
                    aria-label="Payment currency"
                    disabled={f.busy}
                    value={d.currency}
                    onChange={(e) => {
                      const currency = e.target.value
                      if (isFiatCurrency(currency)) f.edit({ currency })
                    }}
                  >
                    {FIAT_CURRENCIES.map((code) => (
                      <option key={code}>{code}</option>
                    ))}
                  </select>
                </label>
              </div>
              <input
                id="card-amount"
                className="bill-amount"
                data-long={d.amount.length > 8}
                aria-label="Card amount"
                inputMode="decimal"
                disabled={f.busy}
                value={d.amount}
                placeholder="0.00"
                maxLength={12}
                onChange={(e) => f.edit({ amount: e.target.value })}
              />
              {terms?.min && (
                <p className="row-sub">
                  Minimum {terms.min} {d.currency}
                </p>
              )}
              {f.rows.map(([label, value]) => (
                <div key={label} className="spread">
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <p className="body-sm">{f.warning}</p>
            <div className="spread">
              <label htmlFor="card-country">Country</label>
              <label className="bill-select funding-country">
                <span aria-hidden="true">{terms?.countryName ?? 'Choose country'} ▾</span>
                <select
                  id="card-country"
                  value={terms?.country ?? d.country ?? ''}
                  disabled={f.busy}
                  onChange={(e) => f.edit({ country: e.target.value, method: 'card' })}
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
              </label>
            </div>
            {!!f.options.length && (
              <div className="spread">
                <label htmlFor="card-method">Pay with</label>
                <label className="bill-select">
                  <select
                    id="card-method"
                    disabled={f.busy}
                    value={d.method}
                    onChange={(e) => {
                      const method = f.options.find((m) => m === e.target.value)
                      if (method) f.edit({ method })
                    }}
                  >
                    {f.options.map((m) => (
                      <option key={m} value={m}>
                        {cardMethods[m]}
                      </option>
                    ))}
                  </select>
                  <PayMarks names={d.method === 'card' ? ['visa', 'mastercard'] : d.method === 'apple' ? ['apple_pay'] : ['google_pay']} />
                </label>
              </div>
            )}
            {f.terms.isFetching && <p role="status">Checking {f.provider}…</p>}
            {wallet && (
              <>
                <p className="row-sub">
                  {f.asset} goes to this {CLUSTERS[cluster].label} wallet
                </p>
                <p className="mono">{wallet}</p>
              </>
            )}
            {f.requestId && <p>Adding money won’t pay this request. Return for a fresh quote and approve separately.</p>}
          </>
        )}
        {!!f.message && (
          <p className="body-sm" role="status">
            {f.message}
          </p>
        )}
        {!d.order && f.terms.isError && (
          <button className="button secondary" onClick={() => void f.terms.refetch()}>
            Try again
          </button>
        )}
        {!d.order && !!f.records.length && (
          <section>
            <h2 className="row-title">Recent top-ups</h2>
            {f.records.map((r) => (
              <Row
                key={r.id}
                glyph="credit-card"
                title={r.title}
                sub={r.label + ' · ' + new Date(r.createdAt).toLocaleDateString()}
                onClick={() => f.select(r.id)}
              />
            ))}
          </section>
        )}
      </div>
    </Screen>
  )
}
