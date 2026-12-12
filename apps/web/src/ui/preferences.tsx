import { useState } from 'react'
import { type FiatCurrency, FIAT_CURRENCIES, COINGECKO_CREDIT_URL, DISPLAY_CURRENCIES, currencyName, type ClusterId } from '@kanjo/domain'
import { setPrefs, usePrefs } from '@/lib/prefs'
import { useView } from '@/lib/view'
import { Flag, Icon } from './marks'
import { Option } from './parts'
import { Sheet } from './sheet'
export function NetworkSheet({ open, onClose, cluster }: { open: boolean; onClose: () => void; cluster: ClusterId }) {
  const choose = (next: ClusterId) => {
    setPrefs({ cluster: next })
    onClose()
  }
  return (
    <Sheet open={open} onClose={onClose} title="Network">
      <div className="stack-sm" role="radiogroup" aria-label="Network">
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
        <p className="body-sm">Your address is the same on both. Balances, requests and receipts stay on the network they were made on.</p>
      </div>
    </Sheet>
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
        Rates by{' '}
        <a href={COINGECKO_CREDIT_URL} target="_blank" rel="noopener">
          CoinGecko
        </a>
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
