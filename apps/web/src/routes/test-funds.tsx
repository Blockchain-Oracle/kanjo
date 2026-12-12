/**
 * Test funds (S02 check 27): free Devnet SOL and test USDC from the faucets, while this screen reads
 * the wallet's real Devnet holdings every few seconds and says what each read shows.
 *
 * Plan §11.1: on Mainnet the network comes first, before any wallet prompt or balance read; staying
 * on Mainnet returns to the task the person came from. An amount already in the wallet is
 * "available"; "arrived" only after a read holds more than the first one. When it is done, the task
 * that sent the person here (`then`) resumes, otherwise Home.
 */
import {
  FAUCETS,
  TEST_FUNDS_POLL_MS,
  fundSub,
  fundsReady,
  isInternalPath,
  shortAddress,
  testFundLines,
  withThen,
  type TestFund,
} from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'

import { queries } from '@/lib/api'
import { prefs, setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { useNow, useView } from '@/lib/view'
import { Icon } from '@/ui/marks'
import { ClusterChip, Credits, KeepCase, Label, Problem, RpcCredit, Step } from '@/ui/parts'
import { DockSlot, Screen } from '@/ui/screen'

export const Route = createFileRoute('/test-funds')({
  validateSearch: z.object({ then: z.string().refine(isInternalPath).optional().catch(undefined) }),
  // A wallet is asked for only on Devnet; on Mainnet the screen asks about the network first.
  beforeLoad: ({ search }) => {
    const { cluster, active } = prefs.get()
    if (cluster === 'devnet' && !active)
      throw redirect({ to: '/connect', search: { then: withThen('/test-funds', search.then) } })
  },
  component: TestFunds,
})

function TestFunds() {
  const { then } = Route.useSearch()
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  if (cluster === 'mainnet') return <OnMainnet />
  // Switched to Devnet here with no wallet yet: on to Connect, coming back to this screen.
  if (!wallet) return <Navigate to="/connect" search={{ then: withThen('/test-funds', then) }} replace />
  // A new wallet starts a new watch: its first read is its own baseline.
  return <Funds key={wallet.address} address={wallet.address} then={then} />
}

/** The board's wrong-network notice (scan `wrongnet`) in Test funds' words. */
function OnMainnet() {
  const router = useRouter()
  const navigate = useNavigate()
  // Staying returns to the task the person came from; opened directly, Home.
  const stay = () => (router.history.canGoBack() ? router.history.back() : void navigate({ to: '/' }))
  return (
    <Screen
      kind="pushed"
      title="Test funds"
      back="/"
      narrow
      slotted
      dock={
        <>
          <button type="button" className="button" onClick={() => setPrefs({ cluster: 'devnet' })}>
            Switch to Devnet
          </button>
          <button type="button" className="button secondary" onClick={stay}>
            Stay on Mainnet
          </button>
        </>
      }
    >
      <div className="stack-sm desk-narrow">
        <div className="spread">
          <Label>Test funds</Label>
          <ClusterChip cluster="devnet" />
        </div>
        <p className="body-sm">Devnet tokens are free and have no cash value.</p>
        <Problem glyph="warning-circle">
          Test funds are on <strong>Solana&nbsp;Devnet</strong>. You're on Solana&nbsp;Mainnet, so they can't land here.
          Switching changes the network only; your wallet and Mainnet stay as they are.
        </Problem>
        <DockSlot />
      </div>
    </Screen>
  )
}

function Funds({ address, then }: { address: string; then: string | undefined }) {
  const view = useView()
  const navigate = useNavigate()
  useNow(5_000)
  const [copied, setCopied] = useState(false)
  // When each faucet was opened: a read after that which still finds nothing says "Not here yet".
  const [asked, setAsked] = useState<Partial<Record<TestFund, number>>>({})
  const holdings = useQuery({
    ...queries.holdings('devnet', address),
    // Checks every few seconds until the wallet can pay, and again on return from a faucet tab.
    refetchInterval: (query) => {
      const list = query.state.data?.value.holdings
      const lines = testFundLines(list, list)
      return fundsReady(lines.sol, lines.usdc) ? false : TEST_FUNDS_POLL_MS
    },
    refetchOnWindowFocus: 'always',
  })
  // The first read this screen made is the baseline: what was already there is available, not arrived.
  const latest = holdings.data?.value.holdings
  const [first, setFirst] = useState<typeof latest>(undefined)
  if (latest && !first) setFirst(latest)

  const lines = testFundLines(latest, first ?? latest)
  const done = fundsReady(lines.sol, lines.usdc)
  const checked = holdings.data != null
  const checking = holdings.isFetching
  const notYet = (which: TestFund) => (asked[which] ?? Infinity) < holdings.dataUpdatedAt
  const solEnough = lines.sol.state === 'available' || lines.sol.state === 'arrived'
  const usdcHere = lines.usdc.state !== 'none'

  const faucet = (which: TestFund, href: string, text: string) => (
    <a
      className="button small tonal"
      href={href}
      target="_blank"
      rel="noopener"
      onClick={() => setAsked((was) => ({ ...was, [which]: Date.now() }))}
    >
      {text}
      <Icon name="arrow-square-out" />
    </a>
  )

  return (
    <Screen
      kind="pushed"
      title="Test funds"
      back="/"
      glow={done ? 'soft' : 'none'}
      narrow
      slotted
      dock={
        done ? (
          // The task that sent the person here, or Home: one honest next step.
          then ? (
            <a
              className="button"
              href={then}
              onClick={(event) => {
                event.preventDefault()
                void navigate({ href: then })
              }}
            >
              Continue
            </a>
          ) : (
            <Link className="button" to="/">
              Go to Home
            </Link>
          )
        ) : (
          <button
            type="button"
            className="button secondary"
            onClick={() => void holdings.refetch()}
            disabled={checking}
          >
            {checking ? <Icon name="spinner-gap" className="spin" /> : null}
            {checking ? 'Checking Solana Devnet' : 'Check again'}
          </button>
        )
      }
    >
      <div className="stack-sm desk-narrow">
        <div className="spread">
          <Label>
            For <KeepCase>{shortAddress(address)}</KeepCase>
          </Label>
          <ClusterChip cluster="devnet" />
        </div>
        <p className="body-sm">Devnet tokens are free and have no cash value.</p>
        <button
          type="button"
          className="input copy-field"
          data-copied={copied || undefined}
          onClick={() => void navigator.clipboard?.writeText(address).then(() => setCopied(true))}
        >
          <span className="mono" style={{ flex: 1, textAlign: 'left' }}>
            {shortAddress(address)}
          </span>
          <Icon name={copied ? 'check' : 'copy'} />
          <span className="sr-only" aria-live="polite">
            {copied ? 'Copied' : 'Copy address'}
          </span>
        </button>
        <ol className="steps">
          <Step
            n={1}
            state={solEnough ? 'done' : checking ? 'checking' : 'waiting'}
            title="Devnet SOL for network fees"
            sub={fundSub('sol', lines.sol, view.locale, notYet('sol'))}
            action={solEnough ? null : faucet('sol', FAUCETS.sol, 'Open faucet.solana.com')}
          />
          <Step
            n={2}
            state={usdcHere ? 'done' : solEnough ? (checking ? 'checking' : 'waiting') : 'todo'}
            title="Test USDC to pay requests"
            sub={fundSub('usdc', lines.usdc, view.locale, notYet('usdc'))}
            action={usdcHere ? null : faucet('usdc', FAUCETS.usdc, 'Open faucet.circle.com')}
          />
          <Step
            n={3}
            state={done ? 'done' : 'todo'}
            title={done ? 'Found on Solana Devnet' : 'We check Solana Devnet'}
            sub={
              done
                ? 'Ready to request and pay'
                : holdings.isError && !checked
                  ? "Solana Devnet didn't answer. Checking again"
                  : checking
                    ? 'Checking every few seconds'
                    : 'Balances appear here as they land'
            }
          />
        </ol>
        {/* The source shows from the first check; its time once Solana Devnet has answered. */}
        <Credits>
          <RpcCredit cluster="devnet" at={holdings.data?.fetchedAt} locale={view.locale} />
        </Credits>
        <DockSlot />
      </div>
    </Screen>
  )
}
