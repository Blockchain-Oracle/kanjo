import { useSwapAssets } from '@kanjo/api-client'
import { queries } from '@/lib/api'
import { useView } from '@/lib/view'
import { Sheet } from './sheet'
import { Logo, Icon } from './marks'
import { PriceCredit } from './parts'
type Props = {
  source: string
  symbol: string
  amount: string
  select: (mint: string, side: 'buy' | 'sell', counter?: string) => void
  close: () => void
}
export function SwapAssets({ source, symbol, amount, select, close }: Props) {
  const a = useSwapAssets(queries, source, select)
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
    <Sheet title={'Swap ' + symbol} open onClose={close} locked={a.busy}>
      <div className="stack-sm">
        <p className="body-sm">
          Mainnet · Balance {amount} {symbol}
        </p>

        <input
          className="al-search"
          type="search"
          aria-label="Search assets"
          value={a.text}
          placeholder="Search tokens, stocks or funds"
          onChange={(e) => a.setText(e.target.value)}
        />
        <strong>You receive</strong>
        {status ? <p role="status">{status}</p> : null}
        {a.assets.map((item) => (
          <button className="row" disabled={a.busy} key={item.id} onClick={() => void a.choose(item)}>
            <Logo src={item.image} symbol={item.symbol} />
            <span className="row-main">
              <span className="row-title">{item.symbol}</span>
              <span className="row-sub">{item.name}</span>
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
    </Sheet>
  )
}
