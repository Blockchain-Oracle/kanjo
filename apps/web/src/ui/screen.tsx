/**
 * The web shell around one screen (S02 check 11), composed like the board's app.js: the top bar from
 * 810 px, the phone app bar and navigation bar below it, the dock, and the glow. A screen says what
 * it is (root tab, pushed page or bare) and the shell draws the rest.
 */
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { Link, useCanGoBack, useNavigate, useRouter, type LinkProps } from '@tanstack/react-router'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

import { setPrefs, useActiveWallet, usePrefs, resolveTheme } from '@/lib/prefs'

import { CometMark, Flag, Icon } from './marks'
import { WalletChip } from './parts'

export type Glow = 'none' | 'soft' | 'full'

/** The screen's dock, for `DockSlot` to place inside the screen's own column (the board's `<!--dock-->`). */
const DockContext = createContext<ReactNode>(null)

/**
 * Where the dock's buttons sit from 810 px, when that is inside the screen's column rather than after
 * it: a narrow screen puts this last in its `desk-narrow` column and passes `slotted` to `Screen`.
 */
export function DockSlot() {
  const dock = useContext(DockContext)
  return dock ? <div className="dock-inline">{dock}</div> : null
}
export type Tab = 'home' | 'explore' | 'scan' | 'activity' | 'you'

const TABS: Array<{ tab: Tab; to: LinkProps['to']; text: string; glyph: Parameters<typeof Icon>[0]['name'] }> = [
  { tab: 'home', to: '/', text: 'Home', glyph: 'house' },
  { tab: 'explore', to: '/explore', text: 'Explore', glyph: 'compass' },
  { tab: 'scan', to: '/scan', text: 'Scan', glyph: 'scan' },
  { tab: 'activity', to: '/activity', text: 'Activity', glyph: 'clock-counter-clockwise' },
  { tab: 'you', to: '/you', text: 'You', glyph: 'user-circle' },
]

