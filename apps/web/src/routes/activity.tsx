import { ACTIVITY_FILTERS, useActivity, sayProblem } from '@kanjo/api-client'
import { CLUSTERS, shortAddress, type ClusterId } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, Link } from '@tanstack/react-router'
import { api, queries } from '@/lib/api'
import { LOCALE, usePrefs, useActiveWallet } from '@/lib/prefs'
import { useSession, isSignedIn } from '@/lib/session'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { SkeletonRows } from '@/ui/parts'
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
          <section className="bill-card">
            <h2 className="title">Your payments and requests</h2>
            <p className="body-sm">Sign in with your wallet to see its {CLUSTERS[cluster].label} history and receipts.</p>
            <Link className="button" to="/connect" search={{ then: '/activity' }}>
              {address ? 'Verify this wallet' : 'Set up wallet'}
            </Link>
          </section>
        )}
      </div>
    </Screen>
  )
}
function Feed({ cluster, address, hidden }: { cluster: ClusterId; address: string; hidden: boolean }) {
  const rates = useQuery(queries.rates())
  const a = useActivity(api, { cluster, address }, LOCALE, hidden)
  const { feed, summary } = a
  const search = 'Search payments and requests'
  return (
    <>
      <p className="row-sub">
        {CLUSTERS[cluster].label} · {shortAddress(address)} · Kanjo payments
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
        {ACTIVITY_FILTERS.map((value) => (
          <button className="pill" key={value} onClick={() => a.setFilter(value)} aria-pressed={a.filter === value}>
            {value}
          </button>
        ))}
      </div>
      {feed.isError ? (
        <div className="bill-card">
          <p role="alert">{sayProblem(feed.error, 'Couldn’t refresh your activity. Try again.')}</p>
          <button className="button secondary" onClick={() => void feed.refetch()}>
            Retry
          </button>
        </div>
      ) : null}
      {feed.isPending ? (
        <SkeletonRows count={4} />
      ) : !feed.isError && !a.groups.length ? (
        <div className="bill-card">
          <h2 className="title">{a.empty}</h2>
          <p className="body-sm">
            {a.filter === 'All' && !a.input ? 'Your requests and payments will appear here.' : 'Try another search or filter.'}
          </p>
        </div>
      ) : null}
      {a.groups.map(([day, rows]) => (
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
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {feed.hasNextPage ? (
        <button className="button secondary" disabled={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>
          Show earlier activity
        </button>
      ) : null}
    </>
  )
}
