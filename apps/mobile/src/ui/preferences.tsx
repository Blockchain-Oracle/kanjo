import {
  type FiatCurrency,
  FIAT_CURRENCIES,
  COINGECKO_CREDIT_URL,
  CURRENCY_FLAG,
  DISPLAY_CURRENCIES,
  currencyName,
  type ClusterId,
} from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { LOCALE, setPrefs, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import { Icon, Flag } from './marks'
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
          title="Test money"
          sub="Devnet · Free tokens with no cash value"
          onSelect={() => choose('devnet')}
        />
        <Option
          checked={cluster === 'mainnet'}
          glyph="globe"
          title="Real money"
          sub="Mainnet · Real funds move"
          facts={['Card top-ups', 'Trading']}
          onSelect={() => choose('mainnet')}
        />
        <T role="bodySm">
          Your address is the same on both. Balances, requests and receipts stay on the network they were made on.
        </T>
      </View>
    </Sheet>
  )
}

export function CurrencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currency } = usePrefs()
  return (
    <Sheet open={open} onClose={onClose} title="Display currency">
      <View accessibilityRole="radiogroup" accessibilityLabel="Display currency" style={{ gap: 2 }}>
        {DISPLAY_CURRENCIES.map((code) => (
          <SheetRadioRow
            key={code}
            checked={code === currency}
            lead={<Flag code={CURRENCY_FLAG[code] as FlagCode} size={32} />}
            title={currencyName(code, LOCALE)}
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

export function MoneyCurrency({
  currency,
  select,
  title,
  disabled = false,
}: {
  currency: FiatCurrency
  select: (v: FiatCurrency) => void
  title: string
  disabled?: boolean
}) {
  const p = useEmber()
  const [open, setOpen] = useState(false)
  const view = useView()
  return (
    <>
      <Pressable
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={title + ' ' + currency}
        onPress={() => setOpen(true)}
        style={{
          minHeight: 44,
          borderRadius: 999,
          backgroundColor: p.inset,
          paddingHorizontal: 12,
          alignItems: 'center',
          flexDirection: 'row',
          gap: 7,
        }}
      >
        <Flag code={CURRENCY_FLAG[currency] as FlagCode} size={22} />
        <T role="rowTitle">{currency}</T>
        <Icon name="caret-down" size={15} />
      </Pressable>
      <Sheet title={title} open={open} onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup" accessibilityLabel={title}>
          {FIAT_CURRENCIES.map((code) => (
            <SheetRadioRow
              key={code}
              title={currencyName(code, view.locale)}
              sub={code}
              checked={code === currency}
              lead={<Flag code={CURRENCY_FLAG[code] as FlagCode} size={30} />}
              onPress={() => {
                setOpen(false)
                select(code)
              }}
            />
          ))}
        </View>
      </Sheet>
    </>
  )
}
