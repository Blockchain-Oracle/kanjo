/**
 * Connect a wallet (S02 checks 22, 26), one drawer over the page that asked: the browser's wallets by
 * name and icon, a phone wallet by QR, a Seeker, or a new wallet from Google. Its contents change from
 * choosing to approving to connected; it never opens a second drawer. Connecting signs in with SIWS in
 * the same approval where the wallet can, then goes on to `next`, or leaves the person where they were.
 */
import { Unreachable, sayProblem } from '@kanjo/api-client'
import {
  TEST_WALLET_NAME,
  causeOf,
  connectedWords,
  isTestWallet,
  providerOption,
  shortAddress,
  type ClusterId,
} from '@kanjo/domain'
import {
  SolanaMobileWalletAdapterRemoteWalletName,
  SolanaMobileWalletAdapterWalletName,
} from '@solana-mobile/wallet-standard-mobile'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useRouterState } from '@tanstack/react-router'
import type { Wallet } from '@wallet-standard/base'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { queries } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { prefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { connectWallet, isMobileWallet } from '@/wallets/connect'
import { cancelPhoneHandoff, usePhoneHandoff } from '@/wallets/phone-qr'
import { disconnectStandard, isRejection, useStandardWallets } from '@/wallets/standard'
import { useTestWallet } from '@/wallets/use-test-wallet'

import { GoogleMark, KanjoMark, Icon } from './marks'
import { Avatar, Problem } from './parts'
import { Sheet } from './sheet'

declare module '@tanstack/history' {
  interface HistoryState {
    /** What went wrong at Google, shown over the ways to connect. */
    problem?: string
  }
}

type Phase =
  | { kind: 'choose' }
  | { kind: 'connecting'; wallet: Wallet }
  /** `wallet`: the wallet said no. `you`: Kanjo's own Cancel. */
  | { kind: 'rejected'; by: 'wallet' | 'you' }
  | { kind: 'failed'; message: string }
  /** `before`: the wallets on this device when the attempt began, so a second one reads "Wallet added". */
  | { kind: 'connected'; address: string; signedIn: boolean; before: readonly { address: string }[] }

export function ConnectSheet({ open, next, onClose }: { open: boolean; next?: string; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  // Each opening starts from the ways to connect.
  const [was, setWas] = useState(open)
  if (open !== was) {
    setWas(open)
    if (open) setPhase({ kind: 'choose' })
  }
  const waiting = phase.kind === 'connecting'
  return (
    <Sheet
      open={open}
      onClose={onClose}
      locked={waiting}
      title={waiting || phase.kind === 'connected' ? undefined : 'Connect wallet'}
      label={waiting ? 'Waiting for your wallet' : 'Wallet connected'}
    >
      <Ways phase={phase} setPhase={setPhase} next={next} onClose={onClose} />
    </Sheet>
  )
}

function Ways({
  phase,
  setPhase,
  next,
  onClose,
}: {
  phase: Phase
  setPhase: (phase: Phase) => void
  next?: string
  onClose: () => void
}) {
  const navigate = useNavigate()
  // Your own wallet connects on the network in use, or on Mainnet when a test wallet is what's in use.
  const prefsNow = usePrefs()
  const active = useActiveWallet()
  const cluster = isTestWallet(active) ? 'mainnet' : prefsNow.cluster
  const test = useTestWallet()
  const wallets = useStandardWallets(cluster)
  const attempt = useRef(0)
  const handoff = usePhoneHandoff()
  const problem = useRouterState({ select: (state) => state.location.state.problem })
  // Which sign-ins Privy has on: Google while it is off is shown with why, never offered (plan §11.1).
  const signIns = useQuery(queries.signInMethods())
  const available = signIns.isError ? null : signIns.data?.google
  const google = providerOption('google', available, signIns.isFetching)

  // A phone session that opens after its attempt was cancelled (Cancel during the sign-in fetch) has no
  // drawer to show its QR, so it is ended at once.
  useEffect(() => {
    if (handoff.open && phase.kind !== 'connecting') cancelPhoneHandoff()
  }, [handoff.open, phase.kind])

  const start = async (wallet: Wallet) => {
    const id = ++attempt.current
    const before = prefs.get().wallets
    setPhase({ kind: 'connecting', wallet })
    try {
      const result = await connectWallet(wallet, cluster)
      if (id !== attempt.current) return
      setPhase({ kind: 'connected', ...result, before })
    } catch (error) {
      if (id !== attempt.current) return
      setPhase(
        isRejection(error)
          ? { kind: 'rejected', by: 'wallet' }
          : { kind: 'failed', message: problemText(error, !google.disabled) },
      )
    }
  }

  // It opens filled, so a person sent here for test money has nothing left to fetch.
  const tryTestWallet = async () => {
    attempt.current += 1
    setPhase({ kind: 'choose' })
    if (await test.open()) void navigate({ href: next?.startsWith('/test-funds') ? '/' : (next ?? '/'), replace: true })
  }

  const cancel = () => {
    if (phase.kind !== 'connecting') return
    attempt.current += 1
    cancelPhoneHandoff()
    void disconnectStandard(phase.wallet.name)
    setPhase({ kind: 'rejected', by: 'you' })
  }

  const browserWallets = wallets.filter((wallet) => !isMobileWallet(wallet) && wallet.name !== TEST_WALLET_NAME)
  const phoneWallet = wallets.find(
    (wallet) =>
      wallet.name === SolanaMobileWalletAdapterWalletName || wallet.name === SolanaMobileWalletAdapterRemoteWalletName,
  )
  const onThisPhone = phoneWallet?.name === SolanaMobileWalletAdapterWalletName

  if (phase.kind === 'connected')
    return (
      <Connected
        address={phase.address}
        signedIn={phase.signedIn}
        before={phase.before}
        next={next}
        onDone={(target) => (target ? void navigate({ href: target, replace: true }) : onClose())}
      />
    )
  if (phase.kind === 'connecting')
    return <Waiting cluster={cluster} qr={handoff.open ? (handoff.qr ?? 'waiting') : null} onCancel={cancel} />

  return (
    <div className="stack-sm">
      {phase.kind === 'choose' && problem ? <Problem>{problem}</Problem> : null}
      {test.problem ? <Problem>{test.problem}</Problem> : null}
      {phase.kind === 'rejected' ? (
        <Problem>
          {phase.by === 'wallet' ? 'You declined in your wallet.' : 'You cancelled.'} Nothing was connected. Try again
          or pick another way.
        </Problem>
      ) : null}
      {phase.kind === 'failed' ? (
        <Problem>
          {phase.message === NO_BROWSER_WALLET ? (
            <>
              No Solana wallet is installed in this browser.{' '}
              <a href="https://phantom.com/download" target="_blank" rel="noopener noreferrer">
                Install one
              </a>{' '}
              and reload, or pick another way.
            </>
          ) : (
            phase.message
          )}
        </Problem>
      ) : null}
      <div className="options flat">
        {isTestWallet(active) && !test.busy ? null : (
          <WayButton
            glyph="drop"
            title="Try a test wallet"
            sub={test.busy ?? 'Stocks and money to try'}
            disabled={!!test.busy}
            onClick={() => void tryTestWallet()}
          />
        )}
        {browserWallets.length ? (
          browserWallets.map((wallet) => (
            <WayButton
              key={wallet.name}
              icon={<img className="logo sm" src={wallet.icon} alt="" />}
              title={wallet.name}
              sub="Installed in this browser"
              onClick={() => void start(wallet)}
            />
          ))
        ) : (
          <WayButton
            glyph="wallet"
            title="Browser wallet"
            sub="Any Solana wallet installed in this browser"
            onClick={() => setPhase({ kind: 'failed', message: NO_BROWSER_WALLET })}
          />
        )}
        {phoneWallet ? (
          <WayButton
            glyph={onThisPhone ? 'device-mobile' : 'qr-code'}
            title={onThisPhone ? 'Choose a wallet app' : 'Wallet on your phone'}
            sub={onThisPhone ? 'Phantom, Solflare or another' : "Scan a QR with your phone's wallet"}
            onClick={() => void start(phoneWallet)}
          />
        ) : null}
        <WayButton
          icon={<GoogleMark />}
          {...google}
          onClick={() => {
            void navigate({ to: '/connect', search: { then: next, step: 'create' }, replace: true })
          }}
        />
        {available == null && !signIns.isFetching ? (
          <button type="button" className="button secondary" onClick={() => void signIns.refetch()}>
            Retry sign-in options
          </button>
        ) : null}
      </div>
      <p className="body-sm">Connecting never moves money.</p>
    </div>
  )
}

/** The end of every way in: whose wallet it is and where to go on to. */
export function Connected({
  address,
  signedIn,
  before,
  next,
  onDone,
}: {
  address: string
  signedIn: boolean
  before: readonly { address: string }[]
  next?: string
  onDone: (target?: string) => void
}) {
  const { cluster } = usePrefs()
  const words = connectedWords(address, before, clusterName(cluster))
  return (
    <div className="stack-sm">
      <h2 className="title">{words.title}</h2>
      <p>{words.body}</p>
      <div className="payee">
        <Avatar address={address} />
        <div>
          <p className="row-title">Connected wallet</p>
          <p className="mono">{shortAddress(address)}</p>
        </div>
      </div>
      {signedIn ? null : (
        <p className="body-sm">
          You didn't sign in, so requests and alerts will ask you to sign first. Balances and paying work without it.
        </p>
      )}
      <button type="button" className="button" onClick={() => onDone(next)}>
        {next && next !== '/' ? 'Continue' : 'Done'}
      </button>
    </div>
  )
}

/** A wait with its reason, inside a drawer that is already open. */
export function Opening({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="stack-sm center" aria-busy="true">
      <Icon name="spinner-gap" className="spin" size="lg" />
      <h2 className="title">{title}</h2>
      <p className="body-sm">{children}</p>
    </div>
  )
}

/**
 * What went wrong, said for a person. Only our own words reach the screen: the server's message, a
 * WalletProblem we wrote, or the sentences here; never a wallet library's or the platform's raw text.
 */
/** Said with the install link (round 2, #8): the fix is one tap away. */
const NO_BROWSER_WALLET = 'no-browser-wallet'

function problemText(error: unknown, google: boolean) {
  if ((error as { code?: unknown }).code === 'ERROR_WALLET_NOT_FOUND')
    return google
      ? 'No wallet app on this phone answered. Install a Solana wallet app such as Phantom or Solflare, or create a wallet with Google.'
      : 'No wallet app on this phone answered. Install a Solana wallet app such as Phantom or Solflare, then try again.'
  if (causeOf(error, Unreachable))
    return "Couldn't reach Kanjo, so nothing was connected. Check your connection, then try again."
  return `${sayProblem(error, "Your wallet didn't finish connecting.")} Nothing was connected. Try again or pick another way.`
}

function WayButton({
  glyph,
  icon,
  title,
  sub,
  chip,
  disabled = false,
  onClick,
}: {
  glyph?: Parameters<typeof Icon>[0]['name']
  icon?: React.ReactNode
  title: string
  sub: string
  chip?: string
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className="option"
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      aria-disabled={disabled || undefined}
    >
      <span className="row-icon">{icon ?? (glyph ? <Icon name={glyph} /> : null)}</span>
      <span className="row-main">
        <span className="row-title">{title}</span>
        <span className="row-sub">{sub}</span>
        {chip ? (
          <span className="option-facts">
            <span className="chip">{chip}</span>
          </span>
        ) : null}
      </span>
      <Icon name="caret-right" className="chev" />
    </button>
  )
}

/**
 * Waiting on the wallet: closes only through Cancel, which ends the attempt (check 12). A phone wallet
 * on desktop adds DESIGN.md's phone handoff card, with the QR the wallet scans.
 */
function Waiting({ cluster, qr, onCancel }: { cluster: ClusterId; qr: string | null; onCancel: () => void }) {
  return (
    <div className="stack-sm center">
      <div className="handoff-visual" aria-hidden="true">
        <span className="hv-mark">
          <KanjoMark />
        </span>
        <span className="hv-line" />
        <span className="hv-wallet">
          <Icon name="wallet" size="lg" />
        </span>
      </div>
      <h2 className="title">Approve the connection</h2>
      <p className="body-sm">
        Your wallet asks to share its address with Kanjo on {clusterName(cluster)}. Connecting never moves funds.
      </p>
      {qr ? (
        <div className="handoff connect-handoff">
          {qr === 'waiting' ? (
            <span className="handoff-wait">
              <Icon name="spinner-gap" className="spin" label="Making the QR" />
            </span>
          ) : (
            <img src={qr} alt="QR for your phone's wallet" width={216} height={216} />
          )}
          <div className="stack-xs">
            <p className="row-title">Wallet on your phone</p>
            <p className="row-sub">Scan this with the phone that has your wallet.</p>
          </div>
        </div>
      ) : null}
      <button type="button" className="button secondary" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}
