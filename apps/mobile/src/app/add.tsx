/**
 * Add money (the board's `add`): the ways money comes into the active wallet on the current cluster. On
 * Devnet the first is test funds, so a wallet with only part of its test funds finds its way back. The
 * card and receive flows behind the other rows are S06; their rows are already the board's.
 */
import { shortAddress } from '@kanjo/domain'
import { router } from 'expo-router'
import { Platform, View } from 'react-native'

import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { ClusterChip, KeepCase, Label, Option, Row } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function AddMoney() {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const mainnet = cluster === 'mainnet'
  const ios = Platform.OS === 'ios'
  return (
    <Screen kind="pushed" title="Add money" parent="Home">
      <View style={{ gap: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <Label>Into {wallet ? <KeepCase>{shortAddress(wallet.address)}</KeepCase> : 'your wallet'}</Label>
          <ClusterChip cluster={cluster} />
        </View>
        <View style={{ gap: 12 }}>
          {mainnet ? null : (
            <Option
              glyph="drop"
              tone="ember"
              title="Get test funds"
              sub={'Free Devnet SOL and test\u00a0USDC'}
              facts={['No cash value']}
              chevron
              onSelect={() => router.push('/test-funds')}
            />
          )}
          <Option
            glyph="qr-code"
            title="Receive from a wallet or exchange"
            sub="Share your address and QR"
            chevron
            onSelect={() => router.push('/receive')}
          />
          {mainnet ? (
            // Coinbase on Mainnet. Which country's cards it takes is read with the card flow (S06).
            <Option
              glyph="credit-card"
              title="Card"
              sub="Through Coinbase. Needs a Coinbase account"
              marks={['visa', 'mastercard']}
              chevron
              onSelect={() => router.push('/card')}
            />
          ) : (
            <Option
              glyph="credit-card"
              title={ios ? 'Apple Pay or card' : 'Google Pay or card'}
              sub="MoonPay test mode. Test cards, no real charge"
              marks={[ios ? 'apple_pay' : 'google_pay', 'visa', 'mastercard']}
              facts={['Devnet SOL']}
              chevron
              onSelect={() => router.push('/card')}
            />
          )}
        </View>
        <Row glyph="credit-card" title="Kanjo debit card" sub="Coming soon · Not yet available to order" subLines={2} />
        {mainnet ? null : (
          <T role="bodySm">
            Devnet is for trying Kanjo with test funds.{' '}
            <T
              role="bodySm"
              accessibilityRole="link"
              style={{ textDecorationLine: 'underline' }}
              onPress={() => router.navigate({ pathname: '/you', params: { sheet: 'network' } })}
            >
              Switch to Mainnet
            </T>{' '}
            to add real money.
          </T>
        )}
      </View>
    </Screen>
  )
}
