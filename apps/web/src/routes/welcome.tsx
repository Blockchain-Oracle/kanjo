/**
 * The welcome, as on the phones: what Kanjo does, the currency you think in, then your own wallet or a test
 * wallet that is already full of things to try. Open any time as "How Kanjo works". The network is not asked
 * here: your own wallet starts on Mainnet, and a test wallet only holds test money.
 */
import { CURRENCY_FLAG } from '@kanjo/domain'
import { FLAG_SVGS, type FlagCode } from '@kanjo/tokens'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'

import bonk from '@/assets/welcome/bonk.png'
import jup from '@/assets/welcome/jup.png'
import skr from '@/assets/welcome/skr.png'
import sol from '@/assets/welcome/sol-disc.svg'
import usdc from '@/assets/welcome/usdc.png'
import { setPrefs, usePrefs } from '@/lib/prefs'
import { useSheet } from '@/lib/sheet'
import { Flag, Icon, KanjoMark } from '@/ui/marks'
import { Problem } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { useTestWallet } from '@/wallets/use-test-wallet'

export const Route = createFileRoute('/welcome')({
  component: Welcome,
})

// The board's 335 × 230 illustration: image, then diameter, left and top in percent.
const flag = (currency: keyof typeof CURRENCY_FLAG) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FLAG_SVGS[CURRENCY_FLAG[currency] as FlagCode])
const ART = [
  [flag('EUR'), 25, 15, 23],
  [flag('NGN'), 23, 62, 48],
  [jup, 17, 28, 65],
  [flag('USD'), 15, 54, 7],
  [skr, 19, 67, 20],
  [flag('MYR'), 15, 3, 46],
  [bonk, 21, 33, 5],
  [usdc, 22, 45, 65],
  [flag('PHP'), 13, 83, 37],
  [flag('CAD'), 11, 17, 62],
  [flag('GBP'), 10, 20, 4],
  [flag('AUD'), 10, 72, 78],
  [sol, 31, 35, 27],
] as const

function Welcome() {
  const navigate = useNavigate()
  const { currency, active } = usePrefs()
  const sheet = useSheet<'currency'>()
  const test = useTestWallet()
  // The wallet is connected before it is filled; until Home opens, this page stays as it was.
  const [trying, setTrying] = useState(false)
  const busy = test.busy ?? (trying ? 'Opening Kanjo…' : null)
  const home = () => {
    setPrefs({ welcomed: true })
    void navigate({ to: '/', replace: true })
  }
  const connect = () => {
    setPrefs({ welcomed: true })
    void navigate({ to: '/connect' })
  }
  const tryIt = async () => {
    setTrying(true)
    if (await test.open()) home()
    else setTrying(false)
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
          <div className="welcome-art" aria-hidden="true">
            {ART.map(([src, size, left, top]) => (
              <img key={src} src={src} alt="" style={{ width: size + '%', left: left + '%', top: top + '%' }} />
            ))}
          </div>
          <h1 className="title-lg screen-title">
            Ask in your money. <br />
            Get paid in any token.
          </h1>
        </div>
        <div className="stack-sm">
          <button type="button" className="option" onClick={() => sheet.open('currency')}>
            <Flag currency={currency} className="logo sm" size={34} />
            <span className="row-main">
              <span className="row-title">Your money · {currency}</span>
              <span className="row-sub">For prices and bills</span>
            </span>
            <Icon name="caret-right" size="sm" />
          </button>
          {active && !trying ? (
            <button type="button" className="button" onClick={home}>
              Back to Home
            </button>
          ) : (
            <>
              {test.problem ? <Problem>{test.problem}</Problem> : null}
              <button type="button" className="button" disabled={!!busy} onClick={connect}>
                Connect wallet
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!!busy}
                aria-busy={!!busy}
                onClick={() => void tryIt()}
              >
                {busy ? <Icon name="spinner-gap" className="spin" /> : null}
                {busy ?? 'Continue with a test wallet'}
              </button>
              <p className="body-sm center">
                A test wallet comes with stocks, money and activity, so you can try it all. None of it is real.
              </p>
            </>
          )}
        </div>
      </div>
    </Screen>
  )
}
