import {
  useRecentLoans,
  useLoans,
  useLoanVaults,
  loanLabels,
  loanModes,
  loanTerms,
  type LoanProps,
  type StockVault,
} from '@kanjo/api-client'
import { MainnetButton } from '@/ui/preferences'
import { CLUSTERS, shortAddress, percent } from '@kanjo/domain'
import { Link } from '@tanstack/react-router'
import { lazy, Suspense } from 'react'
import { api } from '@/lib/api'
import { useView } from '@/lib/view'
import { useLoan } from '@/lib/loan'
import { useTrader } from '@/lib/trade'
import { useActiveWallet } from '@/lib/prefs'
import { Logo } from './marks'
import { ClusterChip, SkeletonRows } from './parts'
import { Screen } from './screen'
import '@/styles/trade.css'
import '@/styles/loan.css'
const PrivyPayment = lazy(() => import('@/wallets/privy').then((m) => ({ default: m.PrivyPayment })))
function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="trade-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="body-sm">{k}</dt>
          <dd className="body-sm tnum">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
function Terms({ v }: { v: StockVault }) {
  const t = loanTerms(v, useView())
  return (
    <section className="stack-sm">
      <h3 className="row-title">Vault terms</h3>
      <Facts rows={t.terms} />
      <p className="row-sub">{t.source}</p>
    </section>
  )
}
function VaultLink({ v, detail = false }: { v: StockVault; detail?: boolean }) {
  const t = loanTerms(v, useView())
  return (
    <Link className="loan-entry" to="/borrow" search={{ vault: v.id }}>
      <Logo src={v.image} symbol={v.symbol} />
      <span>
        <span className="row-title">
          {detail ? 'Borrow against ' : ''}
          {v.symbol}
        </span>
        <span className="row-sub">{t.summary}</span>
      </span>
      <span aria-hidden>›</span>
    </Link>
  )
}
export function StockLoan({ mint }: { mint: string }) {
  const q = useLoanVaults(api),
    v = q.data?.items.find((v) => v.mint === mint)
  return v ? <VaultLink v={v} detail /> : null
}
export function LoanStrip({ home = false }: { home?: boolean }) {
  const wallet = useTrader(),
    q = useLoans(api, wallet),
    view = useView()
  if (!wallet) return null
  if (q.isLoading) return home ? null : <SkeletonRows count={2} />
  if (q.isError)
    return (
      <button className="button secondary" onClick={() => void q.refetch()}>
        Retry loans
      </button>
    )
  const list = q.data?.items ?? []
  if (home && !list.length && !q.data?.incomplete) return null
  return (
    <section className="stack-sm">
      <h3 className="row-title">{list.length ? 'Your loans' : 'No loans'}</h3>
      {q.data?.incomplete ? (
        <p className="body-sm">Some vaults are unavailable. Check again for other positions.</p>
      ) : null}
      {list.map((l) => (
        <Link className="loan-entry" key={l.vaultId + '-' + l.id} to="/loan" search={{ vault: l.vaultId, id: l.id }}>
          <Logo symbol={l.vault.symbol} src={l.vault.image} />
          <span>
            <span className="row-title">
              {l.vault.symbol} · #{l.id}
            </span>
            <span className="body-sm">
              {view.hidden ? 'Balances hidden' : l.health.debt + ' USDC owed · ' + l.health.health}
            </span>
            <span className="row-sub">
              {view.hidden ? '' : l.shown + ' locked · '}
              {l.vault.stale ? 'Last known terms' : 'Jupiter Lend'}
            </span>
          </span>
          <span aria-hidden>›</span>
        </Link>
      ))}
    </section>
  )
}
export function Loans({
  vaultId = 0,
  positionId = 0,
  existing = false,
}: {
  vaultId?: number
  positionId?: number
  existing?: boolean
}) {
  const device = useActiveWallet()
  const list = useLoanVaults(api),
    wallet = useTrader(),
    v = list.data?.items.find((t) => t.id === vaultId)
  const view = useView(),
    devnet = view.cluster !== 'mainnet'
  const then =
    (existing ? '/loan' : '/borrow') + (vaultId ? '?vault=' + vaultId + (positionId ? '&id=' + positionId : '') : '')
  return (
    <Screen
      kind="pushed"
      narrow
      title={existing ? 'Stock loans' : 'Borrow USDC'}
      back="/explore"
      actions={<ClusterChip cluster={view.cluster} short />}
    >
      <div className="stack desk-narrow trade-ticket loan-page">
        {list.isError ? (
          <button className="button secondary" onClick={() => void list.refetch()}>
            Retry vaults
          </button>
        ) : list.isLoading ? (
          <SkeletonRows count={3} />
        ) : !vaultId && !positionId ? (
          <>
            <LoanStrip />
            {wallet ? <Recent wallet={wallet} /> : null}
            <h2 className="title">Choose collateral</h2>
            <p className="body-sm">
              Borrow USDC on Mainnet. Interest varies and your collateral can be sold if its value falls.
            </p>
            {list.data?.incomplete ? <p className="body-sm">Some vaults are unavailable.</p> : null}
            <div>
              {list.data?.items.map((v) => (
                <VaultLink key={v.id} v={v} />
              ))}
            </div>
          </>
        ) : !v || existing !== !!positionId ? (
          <p className="body-sm">Choose a valid vault and position from Stock loans.</p>
        ) : (
          <>
            <div className="cluster">
              <Logo src={v.image} symbol={v.symbol} />
              <div>
                <h2 className="title">
                  {v.symbol}
                  {positionId ? ' #' + positionId : ''}
                </h2>
                <p className="row-sub">
                  Mainnet · Vault {v.id}
                  {wallet ? ' · ' + shortAddress(wallet) : ''}
                </p>
              </div>
            </div>
            {wallet && !devnet ? (
              <Ticket
                key={wallet + ':' + vaultId + ':' + positionId}
                wallet={wallet}
                vaultId={vaultId}
                positionId={positionId}
              />
            ) : (
              <>
                <Terms v={v} />
                {devnet ? (
                  <div className="stack-sm">
                    <h2 className="title">Stock loans use Mainnet</h2>
                    <p className="body-sm">
                      You can read the terms here. Borrowing locks stock tokens as collateral. Devnet test funds stay on
                      Devnet.
                    </p>
                    <MainnetButton />
                  </div>
                ) : !wallet ? (
                  <div className="stack-sm">
                    <h2 className="title">Check your stock collateral</h2>
                    <p className="body-sm">Verify a Mainnet wallet to see loans and eligible balances.</p>
                    <Link className="button" to="/connect" search={{ then }}>
                      {device ? 'Verify wallet' : 'Connect wallet'}
                    </Link>
                  </div>
                ) : null}
              </>
            )}
          </>
        )}
      </div>
    </Screen>
  )
}
function Ticket(props: LoanProps) {
  const t = useLoan(props),
    o = t.order,
    q = o?.review,
    v = t.v,
    { locale } = useView()
  const { positionId } = props
  if (t.loading) return <SkeletonRows count={3} />
  if (!positionId && !o && v && t.a?.balances.free === '0' && !t.error)
    return (
      <div className="stack">
        <h2 className="title">No {v.symbol} available to lock</h2>
        <p className="body-sm">
          A loan locks your available {v.symbol} as collateral and sends USDC to this wallet. Stock already locked in a
          loan stays separate.
        </p>
        <Link className="button" to="/trade" search={{ mint: v.mint, side: 'buy' }}>
          Buy {v.symbol}
        </Link>
        <button className="button secondary" onClick={t.retry}>
          Refresh holdings
        </button>
        <Terms v={v} />
      </div>
    )
  const actions = loanModes.filter(
    (m) =>
      m === 'add' ||
      (m === 'repay' && t.a?.balances.debt !== '0') ||
      ((m === 'more' || m === 'withdraw') && t.a?.balances.supply !== '0'),
  )
  return (
    <div className="stack">
      {v ? (
        <>
          {positionId && !o ? (
            <div className="market-tabs">
              {actions.map((m) => (
                <button key={m} aria-pressed={t.mode === m} disabled={t.busy} onClick={() => t.reset(m)}>
                  {loanLabels[m]}
                </button>
              ))}
            </div>
          ) : null}
          <div className="trade-box stack-sm">
            <h3 className="row-title">{o ? loanLabels[o.status] : loanLabels[t.mode]}</h3>
            {o ? (
              <p className="body-sm">
                {loanLabels[t.action]} · {v.symbol}
              </p>
            ) : (
              <>
                {!positionId ? (
                  <p className="body-sm">
                    This locks all available {v.symbol} in the selected wallet. A drop in price can liquidate
                    collateral.
                  </p>
                ) : null}
                {!t.all ? (
                  <input
                    className="trade-amount tnum"
                    aria-label={'Amount in ' + t.unit}
                    placeholder={'0 ' + t.unit}
                    value={t.amount}
                    disabled={t.busy}
                    inputMode="decimal"
                    onChange={(e) => t.edit(e.target.value)}
                  />
                ) : null}
                {t.isClose ? (
                  <button className="amount-mode" onClick={t.toggle}>
                    {t.all ? 'Enter an amount' : t.target}
                  </button>
                ) : null}
              </>
            )}
            {(q?.all ?? t.all) && t.action === 'repay' ? (
              <p className="body-sm">
                Jupiter Lend takes the full debt at settlement. Keep another 15 minutes of interest available. Withdraw
                your collateral separately.
              </p>
            ) : null}
            <Facts rows={t.detail} />
          </div>
          {t.problem && !o ? <p className="body-sm">{t.problem}</p> : null}
          {t.after ? (
            <section className="stack-sm">
              <h3 className="row-title">
                {t.receipt ? 'At review · ' : ''}
                {t.health}
              </h3>
              <div className="loan-meter" aria-hidden>
                <span style={{ width: Math.min(100, ((t.ratio ?? 10000) / (v.terms.liquidation * 10)) * 100) + '%' }} />
                <i style={{ left: (v.terms.limit / v.terms.liquidation) * 100 + '%' }} />
              </div>
              <p className="body-sm">
                Limit {percent(v.terms.limit / 10, locale)} · Liquidation {percent(v.terms.liquidation / 10, locale)}
              </p>
              <Facts rows={t.estimate} />
            </section>
          ) : null}
          {positionId && !o && t.a && t.a.balances.debt !== '0' ? (
            <Link className="button secondary" to="/alerts" search={{ asset: v.mint, vault: v.id, id: positionId }}>
              Set loan alert
            </Link>
          ) : null}
          <Terms v={v} />
          {!o ? (
            <button className="button" disabled={!t.canReview} onClick={() => void t.review()}>
              {t.busy ? 'Checking loan…' : 'Review loan'}
            </button>
          ) : o.status === 'quoted' ? (
            <>
              <p className="body-sm">{t.seconds ? 'Review expires in ' + t.seconds + 's' : 'Review expired'}</p>
              {t.seconds ? (
                t.privy ? (
                  <Suspense fallback={<p>Opening wallet…</p>}>
                    <PrivyPayment
                      payer={props.wallet}
                      cluster="mainnet"
                      label="Approve in wallet"
                      busy={t.disabled || !!t.error}
                      approve={t.approve}
                    />
                  </Suspense>
                ) : (
                  <button className="button" disabled={t.disabled || !!t.error} onClick={() => void t.approve(t.sign)}>
                    Approve in wallet
                  </button>
                )
              ) : null}
            </>
          ) : null}
          {t.waiting ? (
            <p className="body-sm">
              Kanjo is checking the transaction. You can leave and return here without approving again.
            </p>
          ) : null}
          {t.receipt ? (
            <>
              <a
                className="button secondary"
                target="_blank"
                rel="noreferrer"
                href={CLUSTERS.mainnet.explorerTx(t.receipt.signature)}
              >
                View on Solana Explorer ↗
              </a>
              <Link className="button" to="/loan">
                View current loans
              </Link>
            </>
          ) : null}
          {o && !t.waiting ? (
            <button className="button secondary" disabled={t.busy} onClick={t.close}>
              Back to loan
            </button>
          ) : null}
        </>
      ) : null}
      {t.error ? (
        <p className="body-sm" role="alert">
          {t.error}
        </p>
      ) : null}
      {t.error || !o ? (
        <button className="button secondary" onClick={t.retry}>
          Refresh loan
        </button>
      ) : null}
      {!o && t.history.length ? (
        <>
          <h3 className="row-title">Loan history</h3>
          {t.history.map((h) => (
            <button key={h.id} className="loan-entry" onClick={h.open}>
              <span className="row-title">{h.title}</span>
              <span className="row-sub">{h.time}</span>
            </button>
          ))}
        </>
      ) : null}
    </div>
  )
}

function Recent({ wallet }: { wallet: string }) {
  const h = useRecentLoans(api, wallet, useView())
  if (h.error)
    return (
      <button className="button secondary" onClick={h.retry}>
        Retry loan history
      </button>
    )
  if (!h.items.length) return null
  return (
    <section className="stack-sm">
      <h3 className="row-title">Recent loan actions</h3>
      {h.items.map((i) => (
        <div className="stack-sm" key={i.id}>
          <p className="row-title">{i.title}</p>
          <p className="row-sub">{i.line}</p>
          {i.moves ? <p className="body-sm">{i.moves}</p> : null}
          {i.waiting ? (
            i.position ? (
              <Link className="button secondary" to="/loan" search={{ vault: i.vault, id: i.position }}>
                Check status
              </Link>
            ) : (
              <Link className="button secondary" to="/borrow" search={{ vault: i.vault }}>
                Check status
              </Link>
            )
          ) : null}
          {i.signature ? (
            <a
              className="button secondary"
              target="_blank"
              rel="noreferrer"
              href={CLUSTERS.mainnet.explorerTx(i.signature)}
            >
              View on Solana Explorer ↗
            </a>
          ) : null}
        </div>
      ))}
    </section>
  )
}
