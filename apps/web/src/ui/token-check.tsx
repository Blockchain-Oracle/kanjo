import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { chartShape } from '@kanjo/domain'
import { useCheckPicker, useTokenCheck, marketPanels, type ResearchSection } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { CopyButton, PriceCredit, TerminalCredit, SkeletonRows } from './parts'
import { Logo, Icon } from './marks'
import { Sheet } from './sheet'

export function TokenCheck({ close }: { close: () => void }) {
  const view = useView(),
    d = useCheckPicker(queries)
  return (
    <Sheet title={d.selected?.name ?? 'Token check'} open onClose={close}>
      {d.selected ? (
        <div className="stack-sm">
          <button className="text-button" onClick={() => d.choose(undefined)}>
            Change token
          </button>
          <CheckDetails asset={d.selected.ref} pool={d.selected.pool} />
        </div>
      ) : (
        <div className="stack-sm">
          <input
            type="search"
            aria-label="Search crypto"
            className="al-search"
            placeholder="Search tokens or pools"
            value={d.input}
            maxLength={80}
            onChange={(e) => d.change(e.target.value)}
          />
          {d.rows.map((item) => (
            <button className="row" key={item.pool ?? item.ref} onClick={() => d.choose(item)}>
              <Logo src={item.image} symbol={item.symbol} />
              <span className="row-main">
                <span className="row-title">{item.name}</span>
                <span className="row-sub">{item.caption}</span>
              </span>
              <Icon name="caret-right" />
            </button>
          ))}
          {d.busy ? <SkeletonRows count={2} /> : !d.rows.length ? <p className="body-sm">No matching crypto assets.</p> : null}
          {d.more ? (
            <button className="text-button" onClick={d.more}>
              Show more
            </button>
          ) : null}
          {d.partial ? (
            <button className="text-button" onClick={d.retry}>
              Retry missing markets
            </button>
          ) : null}
          <PriceCredit at={d.at} locale={view.locale} stale={d.stale} />
        </div>
      )}
    </Sheet>
  )
}
function CheckDetails({ asset, pool }: { asset: string; pool?: string }) {
  const view = useView(),
    a = useTokenCheck(queries, asset)
  const [full, setFull] = useState(false)
  const sections = marketPanels(a, view, pool, full)
  if (a.busy) return <SkeletonRows count={3} />
  if (!sections.length)
    return (
      <div>
        <p className="body-sm">Token checks unavailable.</p>
        <button className="text-button" onClick={a.retry}>
          Retry
        </button>
      </div>
    )
  return (
    <Research
      sections={sections}
      locale={view.locale}
      choice={a.choice}
      select={a.select}
      full={full}
      toggleValues={() => setFull(!full)}
    />
  )
}

function Figures({ items }: { items: [string, string][] }) {
  return (
    <dl className="asset-figures">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="body-sm">{label}</dt>
          <dd className="row-title tnum">{value}</dd>
        </div>
      ))}
    </dl>
  )
}
function Research({
  sections,
  locale,
  choice,
  select,
  full,
  toggleValues,
}: {
  sections: ResearchSection[]
  locale: string
  choice: string
  select: (name: string) => void
  full: boolean
  toggleValues: () => void
}) {
  const selected = sections.find((t) => t.name === choice) ?? sections[0]
  if (!selected) return null
  const meter = (n: number, split = false) => (
    <span className={'share-line' + (split ? ' split' : '')}>
      <span style={{ width: Math.max(0, Math.min(n, 100)) + '%' }} />
    </span>
  )
  return (
    <div className="stack research">
      {sections.length > 1 ? (
        <div className="research-picks" role="group" aria-label="Market details">
          {sections.map((t) => (
            <button type="button" key={t.name} aria-pressed={t === selected} onClick={() => select(t.name)}>
              {t.name}
            </button>
          ))}
        </div>
      ) : null}
      {selected.panels.map((item, i) => (
        <section className="stack-sm" key={item.title + i}>
          <div className="spread">
            <h2 className="title">{item.title}</h2>
            {i === 0 && item.figures && selected.name !== 'Holders' ? (
              <button className="amount-mode" onClick={toggleValues}>
                {full ? 'Compact' : 'Full figures'}
              </button>
            ) : null}
          </div>
          {item.figures ? <Figures items={item.figures} /> : null}
          {item.split ? meter((100 * item.split.buys) / (item.split.buys + item.split.sells), true) : null}
          {item.points && item.points.length > 1 ? (
            <svg viewBox="0 0 320 76" className="market-curve" aria-hidden="true">
              <path
                d={chartShape(item.points, 320, 76).path}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : null}
          {item.note ? <p className="body-sm">{item.note}</p> : null}
          {item.rows?.length ? (
            <div>
              {item.rows.map((r, j) => {
                const details = (
                  <span className="research-info">
                    {r.logo ? <Logo src={r.logo} symbol={r.label} size="sm" /> : null}
                    <span className="row-main">
                      <span className="row-title">{r.label}</span>
                      {r.sub ? <span className="row-sub">{r.sub}</span> : null}
                    </span>
                    {r.value ? <span className="row-title tnum">{r.value}</span> : null}
                    {r.mint ? <Icon name="caret-right" /> : r.href ? <span aria-hidden="true">↗</span> : null}
                  </span>
                )
                return (
                  <div key={j} className="research-row">
                    {r.mint ? (
                      <Link to="/token/$ref" params={{ ref: r.mint }}>
                        {details}
                      </Link>
                    ) : r.href ? (
                      <a href={r.href} target="_blank" rel="noopener noreferrer">
                        {details}
                      </a>
                    ) : r.address ? (
                      <details>
                        <summary>{details}</summary>
                        <div className="cluster">
                          <span className="mono address-full">{r.address}</span>
                          <CopyButton text={r.address} label="Copy address" />
                        </div>
                      </details>
                    ) : (
                      details
                    )}
                    {r.share != null ? meter(r.share) : null}
                  </div>
                )
              })}
            </div>
          ) : null}
          {item.retry ? (
            <button className="button secondary" onClick={item.retry}>
              Retry
            </button>
          ) : null}
          {item.credit ? (
            <div className="market-context">
              <PriceCredit at={item.credit.at} locale={locale} stale={item.credit.stale} />
              {item.credit.chain ? <TerminalCredit at={item.credit.at} locale={locale} /> : null}
            </div>
          ) : null}
        </section>
      ))}
    </div>
  )
}
