/**
 * The wallets sheet (S02 check 23): every wallet added in this browser with what it holds on the
 * current cluster and its value, a check on the active one, and "Add a wallet". Choosing one
 * switches every screen to it at once.
 */
import { clusterOf, isTestWallet, money, shortAddress, summarizeWallet, tokenAmount } from '@kanjo/domain'
import { useQueries } from '@tanstack/react-query'
import { Link, useRouter } from '@tanstack/react-router'

import { queries } from '@/lib/api'
import { switchWallet, usePrefs } from '@/lib/prefs'
import { useView } from '@/lib/view'

import { Icon } from './marks'
import { Avatar, Credits, PriceCredit, RpcCredit } from './parts'
import { Sheet } from './sheet'

export function WalletsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = usePrefs()
  const { wallets, active } = prefs
  const view = useView()
  const router = useRouter()
  const results = useQueries({
    queries: wallets.map((wallet) => ({
      ...queries.holdings(clusterOf(wallet, prefs), wallet.address),
      enabled: open,
    })),
  })
  const answered = results.find((result) => result.data)?.data
  const fetchedAt = answered?.fetchedAt ?? null
  const prices = answered?.value.prices

  return (
    <Sheet open={open} onClose={onClose} title="Wallets">
      <div className="stack-sm">
        <div className="list" role="radiogroup" aria-label="Wallets">
          {wallets.map((wallet, index) => {
            const result = results[index]
            const summary = result?.data ? summarizeWallet(result.data.value.holdings, view.fxRate) : null
            const sub = result?.isError
              ? 'Balance unavailable'
              : !summary
                ? 'Loading balance'
                : view.hidden
                  ? 'Balance hidden'
                  : summary.empty
                    ? 'Empty'
                    : summary.lines
                        .filter((line) => line.shown !== '0')
                        .slice(0, 3)
                        // Amount and symbol glued, the dot kept with the token before it: a wrap never
                        // splits "1.00 USDC" or starts a line with "·".
                        .map((line) => `${tokenAmount(line.shown, view.locale, { max: 2 })}\u00a0${line.symbol}`)
                        .join('\u00a0· ')
            return (
              <button
                type="button"
                key={wallet.address}
                className="holding"
                role="radio"
                aria-checked={wallet.address === active}
                onClick={() => {
                  switchWallet(wallet.address)
                  onClose()
                }}
              >
                <Avatar address={wallet.address} />
                <span className="row-main">
                  <span className={isTestWallet(wallet) ? 'row-title' : 'row-title mono'}>
                    {isTestWallet(wallet) ? wallet.name : shortAddress(wallet.address)}
                  </span>
                  <span className="row-sub">{sub}</span>
                </span>
                <span className="tnum value-sm">
                  {view.hidden
                    ? '••••'
                    : summary && (summary.empty || summary.total != null)
                      ? money(summary.empty ? 0 : (summary.total ?? 0), view.currency, view.locale)
                      : ''}
                </span>
                <span className="radio">
                  <Icon name="check" />
                </span>
              </button>
            )
          })}
        </div>
        {wallets.length > 1 ? <p className="body-sm">Receipts stay with the wallet that made them.</p> : null}
        {/* Replaces the sheet's own history entry, so back from connect returns to the screen, not the sheet. */}
        <Link className="button secondary" to="/connect" replace={Boolean(router.state.location.state.sheetOpened)}>
          <Icon name="plus" />
          Add a wallet
        </Link>
        {/* One line per source with its age, as Home's credits: the RPC balances and CoinGecko's prices. */}
        <Credits>
          <RpcCredit cluster={view.cluster} at={fetchedAt} locale={view.locale} />
          <PriceCredit at={prices?.fetchedAt} stale={prices?.stale} locale={view.locale} />
        </Credits>
      </div>
    </Sheet>
  )
}
