import { ReceivingSummary } from '@/ui/bill'
/**
 * Connect a wallet (S02 checks 22, 26): the browser's wallets by name and icon, a phone wallet by QR,
 * a Seeker, or a new wallet from Google. Connecting signs in with SIWS in the same approval where the
 * wallet can. Returns to the screen that asked (`then`, an internal path only).
 */
import { Unreachable, sayProblem } from '@kanjo/api-client'
import { causeOf, connectedWords, isInternalPath, providerOption, shortAddress, type ClusterId } from '@kanjo/domain'
import { SolanaMobileWalletAdapterRemoteWalletName, SolanaMobileWalletAdapterWalletName } from '@solana-mobile/wallet-standard-mobile'
import { useQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import type { Wallet } from '@wallet-standard/base'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { z } from 'zod'

import { queries } from '@/lib/api'
import { prefs, usePrefs } from '@/lib/prefs'
import { KanjoMark, Icon } from '@/ui/marks'
import { clusterName } from '@/lib/format'
import { Avatar, ClusterChip, Problem, StatusBlock } from '@/ui/parts'
import { DockSlot, Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { connectWallet, isMobileWallet } from '@/wallets/connect'
import { cancelPhoneHandoff, usePhoneHandoff } from '@/wallets/phone-qr'
import { disconnectStandard, isRejection, useStandardWallets } from '@/wallets/standard'
import { TEST_WALLET_NAME } from '@/wallets/test-wallet'

const PrivyCreate = lazy(() => import('@/wallets/privy'))

/** An internal path to return to, never another origin (check 26). */
const internalPath = z.string().refine(isInternalPath).optional().catch(undefined)

export const Route = createFileRoute('/connect')({
  // Loose, so Privy's OAuth reply parameters survive until its provider reads them.
  validateSearch: z.looseObject({ then: internalPath, step: z.enum(['create']).optional().catch(undefined) }),
  component: Connect,
})

type Phase =
  | { kind: 'choose' }
  | { kind: 'connecting'; wallet: Wallet }
  /** `wallet`: the wallet said no. `you`: Kanjo's own Cancel. */
  | { kind: 'rejected'; by: 'wallet' | 'you' }
  | { kind: 'failed'; message: string }
  /** `before`: the wallets on this device when the attempt began, so a second one reads "Wallet added". */
  | { kind: 'connected'; address: string; signedIn: boolean; before: readonly { address: string }[] }

function Connect() {
  const { then, step } = Route.useSearch()
  const billKind = then === '/request' ? 'request' : then === '/charge' ? 'charge' : null
  const navigate = useNavigate()
  const { cluster } = usePrefs()
  const wallets = useStandardWallets(cluster)
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' })
  const [trying, setTrying] = useState(false)
  const attempt = useRef(0)
  const handoff = usePhoneHandoff()
  // Which sign-ins Privy has on: Google while it is off is shown with why, never offered (plan §11.1).
  const signIns = useQuery(queries.signInMethods())
  const available = signIns.isError ? null : signIns.data?.google
  const google = providerOption('google', available, signIns.isFetching)
  // Only an explicit choice or a provider reply starts the flow. Never launch on a stale bookmark or a retry.
  const [starting, setStarting] = useState(() => new URLSearchParams(location.search).has('privy_oauth_state'))
  const beforeGoogle = useRef(prefs.get().wallets)

  // A phone session that opens after its attempt was cancelled (Cancel during the sign-in fetch) has no
  // sheet to show its QR, so it is ended at once.
  useEffect(() => {
    if (handoff.open && phase.kind !== 'connecting') cancelPhoneHandoff()
  }, [handoff.open, phase.kind])

  const finish = () => void navigate({ href: then ?? '/', replace: true })
  const toTestFunds = then === '/test-funds' || then?.startsWith('/test-funds?') === true
  const onPrivyCancel = useCallback(
    (problem: string | null) => {
      setStarting(false)
      setPhase(problem ? { kind: 'failed', message: problem } : { kind: 'choose' })
      void navigate({ to: '/connect', search: { then }, replace: true })
    },
    [navigate, then],
  )

  if (step === 'create' && starting) {
    return (
      <Suspense
        fallback={
          <Screen kind="pushed" title="Connect a wallet" back="/connect" narrow>
            <div className="stack desk-narrow" aria-busy="true">
              <StatusBlock glyph="spinner-gap" title="Opening Google">
                Sign in with Google to create or recover your Kanjo wallet.
              </StatusBlock>
            </div>
          </Screen>
        }
      >
        <PrivyCreate
          cluster={cluster}
          // As on the board: a new wallet goes on to test funds on Devnet, or where the person was headed.
          onConfirmed={(address, signedIn) => {
            if (signedIn) {
              void navigate({ href: then ?? (cluster === 'devnet' ? '/test-funds' : '/'), replace: true })
              return
            }
            setStarting(false)
            setPhase({ kind: 'connected', address, signedIn, before: beforeGoogle.current })
            void navigate({ to: '/connect', search: { then }, replace: true })
          }}
          onCancel={onPrivyCancel}
        />
      </Suspense>
    )
  }

  if (phase.kind === 'connected') {
    const words = connectedWords(phase.address, phase.before, clusterName(cluster))
    return (
      <Screen
        kind="pushed"
        title="Connected"
        glow="soft"
        narrow
        slotted
        dock={
          toTestFunds ? (
            // Home's own words for the next step, and Home within reach.
            <>
              <button type="button" className="button" onClick={finish}>
                Get test funds
              </button>
              <button type="button" className="button secondary" onClick={() => void navigate({ to: '/', replace: true })}>
                Go to Home
              </button>
            </>
          ) : (
            <button type="button" className="button" onClick={finish}>
              {then && then !== '/' ? 'Continue' : 'Go to Home'}
            </button>
          )
        }
      >
        <div className="stack desk-narrow">
          <StatusBlock glyph="check" tone="ember" title={words.title}>
            {words.body}
          </StatusBlock>
          <div className="card">
            <div className="payee" style={{ padding: 8 }}>
              <Avatar address={phase.address} />
              <div>
                <p className="row-title">Connected wallet</p>
                <p className="mono">{shortAddress(phase.address)}</p>
              </div>
            </div>
          </div>
          {phase.signedIn ? null : (
            <p className="body-sm">
              You didn't sign in, so requests and alerts will ask you to sign first. Balances and paying work without it.
            </p>
          )}
          <DockSlot />
        </div>
      </Screen>
    )
  }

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
      setPhase(isRejection(error) ? { kind: 'rejected', by: 'wallet' } : { kind: 'failed', message: problemText(error, !google.disabled) })
    }
  }

  // The test wallet answers at once, so it skips the waiting sheet and goes on as a new wallet does.
  const tryTestWallet = async (wallet: Wallet) => {
    const id = ++attempt.current
    setTrying(true)
    try {
      await connectWallet(wallet, cluster)
      if (id !== attempt.current) return
      void navigate({ href: then ?? '/test-funds', replace: true })
    } catch (error) {
      if (id !== attempt.current) return
      setPhase({ kind: 'failed', message: `The test wallet didn't open. ${sayProblem(error, 'Try again.')}` })
    } finally {
      setTrying(false)
    }
  }

  const cancel = () => {
    if (phase.kind !== 'connecting') return
    attempt.current += 1
    cancelPhoneHandoff()
    void disconnectStandard(phase.wallet.name)
    setPhase({ kind: 'rejected', by: 'you' })
  }

  const testWallet = wallets.find((wallet) => wallet.name === TEST_WALLET_NAME)
  const browserWallets = wallets.filter((wallet) => !isMobileWallet(wallet) && wallet !== testWallet)
  const phoneWallet = wallets.find(
    (wallet) => wallet.name === SolanaMobileWalletAdapterWalletName || wallet.name === SolanaMobileWalletAdapterRemoteWalletName,
  )
  const onThisPhone = phoneWallet?.name === SolanaMobileWalletAdapterWalletName

  return (
    <Screen kind="pushed" title={billKind ? 'Receiving wallet' : 'Connect a wallet'} back="/" narrow>
      <div className="stack-sm desk-narrow">
        {phase.kind === 'rejected' ? (
          <Problem>
            {phase.by === 'wallet' ? 'You declined in your wallet.' : 'You cancelled.'} Nothing was connected. Try again or pick another
            way.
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
        {billKind ? (
          <ReceivingSummary kind={billKind} />
        ) : (
          <p className="body-sm">
            {testWallet
              ? 'Try Kanjo with a test wallet and test money, use a Solana wallet you have, or sign in to create one.'
              : 'Use a Solana wallet you already have, or sign in to create or recover a Kanjo wallet.'}
          </p>
        )}
        <div className="options">
          {testWallet ? (
            <WayButton
              glyph="drop"
              title="Try a test wallet"
              sub="Made in this browser. No extension or sign-in."
              chip="Devnet"
              disabled={trying}
              onClick={() => void tryTestWallet(testWallet)}
            />
          ) : null}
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
              title={onThisPhone ? 'Wallet on this phone' : 'Wallet on your phone'}
              sub={onThisPhone ? 'Opens the wallet app you already use' : "Scan a QR with your phone's wallet"}
              onClick={() => void start(phoneWallet)}
            />
          ) : null}
          <WayButton
            glyph="google-logo"
            {...google}
            onClick={() => {
              beforeGoogle.current = prefs.get().wallets
              setStarting(true)
              void navigate({ to: '/connect', search: { then, step: 'create' } })
            }}
          />
          {available == null && !signIns.isFetching ? (
            <button type="button" className="button secondary" onClick={() => void signIns.refetch()}>
              Retry sign-in options
            </button>
          ) : null}
        </div>
        <div className="spread">
          <span className="body-sm">Network</span>
          <ClusterChip cluster={cluster} />
        </div>
        {billKind ? (
          <button type="button" className="button secondary" onClick={finish}>
            Back to my draft
          </button>
        ) : null}
      </div>
      <ConnectingSheet
        open={phase.kind === 'connecting'}
        cluster={cluster}
        qr={handoff.open ? (handoff.qr ?? 'waiting') : null}
        onCancel={cancel}
      />
    </Screen>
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
  if (causeOf(error, Unreachable)) return "Couldn't reach Kanjo, so nothing was connected. Check your connection, then try again."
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
function ConnectingSheet({ open, cluster, qr, onCancel }: { open: boolean; cluster: ClusterId; qr: string | null; onCancel: () => void }) {
  return (
    <Sheet open={open} onClose={onCancel} locked label="Waiting for your wallet">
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
        <p className="body-sm">Your wallet asks to share its address with Kanjo on {clusterName(cluster)}. Connecting never moves funds.</p>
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
    </Sheet>
  )
}
