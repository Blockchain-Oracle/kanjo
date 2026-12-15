import { useState } from 'react'
import { usePrefs } from '@/lib/prefs'
import { ClusterChip, IconButton, go } from '@/ui/parts'
import { CurrencySheet } from '@/ui/preferences'
import { Flag } from '@/ui/marks'
import { Pressable } from 'react-native'
import { CURRENCY_FLAG } from '@kanjo/domain'
import type { FlagCode } from '@kanjo/tokens'
import { T } from '@/ui/text'
import { Discover } from '@/ui/discovery'
import { Screen } from '@/ui/screen'

export default function Markets() {
  const { cluster, currency } = usePrefs()
  const [choosing, choose] = useState(false)
  return (
    <Screen
      kind="root"
      title="Markets"
      withNav
      refresh
      actions={
        <>
          <ClusterChip cluster={cluster} short />
          <Pressable
            accessibilityLabel="Display currency"
            accessibilityRole="button"
            onPress={() => choose(true)}
            style={{ flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, paddingHorizontal: 6 }}
          >
            <Flag code={CURRENCY_FLAG[currency] as FlagCode} size={22} />
            <T role="rowTitle">{currency}</T>
          </Pressable>
          <IconButton glyph="bell" label="Price alerts" onPress={() => go('/alerts')} />
        </>
      }
    >
      <CurrencySheet open={choosing} onClose={() => choose(false)} />
      <Discover />
    </Screen>
  )
}
