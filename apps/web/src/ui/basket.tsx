import { MainnetButton } from '@/ui/preferences'
import { BasketOrder } from './basket-order'
import { useBaskets } from '@kanjo/api-client'
import { chartShape, price, shortAddress } from '@kanjo/domain'
import { useNavigate, Link } from '@tanstack/react-router'
import { api } from '@/lib/api'
import { stored } from '@/lib/stored'
import { useTrader } from '@/lib/trade'
import { useView } from '@/lib/view'
import { PriceCredit, CopyButton, SkeletonRows } from './parts'
import { Logo } from './marks'
import { DockSlot, Screen } from './screen'
import '@/styles/basket.css'
type Props = { sharedId?: string; resume?: string }
export function Basket(props: Props) {
  const address = useTrader()
  return <Builder key={(props.sharedId ?? '') + address} wallet={address} {...props} />
}
function Builder({ wallet, sharedId, resume }: Props & { wallet: string }) {
  const v = useView(),
    navigate = useNavigate()
  const b = useBaskets(api, stored, wallet, v.locale, sharedId, resume)
  const url = b.opened?.share ? location.origin + '/b/' + b.opened.share : ''
  const title =
    b.mode === 'pick' ? 'Stock baskets' : b.mode === 'edit' ? 'Set weights' : sharedId ? 'Shared basket' : 'Basket'
  const cta =
    b.mode === 'pick' ? (
      <button className="button" disabled={!b.rows.length} onClick={() => b.show('edit')}>
        Set weights · {b.rows.length} of 5
      </button>
    ) : b.mode === 'edit' ? (
      <button className="button" disabled={!!b.problem} onClick={() => b.show('preview')}>
        Preview basket
      </button>
    ) : sharedId ? (
      <button
        className="button"
        onClick={() => {
          const next = b.copy()
          if (next) void navigate({ to: '/basket', search: { resume: next } })
        }}
      >
        Copy to my drafts
      </button>
    ) : b.opened ? (
      <button className="button secondary" onClick={b.home}>
        My baskets
      </button>
    ) : v.cluster !== 'mainnet' ? (
      <MainnetButton />
    ) : !wallet ? (
      <Link className="button" to="/connect" search={{ then: b.then }}>
        Connect to save
      </Link>
    ) : (
      <button className="button" disabled={!!b.problem || b.busy} onClick={() => void b.save()}>
        Save basket
      </button>
    )
  const blocked = b.loading || b.unavailable || !b.market.data
  const goBack =
    !sharedId && b.mode !== 'pick' ? () => (b.mode === 'preview' && !b.opened ? b.show('edit') : b.home()) : '/explore'
  return (
    <Screen kind="pushed" narrow title={title} back={goBack} dock={blocked ? undefined : cta} slotted>
      <div className="stack desk-narrow basket-page">
        {b.loading ? (
          <SkeletonRows count={4} />
        ) : b.unavailable ? (
          <>
            <h2 className="title">Basket unavailable</h2>
            <p className="body-sm">Check the link or ask the owner to share it again.</p>
          </>
        ) : !b.market.data ? (
          <button className="button" onClick={() => void b.market.refetch()}>
            Retry stock list
          </button>
        ) : (
          <>
            {b.mode === 'pick' ? (
              <>
                {b.saved.map((s) => (
                  <button className="button secondary" key={s.id} onClick={() => b.open(s)}>
                    {s.name} · {s.legs.length}
                  </button>
                ))}
                {b.saveFailed ? (
                  <p className="body-sm">Saved baskets unavailable. Your draft is on this device.</p>
                ) : null}
                <div className="stack-sm">
                  <h2 className="title">Choose up to five xStocks</h2>
                  <p className="body-sm">Each token stays in your wallet. Weights tell Kanjo how to split your USDC.</p>
                </div>
                <input
                  type="search"
                  value={b.search}
                  placeholder="Search stocks or paste a mint"
                  aria-label="Search stocks or paste a mint"
                  onChange={(e) => b.filter(e.target.value)}
                />
                {b.rows.length ? (
                  <div className="cluster basket-selection">
                    {b.rows.map((l) => (
                      <button key={l.mint} onClick={() => b.remove(l)}>
                        {l.stock?.symbol ?? shortAddress(l.mint)} ×
                      </button>
                    ))}
                  </div>
                ) : null}
                <DockSlot />
                <div>
                  {b.stockRows.map((c) => {
                    const selected = b.rows.some((l) => l.mint === c.mint)
                    return (
                      <button
                        type="button"
                        aria-pressed={selected}
                        className="basket-stock"
                        disabled={!selected && !b.canAdd}
                        key={c.mint}
                        onClick={() => b.toggle(c)}
                      >
                        <Logo symbol={c.symbol} src={c.image} />
                        <span className="row-main">
                          <span className="row-title">{c.symbol}</span>
                          <span className="row-sub">{c.name}</span>
                          {c.route === false ? <span className="row-sub">No route at last check</span> : null}
                        </span>
                        <span className="row-title tnum">
                          {price(c.price == null || v.fxRate == null ? null : c.price * v.fxRate, v.currency, v.locale)}
                        </span>
                        <span className="select-mark">{selected ? '✓' : '+'}</span>
                      </button>
                    )
                  })}
                </div>
                {!b.stockRows.length ? <p className="body-sm">No matching xStocks.</p> : null}
                {b.more ? (
                  <button className="button secondary" onClick={b.more}>
                    Show more
                  </button>
                ) : null}
              </>
            ) : (
              <>
                {b.mode === 'edit' ? (
                  <>
                    <label className="stack-sm">
                      <span className="body-sm">Basket name</span>
                      <input
                        value={b.d.name}
                        maxLength={48}
                        onChange={(e) => b.name(e.target.value)}
                        placeholder={b.title}
                      />
                    </label>
                    <div className="spread">
                      <h2 className="title tnum">{b.total}%</h2>
                      <button className="basket-link" onClick={b.split}>
                        Split equally
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="body-sm">Solana Mainnet · xStocks</p>
                      <h2 className="title">{b.title}</h2>
                    </div>
                    {sharedId ? <p className="body-sm">This link only shares the stocks and their weights.</p> : null}
                  </>
                )}
                {b.opened && wallet && !sharedId ? (
                  <BasketOrder key={b.opened.id} wallet={wallet} basket={b.opened} />
                ) : null}
                <div className="basket-bar">
                  {b.rows.map((l, i) => (
                    <span
                      key={l.mint}
                      style={{
                        width: (l.weight / Math.max(100, b.total)) * 100 + '%',
                        opacity: 1 - Math.floor(i / 2) * 0.22,
                      }}
                    />
                  ))}
                </div>
                <div>
                  {b.rows.map((l) => (
                    <div key={l.mint} className="basket-weight">
                      <Logo symbol={l.stock?.symbol ?? '?'} src={l.stock?.image} />
                      <Link to="/token/$ref" params={{ ref: l.mint }} className="row-main">
                        <span className="row-title">{l.stock?.symbol ?? 'Unavailable'} ›</span>
                        <span className="row-sub">{shortAddress(l.mint)}</span>
                      </Link>
                      {b.mode === 'edit' ? (
                        <>
                          <input
                            inputMode="numeric"
                            aria-label={(l.stock?.symbol ?? 'Stock') + ' weight'}
                            value={l.weight ? String(l.weight) : ''}
                            onChange={(e) => b.weight(l.mint, e.target.value)}
                            maxLength={3}
                            onFocus={(e) => e.target.select()}
                          />
                          <span>%</span>
                        </>
                      ) : (
                        <span className="row-title tnum">{l.weight}%</span>
                      )}
                    </div>
                  ))}
                </div>
                {b.problem ? (
                  <p role="alert" className="body-sm">
                    {b.problem}
                  </p>
                ) : null}
                {b.mode === 'edit' ? (
                  <button className="basket-link" onClick={() => b.show('pick')}>
                    Change stocks
                  </button>
                ) : (
                  <>
                    {!b.problem ? (
                      <section className="stack-sm basket-summary">
                        <div className="spread">
                          <h3 className="row-title">Hypothetical return</h3>
                          <span className="title tnum">{b.change}</span>
                        </div>
                        {b.change ? (
                          <>
                            <svg className="market-curve" viewBox="0 0 460 112" aria-hidden="true">
                              <path
                                d={chartShape(b.points, 460, 112).path}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={2}
                              />
                            </svg>
                            <p className="body-sm">{b.span}</p>
                            <p className="body-sm">
                              US$100 held at the starting weights. Excludes fees, slippage and dividends.
                            </p>
                            <PriceCredit
                              locale={v.locale}
                              at={b.history.data?.fetchedAt}
                              stale={b.history.data?.stale}
                            />
                          </>
                        ) : b.history.isLoading ? (
                          <SkeletonRows count={2} />
                        ) : (
                          <button className="basket-link" onClick={() => void b.history.refetch()}>
                            Retry history
                          </button>
                        )}
                        <div className="market-tabs">
                          {(['30', '365'] as const).map((n) => (
                            <button key={n} aria-pressed={b.days === n} onClick={() => b.range(n)}>
                              {n === '30' ? '1 month' : '1 year'}
                            </button>
                          ))}
                        </div>
                      </section>
                    ) : null}
                    {!sharedId ? (
                      <button className="basket-link" onClick={() => (b.opened ? b.copy() : b.show('edit'))}>
                        {b.opened ? 'Edit a copy' : 'Edit weights'}
                      </button>
                    ) : null}
                    {b.opened ? (
                      <section className="stack-sm basket-summary">
                        <h3 className="row-title">Share basket</h3>
                        <p className="body-sm">
                          Anyone with the link can see the name, stocks and weights. Your balances stay private.
                        </p>
                        {url ? (
                          <>
                            <div className="cluster">
                              <span className="address-full mono">{url}</span>
                              <CopyButton text={url} label="Copy basket link" />
                            </div>
                            <button className="basket-link" disabled={b.busy} onClick={() => void b.share(false)}>
                              Stop sharing
                            </button>
                          </>
                        ) : (
                          <button className="button secondary" disabled={b.busy} onClick={() => void b.share(true)}>
                            Create link
                          </button>
                        )}
                      </section>
                    ) : null}
                    {v.cluster !== 'mainnet' && !sharedId ? (
                      <p className="body-sm">Baskets use Mainnet. Switching won’t trade or move funds.</p>
                    ) : null}
                  </>
                )}
                <DockSlot />
              </>
            )}
            {b.error ? (
              <p className="body-sm" role="alert">
                {b.error}
              </p>
            ) : null}
            <PriceCredit at={b.market.data.fetchedAt} stale={b.market.data.stale} locale={v.locale} />
          </>
        )}
      </div>
    </Screen>
  )
}
