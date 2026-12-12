import { Fragment } from 'react'
import '@/styles/trade.css'
import { setPrefs, useActiveWallet } from '@/lib/prefs'
import { useSwapAssets } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Sheet } from './sheet'
import { Icon, Logo } from './marks'
import { PriceCredit } from './parts'
type Props = {
  picking?: 'pay' | 'receive'
  currentMint?: string
  source: string
  symbol: string
  amount: string | null
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void
  close: () => void
}
export function SwapAssets({ source, symbol, amount, select, close, picking, currentMint }: Props) {
  const view = useView()
  const wallet = useActiveWallet()
  const owner = view.cluster === 'mainnet' && !view.hidden && wallet?.cluster === 'mainnet' ? wallet.address : ''
  const a = useSwapAssets(queries, source, select, picking === 'pay', currentMint, owner, view.locale)
  const balance = owner ? amount : null
  const grouped = a.assets[0]?.balance != null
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
    <Sheet
      title={picking ? (picking === 'pay' ? 'You pay' : 'You receive') : 'Swap ' + symbol}
      open
      onClose={close}
      locked={a.busy}
    >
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
        <div className="stack-sm swap-picker">
          {balance != null ? (
            <p className="body-sm">
              Mainnet · Balance {balance} {symbol}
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
          <span className={grouped ? 'row-sub' : 'row-title'}>
            {picking
              ? 'Mainnet · ' + (picking === 'pay' ? 'Receive ' : 'Pay ') + symbol
              : balance == null
                ? 'You receive · Mainnet'
                : 'You receive'}
          </span>
          {status ? <p role="status">{status}</p> : null}
          {a.balanceError ? (
            <button className="text-button" onClick={a.retryBalances}>
              Retry balances
            </button>
          ) : null}
          {a.assets.map((item, index) => {
            const selected = !!currentMint && item.mint === currentMint
            return (
              <Fragment key={item.id}>
                {grouped && index === 0 ? <h3 className="row-title">Your assets</h3> : null}
                {item.balance == null && a.assets[index - 1]?.balance != null ? (
                  <h3 className="row-title">More assets</h3>
                ) : null}
                <button
                  className="row"
                  aria-current={selected}
                  disabled={a.busy}
                  onClick={selected ? close : () => void a.choose(item)}
                >
                  <Logo src={item.image} symbol={item.symbol} />
                  <span className="row-main">
                    <span className="row-title">
                      {item.name}
                      {selected ? <Icon name="check" size="sm" /> : null}
                    </span>
                    <span className="row-sub">{[item.symbol, item.issuer].filter(Boolean).join(' · ')}</span>
                  </span>
                  {item.balance != null ? (
                    <span className="row-end tnum">
                      <span className="row-title">{item.balance}</span>
                      {item.usd ? <span className="row-sub">{item.usd}</span> : null}
                    </span>
                  ) : null}
                </button>
              </Fragment>
            )
          })}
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
