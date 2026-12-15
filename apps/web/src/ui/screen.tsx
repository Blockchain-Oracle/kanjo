/**
 * The web shell around one screen, composed like the v3 board (context/design/kanjo-v3/app.html): from 810 px a
 * left navigation and a header row with the page title; below it the phone app bar, a large page title that
 * scrolls with the content, the dock and the navigation bar with the Pay disc. A screen says what
 * it is (root tab, pushed page or bare) and the shell draws the rest.
 */
import { CLUSTERS, shortAddress } from '@kanjo/domain'
import { Link, useCanGoBack, useNavigate, useRouter, type LinkProps } from '@tanstack/react-router'
import { createContext, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'

import { setPrefs, useActiveWallet, usePrefs, resolveTheme } from '@/lib/prefs'

import { KanjoMark, Flag, Icon } from './marks'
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
export type Tab = 'home' | 'getpaid' | 'explore' | 'activity' | 'you'

type Glyph = Parameters<typeof Icon>[0]['name']
/** v3 navigation (APP-NOTES): Home · Get paid · Pay · Markets · Activity. You opens from the avatar. */
const TABS: Array<{ tab: Tab | 'pay'; to: LinkProps['to']; text: string; glyph: Glyph }> = [
  { tab: 'home', to: '/', text: 'Home', glyph: 'house' },
  { tab: 'getpaid', to: '/request', text: 'Get paid', glyph: 'receipt' },
  { tab: 'pay', to: '/scan', text: 'Pay', glyph: 'scan' },
  { tab: 'explore', to: '/explore', text: 'Markets', glyph: 'chart-line-up' },
  { tab: 'activity', to: '/activity', text: 'Activity', glyph: 'clock-counter-clockwise' },
]

/** Get paid's two surfaces: a bill for a friend, or the shop's counters. */
export function GetPaidSwitch({ current }: { current: 'friend' | 'shop' }) {
  return (
    <div className="segmented getpaid-switch">
      <Link className="segment" aria-pressed={current === 'friend'} to="/request" replace>
        Friend
      </Link>
      <Link className="segment" aria-pressed={current === 'shop'} to="/counters" replace>
        Shop
      </Link>
    </div>
  )
}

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
  const home = lead === 'wallet'
  return (
    <>
      {bare ? null : <WebSide tab={tab} address={wallet?.address ?? null} />}
      <header ref={top} className={`chrome-top ${bare ? 'bare' : ''}`.trim()}>
        {bare ? null : (
          <WebBar
            tab={tab}
            title={title}
            back={kind === 'pushed' ? back : undefined}
            onWallets={onWallets}
            address={wallet?.address ?? null}
          />
        )}
        {bare ? null : kind === 'root' ? (
          <div className="appbar mobile-only">
            {home ? (
              wallet ? (
                <>
                  <Link className="you-avatar" to="/you" aria-label="You">
                    <span className="avatar sm">{wallet.address.slice(0, 2).toUpperCase()}</span>
                  </Link>
                  <WalletChip address={wallet.address} onOpen={() => onWallets?.()} plain />
                </>
              ) : (
                <span className="guest-brand">
                  <KanjoMark />
                  <span className="title">Kanjo</span>
                </span>
              )
            ) : (
              <>
                <KanjoMark />
                <span className="title inline-title" aria-hidden="true">
                  {title}
                </span>
              </>
            )}
            <span className="spacer" />
            {actions}
            {home && !wallet ? (
              <Link className="icon-button" to="/you" aria-label="You">
                <Icon name="user-circle" />
              </Link>
            ) : null}
          </div>
        ) : (
          <div className="appbar pushed">
            <BackButton fallback={back} />
            <span className="title inline-title" aria-hidden="true">
              {title}
            </span>
            {actions}
          </div>
        )}
      </header>
      <main id="main" className={`content ${bare ? 'full' : ''}`.trim()} tabIndex={-1}>
        {bare || home ? null : <h1 className={`page-title ${kind === 'root' ? 'root' : ''}`.trim()}>{title}</h1>}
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
        item.tab === 'pay' ? (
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

/** From 810 px: the board's persistent left navigation, with Shop, Alerts and You under the tabs. */
function WebSide({ tab, address }: { tab?: Tab; address: string | null }) {
  const extra = (to: LinkProps['to'], glyph: Glyph, text: string) => (
    <Link className="side-extra" to={to}>
      <span className="side-disc">
        <Icon name={glyph} />
      </span>
      <span className="side-text">{text}</span>
    </Link>
  )
  return (
    <aside className="webside" aria-label="Kanjo">
      <Link className="brand" to="/" aria-label="Kanjo home">
        <KanjoMark />
        <span className="side-text">Kanjo</span>
      </Link>
      <nav aria-label="Main">
        {TABS.map((item) => (
          <Link key={item.tab} to={item.to} aria-current={tab === item.tab ? 'page' : undefined}>
            <Icon name={item.glyph} />
            <span className="side-text">{item.text}</span>
          </Link>
        ))}
        <hr />
        {extra('/counters', 'storefront', 'Shop')}
        {extra('/alerts', 'bell', 'Alerts')}
      </nav>
      <Link className="side-you" to="/you" aria-current={tab === 'you' ? 'page' : undefined}>
        {address ? (
          <span className="avatar sm">{address.slice(0, 2).toUpperCase()}</span>
        ) : (
          <span className="side-disc">
            <Icon name="user-circle" />
          </span>
        )}
        <span className="side-text">
          <span className="row-title">You</span>
          <span className={`row-sub ${address ? 'mono' : ''}`.trim()}>{address ? shortAddress(address) : 'Settings'}</span>
        </span>
      </Link>
    </aside>
  )
}

function WebBar({
  tab,
  title,
  back,
  address,
  onWallets,
}: {
  tab?: Tab
  title: string
  back?: LinkProps['to'] | (() => void)
  address: string | null
  onWallets?: () => void
}) {
  const { cluster, theme, currency } = usePrefs()
  const shown = resolveTheme(theme)
  const navigate = useNavigate()
  const label = CLUSTERS[cluster].label
  return (
    <div className="webbar">
      <div className="webbar-inner">
        {back ? <BackButton fallback={back} /> : null}
        <h1 className="desk-title">{title === 'Kanjo' ? 'Home' : title}</h1>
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
            className={`chip ${cluster === 'devnet' ? 'chip-test' : ''}`.trim()}
            onClick={() => void navigate({ to: tab === 'home' ? '/' : '/you', search: { sheet: 'network' } })}
            aria-label={`Network: Solana ${label}`}
          >
            {cluster === 'devnet' ? 'Test money' : label}
          </button>
          {address ? (
            <button
              type="button"
              className="wallet-chip"
              aria-haspopup="dialog"
              aria-label={`Wallet ${shortAddress(address)}, switch wallet`}
              onClick={() => (onWallets ? onWallets() : void navigate({ to: '/', search: { sheet: 'wallets' } }))}
            >
              <span className="avatar sm">{address.slice(0, 2).toUpperCase()}</span>
              <span className="chip-text">{shortAddress(address)}</span>
              <Icon name="caret-down" />
            </button>
          ) : (
            <WalletChip address={null} onOpen={() => undefined} />
          )}
          <Link className="icon-button" to="/alerts" aria-label="Price alerts">
            <Icon name="bell" />
          </Link>
          <button
            type="button"
            className="icon-button"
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
