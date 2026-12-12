/**
 * The welcome (S02 check 25): pick Solana Devnet or Mainnet, then connect or browse first. Shown once.
 */
import type { ClusterId } from '@kanjo/domain'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import { prefs, setPrefs } from '@/lib/prefs'
import { CometMark } from '@/ui/marks'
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
            <CometMark />
          </span>
          <span className="row-title">Kanjo</span>
        </div>
        <div className="stack-sm welcome-copy">
          <h1 className="title-lg screen-title">Ask in your currency. Get paid in USDC on Solana.</h1>
          <p className="body-sm">Requests, counter charges and token checks, priced with CoinGecko.</p>
        </div>
        <div className="stack-sm">
          <Label>Start on</Label>
          <div className="options" role="radiogroup" aria-label="Network">
            <Option
              checked={cluster === 'devnet'}
              glyph="drop"
              tone="ember"
              title="Solana&nbsp;Devnet"
              sub="Free test funds. Nothing real moves"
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
            Browse first
          </button>
        </div>
      </div>
    </Screen>
  )
}
