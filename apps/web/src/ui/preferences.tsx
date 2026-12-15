import { useState } from 'react'
import { type FiatCurrency, FIAT_CURRENCIES, DISPLAY_CURRENCIES, currencyName, isTestWallet } from '@kanjo/domain'
import { useToMainnet } from '@/lib/network'
import { setPrefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { useView } from '@/lib/view'
import { Flag, Icon } from './marks'
import { GeckoLink, Option } from './parts'
import { Sheet } from './sheet'
/** Your own wallet moves between Mainnet and Devnet. A test wallet only ever holds test money. */
export function NetworkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cluster, wallets } = usePrefs()
  const toMainnet = useToMainnet()
  const test = isTestWallet(useActiveWallet())
  const own = wallets.some((wallet) => !isTestWallet(wallet))
  return (
    <Sheet open={open} onClose={onClose} title={test ? 'Test wallet' : 'Network'}>
      <div className="stack-sm" role="radiogroup" aria-label="Network">
        {test ? <p className="body-sm">Try anything here. None of it is real money.</p> : null}
        <Option
          checked={cluster === 'mainnet'}
          chevron={test}
          glyph={test ? 'wallet' : 'globe'}
          title={test ? (own ? 'Use your own wallet' : 'Connect your own wallet') : 'Mainnet'}
          sub={test ? 'For real money, on Mainnet' : 'Real money'}
          onSelect={() => {
            if (toMainnet(true)) onClose()
          }}
        />
        {test ? null : (
          <>
            <Option
              checked={cluster === 'devnet'}
              glyph="drop"
              title="Devnet"
              sub="Free test tokens, no cash value"
              onSelect={() => {
                setPrefs({ cluster: 'devnet' })
                onClose()
              }}
            />
            <p className="body-sm">Same address on both. Balances and receipts stay separate.</p>
          </>
        )}
      </div>
    </Sheet>
  )
}

/** Where something needs real money: the network for your own wallet, or your own wallet for a test one. */
export function MainnetButton({ replace }: { replace?: boolean }) {
  const toMainnet = useToMainnet()
  const test = isTestWallet(useActiveWallet())
  return (
    <button type="button" className="button" onClick={() => toMainnet(replace)}>
      {test ? 'Use your own wallet' : 'Switch to Mainnet'}
    </button>
  )
}

export function CurrencySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { currency } = usePrefs()
  const view = useView()
  return (
    <Sheet open={open} onClose={onClose} title="Display currency">
      <div className="list" role="radiogroup" aria-label="Display currency">
        {DISPLAY_CURRENCIES.map((code) => (
          <button
            type="button"
            key={code}
            className="holding"
            role="radio"
            aria-checked={code === currency}
            onClick={() => {
              setPrefs({ currency: code })
              onClose()
            }}
          >
            <Flag currency={code} className="logo sm" size={32} />
            <span className="row-main">
              <span className="row-title">{currencyName(code, view.locale)}</span>
              <span className="row-sub">{code}</span>
            </span>
            <span />
            <span className="radio">
              <Icon name="check" />
            </span>
          </button>
        ))}
      </div>
      <p className="credit" style={{ marginTop: 12 }}>
        Rates by <GeckoLink />
      </p>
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
  const [open, setOpen] = useState(false),
    view = useView()
  return (
    <>
      <button
        type="button"
        className="home-control"
        disabled={disabled}
        onClick={() => setOpen(true)}
        aria-label={title}
        aria-haspopup="dialog"
      >
        <Flag currency={currency} />
        {currency}
        <Icon name="caret-down" />
      </button>
      <Sheet open={open} title={title} onClose={() => setOpen(false)}>
        <div className="list" role="radiogroup" aria-label={title}>
          {FIAT_CURRENCIES.map((code) => (
            <button
              key={code}
              type="button"
              className="holding"
              role="radio"
              aria-checked={code === currency}
              onClick={() => {
                select(code)
                setOpen(false)
              }}
            >
              <Flag currency={code} className="logo sm" size={32} />
              <span className="row-main">
                <span className="row-title">{currencyName(code, view.locale)}</span>
                <span className="row-sub">{code}</span>
              </span>
              <span />
              <span className="radio">
                <Icon name="check" />
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  )
}
