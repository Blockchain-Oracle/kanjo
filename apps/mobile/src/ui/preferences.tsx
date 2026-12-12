import { COINGECKO_CREDIT_URL, CURRENCY_FLAG, DISPLAY_CURRENCIES, currencyName, type ClusterId } from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { View } from 'react-native'
import { setPrefs, usePrefs } from '@/lib/prefs'
import { useView } from '@/lib/view'
import { Flag } from './marks'
import { Option, CreditLink } from './parts'
import { Sheet, SheetRadioRow } from './sheet'
import { T } from './text'
export function NetworkSheet({ open, onClose, cluster }: { open: boolean; onClose: () => void; cluster: ClusterId }) {
  const choose = (next: ClusterId) => {
    setPrefs({ cluster: next })
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Network">
      <View style={{ gap: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Network">
        <Option
          checked={cluster === 'devnet'}
          glyph="drop"
          tone="ember"
          title="Solana&nbsp;Devnet"
          sub="Try payments with free test tokens"
          facts={['No cash value', 'Test funds in onboarding']}
          onSelect={() => choose('devnet')}
        />
        <Option
          checked={cluster === 'mainnet'}
          glyph="globe"
          title="Solana&nbsp;Mainnet"
          sub="Real money, real prices"
          facts={['Card top-ups', 'Trading']}
          onSelect={() => choose('mainnet')}
        />
        <T role="bodySm">Your address is the same on both. Balances, requests and receipts stay on the network they were made on.</T>
      </View>
    </Sheet>
  )
}

export function CurrencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currency } = usePrefs()
  const view = useView()
  return (
    <Sheet open={open} onClose={onClose} title="Display currency">
      <View accessibilityRole="radiogroup" accessibilityLabel="Display currency" style={{ gap: 2 }}>
        {DISPLAY_CURRENCIES.map((code) => (
          <SheetRadioRow
            key={code}
            checked={code === currency}
            lead={<Flag code={CURRENCY_FLAG[code] as FlagCode} size={32} />}
            title={currencyName(code, view.locale)}
            sub={code}
            onPress={() => {
              setPrefs({ currency: code })
              onClose()
            }}
          />
        ))}
      </View>
      <T role="credit" style={{ marginTop: 12 }}>
        Rates by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink>
      </T>
    </Sheet>
  )
}
