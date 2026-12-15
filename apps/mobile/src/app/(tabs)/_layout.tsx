import { BlurTargetView } from 'expo-blur'
import { usePathname, type Href } from 'expo-router'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'
import { useRef, type ComponentRef } from 'react'
import { View } from 'react-native'

import { useEmber } from '@/lib/theme'
import { NavBar, TABS } from '@/ui/nav'

export default function TabsLayout() {
  const path = usePathname()
  const p = useEmber()
  // What the frosted bar blurs on Android: the tab's screen beneath it.
  const content = useRef<ComponentRef<typeof View> | null>(null)
  return (
    <Tabs>
      <View style={{ flex: 1, backgroundColor: p.surface }}>
        <BlurTargetView ref={content} style={{ flex: 1, backgroundColor: p.surface }}>
          <TabSlot />
        </BlurTargetView>
        {path !== '/you' && <NavBar target={content} />}
      </View>
      <TabList style={{ display: 'none' }}>
        {/* You remains a deep-linkable destination behind the Home avatar. */}
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href as Href} />
        ))}
        <TabTrigger name="you" href="/you" />
      </TabList>
    </Tabs>
  )
}
