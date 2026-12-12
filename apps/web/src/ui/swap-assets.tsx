import { setPrefs } from '@/lib/prefs'
import { useSwapAssets } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Sheet } from './sheet'
import { Logo, Icon } from './marks'
import { PriceCredit } from './parts'
type Props = {
  picking?: 'pay' | 'receive'
  exclude?: string
  source: string
  symbol: string
  amount: string | null
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void
  close: () => void
}
export function SwapAssets({ source, symbol, amount, select, close, picking, exclude }: Props) {
  const a = useSwapAssets(queries, source, select, picking === 'pay', exclude)
  const view = useView()
  const status =
    a.error ||
    (a.busy
      ? 'Checking market…'
      : a.loading
        ? 'Loading markets…'
        : a.partial
          ? 'Some markets are unavailable.'
          : !a.assets.length
            ? 'No matching assets.'
            : '')

  return (
    <Sheet title={picking ? (picking === 'pay' ? 'You pay' : 'You receive') : 'Swap ' + symbol} open onClose={close} locked={a.busy}>
      {view.cluster === 'devnet' ? (
        <div className="stack">
          <p>Swaps use real funds on Mainnet. Your Devnet balance stays separate.</p>
          <button className="button" onClick={() => setPrefs({ cluster: 'mainnet' })}>
            Switch to Mainnet
          </button>
          <button className="button secondary" onClick={close}>
            Stay on Devnet
          </button>
        </div>
      ) : (
        <div className="stack-sm">
          {amount != null ? (
            <p className="body-sm">
              Mainnet · Balance {amount} {symbol}
            </p>
          ) : null}
          <input
            className="al-search"
            type="search"
            aria-label="Search assets"
            value={a.text}
            placeholder="Search tokens, stocks or funds"
            onChange={(e) => a.setText(e.target.value)}
          />
          <strong>
            {picking
              ? 'Mainnet · ' + (picking === 'pay' ? 'Receive ' : 'Pay ') + symbol
              : amount == null
                ? 'You receive · Mainnet'
                : 'You receive'}
          </strong>
          {status ? <p role="status">{status}</p> : null}
          {a.assets.map((item) => (
            <button className="row" disabled={a.busy} key={item.id} onClick={() => void a.choose(item)}>
              <Logo src={item.image} symbol={item.symbol} />
              <span className="row-main">
                <span className="row-title">{item.name}</span>
                <span className="row-sub">{[item.symbol, item.issuer].filter(Boolean).join(' · ')}</span>
              </span>
              <Icon name="caret-right" />
            </button>
          ))}
          {a.more ? (
            <button className="text-button" onClick={a.more}>
              Show more
            </button>
          ) : null}
          <PriceCredit at={null} locale={view.locale} />
        </div>
      )}
    </Sheet>
  )
}
