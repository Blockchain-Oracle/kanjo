/**
 * The welcome (S02 check 25), as on web and the board: pick Solana Devnet or Mainnet, then connect or
 * browse first. Optional guide.
 */
import { CURRENCY_FLAG, type ClusterId } from '@kanjo/domain'
import { router } from 'expo-router'
import { useState } from 'react'
import { Image, ScrollView, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { FlagCode } from '@kanjo/tokens'
import { CurrencySheet } from '@/ui/preferences'
import { prefs, setPrefs, usePrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { KanjoMark, Flag } from '@/ui/marks'
import { Button, ClusterChip, Option } from '@/ui/parts'
import { useGutter } from '@/ui/screen'
import { T } from '@/ui/text'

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
  const { currency } = usePrefs()
  const [choosing, setChoosing] = useState(false)
  const [network, setNetwork] = useState(false)
  const [cluster, setCluster] = useState<ClusterId>(() => prefs.get().cluster)

  // Home goes underneath, so Back from connect or test funds lands there rather than leaving the app.
  const start = () => {
    setPrefs({ cluster, welcomed: true })
    router.replace('/')
    if (!prefs.get().active)
      router.push(cluster === 'devnet' ? { pathname: '/connect', params: { then: '/test-funds' } } : '/connect')
    else if (cluster === 'devnet') router.push('/test-funds')
  }
  const browse = () => {
    setPrefs({ cluster, welcomed: true })
    router.replace('/')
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
          <ClusterChip cluster={cluster} short />
        </View>
        {!network ? (
          <>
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
              <T role="bodySm">You receive USDC on Solana.</T>
            </View>
            <Option
              lead={<Flag code={CURRENCY_FLAG[currency] as FlagCode} size={34} />}
              title={'Your money · ' + currency}
              sub="Prices and bills use this currency. Change it in You."
              chevron
              onSelect={() => setChoosing(true)}
            />
            <Button onPress={() => setNetwork(true)}>Use {currency}</Button>
          </>
        ) : (
          <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
            <T role="welcome" accessibilityRole="header">
              Choose a network
            </T>
            <View style={{ gap: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Network">
              <Option
                checked={cluster === 'devnet'}
                glyph="drop"
                tone="ember"
                title="Test money"
                sub="Devnet · No cash value"
                onSelect={() => setCluster('devnet')}
              />
              <Option
                checked={cluster === 'mainnet'}
                glyph="globe"
                title="Real money"
                sub="Mainnet · Real funds move"
                onSelect={() => setCluster('mainnet')}
              />
            </View>
            <T role="bodySm">
              {cluster === 'devnet'
                ? 'Try a bill for free. Switch networks any time in You.'
                : 'You’ll approve each transfer in your wallet.'}
            </T>
            <Button onPress={start}>{cluster === 'devnet' ? 'Continue' : 'Continue on Mainnet'}</Button>
            <Button kind="tonal" onPress={() => setNetwork(false)}>
              Back to currency
            </Button>
          </View>
        )}
        <Button kind="secondary" onPress={browse}>
          Look around first
        </Button>
      </ScrollView>
    </View>
  )
}
