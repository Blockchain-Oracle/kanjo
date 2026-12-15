import {
  type FiatCurrency,
  FIAT_CURRENCIES,
  CLUSTERS,
  COINGECKO_CREDIT_URL,
  CURRENCY_FLAG,
  DISPLAY_CURRENCIES,
  currencyName,
  isTestWallet,
  type ClusterId,
} from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { toMainnet } from '@/lib/network'
import { LOCALE, setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'
import { Icon, Flag } from './marks'
import { Button, ClusterChip, CreditLink, Option } from './parts'
import { Sheet, SheetRadioRow } from './sheet'
import { T } from './text'
/** The network in use. On a tab's bar a tap changes it; inside a task (`still`) it only says which. */
export function NetworkChip({ still = false }: { still?: boolean }) {
  const { cluster } = usePrefs()
  const test = isTestWallet(useActiveWallet())
  const [open, setOpen] = useState(false)
  const chip = <ClusterChip cluster={cluster} short />
  if (still) return chip
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Network: ${test ? 'Test money' : CLUSTERS[cluster].label}`}
        onPress={() => setOpen(true)}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        {chip}
      </Pressable>
      <NetworkSheet open={open} onClose={() => setOpen(false)} />
    </>
  )
}

/** Your own wallet moves between Mainnet and Devnet. A test wallet only ever holds test money. */
export function NetworkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cluster, wallets } = usePrefs()
  const test = isTestWallet(useActiveWallet())
  const own = wallets.some((wallet) => !isTestWallet(wallet))
  const choose = (next: ClusterId) => {
    if (next === 'devnet') setPrefs({ cluster: next })
    if (next === 'devnet' || toMainnet(onClose)) onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title={test ? 'Test wallet' : 'Network'}>
      <View style={{ gap: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Network">
        {test ? <T role="bodySm">Try anything here. None of it is real money.</T> : null}
        <Option
          checked={cluster === 'mainnet'}
          chevron={test}
          glyph={test ? 'wallet' : 'globe'}
          title={test ? (own ? 'Use your own wallet' : 'Connect your own wallet') : 'Mainnet'}
          sub={test ? 'For real money, on Mainnet' : 'Real money'}
          onSelect={() => choose('mainnet')}
        />
        {test ? null : (
          <>
            <Option
              checked={cluster === 'devnet'}
              glyph="drop"
              title="Devnet"
              sub="Free test tokens, no cash value"
              onSelect={() => choose('devnet')}
            />
            <T role="bodySm">Same address on both. Balances and receipts stay separate.</T>
          </>
        )}
      </View>
    </Sheet>
  )
}

/** Where something needs real money: the network for your own wallet, or your own wallet for a test one. */
export function MainnetButton({ leave }: { leave?: () => void }) {
  const test = isTestWallet(useActiveWallet())
  return <Button onPress={() => toMainnet(leave)}>{test ? 'Use your own wallet' : 'Switch to Mainnet'}</Button>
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

export function CurrencyChip({
  currency,
  onPress,
  label = 'Display currency',
  disabled = false,
}: {
  currency: FiatCurrency
  onPress?: () => void
  label?: string
  disabled?: boolean
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={onPress ? label : currency}
      onPress={onPress}
      hitSlop={4}
      disabled={disabled || !onPress}
      style={{
        minHeight: 36,
        borderRadius: 999,
        backgroundColor: p.inset,
        paddingHorizontal: 11,
        alignItems: 'center',
        flexDirection: 'row',
        gap: 6,
      }}
    >
      <Flag code={CURRENCY_FLAG[currency] as FlagCode} size={22} />
      <T role="label" tone="fg">
        {currency}
      </T>
      {onPress && <Icon name="caret-down" size={15} />}
    </Pressable>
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
  const [open, setOpen] = useState(false)
  const view = useView()
  return (
    <>
      <CurrencyChip
        currency={currency}
        label={title + ' ' + currency}
        onPress={() => setOpen(true)}
        disabled={disabled}
      />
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
