/**
 * The four tabs (Home, Explore, Activity, You) under the board's own bars (ui/nav.tsx): Android's
 * navigation bar with the raised Scan disc, iOS's floating pill with Scan beside it.
 */
import { BlurTargetView } from 'expo-blur'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'
import { useRef, type ComponentRef } from 'react'
import { View } from 'react-native'

import { useEmber } from '@/lib/theme'
import { NavBar, TABS } from '@/ui/nav'

export default function TabsLayout() {
  const p = useEmber()
  // What the frosted bar blurs on Android: the tab's screen beneath it.
  const content = useRef<ComponentRef<typeof View> | null>(null)
  return (
    <Tabs>
      <View style={{ flex: 1, backgroundColor: p.surface }}>
        <BlurTargetView ref={content} style={{ flex: 1, backgroundColor: p.surface }}>
          <TabSlot />
        </BlurTargetView>
        <NavBar target={content} />
      </View>
      <TabList style={{ display: 'none' }}>
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href} />
        ))}
      </TabList>
    </Tabs>
  )
}
