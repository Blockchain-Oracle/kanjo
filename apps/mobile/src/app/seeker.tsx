/**
 * Seeker (Android, the board's `seeker` screen): whether the active wallet holds a Seeker Genesis
 * Token on Solana Mainnet. Kanjo reads it itself (a wallet's tokens are public), so there is nothing
 * to sign or switch on; when found, Kanjo's fee payer covers the network fee and a new USDC
 * account's rent on Mainnet payments, up to 20 a day (DESIGN.md, Seeker).
 */
import { ago, shortAddress } from '@kanjo/domain'
import { useQuery } from '@tanstack/react-query'
import { Redirect, router } from 'expo-router'
import { View } from 'react-native'

import { queries } from '@/lib/api'
import { useActiveWallet } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useNow, useView } from '@/lib/view'
import { Bone, Button, Credits, StatusBlock } from '@/ui/parts'
import { Screen } from '@/ui/screen'
import { T } from '@/ui/text'

export default function Seeker() {
  const wallet = useActiveWallet()
  if (!wallet) return <Redirect href="/connect" />
  return <Check address={wallet.address} />
}

function Check({ address }: { address: string }) {
  const view = useView()
  const result = useQuery(queries.seeker(address))
  useNow()

  if (result.isError && !result.data) {
    return (
      <Screen
        kind="pushed"
        title="Seeker"
        dock={
          <Button glyph="arrows-clockwise" busy={result.isFetching} onPress={() => void result.refetch()}>
            Try again
          </Button>
        }
      >
        <StatusBlock glyph="wifi-slash" tone="fail" title="Couldn't reach Solana&nbsp;Mainnet">
          {`The check didn't run, so this says nothing about your phone. Try again in a moment.`}
        </StatusBlock>
      </Screen>
    )
  }

  if (!result.data) {
    return (
      <Screen kind="pushed" title="Seeker">
        <View style={{ gap: 12, paddingTop: 28 }} accessibilityState={{ busy: true }}>
          <Bone width={48} height={48} radius={999} />
          <Bone width="60%" height={20} />
          <Bone width="90%" />
        </View>
      </Screen>
    )
  }

  const found = result.data.value.tokens.map((token) => token.mint)
  const checked = result.data.value.owner ?? address
  const rows: [string, React.ReactNode][] = [
    [
      'Wallet',
      <T key="w" role="mono" style={{ fontSize: 14 }}>
        {shortAddress(checked)}
      </T>,
    ],
    found.length
      ? [
          'Token',
          <T key="t" role="mono" style={{ fontSize: 14, textAlign: 'right' }}>
            {found.map((mint) => shortAddress(mint)).join('\n')}
          </T>,
        ]
      : ['Found', 'None'],
    ['Checked', `Solana\u00a0Mainnet · ${ago(result.data.fetchedAt, view.locale)}`],
    ...(found.length
      ? ([
          ['Covers', 'Network fees and new account rent on Mainnet payments'],
          ['Limit', '20 payments a day'],
        ] as [string, string][])
      : []),
  ]
  return (
    <Screen
      kind="pushed"
      title="Seeker"
      dock={
        found.length ? (
          <Button onPress={() => router.back()}>Done</Button>
        ) : (
          <>
            <Button glyph="wallet" onPress={() => router.dismissTo('/you')}>
              Switch wallet
            </Button>
            <Button kind="secondary" onPress={() => router.back()}>
              Done
            </Button>
          </>
        )
      }
    >
      <View style={{ gap: 16 }}>
        <StatusBlock
          glyph={found.length ? 'seal-check' : 'device-mobile'}
          tone={found.length ? 'ember' : ''}
          title={found.length ? 'Fees on us' : 'No Seeker Genesis Token here'}
        >
          {found.length
            ? 'This wallet holds a Seeker Genesis Token. Kanjo can cover the network fee and account setup on eligible direct USDC payments. Check the costs before approval.'
            : 'Every Seeker phone comes with one token, in the wallet set up on it. Use that wallet and fees are on us.'}
        </StatusBlock>
        <ReceiptRows rows={rows} />
        <Credits>
          <T role="credit">{`Checked with Solana Mobile's Genesis Token reader against Solana\u00a0Mainnet RPC`}</T>
        </Credits>
      </View>
    </Screen>
  )
}

/** The board's receipt rows: "Name" labels against right-aligned values on an inset block. */
function ReceiptRows({ rows }: { rows: [string, React.ReactNode][] }) {
  const p = useEmber()
  return (
    <View style={{ gap: 8, padding: 14, borderRadius: 18, backgroundColor: p.inset }}>
      {rows.map(([name, value]) => (
        <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 37 }}>
          <T role="label">{name}</T>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            {typeof value === 'string' ? (
              <T style={{ fontSize: 14, lineHeight: 20, textAlign: 'right' }}>{value}</T>
            ) : (
              value
            )}
          </View>
        </View>
      ))}
    </View>
  )
}
