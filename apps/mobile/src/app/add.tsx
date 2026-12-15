/**
 * Add money: the ways money comes into the active wallet on the current cluster, in a sheet over the
 * page that asked. A test wallet tops up right here; your own wallet on Devnet has the faucet.
 */
import { isTestWallet, shortAddress } from '@kanjo/domain'
import { router } from 'expo-router'
import { Platform, View } from 'react-native'

import { useActiveWallet, usePrefs } from '@/lib/prefs'
import { Option } from '@/ui/parts'
import { SheetPage } from '@/ui/sheet'
import { TopUpOption } from '@/ui/test-money'
import { T } from '@/ui/text'

export default function AddMoney() {
  const { cluster } = usePrefs()
  const wallet = useActiveWallet()
  const mainnet = cluster === 'mainnet'
  const test = isTestWallet(wallet)
  const ios = Platform.OS === 'ios'
  return (
    <SheetPage title="Add money">
      <View style={{ gap: 12 }}>
        <T role="bodySm">
          Into {test ? 'your test wallet' : wallet ? shortAddress(wallet.address) : 'your wallet'}
          {test ? '' : mainnet ? ' on Solana' : ' on Solana Devnet'}
        </T>
        {test ? (
          <TopUpOption />
        ) : mainnet ? null : (
          <Option
            glyph="drop"
            title="Devnet faucet"
            sub={'Free test\u00a0USDC and SOL'}
            chevron
            onSelect={() => router.replace('/test-funds')}
          />
        )}
        <Option
          glyph="qr-code"
          title={mainnet ? 'From a wallet or exchange' : 'From another wallet'}
          sub="Share your address and QR"
          chevron
          onSelect={() => router.replace('/receive')}
        />
        {mainnet ? (
          <Option
            glyph="credit-card"
            title="Card top-up"
            sub="Through Coinbase. Needs a Coinbase account"
            marks={['visa', 'mastercard']}
            chevron
            onSelect={() => router.replace('/card')}
          />
        ) : (
          <Option
            glyph="credit-card"
            title={ios ? 'Apple Pay or card' : 'Google Pay or card'}
            sub="MoonPay test mode, no real charge"
            marks={[ios ? 'apple_pay' : 'google_pay', 'visa', 'mastercard']}
            facts={['Devnet SOL']}
            chevron
            onSelect={() => router.replace('/card')}
          />
        )}
        <T role="bodySm" style={{ textAlign: 'center', paddingTop: 4 }}>
          Kanjo debit card · Coming soon
        </T>
      </View>
    </SheetPage>
  )
}
