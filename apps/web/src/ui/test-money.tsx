/**
 * A short wallet's next step on Devnet. A test wallet tops up right where it is, in one click; your own
 * wallet opens the Devnet faucet, a drawer that comes back to `then`.
 */
import { sayProblem, useDrip } from '@kanjo/api-client'
import { isTestWallet } from '@kanjo/domain'
import { Link } from '@tanstack/react-router'

import { api } from '@/lib/api'
import { useActiveWallet } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { openTestWallet } from '@/wallets/use-test-wallet'

import { Icon } from './marks'
import { Option } from './parts'

function useTopUp() {
  const wallet = useActiveWallet()
  const session = useSession()
  const address = wallet?.address ?? ''
  const drip = useDrip({
    api,
    wallet: address,
    signIn: async () => {
      if (!isSignedIn(address, session)) await openTestWallet()
    },
  })
  return { drip, test: isTestWallet(wallet) }
}

export function TestMoneyButton({ then }: { then: string }) {
  const { drip, test } = useTopUp()
  if (!test)
    return (
      <Link className="button" to="/test-funds" search={{ then }}>
        Open the Devnet faucet
      </Link>
    )
  return (
    <>
      {drip.error ? (
        <p className="body-sm" role="status">
          {sayProblem(drip.error, 'The test money didn’t come through. Try again.')}
        </p>
      ) : null}
      <button type="button" className="button" disabled={drip.isPending} onClick={() => drip.mutate()}>
        {drip.isPending ? <Icon name="spinner-gap" className="spin" /> : null}
        {drip.isPending ? 'On its way…' : 'Top up test money'}
      </button>
    </>
  )
}

/** Add money's first way in for a test wallet: no page, no faucet, one click. */
export function TopUpOption() {
  const { drip } = useTopUp()
  return (
    <Option
      glyph="plus"
      title="Top up test money"
      sub={
        drip.isPending
          ? 'On its way…'
          : drip.error
            ? sayProblem(drip.error, 'It didn’t come through. Try again.')
            : drip.isSuccess
              ? 'Added to your wallet'
              : 'Test USDC and SOL, in one tap'
      }
      disabled={drip.isPending}
      chevron
      onSelect={() => drip.mutate()}
    />
  )
}
