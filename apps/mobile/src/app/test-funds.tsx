/**
 * Test funds (S02 check 27), as on web and the board: free Devnet SOL and test USDC from the faucets,
 * while this screen reads the wallet's real Devnet holdings every few seconds and says when each
 * arrives.
 */
import { CLUSTERS, FAUCETS, SOL_MINT, TEST_FUNDS_POLL_MS, shortAddress, tokenAmount } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import * as Clipboard from 'expo-clipboard'
import { Redirect } from 'expo-router'
import { useState } from 'react'
import { Linking, Pressable, View } from 'react-native'

import { queries } from '@/lib/api'
import { useActiveWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useView } from '@/lib/view'
import { Icon } from '@/ui/marks'
import { Button, ClusterChip, Credits, Label, RpcCredit, Step } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function TestFunds() {
  const wallet = useActiveWallet()
  if (!wallet) return <Redirect href={{ pathname: '/connect', params: { then: '/test-funds' } }} />
  return <Funds address={wallet.address} />
}

function Funds({ address }: { address: string }) {
  const p = useEmber()
  const view = useView()
  useNow(5_000)
  const [copied, setCopied] = useState(false)
  const holdings = useQuery({
    ...queries.holdings('devnet', address),
    // Checks every few seconds while either is missing, and again on return from a faucet.
    refetchInterval: (query) => {
      const list = query.state.data?.value.holdings ?? []
      const has = (mint: string) => list.some((h) => h.mint === mint && h.raw !== '0')
      return has(SOL_MINT) && has(CLUSTERS.devnet.usdcMint) ? false : TEST_FUNDS_POLL_MS
    },
    refetchOnWindowFocus: 'always',
  })

  const list = holdings.data?.value.holdings ?? []
  const total = (mint: string) => {
    const rows = list.filter((h) => h.mint === mint && h.raw !== '0')
    return rows.length ? rows.reduce((sum, h) => sum + Number(h.shown ?? 0), 0) : null
  }
  const sol = total(SOL_MINT)
  const usdc = total(CLUSTERS.devnet.usdcMint)
  const done = sol != null && usdc != null
  const checked = holdings.data != null
  const checking = holdings.isFetching

  const faucet = (href: string, text: string) => (
    <Button
      kind="tonal"
      small
      onInset
      trailing="arrow-square-out"
      style={{ alignSelf: 'stretch' }}
      onPress={() => void Linking.openURL(href)}
      label={`${text}, opens the browser`}
    >
      {text}
    </Button>
  )

  return (
    <Screen
      kind="pushed"
      title="Test funds"
      parent="Back"
      glow={done ? 'soft' : 'none'}
      dock={
        done ? (
          // As on the board: Home, where Request is the first action.
          <Button href="/">Try a payment</Button>
        ) : (
          <Button kind="secondary" busy={checking} disabled={checking} onPress={() => void holdings.refetch()}>
            {checking ? 'Checking Solana Devnet' : 'Check again'}
          </Button>
        )
      }
    >
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Label>For {shortAddress(address)}</Label>
          <ClusterChip cluster="devnet" />
        </View>
        <T role="bodySm">
          Devnet tokens are free and have no cash value. Copy your address, ask each faucet, and this screen checks the network for you.
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={copied ? 'Copied' : 'Copy address'}
          onPress={() => void Clipboard.setStringAsync(address).then(() => setCopied(true))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: 16, borderRadius: 18, backgroundColor: p.inset, borderWidth: 1, borderColor: copied ? p.ember : 'transparent' }}
        >
          <T role="mono" style={{ flex: 1, color: p.fg2, fontSize: 14 }}>
            {shortAddress(address)}
          </T>
          <Icon name={copied ? 'check' : 'copy'} color={p.fg2} />
        </Pressable>
        <View style={{ gap: 8 }}>
          <Step
            n={1}
            state={sol != null ? 'done' : checking ? 'checking' : 'waiting'}
            title="Devnet SOL for network fees"
            sub={sol != null ? `${tokenAmount(String(sol), view.locale, { max: 4 })} SOL arrived` : 'Free from the Solana faucet'}
            action={sol != null ? null : faucet(FAUCETS.sol, 'Open faucet.solana.com')}
          />
          <Step
            n={2}
            state={usdc != null ? 'done' : sol != null ? (checking ? 'checking' : 'waiting') : 'todo'}
            title="Test USDC to pay requests"
            sub={usdc != null ? `${tokenAmount(String(usdc), view.locale, { max: 2 })} USDC arrived` : "From Circle's faucet. Pick Solana Devnet"}
            action={usdc != null ? null : faucet(FAUCETS.usdc, 'Open faucet.circle.com')}
          />
          <Step
            n={3}
            state={done ? 'done' : 'todo'}
            title={done ? 'Found on Solana Devnet' : 'We check Solana Devnet'}
            sub={
              done
                ? 'Ready to request and pay'
                : holdings.isError && !checked
                  ? "Solana Devnet didn't answer. Checking again"
                  : checking
                    ? 'Checking every few seconds'
                    : 'Balances appear here as they land'
            }
          />
        </View>
        {/* The source shows from the first check; its time once Solana Devnet has answered. */}
        <Credits>
          <RpcCredit cluster="devnet" at={holdings.data?.fetchedAt} locale={view.locale} />
        </Credits>
      </View>
    </Screen>
  )
}
