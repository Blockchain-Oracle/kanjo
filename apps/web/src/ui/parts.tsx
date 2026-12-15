/**
 * The shared components (S02 check 14), built on the board's CSS so markup and class names match
 * `preview/app`. Each takes plain props; navigation uses real links, so open-in-new-tab works.
 */
import gecko from '@kanjo/tokens/coingecko.png'
import {
  COINGECKO_CREDIT_URL,
  GECKOTERMINAL_CREDIT_URL,
  CLUSTERS,
  ago,
  amountParts,
  change as changeText,
  initials,
  isTestWallet,
  shortAddress,
  type ClusterId,
  type FiatCurrency,
} from '@kanjo/domain'
import type { IconName, PayMarkName } from '@kanjo/tokens'
import { Link, type LinkProps } from '@tanstack/react-router'
import { Fragment, useState, type ReactNode } from 'react'

import { clusterName } from '@/lib/format'
import { useActiveWallet } from '@/lib/prefs'
import { useWidth } from '@/lib/view'

import { Icon, PayMarks } from './marks'

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={`label ${className}`.trim()}>{children}</span>
}

/** An address inside a label: the label is in capitals, a base58 address never is (test funds #5). */
export function KeepCase({ children }: { children: ReactNode }) {
  return <span className="keep-case">{children}</span>
}

// ---------- the amount ----------

/** The light amount: sign, whole, decimals at half size and dimmer; `••••` when hidden. */
export function Amount({
  value,
  currency,
  locale,
  hidden = false,
  ariaPrefix = '',
  className = '',
}: {
  value: number | null
  currency: FiatCurrency
  locale: string
  hidden?: boolean
  ariaPrefix?: string
  className?: string
}) {
  const width = useWidth()
  if (hidden) {
    return (
      <p className={`amount hidden-value ${className}`} aria-label="Balance hidden" style={fit(width, 4, '', '')}>
        <span className="amount-whole">••••</span>
      </p>
    )
  }
  if (value == null) {
    return (
      <p className={`amount ${className}`} aria-label={`${ariaPrefix}unavailable`} style={fit(width, 11, '', '')}>
        <span className="amount-whole muted">Unavailable</span>
      </p>
    )
  }
  const parts = amountParts(value, { currency, locale })
  return (
    <p
      className={`amount ${className}`}
      aria-label={`${ariaPrefix}${parts.label}`}
      style={fit(width, parts.whole.length, parts.symbol, parts.decimals)}
    >
      {parts.symbol ? <span className="amount-sym">{parts.symbol}</span> : null}
      <span className="amount-whole">{parts.whole}</span>
      {parts.decimals ? <span className="amount-dec">{parts.decimals}</span> : null}
    </p>
  )
}

/** An amount that is already words, such as "5.43 USDC", at the amount's size. */
export function Figure({ text }: { text: string }) {
  return (
    <p className="amount" style={fit(useWidth(), text.length, '', '')}>
      {text}
    </p>
  )
}

// The board's fluid size: the amount fills its column without wrapping (ui.js `amount`).
function fit(width: number, whole: number, symbol: string, decimals: string) {
  const em = whole * 0.56 + (symbol ? symbol.length * 0.36 + 0.06 : 0) + decimals.length * 0.28
  const gutter = width <= 374 ? 16 : width >= 1200 ? 48 : width >= 810 ? 32 : 20
  const column = Math.min(width, 560) - gutter * 2 - 4
  return {
    '--fit': `${Math.floor(column / Math.max(em, 1))}px`,
    '--fit-desk': `${Math.floor(600 / Math.max(em, 1))}px`,
  } as React.CSSProperties
}

// ---------- chips, avatars, heads ----------

export function ClusterChip({
  cluster,
  short = false,
  className = '',
}: {
  cluster: ClusterId
  short?: boolean
  className?: string
}) {
  const wallet = useActiveWallet()
  return (
    <span
      className={`chip ${cluster === 'devnet' ? 'chip-test' : ''} ${className}`.trim()}
      title={clusterName(cluster)}
      aria-label={cluster === 'devnet' ? `${clusterName(cluster)}, test money` : clusterName(cluster)}
    >
      {cluster === 'devnet'
        ? wallet && !isTestWallet(wallet)
          ? 'Devnet'
          : 'Test money'
        : short
          ? CLUSTERS[cluster].label
          : clusterName(cluster)}
    </span>
  )
}

