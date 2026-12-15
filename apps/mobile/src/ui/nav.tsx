import { router } from 'expo-router'
import { TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import type { ComponentProps } from 'react'
import { Platform, Pressable, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useEmber } from '@/lib/theme'

import { Icon, type IconName } from './marks'
import { FACE, T } from './text'

const ios = Platform.OS === 'ios'

export const TABS = [
  { name: 'home', href: '/', text: 'Home', glyph: 'house' },
  { name: 'get-paid', href: '/get-paid', text: 'Get paid', glyph: 'receipt' },
  { name: 'explore', href: '/explore', text: 'Markets', glyph: 'chart-line-up' },
  { name: 'activity', href: '/activity', text: 'Activity', glyph: 'clock-counter-clockwise' },
] as const satisfies readonly { name: string; href: string; text: string; glyph: IconName }[]

/** How much of the screen's bottom the bar covers, so a root screen's content clears it. */
export function useNavHeight() {
  const insets = useSafeAreaInsets()
  return ios ? 72 + insets.bottom : 76 + insets.bottom
}

/** TabTrigger `asChild` hands its press handlers and ref to the item (React 19 passes `ref` as a prop). */
type ItemProps = TabTriggerSlotProps & { text: string; glyph: IconName; ref?: ComponentProps<typeof Pressable>['ref'] }

function AndroidItem({ isFocused, text, glyph, ref, ...props }: ItemProps) {
  const p = useEmber()
  return (
    <Pressable
      ref={ref}
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={text}
      style={{ flex: 1, height: 76, alignItems: 'center', justifyContent: 'center', gap: 5 }}
    >
      <View
        style={{
          width: 46,
          maxWidth: '96%',
          height: 28,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Mounted, not recoloured: Android redrew the pill square when its background went from clear to filled. */}
        {isFocused ? (
          <View style={{ position: 'absolute', inset: 0, borderRadius: 16, backgroundColor: p.inset }} />
        ) : null}
        <Icon name={glyph} size={23} color={isFocused ? p.fg : p.fg3} />
      </View>
      <T
        role="navLabel"
        numberOfLines={1}
        style={{ color: isFocused ? p.fg : p.fg3, fontFamily: isFocused ? FACE[600] : FACE[500] }}
      >
        {text}
      </T>
    </Pressable>
  )
}

function IosItem({ isFocused, text, glyph, ref, ...props }: ItemProps) {
  const p = useEmber()
  return (
    <Pressable
      ref={ref}
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={text}
      style={{
        flex: 1,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        backgroundColor: isFocused ? p.raised : 'transparent',
      }}
    >
      <Icon name={glyph} size={23} color={isFocused ? p.fg : p.fg3} />
      <T
        role="tabLabel"
        numberOfLines={1}
        style={{ color: isFocused ? p.fg : p.fg3, fontFamily: isFocused ? FACE[600] : FACE[500] }}
      >
        {text}
      </T>
    </Pressable>
  )
}

function Pay() {
  const p = useEmber()
  const size = useWindowDimensions().width < 360 && ios ? 50 : 56
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Pay"
      accessibilityHint="Pay by scanning a code"
      onPress={() => router.push('/scan')}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: p.ember,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Icon name="scan" size={23} color={p.emberInk} />
      <T role={ios ? 'tabLabel' : 'navLabel'} tone="emberInk" numberOfLines={1}>
        Pay
      </T>
    </Pressable>
  )
}

function AndroidBar() {
  const p = useEmber()
  const [home, paid, explore, activity] = TABS
  const item = (tab: (typeof TABS)[number]) => (
    <TabTrigger key={tab.name} name={tab.name} asChild>
      <AndroidItem text={tab.text} glyph={tab.glyph} />
    </TabTrigger>
  )
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 76,
        paddingHorizontal: 5,
        borderTopWidth: 1,
        borderTopColor: p.line,
      }}
    >
      {item(home)}
      {item(paid)}
      <Pay />
      {item(explore)}
      {item(activity)}
    </View>
  )
}

function IosBar() {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 72,
        gap: compact ? 5 : 8,
        paddingTop: 4,
        paddingHorizontal: compact ? 6 : 12,
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          flex: 1,
          flexDirection: 'row',
          height: 64,
          borderRadius: 999,
          padding: 4,
          backgroundColor: p.inset,
          boxShadow: p.name === 'light' ? '0 1px 3px #10100d0a' : undefined,
        }}
      >
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} asChild>
            <IosItem text={tab.text} glyph={tab.glyph} />
          </TabTrigger>
        ))}
      </View>
      <Pay />
    </View>
  )
}

export function NavBar() {
  const p = useEmber()
  const height = useNavHeight()
  return (
    <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height, backgroundColor: p.surface }}>
      {ios ? <IosBar /> : <AndroidBar />}
    </View>
  )
}
