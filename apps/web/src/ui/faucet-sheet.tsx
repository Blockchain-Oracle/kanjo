/**
 * The Devnet faucet (S02 check 27), a drawer over the page that asked: one click drips test USDC and SOL
 * into your own wallet while the drawer reads its real Devnet balance and says what landed. `next` is the
 * task that sent the person here. A test wallet never needs it: it tops up where it is (ui/test-money.tsx).
 * Circle's and Solana's own faucets stay as the way round a limit.
 */
import { sayProblem, useFaucet } from '@kanjo/api-client'
import { FAUCETS, withThen, type TestFund } from '@kanjo/domain'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'

import { api, queries } from '@/lib/api'
import { setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { useOnline, useView } from '@/lib/view'

import { Icon, Logo } from './marks'
import { Problem } from './parts'
import { Sheet } from './sheet'

export function FaucetSheet({ open, next, onClose }: { open: boolean; next?: string; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Devnet faucet">
      <Faucet next={next} />
    </Sheet>
  )
}

function Faucet({ next }: { next: string | undefined }) {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const here = withThen('/test-funds', next)
  if (cluster === 'mainnet')
    return (
      <div className="stack-sm">
        <p className="body-sm">The faucet works on Devnet. Your real money stays where it is.</p>
        <button type="button" className="button" onClick={() => setPrefs({ cluster: 'devnet' })}>
          Switch to Devnet
        </button>
      </div>
    )
  if (!wallet)
    return (
      <div className="stack-sm">
        <p className="body-sm">Free test tokens, no cash value.</p>
        <Link className="button" to="/connect" search={{ then: here }} replace>
          Connect wallet
        </Link>
      </div>
    )
  // A new wallet starts a new watch: its first read is its own baseline.
  return <Drip key={wallet.address} address={wallet.address} next={next} here={here} />
}

function Drip({ address, next, here }: { address: string; next: string | undefined; here: string }) {
  const { locale } = useView()
  const online = useOnline()
  const signed = isSignedIn(address, useSession())
  const { rows, ready, blind, drip } = useFaucet({ api, queries, wallet: address, locale, online })
  const [copied, setCopied] = useState<boolean | null>(null)
  const copy = () =>
    navigator.clipboard.writeText(address).then(
      () => setCopied(true),
      () => setCopied(false),
    )
  const site = (which: TestFund, name: string) => (
    <a
      className="text-button"
      href={FAUCETS[which]}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => void copy()}
    >
      {name}
    </a>
  )
  const carryOn = ready && next
  return (
    <div className="stack-sm">
      <p className="body-sm">Free test tokens, no cash value.</p>
      <div className="list" aria-live="polite">
        {rows.map((row) => (
          <div className="faucet-row" key={row.which}>
            <Logo src={row.image} symbol={row.symbol} />
            <span className="row-main">
              <span className="row-title">{row.title}</span>
              <span className="row-sub">{row.sub}</span>
            </span>
            <span className="value-sm tnum">{row.amount}</span>
          </div>
        ))}
      </div>
      {blind ? <Problem>Your Devnet balance can’t be read right now. It keeps checking.</Problem> : null}
      {drip.error ? (
        <Problem>{sayProblem(drip.error, 'The faucet didn’t answer. Try again, or use one below.')}</Problem>
      ) : null}
      {copied === false ? (
        <Problem>
          Copy your address for the faucet: <code className="bill-address">{address}</code>
        </Problem>
      ) : null}
      {carryOn ? (
        <Link className="button" to={next} replace>
          Continue
        </Link>
      ) : null}
      {signed ? (
        <button
          type="button"
          className={carryOn ? 'button secondary' : 'button'}
          disabled={drip.isPending || !online}
          onClick={() => drip.mutate()}
        >
          {drip.isPending ? <Icon name="spinner-gap" className="spin" /> : null}
          {drip.isPending ? 'On its way…' : drip.isSuccess ? 'Drip more' : 'Drip test tokens'}
        </button>
      ) : (
        <Link className="button" to="/connect" search={{ then: here }} replace>
          Sign in to use the faucet
        </Link>
      )}
      <div className="cluster faucet-more">
        <span className="body-sm" role="status">
          {copied ? 'Address copied' : 'Get more from'}
        </span>
        {site('usdc', 'Circle')}
        {site('sol', 'Solana')}
      </div>
    </div>
  )
}