export function Avatar({ address, className = '' }: { address: string | null; className?: string }) {
  return <span className={`avatar ${className}`.trim()}>{initials(address)}</span>
}

export function SectionHead({ title, action, level = 2 }: { title: string; action?: ReactNode; level?: 2 | 3 }) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <div className="section-head">
      <Heading className="section-title">{title}</Heading>
      {action}
    </div>
  )
}

export function SeeAll({ text = 'See all', ...link }: LinkProps & { text?: string }) {
  return (
    <Link className="text-button" {...link}>
      {text}
      <Icon name="caret-right" size="sm" />
    </Link>
  )
}

export function Change({ value, locale }: { value: number | null | undefined; locale: string }) {
  const result = changeText(value, locale)
  if (!result) return <span className="muted">No change data</span>
  return (
    <span className={`${result.direction} nowrap tnum`} aria-label={result.label}>
      {{ up: '+', down: '−', flat: '' }[result.direction]}
      {result.text}
    </span>
  )
}

// ---------- notices ----------

export function Banner({
  glyph = 'info',
  fail = false,
  children,
  action,
}: {
  glyph?: IconName
  fail?: boolean
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className={`banner ${fail ? 'fail' : ''}`.trim()} role={fail ? 'alert' : 'status'}>
      <Icon name={glyph} />
      <span>{children}</span>
      {action}
    </div>
  )
}

export function StatusBlock({
  glyph,
  tone = '',
  title,
  children,
  extra,
  inCard = false,
}: {
  glyph: IconName
  tone?: '' | 'ember' | 'fail'
  title: string
  children?: ReactNode
  extra?: ReactNode
  /** Inside a card above its button: the board's tighter padding for that placement. */
  inCard?: boolean
}) {
  return (
    <div className="status-block" style={inCard ? { padding: '18px 10px 12px' } : undefined}>
      <span className={`status-icon ${tone}`.trim()}>
        <Icon name={glyph} size="lg" />
      </span>
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
      {extra}
    </div>
  )
}

/** A problem notice; `warning-circle` for the board's wrong-network notice, which blocks nothing yet. */
export function Problem({ children, glyph = 'x-circle' }: { children: ReactNode; glyph?: IconName }) {
  return (
    <div className="problem" role="alert">
      <Icon name={glyph} />
      <p>{children}</p>
    </div>
  )
}

export function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <div className="list skeleton" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, index) => (
        <div className="row static" key={index}>
          <span className="logo" />
          <span className="row-main stack-xs">
            <span className="bone" />
            <span className="bone" style={{ width: '40%' }} />
          </span>
          <span className="row-end stack-xs">
            <span className="bone short" />
            <span className="bone short" style={{ width: 44 }} />
          </span>
        </div>
      ))}
    </div>
  )
}

// ---------- credits ----------

/** " · 2 minutes ago" kept on one line, so a wrapped credit never strands "now" or splits "2" from "minutes". */
function Age({ at, locale, prefix = '' }: { at: string | number | null | undefined; locale: string; prefix?: string }) {
  if (at == null) return null
  return (
    <>
      {' '}
      <span className="nowrap">
        · {prefix}
        {ago(at, locale)}
      </span>
    </>
  )
}

export function Credits({ children }: { children: ReactNode }) {
  return <p className="credit credits">{children}</p>
}

/** A sentence that names CoinGecko, with CoinGecko's own mark in front of the name. */
export function GeckoText({ text }: { text: string }) {
  return text.split('CoinGecko').map((part, i) => (
    <Fragment key={i}>
      {i ? (
        <span className="gecko">
          <img src={gecko} alt="" width={14} height={14} /> CoinGecko
        </span>
      ) : null}
      {part}
    </Fragment>
  ))
}

/** CoinGecko's own mark and name, linked: the one way the app names its price source. */
export function GeckoLink() {
  return (
    <a className="gecko" href={COINGECKO_CREDIT_URL} target="_blank" rel="noopener">
      <img src={gecko} alt="" width={14} height={14} /> <span>CoinGecko</span>
    </a>
  )
}

/** "Prices by CoinGecko · 2 minutes ago" (S02 check 15, R4). */
export function PriceCredit({
  at,
  stale = false,
  locale,
  prefix = '',
}: {
  at: string | number | null | undefined
  stale?: boolean
  locale: string
  prefix?: string
}) {
  return (
    <span className="credit-line">
      {prefix}Prices by <GeckoLink />
      <Age at={at} locale={locale} prefix={stale ? 'last update ' : ''} />
    </span>
  )
}

