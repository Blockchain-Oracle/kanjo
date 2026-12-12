/**
 * "Create one with Google" (S02 check 21). Loaded only when chosen, so Privy's SDK stays out of the
 * first paint. Privy signs the person in with Google; Kanjo creates their Solana wallet (headless
 * OAuth skips Privy's create-on-login), shows the address to confirm, then signs the SIWS message
 * with it. The same Google account recovers the same address on any device.
 */
import { sayProblem } from '@kanjo/api-client'
import { fromBase58, signatureBytes, signInOutput, type ClusterId } from '@kanjo/domain'
import { PrivyProvider, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth'
import { useCreateWallet, useExportWallet, useSignMessage, useWallets } from '@privy-io/react-auth/solana'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { addWallet, resolveTheme, usePrefs } from '@/lib/prefs'
import { Icon } from '@/ui/marks'
import { ClusterChip, Label, Problem, StatusBlock } from '@/ui/parts'
import { DockSlot, Screen } from '@/ui/screen'

import { completeSignIn, issueSignIn } from './auth'
import { EXPORT_MARK } from './pending'
import { isRejection } from './standard'

const APP_ID = import.meta.env.VITE_PRIVY_APP_ID ?? 'cmxjgkr4n002c0gjqw27t5d93'

export function KanjoPrivy({ children }: { children: ReactNode }) {
  const { theme } = usePrefs()
  return (
    <PrivyProvider
      appId={APP_ID}
      {...(import.meta.env.VITE_PRIVY_CLIENT_ID ? { clientId: import.meta.env.VITE_PRIVY_CLIENT_ID } : {})}
      config={{
        loginMethods: ['google'],
        appearance: { theme: resolveTheme(theme), accentColor: '#FF6A12', walletChainType: 'solana-only' },
        embeddedWallets: { solana: { createOnLogin: 'off' }, ethereum: { createOnLogin: 'off' }, showWalletUIs: false },
      }}
    >
      {children}
    </PrivyProvider>
  )
}

/** Privy's refusals, said for a person. */
function googleProblem(error: unknown) {
  const text = String((error as { message?: string })?.message ?? error)
  if (/disallowed_login_method|not allowed/i.test(text)) return "Google sign-in isn't turned on for Kanjo yet. Connect a wallet you already have instead."
  if (/popup|cancel|closed|denied/i.test(text)) return 'Google sign-in was closed before it finished.'
  return `Google sign-in didn't finish. ${sayProblem(error, 'Try again.')}`
}

/** Set while Google has the person, so coming back without an answer (browser back) is a cancel, not a restart. */
const GOOGLE_MARK = 'kanjo.google'
const oauthReply = () => new URLSearchParams(location.search).has('privy_oauth_state')

export default function PrivyCreate(props: CreateProps) {
  return (
    <KanjoPrivy>
      <CreateFlow {...props} />
    </KanjoPrivy>
  )
}

interface CreateProps {
  cluster: ClusterId
  onConfirmed: (address: string, signedIn: boolean) => void
  /** Back to the ways to connect; a problem shows there, as the board's rejected notice does. */
  onCancel: (problem: string | null) => void
}

/**
 * As on the board: "Create one with Google" goes straight to Google, and the one Kanjo screen is
 * "Your new wallet" with the address to confirm. Until then only a short wait shows.
 */
function CreateFlow({ cluster, onConfirmed, onCancel }: CreateProps) {
  const { ready, authenticated } = usePrivy()
  const { wallets, ready: walletsReady } = useWallets()
  const { createWallet } = useCreateWallet()
  const { signMessage } = useSignMessage()
  const [problem, setProblem] = useState<string | null>(null)
  const [signing, setSigning] = useState(false)
  const { initOAuth } = useLoginWithOAuth({
    onComplete: () => sessionStorage.removeItem(GOOGLE_MARK),
    onError: (code) => {
      sessionStorage.removeItem(GOOGLE_MARK)
      onCancel(googleProblem(code))
    },
  })
  const started = useRef(false)
  const creating = useRef(false)
  const embedded = wallets[0] ?? null

  // Off to Google at once; back from Google with no answer returns to the ways to connect.
  useEffect(() => {
    if (!ready || authenticated || started.current || oauthReply()) return
    started.current = true
    if (sessionStorage.getItem(GOOGLE_MARK)) {
      sessionStorage.removeItem(GOOGLE_MARK)
      onCancel(null)
      return
    }
    sessionStorage.setItem(GOOGLE_MARK, '1')
    initOAuth({ provider: 'google' }).catch((error: unknown) => {
      sessionStorage.removeItem(GOOGLE_MARK)
      onCancel(googleProblem(error))
    })
  }, [ready, authenticated, initOAuth, onCancel])

  // Headless OAuth doesn't create the wallet on login, so Kanjo does, once, for a user without one.
  useEffect(() => {
    if (!ready || !authenticated || !walletsReady || embedded || creating.current) return
    creating.current = true
    createWallet().catch((error: unknown) => onCancel(`Your wallet wasn't created. ${sayProblem(error, 'Try again.')}`))
  }, [ready, authenticated, walletsReady, embedded, createWallet, onCancel])

  const confirm = async () => {
    if (!embedded) return
    setProblem(null)
    setSigning(true)
    const address = embedded.address
    try {
      addWallet({ address, via: 'privy', name: 'Google', cluster })
      let signedIn = false
      try {
        const issued = await issueSignIn(cluster)
        const message = new TextEncoder().encode(createSignInMessageText({ ...issued.input, address }))
        const { signature } = await signMessage({ message, wallet: embedded })
        await completeSignIn(
          issued,
          signInOutput({
            address,
            publicKey: fromBase58(address),
            signedMessage: message,
            signature: signatureBytes(signature),
          }),
        )
        signedIn = true
      } catch (error) {
        // Declining the sign-in still keeps the wallet (check 24b); anything else is shown.
        if (!isRejection(error)) throw error
      }
      onConfirmed(address, signedIn)
    } catch (error) {
      setProblem(`Couldn't sign in with your new wallet. ${sayProblem(error, 'Try again.')}`)
    } finally {
      setSigning(false)
    }
  }

  if (!authenticated || !embedded) {
    return (
      <Screen kind="pushed" title="Connect a wallet" back="/connect" narrow>
        <div className="stack desk-narrow" aria-busy="true">
          <StatusBlock glyph="spinner-gap" title={authenticated ? 'Creating your wallet' : 'Opening Google'}>
            {authenticated ? 'This takes a few seconds.' : 'Sign in with Google to create a wallet you own.'}
          </StatusBlock>
        </div>
      </Screen>
    )
  }

  return (
    <Screen
      kind="pushed"
      title="Your new wallet"
      back="/connect"
      narrow
      slotted
      dock={
        <>
          <button type="button" className="button" disabled={signing} onClick={() => void confirm()}>
            {signing ? <Icon name="spinner-gap" className="spin" /> : null}
            {signing ? 'Signing in' : 'Confirm this address'}
          </button>
          <button type="button" className="button secondary" onClick={() => onCancel(null)}>
            Use another way
          </button>
        </>
      }
    >
      <div className="stack desk-narrow">
        {problem ? <Problem>{problem}</Problem> : null}
        <StatusBlock glyph="key" tone="ember" title="Check your new address">
          This is the address Google sign-in recovers on any device. Requests and test funds go here once you confirm
          it.
        </StatusBlock>
        <div className="card">
          <div className="card-head">
            <Label>New address</Label>
            <ClusterChip cluster={cluster} />
          </div>
          <p className="mono address-full" style={{ padding: '0 10px 12px' }}>
            {embedded.address}
          </p>
        </div>
        <p className="body-sm">
          Only you can approve payments from it. You can export the recovery key from You at any time.
        </p>
        <DockSlot />
      </div>
    </Screen>
  )
}

/** Privy's own export screen for the recovery key (You → Export recovery key). */
export function ExportKey({ address, onDone }: { address: string; onDone: (problem: string | null) => void }) {
  return (
    <KanjoPrivy>
      <ExportRunner address={address} onDone={onDone} />
    </KanjoPrivy>
  )
}

function ExportRunner({ address, onDone }: { address: string; onDone: (problem: string | null) => void }) {
  const { ready, authenticated } = usePrivy()
  const { exportWallet } = useExportWallet()
  const { initOAuth } = useLoginWithOAuth()
  const started = useRef(false)
  useEffect(() => {
    if (!ready || started.current) return
    if (!authenticated) {
      // Google sends the person back to You, which picks the export up again from this mark.
      started.current = true
      sessionStorage.setItem(EXPORT_MARK, address)
      initOAuth({ provider: 'google' }).catch((error: unknown) => onDone(googleProblem(error)))
      return
    }
    sessionStorage.removeItem(EXPORT_MARK)
    started.current = true
    exportWallet({ address })
      .then(() => onDone(null))
      .catch((error: unknown) => onDone(sayProblem(error, 'Try again.')))
  }, [ready, authenticated, address, exportWallet, initOAuth, onDone])
  return null
}
