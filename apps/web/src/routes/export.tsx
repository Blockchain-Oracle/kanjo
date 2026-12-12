import { EXPORT_RANGES, paymentCsv, sayProblem } from '@kanjo/api-client'
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { api } from '@/lib/api'
import { prefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { Screen } from '@/ui/screen'

export const Route = createFileRoute('/export')({ component: Export })
function Export() {
  const { cluster, currency } = usePrefs()
  const address = useActiveWallet()?.address
  const signed = isSignedIn(address, useSession())
  const [range, setRange] = useState<(typeof EXPORT_RANGES)[number]>('30 days')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const save = async () => {
    if (!address || busy) return
    setBusy(true)
    setMessage('')
    try {
      const file = await paymentCsv(api, { address, cluster, currency }, range)
      if (!file) {
        setMessage('No completed activity in this period.')
        return
      }
      if (prefs.get().active !== address || prefs.get().cluster !== cluster || !isSignedIn(address)) return
      const url = URL.createObjectURL(new Blob([file.text], { type: 'text/csv;charset=utf-8' }))
      const a = document.createElement('a')
      a.href = url
      a.download = file.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (e) {
      setMessage(sayProblem(e, 'Couldn’t export your activity. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Screen title="Export activity" kind="pushed" narrow>
      {address && signed ? (
        <div className="stack-sm desk-narrow">
          <h2 className="title">
            {CLUSTERS[cluster].label} · {shortAddress(address)}
          </h2>
          <p className="body-sm">
            This CSV includes full amounts, addresses, available network fees and signatures for completed Kanjo payments.
            {cluster === 'mainnet'
              ? ' It also lists each swap fill. Fees appear once per transaction. Historical values in ' +
                currency +
                ' are estimates. Missing prices stay blank.'
              : ''}
          </p>
          <div className="bill-card" role="radiogroup" aria-label="Period">
            {EXPORT_RANGES.map((item) => (
              <label key={item} className="spread activity-range">
                {item}
                <input
                  type="radio"
                  name="period"
                  checked={range === item}
                  disabled={busy}
                  onChange={() => {
                    setRange(item)
                    setMessage('')
                  }}
                />
              </label>
            ))}
          </div>
          {message ? <p role="status">{message}</p> : null}
          <button className="button" disabled={busy} onClick={() => void save()}>
            {busy ? 'Preparing…' : 'Download CSV'}
          </button>
        </div>
      ) : (
        <Link className="button" to="/connect" search={{ then: '/export' }}>
          Sign in to export
        </Link>
      )}
    </Screen>
  )
}
