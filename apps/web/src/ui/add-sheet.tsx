/**
 * Add money: the ways money comes into the active wallet on the current cluster, in a drawer over the
 * page that asked. A test wallet tops up right here; your own wallet on Devnet has the faucet.
 */
import { isTestWallet, shortAddress } from '@kanjo/domain'

import { useActiveWallet, usePrefs } from '@/lib/prefs'

import { WayLink } from './parts'
import { Sheet } from './sheet'
import { TopUpOption } from './test-money'

export function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const mainnet = cluster === 'mainnet'
  const test = isTestWallet(wallet)
  return (
    <Sheet open={open} onClose={onClose} title="Add money">
      <div className="stack-sm">
        <p className="body-sm">
          Into {test ? 'your test wallet' : wallet ? shortAddress(wallet.address) : 'your wallet'}
          {test ? '' : mainnet ? ' on Solana' : ' on Solana Devnet'}
        </p>
        <div className="options flat">
          {test ? (
            <TopUpOption />
          ) : mainnet ? null : (
            <WayLink
              link={{ to: '/test-funds', replace: true }}
              glyph="drop"
              title="Devnet faucet"
              sub="Free test&nbsp;USDC and SOL"
            />
          )}
          <WayLink
            link={{ to: '/receive', replace: true }}
            glyph="qr-code"
            title={mainnet ? 'From a wallet or exchange' : 'From another wallet'}
            sub="Share your address and QR"
          />
          {mainnet ? (
            <WayLink
              link={{ to: '/card', replace: true }}
              glyph="credit-card"
              title="Card top-up"
              sub="Through Coinbase. Needs a Coinbase account"
              marks={['visa', 'mastercard']}
            />
          ) : (
            <WayLink
              link={{ to: '/card', replace: true }}
              glyph="credit-card"
              title="Card, Apple Pay or Google Pay"
              sub="MoonPay test mode, no real charge"
              marks={['apple_pay', 'google_pay', 'visa', 'mastercard']}
              facts={['Devnet SOL']}
            />
          )}
        </div>
        <p className="body-sm center">Kanjo debit card · Coming soon</p>
      </div>
    </Sheet>
  )
}
