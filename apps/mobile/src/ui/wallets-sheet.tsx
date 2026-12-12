/**
 * The wallets sheet (S02 check 23), as on web and the board: every wallet added on this phone with
 * what it holds on the current cluster and its value, a check on the active one, and "Add a
 * wallet". Choosing one switches every screen to it at once.
 */
import { COINGECKO_CREDIT_URL, ago, money, shortAddress, summarizeWallet, tokenAmount } from '@kanjo/domain'
import { useQueries } from '@tanstack/react-query'
import { router } from 'expo-router'
import { View } from 'react-native'

import { queries } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { setPrefs, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useView } from '@/lib/view'

import { Avatar, Button, CreditLink } from './parts'
import { Sheet, SheetRadioRow } from './sheet'
import { T } from './text'

export function WalletsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const p = useEmber()
  const { wallets, active } = usePrefs()
  const view = useView()
  const results = useQueries({
    queries: wallets.map((wallet) => ({ ...queries.holdings(view.cluster, wallet.address), enabled: open })),
  })
  const fetchedAt = results.find((result) => result.data)?.data?.fetchedAt ?? null

  return (
    <Sheet open={open} onClose={onClose} title="Wallets">
      <View style={{ gap: 12 }}>
        <View accessibilityRole="radiogroup" accessibilityLabel="Wallets" style={{ gap: 2 }}>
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
            const value = view.hidden
              ? '••••'
              : summary && (summary.empty || summary.total != null)
                ? money(summary.empty ? 0 : (summary.total ?? 0), view.currency, view.locale)
                : ''
            return (
              <SheetRadioRow
                key={wallet.address}
                checked={wallet.address === active}
                lead={<Avatar address={wallet.address} />}
                title={shortAddress(wallet.address)}
                mono
                sub={sub}
                end={value ? <T role="valueSm" tnum>{value}</T> : null}
                onPress={() => {
                  setPrefs({ active: wallet.address })
                  onClose()
                }}
              />
            )
          })}
        </View>
        <T role="bodySm">
          Balances on {clusterName(view.cluster)}. Requests, receipts and alerts stay with the wallet that made them.
        </T>
        <Button
          kind="secondary"
          glyph="plus"
          onPress={() => {
            onClose()
            router.push('/connect')
          }}
        >
          Add a wallet
        </Button>
        {/* The board's one-line credit, carrying the required linked "Price data by CoinGecko". */}
        <T role="credit" style={{ color: p.fg3 }}>
          Balances from {clusterName(view.cluster)} RPC{fetchedAt != null ? ` · ${ago(fetchedAt, view.locale)}` : ''} · Price data by{' '}
          <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink>
        </T>
      </View>
    </Sheet>
  )
}