export function TerminalCredit({ at, locale }: { at: string | number | null | undefined; locale: string }) {
  return (
    <span className="credit-line">
      On-chain data by{' '}
      <a href={GECKOTERMINAL_CREDIT_URL} target="_blank" rel="noopener">
        GeckoTerminal
      </a>
      <GeckoText text={', a CoinGecko product'} />
      <Age at={at} locale={locale} />
    </span>
  )
}

export function RpcCredit({
  cluster,
  at,
  locale,
}: {
  cluster: ClusterId
  at: string | number | null | undefined
  locale: string
}) {
  return (
    <span className="credit-line">
      Balances from {clusterName(cluster)} RPC
      <Age at={at} locale={locale} />
    </span>
  )
}

export function ReceiptRows({ rows }: { rows: Array<[string, ReactNode] | null | false> }) {
  return (
    <dl className="receipt-rows">
      {rows
        .filter((row): row is [string, ReactNode] => Boolean(row))
        .map(([name, value]) => (
          <div key={name} style={{ display: 'contents' }}>
            <dt className="label">{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  )
}

// ---------- controls ----------

export function Switch({
  on,
  label,
  onChange,
  disabled = false,
}: {
  on: boolean
  label: string
  onChange: (next: boolean) => void
  /** A setting whose job lands in a later build: shown off, and its row says so (check 17). */
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className="switch"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
    />
  )
}

/** A copy button that confirms with a check (and "Copied" for screen readers). */
export function CopyButton({ text, label = 'Copy address' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="copy"
      aria-label={copied ? 'Copied' : label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => setCopied(true))
      }}
    >
      <Icon name={copied ? 'check' : 'copy'} />
    </button>
  )
}

/** A settings row: icon, title over sub, then a chevron (link), a control, or nothing. */
export function Row({
  glyph,
  title,
  sub,
  end,
  tone = '',
  link,
  externalHref,
  onClick,
  disabled = false,
  busy = false,
}: {
  glyph: IconName
  title: ReactNode
  sub?: ReactNode
  end?: ReactNode
  tone?: '' | 'ember' | 'fail'
  link?: LinkProps
  externalHref?: string
  onClick?: () => void
  disabled?: boolean
  /** Its own work is running: a spinner in place of the chevron. */
  busy?: boolean
}) {
  const indicator = disabled ? 'lock-simple' : externalHref ? 'arrow-square-out' : 'caret-right'
  const body = (
    <>
      <span className={`row-icon ${tone}`.trim()}>
        <Icon name={glyph} />
      </span>
      <span className="row-main">
        <span className={`row-title ${tone === 'fail' ? 'fail-text' : ''}`.trim()}>{title}</span>
        {sub ? <span className="row-sub">{sub}</span> : null}
      </span>
      {busy ? (
        <Icon name="spinner-gap" className="chev spin" />
      ) : (
        (end ?? (link || externalHref || onClick ? <Icon name={indicator} className="chev" /> : null))
      )}
    </>
  )
  if (externalHref && !disabled) {
    return (
      <a className="row" href={externalHref} target="_blank" rel="noopener noreferrer">
        {body}
      </a>
    )
  }
  if (link && !disabled) {
    return (
      <Link className="row" {...link}>
        {body}
      </Link>
    )
  }
  if (onClick) {
    return (
      <button type="button" className="row" onClick={onClick} aria-busy={busy || undefined} disabled={disabled || busy}>
        {body}
      </button>
    )
  }
  return (
    <div className="row static" aria-disabled={disabled || undefined}>
      {body}
    </div>
  )
}

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title ? <h2 className="label group-title">{title}</h2> : null}
      <div className="group list">{children}</div>
    </section>
  )
}

