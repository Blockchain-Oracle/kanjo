/**
 * The welcome (S02 check 25), as on web and the board: pick Solana Devnet or Mainnet, then connect or
 * browse first. Shown once, with no app bar.
 */
import type { ClusterId } from '@kanjo/domain'
import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { prefs, setPrefs } from '@/lib/prefs'
import { useEmber } from '@/lib/theme'
import { CometMark } from '@/ui/marks'
import { Button, Label, Option } from '@/ui/parts'
import { GlowLayer, useGutter } from '@/ui/screen'
import { T } from '@/ui/text'

export default function Welcome() {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const gutter = useGutter()
  const [cluster, setCluster] = useState<ClusterId>(() => prefs.get().cluster)

  // Home goes underneath, so Back from connect or test funds lands there rather than leaving the app.
  const start = () => {
    setPrefs({ cluster, welcomed: true })
    router.replace('/')
    if (!prefs.get().active) router.push(cluster === 'devnet' ? { pathname: '/connect', params: { then: '/test-funds' } } : '/connect')
    else if (cluster === 'devnet') router.push('/test-funds')
  }
  const browse = () => {
    setPrefs({ cluster, welcomed: true })
    router.replace('/')
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.surface }}>
      <GlowLayer glow="soft" />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          gap: 24,
          paddingTop: insets.top + 24,
          paddingBottom: insets.bottom + 20,
          paddingHorizontal: gutter,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <CometMark width={40} />
          <T role="rowTitle">Kanjo</T>
        </View>
        <View style={{ flex: 1, justifyContent: 'flex-end', gap: 12 }}>
          <T role="welcome" accessibilityRole="header">
            Ask in your currency. Get paid in USDC on Solana.
          </T>
          <T role="bodySm">Requests, counter charges and token checks, priced with CoinGecko.</T>
        </View>
        <View style={{ gap: 12 }}>
          <Label>Start on</Label>
          <View style={{ gap: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Network">
            <Option
              checked={cluster === 'devnet'}
              glyph="drop"
              tone="ember"
              title="Solana&nbsp;Devnet"
              sub="Free test funds. Nothing real moves"
              facts={['No cash value']}
              onSelect={() => setCluster('devnet')}
            />
            <Option
              checked={cluster === 'mainnet'}
              glyph="globe"
              title="Solana&nbsp;Mainnet"
              sub="Real money and real prices"
              facts={['Real funds']}
              onSelect={() => setCluster('mainnet')}
            />
          </View>
          <Button onPress={start}>Continue</Button>
          <Button kind="secondary" onPress={browse}>
            Browse first
          </Button>
        </View>
      </ScrollView>
    </View>
  )
}
