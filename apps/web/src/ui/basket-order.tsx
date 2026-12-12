import { basketActions, useBasketOrder, type OrderProps } from '@kanjo/api-client'
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { lazy, Suspense } from 'react'
import { api } from '@/lib/api'
import { useTransferWallet } from '@/lib/transfer-wallet'
import { useView, useNow } from '@/lib/view'
import { PriceCredit, SkeletonRows } from './parts'

const PrivyPayment = lazy(() => import('@/wallets/privy').then((m) => ({ default: m.PrivyPayment })))
export function BasketOrder(props: OrderProps) {
  const w = useTransferWallet('mainnet', props.wallet),
    v = useView()
  const t = useBasketOrder(api, props, v.locale, useNow(1000), w.checkWallet)
  const { summary: q, order: o } = t
  const label = o?.groups.length === 1 ? 'Approve in wallet' : 'Approve ' + o?.groups.length + ' transactions'
  return (
    <section className="basket-summary stack-sm basket-order" aria-label="Trade basket">
      <div className="spread">
        <h3 className="row-title">{q?.title ?? 'Trade basket'}</h3>
        <span className="row-sub">{shortAddress(props.wallet)} · Mainnet</span>
      </div>
      {q && o ? (
        <>
          <h4 className="row-title">{q.label} · xStocks</h4>
          <p className="body-sm">{q.note}</p>
          <p className="body-sm">{q.progress}</p>
          {q.groups.map((g) => (
            <div className="stack-sm basket-group" key={g.key}>
              {q.groups.length > 1 ? <p className="row-title">{g.title}</p> : null}
              {g.legs.map((l) => (
                <div className="stack-sm" key={l.mint}>
                  <p className="row-sub">{l.name}</p>
                  <p className="row-title tnum">{l.text}</p>
                  <p className="body-sm">{l.floor}</p>
                  <p className="row-sub">{l.extra}</p>
                </div>
              ))}
              <p className="body-sm">{g.cost}</p>
              {g.result ? <p className="body-sm">{g.result}</p> : null}
              {g.signature ? (
                <a className="basket-link" target="_blank" rel="noreferrer" href={CLUSTERS.mainnet.explorerTx(g.signature)}>
                  View on Solana Explorer ↗
                </a>
              ) : null}
            </div>
          ))}
          {o.status === 'quoted' ? (
            <>
              <p className="body-sm">
                {q.cost} · Slippage limit {t.slippage}
              </p>
              <p className="row-title tnum">{t.seconds ? 'Quote expires in ' + t.seconds + 's' : 'Quote expired'}</p>
              {t.seconds ? (
                w.device?.via === 'privy' ? (
                  <Suspense fallback={<p>Opening wallet…</p>}>
                    <PrivyPayment payer={props.wallet} cluster="mainnet" label={label} busy={t.busy || !!t.error} approveMany={t.approve} />
                  </Suspense>
                ) : (
                  <button className="button" disabled={t.busy || !!t.error} onClick={() => void t.approve(w.signMany)}>
                    {label}
                  </button>
                )
              ) : null}
            </>
          ) : null}
          {t.canRetry ? (
            <button className="button" disabled={t.disabled} onClick={() => void t.review(true)}>
              Review unfilled stocks
            </button>
          ) : null}
          {q.closed || o.status === 'quoted' ? (
            <button className="button secondary" disabled={t.busy} onClick={t.close}>
              Back to basket
            </button>
          ) : null}
        </>
      ) : (
        <>
          {t.loading ? <SkeletonRows count={2} /> : null}
          {t.available ? (
            <>
              <p className="body-sm tnum">{v.hidden ? 'Balances hidden' : t.available}</p>
              <details>
                <summary>Current weights and targets</summary>
                {t.rows.map((row) => (
                  <div key={row.mint} className="basket-weight">
                    <span className="row-main">
                      <span className="row-title">{row.symbol}</span>
                      <span className="row-sub">{v.hidden ? '••••' : row.shown}</span>
                    </span>
                    <span className="body-sm">{v.hidden ? '••••' : row.weights}</span>
                  </div>
                ))}
                <PriceCredit locale={v.locale} at={t.at} />
              </details>
            </>
          ) : null}
          <div className="market-tabs">
            {basketActions.map(([value, name]) => (
              <button key={value} disabled={t.busy} aria-pressed={t.action === value} onClick={() => t.mode(value)}>
                {name}
              </button>
            ))}
          </div>
          {t.action === 'rebalance' ? (
            <p className="body-sm">
              Sell overweight stocks first and use the proceeds for underweight stocks. Each change needs a gap of at least 2 percentage
              points and US$1.
            </p>
          ) : (
            <>
              <label className="stack-sm">
                <span className="body-sm">{t.action === 'buy' ? 'Amount in USDC' : 'Percentage to sell'}</span>
                <input
                  value={t.amount}
                  disabled={t.busy}
                  inputMode={t.action === 'buy' ? 'decimal' : 'numeric'}
                  placeholder={t.action === 'buy' ? t.min + ' minimum' : '25–100'}
                  onChange={(e) => t.edit(e.target.value)}
                />
              </label>
              {t.action === 'sell' ? (
                <div className="market-tabs">
                  {['25', '50', '75', '100'].map((n) => (
                    <button key={n} onClick={() => t.edit(n)} aria-pressed={n === t.amount}>
                      {n}%
                    </button>
                  ))}
                </div>
              ) : null}
            </>
          )}
          {t.action !== 'buy' ? (
            <p className="body-sm">Applies to all available units of these stocks in this wallet, including purchases outside Kanjo.</p>
          ) : null}
          {t.problem && !(t.action === 'buy' && !t.amount) ? <p className="body-sm">{t.problem}</p> : null}
          <button className="button" disabled={t.disabled || !!t.problem} onClick={() => void t.review()}>
            {t.busy ? 'Checking routes…' : 'Review order'}
          </button>
          {t.past.length ? (
            <details>
              <summary>Order history</summary>
              {t.past.map((item) => (
                <button key={item.id} className="basket-stock" onClick={item.show}>
                  <span className="row-main">
                    <span className="row-title">{item.label}</span>
                    <span className="row-sub">{item.time}</span>
                  </span>
                  ›
                </button>
              ))}
            </details>
          ) : null}
        </>
      )}
      {t.error ? (
        <p className="body-sm" role="alert">
          {t.error}
        </p>
      ) : null}
      {t.error || !q ? (
        <button className="basket-link" disabled={t.busy} onClick={t.refresh}>
          Refresh holdings and orders
        </button>
      ) : null}
    </section>
  )
}
