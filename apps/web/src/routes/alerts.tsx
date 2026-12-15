import { Link, createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { alertLabels, dateTime, shortAddress, type AlertSample } from '@kanjo/domain'
import { alertValue, describeAlert, useAlerts, alertLink, type AlertCenter, type AlertSeed } from '@kanjo/api-client'
import { api, queries } from '@/lib/api'
import { useAlertWallet } from '@/lib/alerts'
import { useView } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { PriceCredit, TerminalCredit, SkeletonRows } from '@/ui/parts'
import { Logo } from '@/ui/marks'
import '@/styles/trade.css'
import '@/styles/alerts.css'

const pos = z.coerce.number().int().positive().optional().catch(undefined)
export const Route = createFileRoute('/alerts')({
  validateSearch: z.object({
    asset: z.string().optional().catch(undefined),
    id: pos,
    vault: pos,
    event: z.uuid().optional().catch(undefined),
  }),
  component: Alerts,
})
function Alerts() {
  const wallet = useAlertWallet()
  const { seed, then } = alertLink(Route.useSearch())
  return (
    <Screen kind="pushed" title="Alerts" back="/" narrow>
      <div className="stack desk-narrow trade-ticket al-page">
        {wallet ? (
          <Center key={wallet + then} wallet={wallet} seed={seed} />
        ) : (
          <>
            <h2 className="title">Know when things change</h2>
            <p>
              Follow a price, pool liquidity, the top ten holders or your loan health. Sign in with the wallet you want to use for alerts.
            </p>
            <Link className="button" to="/connect" search={{ then }}>
              Connect wallet
            </Link>
            <Link className="button secondary" to="/explore">
              Explore markets
            </Link>
          </>
        )}
      </div>
    </Screen>
  )
}
function Source({ s, locale }: { s: AlertSample; locale: string }) {
  return s.source === 'Jupiter Lend' ? (
    <p className="row-sub">Jupiter Lend · {dateTime(s.at, locale)}</p>
  ) : (
    <>
      <PriceCredit locale={locale} at={s.at} />
      {s.source === 'GeckoTerminal' ? <TerminalCredit locale={locale} at={s.at} /> : null}
    </>
  )
}
function Plot({ a }: { a: AlertCenter }) {
  const c = a.chart
  if (!c) return null
  return (
    <figure className="al-plot">
      <svg viewBox="0 0 300 104" role="img" aria-label={a.name + ' over time. Dashed line at ' + a.format(a.boundary)}>
        <path d={c.target} stroke="var(--text-2)" strokeDasharray="4 4" />
        <path d={c.value} stroke="currentColor" strokeWidth={2} />
        <circle cx={294} cy={c.y} r={4} stroke="var(--ember)" strokeWidth={3} fill="var(--inset)" />
      </svg>
      <figcaption className="row-sub">
        {a.chartStale ? 'Last available chart · ' : ''}Dashed line · {a.format(a.boundary)}
        {a.loan ? ' at crossing' : ''}
        <br />
        {dateTime(c.start, a.locale)} – {dateTime(c.end, a.locale)}
      </figcaption>
    </figure>
  )
}
function Center({ wallet, seed }: { wallet: string; seed: AlertSeed }) {
  const view = useView()
  const a = useAlerts(api, queries, wallet, view, seed)
  const { locale, draft, rule, latest, history, snap } = a
  const root = !draft && !a.picking && !a.eventId
  return (
    <>
      <div className="al-head">
        {root ? (
          <div>
            <h2 className="title">{a.rows.filter((r) => r.active).length} active</h2>
            <p className="row-sub">{shortAddress(wallet)} · Mainnet data</p>
          </div>
        ) : (
          <button className="al-action" disabled={a.busy} onClick={a.back}>
            ‹ All alerts
          </button>
        )}
        {root ? (
          <button className="button" onClick={a.start}>
            New alert
          </button>
        ) : (
          <span className="row-sub">Mainnet data</span>
        )}
      </div>
      {a.problems ? <p role="alert">{a.problems}</p> : null}
      {history.isError ? (
        <button className="button secondary" onClick={() => void history.refetch()}>
          Retry alert history
        </button>
      ) : null}
      {a.picking ? (
        <div className="stack-sm">
          <h2 className="title">Choose a market</h2>
          <input
            aria-label="Search markets"
            className="al-search"
            type="search"
            placeholder="Name, ticker or mint"
            value={a.query}
            maxLength={80}
            onChange={(e) => a.search(e.target.value)}
          />
          {a.query.trim().length < 2 ? (
            a.quick.map((q) => (
              <button key={q.ref} className="al-link" onClick={() => a.choose(q.ref)}>
                <Logo src={null} symbol={q.symbol} />
                <strong>{q.name}</strong>
                <span>›</span>
              </button>
            ))
          ) : a.hits.length ? (
            a.hits.map((h, i) => (
              <button key={i} className="al-link" onClick={() => a.choose(h.ref)}>
                <Logo src={h.image} symbol={h.symbol} />
                <span>
                  <span className="row-title">{h.name}</span>
                  <span className="row-sub">
                    {h.symbol} · {h.kind} · {shortAddress(h.ref)}
                  </span>
                </span>
                <span>›</span>
              </button>
            ))
          ) : a.remote.isError ? (
            <button className="button secondary" onClick={() => void a.remote.refetch()}>
              Retry search
            </button>
          ) : a.remote.isFetching ? (
            <SkeletonRows count={2} />
          ) : (
            <p className="row-sub">No matches yet</p>
          )}
          {a.remote.data ? <PriceCredit locale={locale} at={null} /> : null}
          <p className="row-sub">For loan health, open a position in Stock loans.</p>
        </div>
      ) : draft || a.eventId ? (
        <>
          {a.eventId && !a.event ? (
            history.isLoading ? (
              <SkeletonRows />
            ) : (
              <p>This alert is unavailable for this wallet. Check the wallet you used to set it.</p>
            )
          ) : null}
          {rule ? (
            <section className="stack-sm">
              {latest ? (
                <div className="al-link">
                  <Logo symbol={latest.symbol} src={latest.image} />
                  <div>
                    <h2 className="row-title">
                      {latest.symbol} · {a.name}
                    </h2>
                    <span className="row-sub">{a.mint ? shortAddress(a.mint) : rule.subject}</span>
                  </div>
                </div>
              ) : a.reading.isLoading ? (
                <SkeletonRows count={1} />
              ) : null}
              {draft && !a.loan && a.options.length > 1 ? (
                <div className="al-pills" role="group" aria-label="Measure">
                  {a.options.map((k) => (
                    <button key={k} aria-pressed={rule.kind === k} onClick={() => a.measure(k)}>
                      {alertLabels[k]}
                    </button>
                  ))}
                </div>
              ) : null}
              {a.reading.isError ? (
                <button className="button secondary" onClick={() => void a.reading.refetch()}>
                  Retry reading
                </button>
              ) : null}
              {latest ? (
                <div className="trade-box">
                  <p className="row-sub">
                    {snap ? 'At crossing' : a.reading.isError ? 'Last known' : 'Latest'} · {a.unit}
                  </p>
                  <h2 className="title tnum">{a.format(latest.value)}</h2>
                  {snap ? (
                    <p className="body-sm">
                      From {a.format(snap.from.value)} · {dateTime(snap.from.at, locale)}
                      <br />
                      {a.shown?.summary} · {dateTime(snap.to.at, locale)}
                    </p>
                  ) : null}
                  <Plot a={a} />
                  <Source s={latest} locale={locale} />
                </div>
              ) : null}
              {draft ? (
                <form
                  className="stack-sm"
                  onSubmit={(e) => {
                    e.preventDefault()
                    a.save()
                  }}
                >
                  {a.loan ? (
                    <>
                      <h3 className="row-title">Buffer above liquidation</h3>
                      <div className="al-pills">
                        {a.buffers.map((n) => (
                          <button
                            type="button"
                            key={n}
                            aria-pressed={rule.threshold === String(n)}
                            onClick={() => a.patch({ threshold: String(n) })}
                          >
                            {n}%
                          </button>
                        ))}
                      </div>
                      {a.boundary ? (
                        <p>Notify me below {a.format(a.boundary)}. The threshold moves with the loan’s liquidation price.</p>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <div className="al-pills">
                        {(['above', 'below'] as const).map((k) => (
                          <button type="button" key={k} aria-pressed={rule.comparator === k} onClick={() => a.patch({ comparator: k })}>
                            {k === 'above' ? 'Rises above' : 'Falls below'}
                          </button>
                        ))}
                      </div>
                      <label className="al-entry row-sub">
                        Threshold · {a.unit}
                        <input
                          className="trade-amount tnum"
                          inputMode="decimal"
                          placeholder="0.00"
                          value={rule.threshold}
                          maxLength={37}
                          onChange={(e) => a.patch({ threshold: e.target.value.replace(',', '.') })}
                        />
                      </label>
                      <div className="al-pills">
                        {[-10, -5, 5, 10].map((n) => (
                          <button key={n} type="button" disabled={!a.sample} onClick={() => a.relative(n)}>
                            {n > 0 ? '+' : ''}
                            {n}%
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="al-pills">
                    {(['once', 'repeat'] as const).map((k) => (
                      <button type="button" key={k} aria-pressed={rule.frequency === k} onClick={() => a.patch({ frequency: k })}>
                        {k === 'once' ? 'Once' : 'Repeat'}
                      </button>
                    ))}
                  </div>
                  <p className="row-sub">
                    {rule.frequency === 'once'
                      ? 'Turns off after the first crossing.'
                      : 'Alerts again only after the value returns and crosses again.'}
                  </p>
                  {rule.threshold && a.invalid ? <p role="alert">{a.invalid}</p> : null}
                  <button className="button" disabled={!a.ready}>
                    {a.busy ? 'Saving…' : draft.edit ? 'Update and activate' : 'Save alert'}
                  </button>
                </form>
              ) : null}
              {snap && a.event ? (
                <>
                  <p className="row-sub">{a.event.delivery}</p>
                  {a.sample && !a.reading.isError ? (
                    <>
                      <p className="row-title">Now · {a.format(a.sample.value)}</p>
                      <Source s={a.sample} locale={locale} />
                    </>
                  ) : null}
                  <p className="body-sm">{a.explanation}</p>
                  {a.canSwap ? (
                    <Link className="button" to="/trade" search={{ mint: a.mint, side: 'sell', alert: a.event.id }}>
                      Review swap
                    </Link>
                  ) : null}
                  {a.loan ? (
                    <Link className="button" to="/loan" search={{ vault: rule.vaultId, id: rule.positionId }}>
                      Check loan
                    </Link>
                  ) : (
                    <Link className="button secondary" to="/token/$ref" params={{ ref: rule.subject }}>
                      Open market
                    </Link>
                  )}
                  {a.news.data?.value.items.slice(0, 3).map((story) => (
                    <p className="body-sm" key={story.title}>
                      {story.url ? (
                        <a href={story.url} rel="noreferrer" target="_blank">
                          {story.title} ↗
                        </a>
                      ) : (
                        story.title
                      )}
                      <br />
                      {story.source} · {dateTime(story.posted, locale)}
                    </p>
                  ))}
                  {a.news.data ? <PriceCredit at={a.news.data.fetchedAt} locale={locale} /> : null}
                </>
              ) : null}
            </section>
          ) : null}
        </>
      ) : (
        <>
          {a.saved ? <p role="status">Alert saved. You’ll see crossings here.</p> : null}
          {history.isLoading ? <SkeletonRows /> : null}
          {a.events.length ? (
            <section>
              <h2 className="row-title">Triggered</h2>
              {a.events.map((e) => {
                const { sample, rule, to } = e.snapshot,
                  d = describeAlert(rule, sample, locale)
                return (
                  <button className="al-link" key={e.id} onClick={() => a.open(e.id)}>
                    <Logo src={sample.image} symbol={sample.symbol} />
                    <span>
                      <span className="row-title">
                        {d.title} · {d.summary}
                      </span>
                      <span className="row-sub">
                        {alertValue(rule, to.value, locale)} · {dateTime(to.at, locale)}
                      </span>
                    </span>
                    <span>›</span>
                  </button>
                )
              })}
            </section>
          ) : null}
          {history.data && !a.rows.length ? (
            <div className="trade-box">
              <h2 className="title">What should we watch?</h2>
              <p className="body-sm">Set a price, liquidity or holder threshold. For loan health, open a position in Stock loans.</p>
            </div>
          ) : null}
          {a.rows.length ? (
            <section>
              <h2 className="row-title">Your rules</h2>
              {a.rows.map((r) => {
                const d = describeAlert(r.rule, r.sample, locale)
                return (
                  <article key={r.id} className="al-rule">
                    <button className="al-link" onClick={() => a.edit(r)}>
                      <Logo symbol={d.title} src={r.sample?.image} />
                      <span>
                        <span className="row-title">
                          {d.title} · {d.summary}
                        </span>
                        <span className="row-sub">
                          {r.active ? 'Active' : 'Off'} · {r.rule.frequency === 'once' ? 'Once' : 'Repeats'}
                          {r.checkedAt ? ' · Checked ' + dateTime(r.checkedAt, locale) : ''}
                        </span>
                      </span>
                      <span>Edit</span>
                    </button>
                    {r.error ? <p className="body-sm">{r.error}</p> : null}
                    <div className="al-head">
                      {a.removing === r.id ? (
                        <>
                          <button className="al-action" onClick={() => a.remove('')}>
                            Keep
                          </button>
                          <button className="al-action" disabled={a.busy} onClick={() => a.change(r, 'remove')}>
                            Confirm removal
                          </button>
                        </>
                      ) : (
                        <>
                          <button className="al-action" disabled={a.busy} onClick={() => a.change(r, r.active ? 'pause' : 'resume')}>
                            {r.active ? 'Pause' : 'Resume'}
                          </button>
                          <button className="al-action" onClick={() => a.remove(r.id)}>
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                )
              })}
            </section>
          ) : null}
          {a.events.length || a.rows.length ? (
            <>
              <PriceCredit locale={locale} at={null} />
              <TerminalCredit locale={locale} at={null} />
            </>
          ) : null}
        </>
      )}
    </>
  )
}
