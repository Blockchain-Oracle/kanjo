import { router, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useCallback, useState } from 'react'
import { BackHandler } from 'react-native'
import { CATEGORIES } from '@kanjo/domain'
import { Discover } from '@/ui/discovery'
import { CurrencyChip, CurrencySheet } from '@/ui/preferences'
import { Screen } from '@/ui/screen'
import { usePrefs } from '@/lib/prefs'

export default function Markets() {
  const { currency } = usePrefs()
  const [choosing, choose] = useState(false)
  const { list } = useLocalSearchParams<{ list?: string }>()
  const page = list === 'watch' ? 'watch' : CATEGORIES.find((c) => c.toLowerCase() === list)
  const overview = () => router.setParams({ list: '' })
  useFocusEffect(
    useCallback(() => {
      if (!page) return
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        overview()
        return true
      })
      return () => listener.remove()
    }, [page]),
  )
  return (
    <Screen kind={page ? 'pushed' : 'root'} back={overview} title="" withNav refresh>
      <Discover
        key={page ?? 'overview'}
        page={page}
        openList={(value) => router.setParams({ list: value.toLowerCase() })}
        currency={<CurrencyChip currency={currency} onPress={() => choose(true)} />}
      />
      <CurrencySheet open={choosing} onClose={() => choose(false)} />
    </Screen>
  )
}
