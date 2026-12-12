/**
 * Add money (the board's `add`): the ways money comes into the active wallet on the current cluster. On
 * Devnet the first is test funds, so a wallet with only part of its test funds finds its way back. The
 * card and receive flows behind the other rows are S06; their rows are already the board's.
 */
import { shortAddress } from '@kanjo/domain'
import { Link, createFileRoute } from '@tanstack/react-router'

import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { ClusterChip, KeepCase, Label, WayLink, Row } from '@/ui/parts'
import { Screen } from '@/ui/screen'

export const Route = createFileRoute('/add')({
  component: AddMoney,
})

function AddMoney() {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const mainnet = cluster === 'mainnet'
  return (
    <Screen kind="pushed" title="Add money" narrow>
      <div className="stack desk-narrow">
        <div className="spread">
          <Label>Into {wallet ? <KeepCase>{shortAddress(wallet.address)}</KeepCase> : 'your wallet'}</Label>
          <ClusterChip cluster={cluster} />
        </div>
        <div className="options">
          {mainnet ? null : (
            <WayLink
              link={{ to: '/test-funds' }}
              glyph="drop"
              tone="ember"
              title="Get test funds"
              sub="Free Devnet SOL and test&nbsp;USDC"
              facts={['No cash value']}
            />
          )}
          <WayLink link={{ to: '/receive' }} glyph="qr-code" title="Receive from a wallet or exchange" sub="Share your address and QR" />
          {mainnet ? (
            // Coinbase on Mainnet. Which country's cards it takes is read with the card flow (S06).
            <WayLink
              link={{ to: '/card' }}
              glyph="credit-card"
              title="Card"
              sub="Through Coinbase. Needs a Coinbase account"
              marks={['visa', 'mastercard']}
            />
          ) : (
            <WayLink
              link={{ to: '/card' }}
              glyph="credit-card"
              title="Card, Apple Pay or Google Pay"
              sub="MoonPay test mode. Test cards, no real charge"
              marks={['apple_pay', 'google_pay', 'visa', 'mastercard']}
              facts={['Devnet SOL']}
            />
          )}
        </div>
        <Row glyph="credit-card" title="Kanjo debit card" sub="Coming soon · Not yet available to order" />
        {mainnet ? null : (
          <p className="body-sm">
            Devnet is for trying Kanjo with test funds.{' '}
            <Link to="/you" search={{ sheet: 'network' }}>
              Switch to Mainnet
            </Link>{' '}
            to add real money.
          </p>
        )}
      </div>
    </Screen>
  )
}
