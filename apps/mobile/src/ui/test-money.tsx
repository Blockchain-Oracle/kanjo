/**
 * A short wallet's next step on Devnet. A test wallet tops up right where it is, in one tap; your own
 * wallet opens the Devnet faucet, a drawer that comes back to `then`.
 */
import { sayProblem, useDrip } from '@kanjo/api-client'
import { isTestWallet } from '@kanjo/domain'

import { api } from '@/lib/api'
import { useActiveWallet } from '@/lib/prefs'
import { isSignedIn, useSession } from '@/lib/session'
import { openTestWallet } from '@/wallets/test-wallet'

import { Button, Option } from './parts'
import { T } from './text'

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
  if (!test) return <Button href={{ pathname: '/test-funds', params: { then } }}>Open the Devnet faucet</Button>
  return (
    <>
      {drip.error ? (
        <T role="bodySm" accessibilityLiveRegion="polite">
          {sayProblem(drip.error, 'The test money didn’t come through. Try again.')}
        </T>
      ) : null}
      <Button busy={drip.isPending} disabled={drip.isPending} onPress={() => drip.mutate()}>
        {drip.isPending ? 'On its way…' : 'Top up test money'}
      </Button>
    </>
  )
}

/** Add money's first way in for a test wallet: no page, no faucet, one tap. */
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
