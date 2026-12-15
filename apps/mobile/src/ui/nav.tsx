import { router } from 'expo-router'
import { TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import type { ComponentProps } from 'react'
import { Platform, Pressable, View, useWindowDimensions, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mix, useEmber } from '@/lib/theme'

import { Frosted, type FrostTarget } from './frosted'
import { Icon, type IconName } from './marks'
import { T } from './text'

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
  return ios ? 62 + Math.max(insets.bottom - 8, 8) : 76 + insets.bottom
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
      style={{ flex: 1, height: 76, alignItems: 'center', justifyContent: 'center', gap: 4 }}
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
        <Icon name={glyph} size={24} color={isFocused ? p.fg : p.fg3} />
      </View>
      <T role="navLabel" numberOfLines={1} style={{ color: isFocused ? p.fg : p.fg3 }}>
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
        gap: 2,
        backgroundColor: isFocused ? p.raised : 'transparent',
      }}
    >
      <Icon name={glyph} size={24} color={isFocused ? p.fg : p.fg3} />
      <T role="tabLabel" numberOfLines={1} style={{ color: isFocused ? p.fg : p.fg3 }}>
        {text}
      </T>
    </Pressable>
  )
}

function AndroidBar({ target }: { target: FrostTarget }) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const [home, paid, explore, activity] = TABS
  const item = (tab: (typeof TABS)[number]) => (
    <TabTrigger key={tab.name} name={tab.name} asChild>
      <AndroidItem text={tab.text} glyph={tab.glyph} />
    </TabTrigger>
  )
  return (
    <Frosted
      target={target}
      fill={mix(p.surface, 90)}
      radius={16}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 76 + insets.bottom,
        borderTopWidth: 1,
        borderTopColor: p.line,
        // The raised Pay disc rises above the bar.
        overflow: 'visible',
      }}
    >
      <View
        accessibilityRole="tablist"
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'flex-end',
          paddingHorizontal: 4,
          paddingBottom: insets.bottom,
        }}
      >
        {item(home)}
        {item(paid)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan"
          accessibilityHint="Pay by scanning a code"
          onPress={() => router.push('/scan')}
          style={{
            flex: 1,
            height: 88,
            marginTop: -12,
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 4,
            paddingBottom: 32,
          }}
        >
          {({ pressed }) => (
            <>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: p.ember,
                  boxShadow: `0 0 0 4px ${p.surface}`,
                  transform: [{ scale: pressed ? 0.96 : 1 }],
                }}
              >
                <Icon name="scan" size={23} color={p.emberInk} />
                <T role="navLabel" tone="emberInk">
                  Pay
                </T>
              </View>
            </>
          )}
        </Pressable>
        {item(explore)}
        {item(activity)}
      </View>
    </Frosted>
  )
}

function IosBar({ target }: { target: FrostTarget }) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const compact = useWindowDimensions().width < 360
  const shadow = p.name === 'light' ? '0 1px 3px #10100d0a' : undefined
  return (
    // As the board's bar, it floats over clear surface: rows fade out beneath it, as under a dock
    // (You #4), and touches in the faded strip still reach the page.
    <View
      pointerEvents="box-none"
      style={
        {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          flexDirection: 'row',
          alignItems: 'center',
          gap: compact ? 5 : 8,
          paddingTop: 24,
          paddingHorizontal: compact ? 6 : 12,
          paddingBottom: Math.max(insets.bottom - 8, 8),
          experimental_backgroundImage: `linear-gradient(to top, ${p.surface} 62%, ${mix(p.surface, 0)})`,
        } as ViewStyle
      }
    >
      <View style={{ flex: 1, height: 62, borderRadius: 999, boxShadow: shadow }}>
        <Frosted target={target} fill={mix(p.inset, 92)} radius={20} style={{ flex: 1, borderRadius: 999 }}>
          <View accessibilityRole="tablist" style={{ flex: 1, flexDirection: 'row', padding: 4 }}>
            {TABS.map((tab) => (
              <TabTrigger key={tab.name} name={tab.name} asChild>
                <IosItem text={tab.text} glyph={tab.glyph} />
              </TabTrigger>
            ))}
          </View>
        </Frosted>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan"
        accessibilityHint="Pay by scanning a code"
        onPress={() => router.push('/scan')}
        style={({ pressed }) => ({
          width: 56,
          height: 56,
          borderRadius: 999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: p.ember,
          boxShadow: shadow,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        })}
      >
        <Icon name="scan" size={26} color={p.emberInk} />
      </Pressable>
    </View>
  )
}

export function NavBar({ target }: { target: FrostTarget }) {
  return ios ? <IosBar target={target} /> : <AndroidBar target={target} />
}
