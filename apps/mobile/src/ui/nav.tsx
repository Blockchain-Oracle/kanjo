/**
 * The board's tab bars (platform.css), drawn over the tab screens:
 * - Android: an 80 dp bar of five items, each icon on a 64 × 32 pip (inset when current), with the
 *   56 dp ember Scan disc raised 12 dp in the middle and ringed by the background.
 * - iOS: a floating 62 pt pill of four tabs (raised at 78%, the current tab on an inset pill) and a
 *   separate 62 pt ember Scan circle beside it.
 * Scan opens the scanner screen; it isn't a tab.
 */
import { router } from 'expo-router'
import { TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui'
import type { ComponentProps } from 'react'
import { Platform, Pressable, View, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mix, useEmber } from '@/lib/theme'

import { Frosted, type FrostTarget } from './frosted'
import { Icon, type IconName } from './marks'
import { T } from './text'

const ios = Platform.OS === 'ios'

export const TABS = [
  { name: 'home', href: '/', text: 'Home', glyph: 'house' },
  { name: 'explore', href: '/explore', text: 'Explore', glyph: 'compass' },
  { name: 'activity', href: '/activity', text: 'Activity', glyph: 'clock-counter-clockwise' },
  { name: 'you', href: '/you', text: 'You', glyph: 'user-circle' },
] as const satisfies readonly { name: string; href: string; text: string; glyph: IconName }[]

/** How much of the screen's bottom the bar covers, so a root screen's content clears it. */
export function useNavHeight() {
  const insets = useSafeAreaInsets()
  return ios ? 62 + Math.max(insets.bottom - 8, 8) : 80 + insets.bottom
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
      style={{ flex: 1, height: 80, alignItems: 'center', justifyContent: 'center', gap: 4 }}
    >
      <View
        style={{
          width: 64,
          maxWidth: '96%',
          height: 32,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Mounted, not recoloured: Android redrew the pill square when its background went from clear to filled. */}
        {isFocused ? <View style={{ position: 'absolute', inset: 0, borderRadius: 16, backgroundColor: p.inset }} /> : null}
        <Icon name={glyph} size={24} color={isFocused ? p.fg : p.fg2} />
      </View>
      <T role="navLabel" style={{ color: isFocused ? p.fg : p.fg2 }}>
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
        backgroundColor: isFocused ? p.inset : 'transparent',
      }}
    >
      <Icon name={glyph} size={24} color={isFocused ? p.fg : p.fg2} />
      <T role="tabLabel" style={{ color: isFocused ? p.fg : p.fg2 }}>
        {text}
      </T>
    </Pressable>
  )
}

function AndroidBar({ target }: { target: FrostTarget }) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const [home, explore, activity, you] = TABS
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
        height: 80 + insets.bottom,
        borderTopWidth: 1,
        borderTopColor: p.line,
        // The raised Scan disc rises above the bar.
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
        {item(explore)}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Scan"
          onPress={() => router.push('/scan')}
          style={{
            flex: 1,
            height: 92,
            marginTop: -12,
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 4,
            paddingBottom: 14,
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
                <Icon name="scan" size={26} color={p.emberInk} />
              </View>
              <T role="navLabel">Scan</T>
            </>
          )}
        </Pressable>
        {item(activity)}
        {item(you)}
      </View>
    </Frosted>
  )
}

function IosBar({ target }: { target: FrostTarget }) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const shadow = '0 8px 24px rgba(0,0,0,0.18)'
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
          gap: 10,
          paddingTop: 24,
          paddingHorizontal: 16,
          paddingBottom: Math.max(insets.bottom - 8, 8),
          experimental_backgroundImage: `linear-gradient(to top, ${p.surface} 62%, ${mix(p.surface, 0)})`,
        } as ViewStyle
      }
    >
      <View style={{ flex: 1, height: 62, borderRadius: 999, boxShadow: shadow }}>
        <Frosted
          target={target}
          fill={mix(p.raised, 78)}
          radius={20}
          style={{ flex: 1, borderRadius: 999, borderWidth: 1, borderColor: p.line }}
        >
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
        onPress={() => router.push('/scan')}
        style={({ pressed }) => ({
          width: 62,
          height: 62,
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