export function Screen({
  kind,
  title,
  tab,
  lead,
  actions,
  glow = 'none',
  dock,
  narrow = false,
  slotted = false,
  back = '/',
  onWallets,
  children,
}: {
  kind: 'root' | 'pushed' | 'bare'
  title: string
  tab?: Tab
  /** Root screens: the wallet chip in place of the title (Home). */
  lead?: 'wallet'
  actions?: ReactNode
  glow?: Glow
  /** The screen's main action(s): docked at the bottom on phones, inline under the content from 810 px. */
  dock?: ReactNode
  /** One 640 px column centred on desktop. */
  narrow?: boolean
  /** The screen places the desktop dock itself, with `DockSlot`; otherwise it follows the content. */
  slotted?: boolean
  /** Where back goes when there is no in-app history (a page opened directly). */
  back?: LinkProps['to'] | (() => void)
  onWallets?: () => void
  children: ReactNode
}) {
  const top = useRef<HTMLElement>(null)
  const bottom = useRef<HTMLElement>(null)
  const wallet = useActiveWallet()

  useEffect(() => {
    document.title = title === 'Kanjo' ? 'Kanjo' : `${title} · Kanjo`
  }, [title])

  useLayoutEffect(() => {
    document.body.dataset.glow = glow
    document.body.dataset.layout = narrow ? 'narrow' : ''
  }, [glow, narrow])

  // The content pads itself by the bars' measured heights (the board's --top-h and --bottom-h).
  useLayoutEffect(() => {
    const root = document.documentElement
    const measure = () => {
      root.style.setProperty('--top-h', `${top.current?.getBoundingClientRect().height ?? 0}px`)
      root.style.setProperty('--bottom-h', `${bottom.current?.getBoundingClientRect().height ?? 0}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    if (top.current) observer.observe(top.current)
    if (bottom.current) observer.observe(bottom.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const onScroll = () => top.current?.classList.toggle('scrolled', scrollY > 4)
    addEventListener('scroll', onScroll, { passive: true })
    return () => removeEventListener('scroll', onScroll)
  }, [])

  const bare = kind === 'bare'
  return (
    <>
      <header ref={top} className={`chrome-top ${bare ? 'bare' : ''}`.trim()}>
        {bare ? null : <WebBar tab={tab} onWallets={onWallets} address={wallet?.address ?? null} />}
        {bare ? null : kind === 'root' ? (
          <div className="appbar mobile-only">
            {lead === 'wallet' ? (
              wallet ? (
                <WalletChip address={wallet.address} onOpen={() => onWallets?.()} />
              ) : (
                <span className="guest-brand">
                  <CometMark />
                  <span className="title">Kanjo</span>
                </span>
              )
            ) : (
              <h1 className="title">{title}</h1>
            )}
            <span className="spacer" />
            {actions}
          </div>
        ) : (
          <div className="appbar pushed">
            <BackButton fallback={back} />
            <h1 className="title">{title}</h1>
            {actions}
          </div>
        )}
      </header>
      <main id="main" className={`content ${bare ? 'full' : ''}`.trim()} tabIndex={-1}>
        <DockContext.Provider value={dock}>{children}</DockContext.Provider>
        {dock && !slotted ? <div className="dock-inline">{dock}</div> : null}
      </main>
      <footer ref={bottom} className={`chrome-bottom ${bare ? 'bare' : ''}`.trim()}>
        {dock ? (
          <div className={`dock ${kind === 'root' ? 'with-nav' : ''}`.trim()}>
            <div className="dock-inner">{dock}</div>
          </div>
        ) : null}
        {kind === 'root' ? <NavBar tab={tab} /> : null}
      </footer>
    </>
  )
}

function BackButton({ fallback }: { fallback: LinkProps['to'] | (() => void) }) {
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const navigate = useNavigate()
  return (
    <button
      type="button"
      className="icon-button"
      aria-label="Back"
      onClick={() => (typeof fallback === 'function' ? fallback() : canGoBack ? router.history.back() : void navigate({ to: fallback }))}
    >
      <Icon name="arrow-left" size="lg" />
    </button>
  )
}

function NavBar({ tab }: { tab?: Tab }) {
  return (
    <nav className="navbar" aria-label="Main">
      {TABS.map((item) =>
        item.tab === 'scan' ? (
          <Link key={item.tab} className="nav-scan" to={item.to}>
            <span className="disc">
              <Icon name="scan" />
            </span>
            <span>{item.text}</span>
          </Link>
        ) : (
          <Link key={item.tab} className="nav-item" to={item.to} aria-current={tab === item.tab ? 'page' : undefined}>
            <span className="pip">
              <Icon name={item.glyph} />
            </span>
            <span>{item.text}</span>
          </Link>
        ),
      )}
    </nav>
  )
}

function WebBar({ tab, address, onWallets }: { tab?: Tab; address: string | null; onWallets?: () => void }) {
  const { cluster, theme, currency } = usePrefs()
  const shown = resolveTheme(theme)
  const navigate = useNavigate()
  const label = CLUSTERS[cluster].label
  const link = (to: LinkProps['to'], key: Tab, text: string) => (
    <Link to={to} aria-current={tab === key ? 'page' : undefined}>
      {text}
    </Link>
  )
  return (
    <div className="webbar">
      <div className="webbar-inner">
        <Link className="brand" to="/" aria-label="Kanjo home">
          <CometMark />
          <span className="row-title">Kanjo</span>
        </Link>
        <nav aria-label="Main">
          {link('/', 'home', 'Home')}
          {link('/explore', 'explore', 'Explore')}
          {link('/activity', 'activity', 'Activity')}
        </nav>
        <div className="end">
          {tab === 'home' && !address ? (
            <button
              type="button"
              className="home-control"
              aria-label="Display currency"
              onClick={() => void navigate({ to: '/', search: { sheet: 'currency' } })}
            >
              <Flag currency={currency} />
              {currency}
              <Icon name="caret-down" size="sm" />
            </button>
          ) : null}
          <button
            type="button"
            className="chip"
            onClick={() => void navigate({ to: tab === 'home' ? '/' : '/you', search: { sheet: 'network' } })}
            aria-label={`Network: Solana ${label}`}
          >
            <Icon name="globe" />
            <span className="bar-wide">Solana </span>
            {label}
          </button>
          <Link className="button secondary small scan-button" to="/scan" aria-label="Scan or paste" title="Scan or paste">
            <Icon name="scan" />
            <span className="bar-wide">Scan or paste</span>
          </Link>
          {address ? (
            <button
              type="button"
              className="wallet-chip"
              aria-haspopup="dialog"
              aria-label={`Wallet ${shortAddress(address)}, switch wallet`}
              onClick={() => (onWallets ? onWallets() : void navigate({ to: '/', search: { sheet: 'wallets' } }))}
            >
              <span className="avatar sm">{address.slice(0, 2).toUpperCase()}</span>
              {shortAddress(address)}
              <Icon name="caret-down" />
            </button>
          ) : tab === 'home' ? (
            <Link className="icon-button" to="/alerts" aria-label="Price alerts">
              <Icon name="bell" />
            </Link>
          ) : (
            <WalletChip address={null} onOpen={() => undefined} />
          )}
          <button
            type="button"
            className="icon-button outlined"
            aria-label={`Switch to ${shown === 'dark' ? 'light' : 'dark'} theme`}
            onClick={() => setPrefs({ theme: shown === 'dark' ? 'light' : 'dark' })}
          >
            <Icon name={shown === 'dark' ? 'sun' : 'moon'} />
          </button>
        </div>
      </div>
    </div>
  )
}

/** A screen whose job lands in a later build: its title and one line (S02 check 17). */
export function Later({ title, tab, kind = 'pushed', line }: { title: string; tab?: Tab; kind?: 'root' | 'pushed'; line: string }) {
  return (
    <Screen kind={kind} title={title} tab={tab} narrow>
      <div className="later desk-narrow">
        <p className="body-sm">{line}</p>
      </div>
    </Screen>
  )
}
