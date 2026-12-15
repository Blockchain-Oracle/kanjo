/**
 * The wallets sheet (S02 check 23), as on web and the board: every wallet added on this phone with
 * what it holds on the current cluster and its value, a check on the active one, and "Add a
 * wallet". Choosing one switches every screen to it at once.
 */
import { clusterOf, isTestWallet, money, shortAddress, summarizeWallet, tokenAmount } from '@kanjo/domain'
import { useQueries } from '@tanstack/react-query'
import { router } from 'expo-router'
import { View, useWindowDimensions } from 'react-native'

import { queries } from '@/lib/api'
import { switchWallet, usePrefs } from '@/lib/prefs'
import { useView } from '@/lib/view'

import { Avatar, Button, Credits, PriceCredit, RpcCredit } from './parts'
import { Sheet, SheetRadioRow, afterSheet } from './sheet'
import { T } from './text'

export function WalletsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = usePrefs()
  const { wallets, active } = prefs
  const view = useView()
  const narrow = useWindowDimensions().width < 360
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
                        // Amount and symbol glued, the dot kept with the token before it: a wrap never
                        // splits "1.00 USDC" or starts a line with "·".
                        .map((line) => `${tokenAmount(line.shown, view.locale, { max: 2 })}\u00a0${line.symbol}`)
                        .join('\u00a0· ')
            const value = view.hidden
              ? '••••'
              : summary && (summary.empty || summary.total != null)
                ? money(summary.empty ? 0 : (summary.total ?? 0), view.currency, view.locale)
                : ''
            return (
              <SheetRadioRow
                key={wallet.address}
                checked={wallet.address === active}
                lead={<Avatar address={wallet.address} size={narrow ? 34 : 40} />}
                title={isTestWallet(wallet) ? 'Test wallet' : shortAddress(wallet.address)}
                mono={!isTestWallet(wallet)}
                sub={narrow && value ? value + '\n' + sub : sub}
                end={
                  !narrow && value ? (
                    <T role="rowTitle" style={{ maxWidth: '39%', textAlign: 'right' }} tnum>
                      {value}
                    </T>
                  ) : null
                }
                onPress={() => {
                  switchWallet(wallet.address)
                  onClose()
                }}
              />
            )
          })}
        </View>
        {wallets.length > 1 ? <T role="bodySm">Receipts stay with the wallet that made them.</T> : null}
        <Button
          glyph="plus"
          onPress={() => {
            onClose()
            afterSheet(() => router.push('/connect'))
          }}
        >
          Add a wallet
        </Button>
        {/* One line per source with its age, as Home's credits: the RPC balances and CoinGecko's prices. */}
        {/* Flush with the note and the button above (You review #10). */}
        <Credits flush>
          <RpcCredit cluster={view.cluster} at={fetchedAt} locale={view.locale} />
          <PriceCredit at={prices?.fetchedAt} stale={prices?.stale} locale={view.locale} />
        </Credits>
      </View>
    </Sheet>
  )
}
