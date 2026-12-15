import { usePathname, type Href } from 'expo-router'
import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui'
import { View } from 'react-native'

import { useEmber } from '@/lib/theme'
import { NavBar, TABS } from '@/ui/nav'

export default function TabsLayout() {
  const path = usePathname()
  const p = useEmber()
  return (
    <Tabs>
      <View style={{ flex: 1, backgroundColor: p.surface }}>
        <TabSlot />
        {path !== '/you' && <NavBar />}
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
