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
  estimatedPaymentCost,
  TEST_FUND_MINTS,
  formatUnits,
  fundingGuide,
  tokenAmount,
  TEST_FUNDS_POLL_MS,
  fundSub,
  fundsReady,
  isInternalPath,
  shortAddress,
  testFundLines,
  withThen,
  type TestFund,
} from '@kanjo/domain'
import { parseResponse, sayProblem } from '@kanjo/api-client'
import { useQuery } from '@tanstack/react-query'
import { Link, Navigate, createFileRoute, redirect, useNavigate, useRouter } from '@tanstack/react-router'
import { useState } from 'react'
import { z } from 'zod'

import { api, queries } from '@/lib/api'
import { prefs, setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn } from '@/lib/session'
import { useNow, useView, useOnline } from '@/lib/view'
import { Icon, Logo } from '@/ui/marks'
import { ClusterChip, Credits, Label, Problem, RpcCredit } from '@/ui/parts'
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
  const funding = useQuery(queries.devnetFunding())
  const need = estimatedPaymentCost(funding.isError ? undefined : funding.data?.rentLamports)
  const holdings = useQuery({
    ...queries.holdings('devnet', address),
    // Checks every few seconds until the wallet can pay, and again on return from a faucet tab.
    refetchInterval: (query) => {
      const list = query.state.data?.value.holdings
      const lines = testFundLines(list, list, need)
      return !query.state.data?.stale && !query.state.error && fundsReady(lines.sol, lines.usdc)
        ? 30_000
        : TEST_FUNDS_POLL_MS
    },
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  })
  const online = useOnline()
  const checked = !!holdings.data && !holdings.data.stale && !holdings.isError && online && holdings.isFetchedAfterMount
  const latest = checked ? holdings.data?.value.holdings : undefined
  const [first, setFirst] = useState<typeof latest>()
  if (latest && !first) setFirst(latest)
  const lines = testFundLines(latest, first ?? latest, need)
  const checking = holdings.isFetching
  const guide = fundingGuide(lines, checked, checking)
  const { next, done } = guide
  const canFund = (checked && lines.sol.state !== 'unknown-cost') || (checked && !guide.usdc)
  const rate = useQuery(queries.rates())
  const logo = (which: TestFund) =>
    latest?.find((item) => item.mint === TEST_FUND_MINTS[which])?.image ??
    rate.data?.value.coins[which === 'sol' ? 'solana' : 'usd-coin']?.image
  const amount = (which: TestFund) =>
    checked
      ? tokenAmount(formatUnits(lines[which].held, which === 'sol' ? 9 : 6), view.locale, {
          max: which === 'sol' ? 9 : 6,
        })
      : '—'
  const [issue, setIssue] = useState('')
  const note = (which: TestFund) => setAsked((was) => ({ ...was, [which]: Date.now() }))
  const actionText = (which: TestFund) =>
    which === 'usdc' ? 'Copy address and open Circle' : 'Copy address and open Solana'

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address)
      setCopied(true)
      setIssue('')
      return true
    } catch {
      setIssue('Copy the wallet address below before opening the faucet.')
      return false
    }
  }
  // Coinbase's Devnet faucet sends test money straight to a signed-in wallet; the faucet sites stay as the fallback.
  const [dripping, setDripping] = useState(false)
  const [dripIssue, setDripIssue] = useState('')
  const canDrip = isSignedIn(address)
  const [sent, setSent] = useState<Partial<Record<TestFund, boolean>>>({})
  // One tap brings whatever the wallet is missing: USDC to spend, and SOL for the network fee.
  const drip = async (tokens: TestFund[]) => {
    setDripping(true)
    setDripIssue('')
    const results = await Promise.allSettled(
      tokens.map((token) => parseResponse(api.v1.funding['test-money'].$post({ json: { wallet: address, token } }))),
    )
    setSent((was) => ({
      ...was,
      ...Object.fromEntries(tokens.filter((_, i) => results[i]?.status === 'fulfilled').map((t) => [t, true])),
    }))
    const failed = results.find((result) => result.status === 'rejected')
    if (failed)
      setDripIssue(sayProblem(failed.reason, "Coinbase's test faucet didn't send it. Use the faucet link instead."))
    window.setTimeout(() => void holdings.refetch(), 3_000)
    setDripping(false)
  }
  const sub = (which: TestFund) =>
    checked
      ? canDrip && lines[which].state === 'none'
        ? sent[which]
          ? 'On its way…'
          : 'None yet'
        : fundSub(which, lines[which], view.locale, (asked[which] ?? Infinity) < holdings.dataUpdatedAt, need)
      : checking
        ? 'Checking balance…'
        : 'Unavailable'
  const missing = (['usdc', 'sol'] as const).filter((which) => !guide[which])
  // Claimed and not here yet: the button waits, so one tap is one claim.
  const waiting = missing.length > 0 && missing.every((which) => sent[which])
  const faucet = (which: TestFund, secondary = false) => (
    <a
      className={secondary ? 'button secondary' : 'button'}
      href={FAUCETS[which]}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        note(which)
        void copy()
      }}
    >
      <Icon name="arrow-square-out" />
      {secondary ? 'Get SOL for fees' : actionText(which)}
    </a>
  )
  return (
    <Screen
      kind="pushed"
      title="Test funds"
      back="/"
      narrow
      slotted
      actions={<ClusterChip cluster="devnet" short />}
      dock={
        <>
          {done ? (
            then ? (
              <button className="button" onClick={() => void navigate({ href: then })}>
                Continue
              </button>
            ) : (
              <Link className="button" to="/">
                Go to Home
              </Link>
            )
          ) : canFund && canDrip ? (
            <>
              <button className="button" disabled={dripping || waiting || !online} onClick={() => void drip(missing)}>
                {dripping ? <Icon name="spinner-gap" className="spin" /> : null}
                {waiting
                  ? 'On its way…'
                  : missing.length === 1 && missing[0] === 'sol'
                    ? 'Get test SOL'
                    : 'Get test money'}
              </button>
              <a
                className="button secondary"
                href={FAUCETS[next]}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  note(next)
                  void copy()
                }}
              >
                <Icon name="arrow-square-out" />
                {next === 'usdc' ? 'More from Circle' : 'More from Solana'}
              </a>
            </>
          ) : canFund ? (
            faucet(next)
          ) : null}
          {canFund && !canDrip && !guide.usdc && !guide.sol && lines.sol.state !== 'unknown-cost'
            ? faucet('sol', true)
            : null}
          {done && canDrip ? (
            <button className="button secondary" disabled={dripping || !online} onClick={() => void drip(['usdc'])}>
              {dripping ? <Icon name="spinner-gap" className="spin" /> : null}
              Get 1 more test USDC
            </button>
          ) : null}
          {!done ? (
            <button
              className="button secondary"
              disabled={checking || !online}
              onClick={() => {
                void holdings.refetch()
                void funding.refetch()
              }}
            >
              {checking ? 'Checking…' : 'Check again'}
            </button>
          ) : null}
        </>
      }
    >
      <div className="stack-sm desk-narrow">
        <h2 className="title">{guide.title}</h2>
        <p className="body-sm">{guide.help} Devnet tokens have no cash value.</p>
        <div className="fund-balances">
          <div className="spread">
            <span>
              <Logo src={logo('usdc')} symbol="USDC" size="sm" />
              Test USDC
            </span>
            <button
              className="home-control"
              aria-label={copied ? 'Address copied' : 'Copy wallet address'}
              onClick={() => void copy()}
            >
              {shortAddress(address)}
              <Icon name={copied ? 'check' : 'copy'} />
            </button>
          </div>
          <div aria-live="polite">
            <div className="bill-total">
              {amount('usdc')} <small>USDC</small>
            </div>
            <p className="body-sm">{sub('usdc')}</p>
          </div>
          <div className="spread">
            <span>
              <Logo src={logo('sol')} symbol="SOL" size="sm" />
              Devnet SOL
            </span>
            <strong>{amount('sol')} SOL</strong>
          </div>
          <p className="body-sm">{sub('sol')}</p>
        </div>
        {dripIssue ? <Problem>{dripIssue}</Problem> : null}
        {issue ? (
          <div role="alert">
            <p>{issue}</p>
            <code className="bill-address">{address}</code>
          </div>
        ) : null}
        <Credits>
          <RpcCredit cluster="devnet" at={holdings.data?.fetchedAt} locale={view.locale} />
        </Credits>
        {canFund && !done && canDrip ? (
          <p className="body-sm">Coinbase sends 1 test USDC and a little SOL for fees, up to 10 times a day.</p>
        ) : canFund && !done ? (
          <>
            <h3 className="title">{next === 'usdc' ? 'On Circle’s faucet' : 'On Solana’s faucet'}</h3>
            <p className="body-sm">
              Select Solana Devnet, paste your address and request {next === 'usdc' ? 'test USDC' : 'Devnet SOL'}. Come
              back here to check the balance.
            </p>
          </>
        ) : null}
        <DockSlot />
      </div>
    </Screen>
  )
}
