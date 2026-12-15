/**
 * The welcome (S02 check 25): pick Solana Devnet or Mainnet, then connect or browse first. Optional guide.
 */
import type { ClusterId } from '@kanjo/domain'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { prefs, setPrefs } from '@/lib/prefs'
import { KanjoMark } from '@/ui/marks'
import { Label, Option } from '@/ui/parts'
import { Screen } from '@/ui/screen'

export const Route = createFileRoute('/welcome')({
  component: Welcome,
})

function Welcome() {
  const navigate = useNavigate()
  const [cluster, setCluster] = useState<ClusterId>(() => prefs.get().cluster)
  const start = () => {
    setPrefs({ cluster, welcomed: true })
    if (prefs.get().active) void navigate({ to: cluster === 'devnet' ? '/test-funds' : '/', replace: true })
    else void navigate({ to: '/connect', search: cluster === 'devnet' ? { then: '/test-funds' } : {}, replace: true })
  }
  return (
    <Screen kind="bare" title="Kanjo" glow="soft">
      <div className="welcome">
        <div className="welcome-top">
          <span className="welcome-mark">
            <KanjoMark />
          </span>
          <span className="row-title">Kanjo</span>
        </div>
        <div className="stack-sm welcome-copy">
          <h1 className="title-lg screen-title">Choose a network</h1>
          <p className="body-sm">Browse prices and compare investments without a wallet. Set one up when you want to request or pay.</p>
        </div>
        <div className="stack-sm">
          <Label>Start on</Label>
          <div className="options" role="radiogroup" aria-label="Network">
            <Option
              checked={cluster === 'devnet'}
              glyph="drop"
              tone="ember"
              title="Solana&nbsp;Devnet"
              sub="Try payments with free test tokens"
              facts={['No cash value']}
              onSelect={() => setCluster('devnet')}
            />
            <Option
              checked={cluster === 'mainnet'}
              glyph="globe"
              title="Solana&nbsp;Mainnet"
              sub="Real money and real prices"
              facts={['Real funds']}
              onSelect={() => setCluster('mainnet')}
            />
          </div>
          <button type="button" className="button" onClick={start}>
            Continue
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setPrefs({ cluster, welcomed: true })
              void navigate({ to: '/', replace: true })
            }}
          >
            Back to Home
          </button>
        </div>
      </div>
    </Screen>
  )
}
