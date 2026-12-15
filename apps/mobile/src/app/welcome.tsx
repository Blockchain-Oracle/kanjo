/**
 * The welcome, first thing on a new phone and again from "How Kanjo works": what Kanjo does, the currency
 * you think in, then your own wallet or a test wallet that is already full of things to try. The network
 * is not asked here: your own wallet starts on Mainnet, and a test wallet only holds test money.
 */
import { CURRENCY_FLAG } from '@kanjo/domain'
import { router } from 'expo-router'
import { useState } from 'react'
import { Image, ScrollView, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { FlagCode } from '@kanjo/tokens'
import { CurrencySheet } from '@/ui/preferences'
import { setPrefs, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { useGutter } from '@/lib/view'
import { KanjoMark, Flag } from '@/ui/marks'
import { Button, Option, Problem } from '@/ui/parts'
import { T } from '@/ui/text'

import { useTestWallet } from '@/wallets/use-test-wallet'
import { marks } from '@/widgets/art'

// Positions are percentages of the board’s 335 × 230 illustration. All artwork ships with the app.
const clusterArt = [
  ['EUR', 25, 15, 23],
  ['NGN', 23, 62, 48],
  ['jupiter-exchange-solana', 17, 28, 65],
  ['USD', 15, 54, 7],
  ['seeker', 19, 67, 20],
  ['MYR', 15, 3, 46],
  ['bonk', 21, 33, 5],
  ['usd-coin', 22, 45, 65],
  ['PHP', 13, 83, 37],
  ['CAD', 11, 17, 62],
  ['GBP', 10, 20, 4],
  ['AUD', 10, 72, 78],
  ['solana', 31, 35, 27],
] as const

function WelcomeArt() {
  const p = useEmber()
  const gutter = useGutter()
  const width = Math.min(335, useWindowDimensions().width - 2 * gutter)
  const height = (width * 230) / 335
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width, height, alignSelf: 'center' }}
    >
      {clusterArt.map(([key, diameter, x, y]) => {
        const size = Math.round((width * diameter) / 100)
        return (
          <View
            key={key}
            style={{
              position: 'absolute',
              left: (width * x) / 100,
              top: (height * y) / 100,
              padding: 2,
              borderRadius: 999,
              backgroundColor: p.surface,
              boxShadow: p.name === 'light' ? '0 4px 10px #18150918' : undefined,
            }}
          >
            {key in CURRENCY_FLAG ? (
              <Flag code={CURRENCY_FLAG[key as keyof typeof CURRENCY_FLAG] as FlagCode} size={size} />
            ) : (
              <Image source={{ uri: marks[key] }} style={{ width: size, height: size, borderRadius: size / 2 }} />
            )}
          </View>
        )
      })}
    </View>
  )
}

export default function Welcome() {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const gutter = useGutter()
  const { currency, active } = usePrefs()
  const [choosing, setChoosing] = useState(false)
  const test = useTestWallet()
  // The wallet is connected before it is filled; until Home opens, this page stays as it was.
  const [trying, setTrying] = useState(false)
  const busy = test.busy ?? (trying ? 'Opening Kanjo…' : null)
  const home = () => {
    setPrefs({ welcomed: true })
    router.replace('/')
  }
  // Home goes underneath, so closing the wallet drawer lands there rather than leaving the app.
  const connect = () => {
    home()
    router.push('/connect')
  }
  const tryIt = async () => {
    setTrying(true)
    if (await test.open()) home()
    else setTrying(false)
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.surface }}>
      <CurrencySheet open={choosing} onClose={() => setChoosing(false)} />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: 16,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 20,
          paddingHorizontal: gutter,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <KanjoMark size={28} />
          <T role="title" style={{ flex: 1 }}>
            Kanjo
          </T>
        </View>
        <View style={{ flex: 1, justifyContent: 'center', gap: 24 }}>
          <WelcomeArt />
          <View accessibilityRole="header">
            <T role="welcome" numberOfLines={1}>
              Ask in your money.
            </T>
            <T role="welcome" numberOfLines={1}>
              Get paid in any token.
            </T>
          </View>
        </View>
        <Option
          lead={<Flag code={CURRENCY_FLAG[currency] as FlagCode} size={34} />}
          title={'Your money · ' + currency}
          sub="For prices and bills"
          chevron
          onSelect={() => setChoosing(true)}
        />
        {active && !trying ? (
          <Button onPress={home}>Back to Home</Button>
        ) : (
          <>
            {test.problem ? <Problem>{test.problem}</Problem> : null}
            <View style={{ gap: 8 }}>
              <Button disabled={!!busy} onPress={connect}>
                Connect wallet
              </Button>
              <Button kind="secondary" busy={!!busy} disabled={!!busy} onPress={() => void tryIt()}>
                {busy ?? 'Continue with a test wallet'}
              </Button>
            </View>
            <T role="bodySm" style={{ textAlign: 'center' }}>
              A test wallet comes with stocks, money and activity, so you can try it all. None of it is real.
            </T>
          </>
        )}
      </ScrollView>
    </View>
  )
}
