/**
 * The wallets sheet (S02 check 23): every wallet added in this browser with what it holds on the
 * current cluster and its value, a check on the active one, and "Add a wallet". Choosing one
 * switches every screen to it at once.
 */
import { COINGECKO_CREDIT_URL, ago, money, shortAddress, summarizeWallet, tokenAmount } from '@kanjo/domain'
import { useQueries } from '@tanstack/react-query'
import { Link, useRouter } from '@tanstack/react-router'

import { queries } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { setPrefs, usePrefs } from '@/lib/prefs'
import { useView } from '@/lib/view'

import { Icon } from './marks'
import { Avatar } from './parts'
import { Sheet } from './sheet'

export function WalletsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { wallets, active } = usePrefs()
  const view = useView()
  const router = useRouter()
  const results = useQueries({
    queries: wallets.map((wallet) => ({ ...queries.holdings(view.cluster, wallet.address), enabled: open })),
  })
  const fetchedAt = results.find((result) => result.data)?.data?.fetchedAt ?? null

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
                        .map((line) => `${tokenAmount(line.shown, view.locale, { max: 2 })} ${line.symbol}`)
                        .join(' · ')
            return (
              <button
                type="button"
                key={wallet.address}
                className="holding"
                role="radio"
                aria-checked={wallet.address === active}
                onClick={() => {
                  setPrefs({ active: wallet.address })
                  onClose()
                }}
              >
                <Avatar address={wallet.address} />
                <span className="row-main">
                  <span className="row-title mono">{shortAddress(wallet.address)}</span>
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
        <p className="body-sm">
          Balances on {clusterName(view.cluster)}. Requests, receipts and alerts stay with the wallet that made them.
        </p>
        {/* Replaces the sheet's own history entry, so back from connect returns to the screen, not the sheet. */}
        <Link className="button secondary" to="/connect" replace={Boolean(router.state.location.state.sheetOpened)}>
          <Icon name="plus" />
          Add a wallet
        </Link>
        {/* The board's one-line credit; its "Values use CoinGecko prices" carries the required linked
            "Price data by CoinGecko" here (AGENTS.md attribution rule). */}
        <p className="credit">
          Balances from {clusterName(view.cluster)} RPC{fetchedAt != null ? ` · ${ago(fetchedAt, view.locale)}` : ''} ·
          Price data by{' '}
          <a href={COINGECKO_CREDIT_URL} target="_blank" rel="noopener">
            CoinGecko
          </a>
        </p>
      </div>
    </Sheet>
  )
}
