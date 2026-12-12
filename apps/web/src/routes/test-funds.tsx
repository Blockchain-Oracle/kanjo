/**
 * Test funds (S02 check 27): free Devnet SOL and test USDC from the faucets, while this screen reads
 * the wallet's real Devnet holdings every few seconds and says when each arrives.
 */
import { CLUSTERS, SOL_MINT, FAUCETS, TEST_FUNDS_POLL_MS, shortAddress, tokenAmount } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, redirect } from '@tanstack/react-router'
import { useState } from 'react'

import { queries } from '@/lib/api'
import { prefs, useActiveWallet } from '@/lib/prefs'
import { useNow, useView } from '@/lib/view'
import { Icon } from '@/ui/marks'
import { ClusterChip, Credits, Label, RpcCredit, Step } from '@/ui/parts'
import { DockSlot, Screen } from '@/ui/screen'

export const Route = createFileRoute('/test-funds')({
  beforeLoad: () => {
    if (!prefs.get().active) throw redirect({ to: '/connect', search: { then: '/test-funds' } })
  },
  component: TestFunds,
})

function TestFunds() {
  const wallet = useActiveWallet()
  const view = useView()
  useNow(5_000)
  const address = wallet?.address ?? ''
  const [copied, setCopied] = useState(false)
  const holdings = useQuery({
    ...queries.holdings('devnet', address),
    enabled: Boolean(address),
    // Checks every few seconds while either is missing, and again on return from a faucet tab.
    refetchInterval: (query) => {
      const list = query.state.data?.value.holdings ?? []
      const has = (mint: string) => list.some((h) => h.mint === mint && h.raw !== '0')
      return has(SOL_MINT) && has(CLUSTERS.devnet.usdcMint) ? false : TEST_FUNDS_POLL_MS
    },
    refetchOnWindowFocus: 'always',
  })

  const list = holdings.data?.value.holdings ?? []
  const total = (mint: string) => {
    const rows = list.filter((h) => h.mint === mint && h.raw !== '0')
    return rows.length ? rows.reduce((sum, h) => sum + Number(h.shown ?? 0), 0) : null
  }
  const sol = total(SOL_MINT)
  const usdc = total(CLUSTERS.devnet.usdcMint)
  const done = sol != null && usdc != null
  const checked = holdings.data != null
  const checking = holdings.isFetching

  const faucet = (href: string, text: string) => (
    <a className="button small tonal" href={href} target="_blank" rel="noopener">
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
          // As on the board: Home, where Request is the first action.
          <Link className="button" to="/">
            Try a payment
          </Link>
        ) : (
          <button
            type="button"
            className="button secondary"
            onClick={() => void holdings.refetch()}
            disabled={checking}
          >
            {checking ? <Icon name="spinner-gap" className="spin" /> : null}
            {checking ? 'Checking Solana Devnet' : 'Check again'}
          </button>
        )
      }
    >
      <div className="stack-sm desk-narrow">
        <div className="spread">
          <Label>For {shortAddress(address)}</Label>
          <ClusterChip cluster="devnet" />
        </div>
        <p className="body-sm">
          Devnet tokens are free and have no cash value. Copy your address, ask each faucet, and this screen checks the
          network for you.
        </p>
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
            state={sol != null ? 'done' : checking ? 'checking' : 'waiting'}
            title="Devnet SOL for network fees"
            sub={
              sol != null
                ? `${tokenAmount(String(sol), view.locale, { max: 4 })} SOL arrived`
                : 'Free from the Solana faucet'
            }
            action={sol != null ? null : faucet(FAUCETS.sol, 'Open faucet.solana.com')}
          />
          <Step
            n={2}
            state={usdc != null ? 'done' : sol != null ? (checking ? 'checking' : 'waiting') : 'todo'}
            title="Test USDC to pay requests"
            sub={
              usdc != null
                ? `${tokenAmount(String(usdc), view.locale, { max: 2 })} USDC arrived`
                : "From Circle's faucet. Pick Solana Devnet"
            }
            action={usdc != null ? null : faucet(FAUCETS.usdc, 'Open faucet.circle.com')}
          />
          <Step
            n={3}
            state={done ? 'done' : 'todo'}
            title={done ? 'Found on Solana Devnet' : 'We check Solana Devnet'}
            sub={
              done
                ? 'Ready to request and pay'
                : holdings.isError && !checked
                  ? "Solana Devnet didn't answer. Checking again"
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