/** A way to go somewhere, drawn as an option with its facts and payment marks (the board's `option()`). */
export function WayLink({
  link,
  glyph,
  tone = '',
  title,
  sub,
  facts = [],
  marks = [],
}: {
  link: LinkProps
  glyph: IconName
  tone?: '' | 'ember'
  title: string
  sub: string
  facts?: string[]
  marks?: PayMarkName[]
}) {
  return (
    <Link className="option" {...link}>
      <span className={`row-icon ${tone}`.trim()}>
        <Icon name={glyph} />
      </span>
      <span className="row-main">
        <span className="row-title">{title}</span>
        <span className="row-sub">{sub}</span>
        {facts.length || marks.length ? (
          <span className="option-facts">
            {marks.length ? <PayMarks names={marks} /> : null}
            {facts.map((fact) => (
              <span className="chip" key={fact}>
                {fact}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      <Icon name="caret-right" className="chev" />
    </Link>
  )
}

/** A radio option with its facts (the welcome, the network sheet). */
export function Option({
  checked,
  glyph,
  tone = '',
  title,
  sub,
  facts = [],
  chevron = false,
  disabled = false,
  onSelect,
}: {
  checked?: boolean
  /** A way to go somewhere rather than a choice: a chevron instead of the radio. */
  chevron?: boolean
  disabled?: boolean
  glyph: IconName
  tone?: '' | 'ember'
  title: string
  sub: string
  facts?: string[]
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      className="option"
      role={chevron ? undefined : 'radio'}
      aria-checked={chevron ? undefined : Boolean(checked)}
      disabled={disabled}
      onClick={onSelect}
    >
      <span className={`row-icon ${tone}`.trim()}>
        <Icon name={glyph} />
      </span>
      <span className="row-main">
        <span className="row-title">{title}</span>
        <span className="row-sub">{sub}</span>
        {facts.length ? (
          <span className="option-facts">
            {facts.map((fact) => (
              <span className="chip" key={fact}>
                {fact}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      {chevron ? (
        <Icon name="caret-right" className="chev" />
      ) : (
        <span className="radio">
          <Icon name="check" />
        </span>
      )}
    </button>
  )
}

export type StepState = 'done' | 'waiting' | 'checking' | 'todo'

export function Step({
  n,
  state,
  title,
  sub,
  action,
}: {
  n: number
  state: StepState
  title: string
  sub: ReactNode
  action?: ReactNode
}) {
  return (
    <li className={`step ${state === 'done' ? 'done' : state === 'todo' ? '' : 'waiting'}`.trim()}>
      <span className="step-dot">
        {state === 'done' ? (
          <Icon name="check" label="Done" />
        ) : state === 'checking' ? (
          <Icon name="spinner-gap" className="spin" label="Checking" />
        ) : (
          n
        )}
      </span>
      <span className="step-body">
        <span className="row-title">{title}</span>
        <span className="row-sub">{sub}</span>
      </span>
      {action ? <span className="step-action">{action}</span> : null}
    </li>
  )
}

// ---------- the wallet chip ----------

export function WalletChip({
  address,
  name,
  onOpen,
}: {
  address: string | null
  /** Shown in place of the address: "Test wallet". */
  name?: string | null
  onOpen: () => void
}) {
  if (!address) {
    return (
      <Link className="wallet-chip" to="/connect" aria-label="Connect wallet">
        <span className="avatar sm neutral">
          <Icon name="wallet" size="sm" />
        </span>
        <span className="chip-text">Connect</span>
      </Link>
    )
  }
  return (
    <button
      type="button"
      className="wallet-chip"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-label={`Wallet ${shortAddress(address)}, switch wallet`}
    >
      <span className="avatar sm">{initials(address)}</span>
      <span className="chip-text">{name || shortAddress(address)}</span>
      <Icon name="caret-down" />
    </button>
  )
}

// ---------- quick actions ----------

export function QuickActions({ onMore, guest = false }: { onMore: () => void; guest?: boolean }) {
  return (
    <div className="actions enter-late">
      <Link className="action" to="/request">
        <span className="action-circle">
          <Icon name="hand-coins" />
        </span>
        Request
      </Link>
      {guest ? (
        <Link className="action" to="/charge">
          <span className="action-circle">
            <Icon name="storefront" />
          </span>
          Charge
        </Link>
      ) : null}
      <Link className="action" to="/add">
        <span className="action-circle">
          <Icon name="plus" />
        </span>
        Add money
      </Link>
      {guest ? null : (
        <Link className="action" to="/send">
          <span className="action-circle">
            <Icon name="paper-plane-tilt" />
          </span>
          Send
        </Link>
      )}
      <button type="button" className="action" onClick={onMore} aria-haspopup="dialog">
        <span className="action-circle">
          <Icon name="dots-three" />
        </span>
        More
      </button>
    </div>
  )
}
