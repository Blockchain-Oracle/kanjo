import { Link } from '@tanstack/react-router'
import { useAlerts, alertLink } from '@kanjo/api-client'
import { alertLabels, shortAddress } from '@kanjo/domain'
import { useAlertWallet } from '@/lib/alerts'
import { api, queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Logo } from './marks'
import { PriceCredit, TerminalCredit } from './parts'
import { Sheet } from './sheet'
import '@/styles/trade.css'
import '@/styles/alerts.css'

type Props = { asset: string; symbol: string; image?: string | null; close: () => void }
export function AssetAlert(props: Props) {
  const wallet = useAlertWallet()
  return <Editor key={wallet} wallet={wallet} {...props} />
}
function Editor({ wallet, asset, symbol, image, close }: Props & { wallet: string }) {
  const { seed, then } = alertLink({ asset })
  const view = useView()
  const a = useAlerts(api, queries, wallet, view, seed)
  const { latest, rule } = a
  return (
    <Sheet title={a.saved ? 'Alert saved' : 'Alert for ' + symbol} open onClose={close} locked={a.busy}>
      <div className="al-page trade-ticket stack-sm">
        <div className="al-link">
          <Logo symbol={symbol} src={image} />
          <div>
            <strong>{symbol}</strong>
            <span className="row-sub">Mainnet · {asset.length > 24 ? shortAddress(asset) : asset}</span>
          </div>
          {latest ? <strong className="tnum">{a.format(latest.value)}</strong> : null}
        </div>
        {!wallet ? (
          <>
            <p>Sign in to save an alert for this asset. You’ll return to its alert settings.</p>
            <Link className="button" to="/connect" search={{ then }}>
              Connect wallet
            </Link>
          </>
        ) : a.saved ? (
          <>
            <p role="status">Manage this rule and see its history in Alerts.</p>
            <Link className="button" to="/alerts">
              View alerts
            </Link>
            <button className="button secondary" onClick={close}>
              Back to {symbol}
            </button>
          </>
        ) : rule ? (
          <form
            className="stack-sm"
            onSubmit={(e) => {
              e.preventDefault()
              if (a.ready) a.save()
            }}
          >
            {a.options.length > 1 ? (
              <div className="al-pills" role="group" aria-label="Measure">
                {a.options.map((k) => (
                  <button type="button" key={k} aria-pressed={rule.kind === k} onClick={() => a.measure(k)}>
                    {alertLabels[k]}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="al-pills" role="group" aria-label="Direction">
              {(['above', 'below'] as const).map((comparator) => (
                <button
                  type="button"
                  key={comparator}
                  aria-pressed={rule.comparator === comparator}
                  onClick={() => a.patch({ comparator })}
                >
                  {comparator === 'above' ? 'Rises above' : 'Falls below'}
                </button>
              ))}
            </div>
            <label className="al-entry">
              <span className="row-sub">Threshold · {a.unit}</span>
              <input
                className="trade-amount tnum"
                inputMode="decimal"
                disabled={a.busy}
                maxLength={37}
                placeholder="0.00"
                value={rule.threshold}
                onChange={(e) => a.patch({ threshold: e.target.value.replace(',', '.') })}
              />
            </label>
            {latest ? (
              <div className="al-pills" role="group" aria-label="Change from current value">
                {[-10, -5, 5, 10].map((n) => (
                  <button type="button" key={n} onClick={() => a.relative(n)}>
                    {n > 0 ? '+' : ''}
                    {n}%
                  </button>
                ))}
              </div>
            ) : null}
            <div className="al-pills" role="group" aria-label="Frequency">
              {(['once', 'repeat'] as const).map((frequency) => (
                <button type="button" key={frequency} aria-pressed={rule.frequency === frequency} onClick={() => a.patch({ frequency })}>
                  {frequency === 'once' ? 'Once' : 'Repeat'}
                </button>
              ))}
            </div>
            {a.problems || (rule.threshold && a.invalid) ? <p role="alert">{a.problems || a.invalid}</p> : null}
            {a.reading.isError ? (
              <button type="button" className="button secondary" onClick={() => void a.reading.refetch()}>
                Retry reading
              </button>
            ) : (
              <button type="submit" className="button" disabled={!a.ready}>
                {a.reading.isLoading ? 'Checking market…' : a.busy ? 'Saving…' : 'Save alert'}
              </button>
            )}
            {latest ? <PriceCredit at={latest.at} locale={view.locale} /> : null}
            {latest?.source === 'GeckoTerminal' ? <TerminalCredit at={latest.at} locale={view.locale} /> : null}
          </form>
        ) : null}
      </div>
    </Sheet>
  )
}
