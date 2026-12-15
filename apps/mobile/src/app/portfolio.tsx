/**
 * Portfolio (S02 check 31), as on web: the total, the 24-hour move from price changes, the
 * allocation bar with a text legend, every holding with its share, and stats.
 */
import { CLUSTERS, costBasis, dayMove, isTestWallet, money, percent, share, summarizeWallet } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Redirect } from 'expo-router'
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { queries } from '@/lib/api'
import { setPrefs, useActiveWallet, type DeviceWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useView } from '@/lib/view'
import { Icon } from '@/ui/marks'
import {
  Amount,
  ClusterChip,
  Banner,
  Button,
  Credits,
  IconButton,
  Label,
  PriceCredit,
  RpcCredit,
  SectionHead,
  SkeletonRows,
  TerminalCredit,
  TextButton,
  gecko,
} from '@/ui/parts'
import { HoldingRow, PnlStrip } from '@/ui/rows'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function Portfolio() {
  const wallet = useActiveWallet()
  if (!wallet) return <Redirect href={{ pathname: '/connect', params: { then: '/portfolio' } }} />
  return <Body key={wallet.address + wallet.cluster} wallet={wallet} />
}

function Body({ wallet }: { wallet: DeviceWallet }) {
  const p = useEmber()
  const view = useView()
  const mainnet = view.cluster === 'mainnet'
  const holdings = useQuery(queries.holdings(view.cluster, wallet.address))
  const pnl = useQuery({ ...queries.pnl(wallet.address), enabled: mainnet })
  useNow()

  const eye = (
    <IconButton
      glyph={view.hidden ? 'eye-slash' : 'eye'}
      label={view.hidden ? 'Show balances' : 'Hide balances'}
      onPress={() => setPrefs({ hidden: !view.hidden })}
    />
  )

  if (!holdings.data) {
    return (
      <Screen
        kind="pushed"
        title="Portfolio"
        actions={
          <>
            <ClusterChip cluster={view.cluster} short />
            {eye}
          </>
        }
        refresh
      >
        {holdings.isError ? (
          <Banner
            glyph="wifi-slash"
            fail
            action={
              <TextButton onPress={() => void holdings.refetch()} color={p.ember}>
                Retry
              </TextButton>
            }
          >
            {`Solana ${CLUSTERS[view.cluster].label} didn't answer, so your portfolio can't load. Your funds are safe on the network.`}
          </Banner>
        ) : (
          <SkeletonRows count={4} />
        )}
      </Screen>
    )
  }

  const answer = holdings.data
  const summary = summarizeWallet(answer.value.holdings, view.fxRate)
  const lines = summary.lines.filter((line) => line.shown !== '0')
  const move = dayMove(lines)
  const priced = lines.filter((line) => line.share != null)
  // Three tones on the bar (DESIGN.md): the two largest, then everything else together.
  const parts =
    priced.length <= 3
      ? priced.map((line) => ({ key: line.mint, name: line.symbol, share: line.share! }))
      : [
          ...priced.slice(0, 2).map((line) => ({ key: line.mint, name: line.symbol, share: line.share! })),
          {
            key: 'other',
            name: `${priced.length - 2} others`,
            share: priced.slice(2).reduce((sum, line) => sum + line.share!, 0),
          },
        ]
  // DESIGN.md's steps: 100%, 72%, 48% of the text colour.
  const tones = [1, 0.72, 0.48]
  const pnlValue = pnl.data?.value
  const up = (move?.value ?? 0) >= 0
  // What the held tokens cost at CoinGecko's average buy price, for the tokens it saw bought.
  const basis = costBasis(lines, pnlValue?.tokens, view.fxRate)

  return (
    <Screen
      kind="pushed"
      title="Portfolio"
      actions={
        <>
          <ClusterChip cluster={view.cluster} short />
          {eye}
        </>
      }
      refresh
    >
      <View style={{ gap: 16 }}>
        <View style={{ gap: 8 }}>
          <Label>{mainnet ? 'Balance' : 'Test value'}</Label>
          <Amount
            value={summary.total}
            currency={view.currency}
            locale={view.locale}
            hidden={view.hidden}
            ariaPrefix={mainnet ? 'Balance ' : 'Test value '}
          />
          {mainnet && summary.unpriced ? (
            <T role="bodySm" tone="fg2">
              {summary.unpriced === 1 ? '1 token has' : `${summary.unpriced} tokens have`} no price, so the total leaves{' '}
              {summary.unpriced === 1 ? 'it' : 'them'} out.
            </T>
          ) : null}
          {view.hidden ? null : move ? (
            // As on the board, the arrow carries the direction; the word is in the label screen readers read.
            <View
              accessible
              accessibilityLabel={`${up ? 'Up' : 'Down'} ${view.hidden ? 'hidden' : money(Math.abs(move.value), view.currency, view.locale)}, ${percent(Math.abs(move.percent), view.locale)} in 24 hours, from price moves`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}
            >
              <Icon name={up ? 'trend-up' : 'trend-down'} size={16} color={up ? p.up : p.down} />
              <T role="valueSm" tnum style={{ color: up ? p.up : p.down }}>
                {view.hidden ? '••••' : money(Math.abs(move.value), view.currency, view.locale)} ·{' '}
                {percent(Math.abs(move.percent), view.locale)}
              </T>
              <T role="valueSm" tone="fg2">
                in 24 hours, from price moves
              </T>
            </View>
          ) : lines.length ? (
            <T role="valueSm" tone="fg2">
              No 24-hour change data for these tokens.
            </T>
          ) : null}
        </View>
        {lines.length || summary.unnamed ? (
          <>
            {mainnet && <PnlStrip pnl={pnlValue} failed={pnl.isError} view={view} />}
            {parts.length && !view.hidden ? (
              <View style={{ gap: 12 }}>
                <SectionHead title="Allocation" />
                <View
                  accessibilityRole="image"
                  accessibilityLabel={parts.map((part) => `${part.name} ${share(part.share, view.locale)}`).join(', ')}
                  style={{ flexDirection: 'row', gap: 3, height: 10, borderRadius: 999, overflow: 'hidden' }}
                >
                  {parts.map((part, index) => (
                    <View key={part.key} style={{ flex: part.share, backgroundColor: p.fg, opacity: tones[index] }} />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8 }}>
                  {parts.map((part, index) => (
                    // As on the board: swatch, name and figure are three items 8 apart.
                    <View key={part.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: 999,
                          backgroundColor: p.fg,
                          opacity: tones[index],
                        }}
                      />
                      <T style={{ fontSize: 14, lineHeight: 20, color: p.fg2 }}>{part.name}</T>
                      <T style={{ fontSize: 14, lineHeight: 20, fontFamily: 'GoogleSansFlex-Medium' }} tnum>
                        {share(part.share, view.locale)}
                      </T>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
            <View>
              <SectionHead title="Holdings" />
              <View style={{ gap: 2 }}>
                {lines.map((line) => (
                  <HoldingRow
                    key={line.mint}
                    line={line}
                    currency={view.currency}
                    locale={view.locale}
                    hidden={view.hidden}
                    end={
                      line.share != null ? (
                        <T role="rowSub">{`${share(line.share, view.locale)} of total`}</T>
                      ) : undefined
                    }
                  />
                ))}
              </View>
              {summary.unnamed > 0 ? (
                <T role="rowSub" style={{ paddingTop: 8, paddingHorizontal: 10 }}>
                  {/* The last two words travel together, so "shown." never sits alone (as on Home). */}
                  {summary.unnamed === 1 ? '1 other token' : `${summary.unnamed} other tokens`} with no name or price{' '}
                  {summary.unnamed === 1 ? "isn't\u00a0shown." : "aren't\u00a0shown."}
                </T>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {mainnet && basis ? (
                <Stat
                  label="Cost basis"
                  value={view.hidden ? '••••' : money(basis.value, view.currency, view.locale)}
                  meaning={
                    basis.covered === lines.length + summary.unnamed
                      ? 'At your average buy price'
                      : `For ${basis.covered} of ${lines.length + summary.unnamed} tokens`
                  }
                />
              ) : (
                <Stat
                  label="Cost basis"
                  value="Unavailable"
                  unavailable
                  meaning={
                    mainnet
                      ? gecko('CoinGecko has no buys on record for these tokens.')
                      : 'Devnet test tokens have no purchase price.'
                  }
                />
              )}
              {/* Every token with a balance, the folded ones too, so the tile matches the wallet. */}
              <Stat
                label="Tokens"
                value={String(lines.length + summary.unnamed)}
                meaning={`With a balance on ${CLUSTERS[view.cluster].label}.`}
              />
            </View>
          </>
        ) : (
          <>
            <T role="bodySm">Nothing here yet.</T>
            {mainnet || isTestWallet(wallet) ? (
              <Button href="/add">Add money</Button>
            ) : (
              <Button href="/test-funds">Open the Devnet faucet</Button>
            )}
          </>
        )}
        <Credits>
          <PriceCredit at={answer.value.prices.fetchedAt} stale={answer.value.prices.stale} locale={view.locale} />
          {summary.usesOnchainPrices ? <TerminalCredit at={answer.fetchedAt} locale={view.locale} /> : null}
          <RpcCredit cluster={view.cluster} at={answer.fetchedAt} locale={view.locale} />
        </Credits>
      </View>
    </Screen>
  )
}

function Stat({
  label,
  value,
  meaning,
  unavailable = false,
}: {
  label: string
  value: string
  meaning: ReactNode
  unavailable?: boolean
}) {
  const p = useEmber()
  return (
    <View style={{ flex: 1, padding: 14, borderRadius: 18, backgroundColor: p.inset, gap: 6, minHeight: 96 }}>
      <Label>{label}</Label>
      <T tnum style={{ fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: unavailable ? p.fg3 : p.fg }}>
        {value}
      </T>
      <T style={{ fontSize: 13, lineHeight: 18, color: p.fg2 }}>{meaning}</T>
    </View>
  )
}
