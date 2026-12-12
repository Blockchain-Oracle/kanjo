import { useActivity, sayProblem } from '@kanjo/api-client'
import { CLUSTERS, shortAddress, type ClusterId } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { api, queries } from '@/lib/api'
import { LOCALE, usePrefs, useActiveWallet } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { PriceCredit, RpcCredit, TerminalCredit, SkeletonRows } from '@/ui/parts'
import { Icon, Logo } from '@/ui/marks'

export const Route = createFileRoute('/activity')({ component: Activity })
function Activity() {
  const { cluster, hidden } = usePrefs()
  const address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow(30000)
  const signed = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  return (
    <Screen
      narrow
      kind="root"
      tab="activity"
      title="Activity"
      actions={
        signed ? (
          <Link className="icon-button" to="/export" aria-label="Export activity">
            <Icon name="export" />
          </Link>
        ) : null
      }
    >
      <div className="desk-narrow stack-sm">
        <div className="activity-desktop">
          <h1 className="title">Activity</h1>
          {signed ? (
            <Link className="text-button" to="/export" aria-label="Export activity">
              <Icon name="export" /> Export activity
            </Link>
          ) : null}
        </div>
        {address && signed ? (
          <Feed key={cluster + address} address={address} cluster={cluster} hidden={hidden} />
        ) : (
          <section className="bill-card activity-start">
            <Icon name="clock-counter-clockwise" />
            <h2 className="title">Your payments and requests</h2>
            <p className="body-sm">Sign in with your wallet to see its {CLUSTERS[cluster].label} history and receipts.</p>
            <Link className="button" to="/connect" search={{ then: '/activity' }}>
              {address ? 'Verify this wallet' : 'Set up wallet'}
            </Link>
            <Link className="button secondary" to="/request">
              Request money
            </Link>
          </section>
        )}
      </div>
    </Screen>
  )
}
function Feed({ cluster, address, hidden }: { cluster: ClusterId; address: string; hidden: boolean }) {
  const rates = useQuery(queries.rates())
  const { currency } = usePrefs()
  const a = useActivity(api, { cluster, address, currency }, LOCALE, hidden)
  const { swaps } = a
  const showSwaps = cluster === 'mainnet' && (a.filter === 'All' || a.filter === 'Swaps')
  const only = a.filter === 'Swaps'
  const { feed, summary } = a
  const search = showSwaps ? 'Search activity' : 'Search payments'
  return (
    <>
      <p className="row-sub">
        {CLUSTERS[cluster].label} · {shortAddress(address)} · {cluster === 'mainnet' ? 'Payments and swaps' : 'Kanjo payments'}
      </p>
      <div className="asset-search">
        <Icon name="magnifying-glass" />
        <input
          type="search"
          aria-label={search}
          maxLength={100}
          placeholder={search}
          value={a.input}
          onChange={(e) => a.setInput(e.currentTarget.value)}
          autoComplete="off"
          spellCheck={false}
        />
      </div>
      {summary ? (
        <section className="bill-card">
          <h2 className="row-title">Last 7 days</h2>
          <div className="spread">
            <span>Received</span>
            <strong>{summary.received}</strong>
          </div>
          <div className="spread">
            <span>Sent</span>
            <strong>{summary.sent}</strong>
          </div>
          {summary.assets.map(([label, value]) => (
            <div key={label} className="spread">
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
          {summary.sentSol && (
            <div className="spread">
              <span>Paid with SOL</span>
              <strong>{summary.sentSol}</strong>
            </div>
          )}
        </section>
      ) : null}
      <div className="pills activity-tabs" role="group" aria-label="Filter activity">
        {a.filters.map((value) => (
          <button className="pill" key={value} onClick={() => a.setFilter(value)} aria-pressed={a.filter === value}>
            {value}
          </button>
        ))}
      </div>
      {showSwaps ? (
        <section className="stack-sm" style={{ overflowWrap: 'anywhere' }}>
          {swaps.history.isError ? (
            <button className="button secondary" onClick={() => void swaps.history.refetch()}>
              Retry swap history
            </button>
          ) : null}
          {swaps.history.isPending ? <SkeletonRows count={1} /> : null}
          {swaps.summary ? (
            <div className="stack-xs">
              <h2 className="row-title">Swaps · last 7 days</h2>
              <p>{swaps.summary}</p>
              {swaps.realized ? <p className="row-sub">{swaps.realized}</p> : null}
            </div>
          ) : null}
          {swaps.partial ? <p className="body-sm">Some swaps may be missing or out of date.</p> : null}
          {only && !swaps.groups.length && swaps.history.data ? <p className="body-sm">No matching swaps in the loaded dates.</p> : null}
          {(only ? swaps.groups : swaps.groups.slice(0, 3)).map((g) => (
            <article key={g.id}>
              <button
                className="row activity-payment"
                aria-expanded={g.id === swaps.selected}
                onClick={() => swaps.select(swaps.selected === g.id ? '' : g.id)}
              >
                <Logo src={g.image} symbol={g.symbol} />
                <span className="row-main">
                  <span className="row-title">{g.title}</span>
                  <span className="row-sub">{g.time}</span>
                  <span className="row-sub">{g.note}</span>
                </span>
                <span className="row-end">
                  <span className="row-title tnum">{g.amount} ›</span>
                </span>
              </button>
              {g.id === swaps.selected ? (
                <div className="bill-card stack-sm">
                  <h3 className="row-title">{g.evidence}</h3>
                  {g.lines.map((l) => (
                    <div key={l.id} className="stack-xs">
                      <p className="body-sm">{l.name}</p>
                      <p className="row-sub">{l.mints}</p>
                      <p>{l.price}</p>
                      <p className="row-sub">{l.source}</p>
                    </div>
                  ))}
                  <p className="body-sm">Network fee · {g.fee}</p>
                  <a className="button secondary" href={g.url} target="_blank" rel="noreferrer">
                    Open Solana Explorer ↗
                  </a>
                </div>
              ) : null}
            </article>
          ))}
          {only && swaps.from ? <p className="row-sub">Showing back to {swaps.from}</p> : null}
          {only && swaps.history.hasNextPage ? (
            <button
              className="button secondary"
              disabled={swaps.history.isFetchingNextPage}
              onClick={() => void swaps.history.fetchNextPage()}
            >
              {swaps.isMore ? 'More swaps' : 'Previous 30 days'}
            </button>
          ) : null}
          {!only && (swaps.groups.length > 3 || swaps.history.hasNextPage) ? (
            <button className="button secondary" onClick={() => a.setFilter('Swaps')}>
              View swap history
            </button>
          ) : null}
          {swaps.groups.length || swaps.summary ? (
            <>
              <PriceCredit locale={LOCALE} at={swaps.at} />
              <TerminalCredit locale={LOCALE} at={swaps.at} />
              <RpcCredit cluster={cluster} locale={LOCALE} at={null} />
            </>
          ) : null}
        </section>
      ) : null}
      {!only && feed.isError ? (
        <div className="bill-card">
          <p role="alert">{sayProblem(feed.error, 'Couldn’t refresh your activity. Try again.')}</p>
          <button className="button secondary" onClick={() => void feed.refetch()}>
            Retry
          </button>
        </div>
      ) : null}
      {!only && feed.isPending ? (
        <SkeletonRows count={4} />
      ) : !only && !feed.isError && !a.groups.length && !(showSwaps && (swaps.groups.length || swaps.history.isPending)) ? (
        <div className="bill-card">
          <h2 className="title">{a.empty}</h2>
          <p className="body-sm">
            {a.filter === 'All' && !a.input
              ? cluster === 'mainnet'
                ? 'Your payments, requests and swaps will appear here.'
                : 'Your requests and payments will appear here.'
              : 'Try another search or filter.'}
          </p>
          {a.filter === 'All' && !a.input ? (
            <Link className="button" to="/request">
              Request money
            </Link>
          ) : (
            <button
              className="button secondary"
              onClick={() => {
                a.setFilter('All')
                a.setInput('')
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : null}
      {!only &&
        a.groups.map(([day, rows]) => (
          <section key={day} className="stack-xs">
            <h2 className="row-title">{day}</h2>
            <div className="list">
              {rows.map((row) => (
                <Link className="row activity-payment" key={row.id} to="/r/$id" params={{ id: row.id }}>
                  <Logo
                    symbol={row.symbol}
                    src={row.image !== undefined ? row.image : rates.data?.value.coins[row.symbol === 'SOL' ? 'solana' : 'usd-coin']?.image}
                  />
                  <span className="row-main">
                    <span className="row-title">{row.name}</span>
                    <span className="row-sub">{row.detail}</span>
                  </span>
                  <span className="row-end">
                    <span className={'row-title tnum' + (row.positive ? ' up' : '')}>{row.amount}</span>
                    <span className="row-sub">{row.time}</span>
                    {row.value ? <span className="row-sub">{row.value}</span> : null}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      {!only && a.groups.length && cluster === 'mainnet' ? <PriceCredit locale={LOCALE} at={null} /> : null}
      {feed.hasNextPage ? (
        <button className="button secondary" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
          Show earlier activity
        </button>
      ) : null}
    </>
  )
}
