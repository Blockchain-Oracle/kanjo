/**
 * Continue with Google (S02 check 21). Loaded only when chosen, so Privy's SDK stays out of the
 * first paint. Privy signs the person in with Google; Kanjo creates their Solana wallet (headless
 * OAuth skips Privy's create-on-login), shows the address to confirm, then signs the SIWS message
 * with it. The same Google account recovers the same address on any device.
 */
import { sayProblem } from '@kanjo/api-client'
import { CLUSTERS, WalletProblem, fromBase58, signatureBytes, signInOutput, type ClusterId } from '@kanjo/domain'
import { PrivyProvider, useLoginWithOAuth, usePrivy } from '@privy-io/react-auth'
import { useCreateWallet, useExportWallet, useSignTransaction, useSignMessage, useWallets } from '@privy-io/react-auth/solana'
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
  if (/disallowed_login_method|not allowed/i.test(text))
    return "Google sign-in isn't turned on for Kanjo yet. Connect a wallet you already have instead."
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

/** Show the same confirmation for a recovered wallet and a newly created one. */
function CreateFlow({ cluster, onConfirmed, onCancel }: CreateProps) {
  const { ready, authenticated, user, logout } = usePrivy()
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
  // A browser extension may be connected too. Only present this account's embedded Solana wallet.
  const account = user?.linkedAccounts.find(
    (entry) => entry.type === 'wallet' && entry.chainType === 'solana' && entry.walletClientType === 'privy',
  )
  const embedded = account?.type === 'wallet' ? wallets.find((wallet) => wallet.address === account.address) : null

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
    if (!ready || !authenticated || !user?.google || !walletsReady || account || creating.current) return
    creating.current = true
    createWallet().catch((error: unknown) => onCancel(`Your wallet wasn't created. ${sayProblem(error, 'Try again.')}`))
  }, [ready, authenticated, user, walletsReady, account, createWallet, onCancel])

  const switchAccount = async () => {
    try {
      await logout()
      onCancel(null)
    } catch {
      setProblem('Couldn’t sign out. Check your connection and try again.')
    }
  }

  const confirm = async () => {
    if (!embedded) return
    setProblem(null)
    setSigning(true)
    const address = embedded.address
    try {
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
      addWallet({ address, via: 'privy', name: 'Google', cluster })
      onConfirmed(address, signedIn)
    } catch (error) {
      setProblem(`Couldn't sign in with your wallet. ${sayProblem(error, 'Try again.')}`)
    } finally {
      setSigning(false)
    }
  }

  if (ready && authenticated && user && !user.google) {
    return (
      <Screen kind="pushed" title="Switch accounts" back="/connect" narrow>
        <div className="stack desk-narrow">
          <StatusBlock glyph="key" title="This account doesn’t use Google">
            A different account is signed in on this browser. To use Google, sign out of that account first.
          </StatusBlock>
          {problem ? <Problem>{problem}</Problem> : null}
          <button type="button" className="button" onClick={() => void switchAccount()}>
            Sign out and choose again
          </button>
          <button type="button" className="button secondary" onClick={() => onCancel(null)}>
            Go back
          </button>
        </div>
      </Screen>
    )
  }

  if (!ready || !authenticated || !walletsReady || !embedded) {
    return (
      <Screen kind="pushed" title="Connect a wallet" back="/connect" narrow>
        <div className="stack desk-narrow" aria-busy="true">
          <StatusBlock glyph="spinner-gap" title={authenticated ? 'Getting your wallet' : 'Opening Google'}>
            {authenticated ? 'This takes a few seconds.' : 'Sign in with Google to create or recover your Kanjo wallet.'}
          </StatusBlock>
        </div>
      </Screen>
    )
  }

  return (
    <Screen
      kind="pushed"
      title="Your wallet"
      back="/connect"
      narrow
      slotted
      dock={
        <>
          <button type="button" className="button" disabled={signing} onClick={() => void confirm()}>
            {signing ? <Icon name="spinner-gap" className="spin" /> : null}
            {signing ? 'Signing in' : 'Confirm this address'}
          </button>
          <button type="button" className="button secondary" disabled={signing} onClick={() => onCancel(null)}>
            Use another way
          </button>
        </>
      }
    >
      <div className="stack desk-narrow">
        {problem ? <Problem>{problem}</Problem> : null}
        <StatusBlock glyph="key" tone="ember" title="Check your address">
          If you’ve used Kanjo before, check that this is the address you recognise. Requests and deposits go here.
        </StatusBlock>
        <div className="card">
          <div className="card-head">
            <Label>Wallet address</Label>
            <ClusterChip cluster={cluster} />
          </div>
          <p className="mono address-full" style={{ padding: '0 10px 12px' }}>
            {embedded.address}
          </p>
        </div>
        <p className="body-sm">Use the same Google account to return to this wallet. You’ll approve each payment separately.</p>
        <button type="button" className="button secondary" disabled={signing} onClick={() => void switchAccount()}>
          Sign out and choose another account
        </button>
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

type PaymentProps = {
  payer: string
  cluster: ClusterId
  busy: boolean
  label: string
  approve?: (sign: (bytes: Uint8Array) => Promise<Uint8Array>) => Promise<void>
  approveMany?: (sign: (bytes: Uint8Array[]) => Promise<Uint8Array[]>) => Promise<void>
}
export function PrivyPayment(props: PaymentProps) {
  return (
    <KanjoPrivy>
      <EmbeddedPayment {...props} />
    </KanjoPrivy>
  )
}
function EmbeddedPayment({ payer, cluster, busy, label, approve, approveMany }: PaymentProps) {
  const { user, ready } = usePrivy()
  const { wallets, ready: available } = useWallets()
  const { signTransaction } = useSignTransaction()
  const linked = user?.linkedAccounts.some(
    (a) => a.type === 'wallet' && a.chainType === 'solana' && a.walletClientType === 'privy' && a.address === payer,
  )
  const wallet = linked ? wallets.find((w) => w.address === payer) : null
  if (!ready || !available) return <p>Opening your wallet…</p>
  if (!wallet) return <p>Sign in again with the account that owns this wallet.</p>
  return (
    <button
      className="button"
      disabled={busy}
      onClick={() =>
        approveMany
          ? void approveMany(async (transactions) => {
              if (wallet.address !== payer) throw new WalletProblem('Your wallet changed. Review again.')
              const args = transactions.map((transaction) => ({ wallet, chain: CLUSTERS[cluster].chain, transaction }))
              const signed = args.length === 1 ? [await signTransaction(args[0]!)] : await signTransaction(...args)
              return signed.map((t) => t.signedTransaction)
            })
          : void approve?.(async (transaction) => {
              if (wallet.address !== payer) throw new WalletProblem('Your wallet changed. Review again.')
              return (await signTransaction({ wallet, chain: CLUSTERS[cluster].chain, transaction })).signedTransaction
            })
      }
    >
      {label}
    </button>
  )
}
