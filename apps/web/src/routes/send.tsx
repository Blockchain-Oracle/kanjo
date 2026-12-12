import { useSend } from '@kanjo/api-client'
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { api, queries } from '@/lib/api'
import { usePrefs, useActiveWallet } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useSendStores } from '@/lib/send'
import { useNow } from '@/lib/view'
import { Screen } from '@/ui/screen'
import { Logo } from '@/ui/marks'
import { ClusterChip, Row } from '@/ui/parts'

export const Route = createFileRoute('/send')({
  validateSearch: (search: Record<string, unknown>): { to?: string; resume?: string } => ({
    to: typeof search.to === 'string' ? search.to : undefined,
    resume: typeof search.resume === 'string' ? search.resume : undefined,
  }),
  component: Send,
})
function Send() {
  const { to, resume } = Route.useSearch()
  const { cluster, currency } = usePrefs()
  const wallet = useActiveWallet()
  const sender = wallet?.cluster === cluster ? wallet.address : undefined
  const session = useSession(),
    now = useNow()
  const verified = isSignedIn(sender, session) && Date.parse(session?.expiresAt ?? '') > now
  const rates = useQuery(queries.rates())
  const stores = useSendStores(cluster, verified ? sender : undefined, resume)
  const navigate = useNavigate()
  const s = useSend({
    ...stores,
    api,
    cluster,
    sender,
    verified,
    fiatCurrency: currency,
    initial: to,
    open: (id) => void navigate({ to: '/r/$id', params: { id } }),
    setup: () => void navigate({ to: '/connect', search: { then: '/send?resume=' + stores.draft.get().key } }),
  })
  return (
    <Screen
      kind="pushed"
      title="Send"
      narrow
      actions={<ClusterChip cluster={cluster} short />}
      dock={
        <button className="button" disabled={s.disabled} onClick={() => void s.review()}>
          {s.busy ? 'Checking transfer…' : s.action}
        </button>
      }
    >
      <div className="stack-sm desk-narrow bill">
        <div className="spread">
          <label className="row-title" htmlFor="send-to">
            Recipient
          </label>
          <Link className="text-button" to="/scan">
            Scan QR
          </Link>
        </div>
        <input
          id="send-to"
          className="bill-note"
          disabled={s.busy}
          aria-label="Recipient address"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoCapitalize="none"
          value={s.to}
          maxLength={128}
          placeholder="Solana wallet address"
          onChange={(e) => s.edit({ to: e.target.value })}
        />
        {s.valid && <p className="mono">{s.to}</p>}
        <p className="body-sm" role={s.problem ? 'alert' : 'status'}>
          {s.verdict}
        </p>
        {s.canRetry && (
          <button className="button secondary" onClick={s.retry}>
            Check again
          </button>
        )}
        {s.valid && verified && (
          <>
            {s.naming && (
              <input
                className="bill-note"
                value={s.name}
                onChange={(e) => s.setName(e.target.value)}
                aria-label="Recipient name"
                placeholder="Name in this browser"
                maxLength={32}
              />
            )}
            <button className="text-button" onClick={s.toggleSaved}>
              {s.contact ? 'Remove ' + s.contact.name + ' from saved' : s.naming ? 'Save in this browser' : 'Save recipient'}
            </button>
          </>
        )}
        <div className="bill-card">
          <div className="spread">
            <label className="row-title" htmlFor="send-usdc">
              You send
            </label>
            <strong className="inline">
              <Logo size="sm" symbol="USDC" src={rates.data?.value.coins['usd-coin']?.image} /> USDC
            </strong>
          </div>
          <input
            id="send-usdc"
            className="bill-amount"
            data-long={s.amount.length > 10}
            disabled={s.busy}
            aria-label="USDC amount"
            inputMode="decimal"
            value={s.amount}
            maxLength={21}
            placeholder="0.00"
            onChange={(e) => s.edit({ amount: e.target.value })}
          />
          {s.amountError && <p role="alert">{s.amountError}</p>}
          <p className="body-sm">
            {sender ? 'From ' + shortAddress(sender) + ' · ' : ''}Solana {CLUSTERS[cluster].label}
          </p>
        </div>
        {s.message && <p role="alert">{s.message}</p>}
        {s.reviewed && (
          <button className="button secondary" onClick={s.reset}>
            Start another send
          </button>
        )}
        {verified && s.saved.length > 0 && (
          <div>
            <h2 className="row-title">Saved in this browser</h2>
            {s.saved.map((item) => (
              <Row
                key={item.address}
                glyph="wallet"
                title={item.name}
                sub={shortAddress(item.address)}
                onClick={() => s.edit({ to: item.address })}
              />
            ))}
          </div>
        )}
        {verified && s.previous.length > 0 && (
          <div>
            <h2 className="row-title">Recent recipients</h2>
            {s.previous.map((item) => (
              <Row
                key={item}
                glyph="clock-counter-clockwise"
                title={shortAddress(item)}
                sub="Sent on this network"
                onClick={() => s.edit({ to: item })}
              />
            ))}
          </div>
        )}
      </div>
    </Screen>
  )
}
