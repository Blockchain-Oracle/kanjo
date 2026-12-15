/**
 * The board's screen chrome on native (preview/app platform.css): the ember glow under the status
 * bar, the app bar per platform, the scrolling column and the dock.
 *
 * - Android: root screens show the wallet chip (Home) or a 22 px title in a 64 dp bar; pushed
 *   screens a back arrow and the title.
 * - iOS: root screens show a large title in the content (or the wallet chip on Home); pushed screens
 *   a centred 17 pt title with ‹ and the parent's name ("Back" when it would crowd).
 */
import { glow as glowShape } from '@kanjo/tokens'
import { BlurTargetView } from 'expo-blur'
import { router, type Href } from 'expo-router'
import { useRef, useState, type ComponentRef, type ReactNode } from 'react'
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { queryClient } from '@/lib/api'
import { mix, useEmber } from '@/lib/theme'

import { Frosted } from './frosted'
import { Icon } from './marks'
import { useNavHeight } from './nav'
import { IconButton } from './parts'
import { T } from './text'

const ios = Platform.OS === 'ios'

export type Glow = 'none' | 'soft' | 'full'

/** The ember glow from the top right (DESIGN.md `glow.shapePhone`), at the theme's opacity. */
/**
 * The board's glow centre sits above the screen (`at 96% -6%`), but Android's gradient drops a
 * negative position (React Native's LengthPercentage refuses negatives) and draws it mid-screen. So
 * the layer grows upward by that much instead and the centre moves to its top edge: the same
 * ellipse in the same place, on both platforms.
 */
const PHONE_GLOW = (() => {
  const m = /^([\d.]+)% ([\d.]+)% at ([\d.-]+)% ([\d.-]+)%$/.exec(glowShape.shapePhone)
  if (!m || Number(m[4]) >= 0) return { shape: glowShape.shapePhone, top: 0 as const }
  const [rx, ry, x, y] = m.slice(1).map(Number) as [number, number, number, number]
  const scale = 100 / (100 - y)
  return { shape: `${rx}% ${+(ry * scale).toFixed(3)}% at ${x}% 0%`, top: `${y}%` as const }
})()

export function GlowLayer({ glow }: { glow: Glow }) {
  const p = useEmber()
  if (glow === 'none' || p.glowOpacity === 0) return null
  const opacity = p.glowOpacity * (glow === 'soft' ? 0.55 : 1)
  return (
    <View
      pointerEvents="none"
      style={
        {
          position: 'absolute',
          top: PHONE_GLOW.top,
          left: 0,
          right: 0,
          bottom: 0,
          opacity,
          experimental_backgroundImage: `radial-gradient(${PHONE_GLOW.shape}, ${p.glowEmber})`,
        } as ViewStyle
      }
    />
  )
}

export const useGutter = () => (useWindowDimensions().width <= 374 ? 16 : 20)

function back(fallback: Href | (() => void)) {
  if (typeof fallback === 'function') return fallback()
  if (router.canGoBack()) router.back()
  else router.replace(fallback)
}

/** iOS shows the parent's title as the back label, and "Back" when it would crowd the centred title. */
const backLabel = (parent: string | undefined, title: string) => {
  const label = parent ?? 'Back'
  return label.length + title.length > 17 ? 'Back' : label
}

export function Screen({
  kind,
  title,
  lead,
  actions,
  back: fallback = '/',
  parent,
  close = false,
  glow = 'none',
  dock,
  withNav = false,
  children,
  scroll = true,
  refresh = false,
}: {
  kind: 'root' | 'pushed'
  title: string
  /** Replaces the root title in the bar (Home's wallet chip). */
  lead?: ReactNode
  actions?: ReactNode
  back?: Href | (() => void)
  /** The parent's title, for the iOS back label. */
  parent?: string
  /** A close (×) instead of back. */
  close?: boolean
  glow?: Glow
  dock?: ReactNode
  /** The dock sits above the tab bar (root screens). */
  withNav?: boolean
  children: ReactNode
  scroll?: boolean
  /** Pull to refresh: refetches every query the screen is showing (the board's "Pull to refresh"). */
  refresh?: boolean
}) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const gutter = useGutter()
  const [scrolled, setScrolled] = useState(false)
  // Throttled scroll events can skip the last one at the top after a fling; the end events settle it.
  const track = (event: NativeSyntheticEvent<NativeScrollEvent>) => setScrolled(event.nativeEvent.contentOffset.y > 4)
  const content = useRef<ComponentRef<typeof View> | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const pull = () => {
    setRefreshing(true)
    void queryClient.refetchQueries({ type: 'active' }).finally(() => setRefreshing(false))
  }
  const [dockHeight, setDockHeight] = useState(0)
  const barHeight = ios ? 52 : 64
  const navHeight = useNavHeight()
  const nav = withNav ? navHeight : 0

  const bar =
    kind === 'root' ? (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          minHeight: barHeight,
          paddingHorizontal: gutter - 12,
        }}
      >
        {lead ? (
          <View style={{ paddingLeft: 12 }}>{lead}</View>
        ) : ios ? null : (
          <T role="title" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, paddingHorizontal: 16 }}>
            {title}
          </T>
        )}
        <View style={{ flex: 1 }} />
        {actions}
      </View>
    ) : ios ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: barHeight, paddingHorizontal: gutter - 12 }}>
        {close ? (
          <IconButton glyph="x" label="Close" onPress={() => back(fallback)} />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => back(fallback)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 2,
              minHeight: 44,
              paddingLeft: 4,
              paddingRight: 8,
              zIndex: 1,
            }}
          >
            <Icon name="caret-left" size={24} />
            <T style={{ fontSize: 17, lineHeight: 22 }}>{backLabel(parent, title)}</T>
          </Pressable>
        )}
        <T
          role="iosTitle"
          accessibilityRole="header"
          numberOfLines={1}
          style={{ position: 'absolute', left: 64, right: 64, textAlign: 'center' }}
        >
          {title}
        </T>
        <View style={{ flex: 1 }} />
        {actions}
      </View>
    ) : (
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          minHeight: barHeight,
          paddingHorizontal: gutter - 12,
        }}
      >
        <IconButton glyph={close ? 'x' : 'arrow-left'} label={close ? 'Close' : 'Back'} onPress={() => back(fallback)} />
        <T role="title" accessibilityRole="header" numberOfLines={1} style={{ flex: 1, paddingHorizontal: 4 }}>
          {title}
        </T>
        {actions}
      </View>
    )

  const top = insets.top + barHeight
  const body = (
    <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      {kind === 'root' && ios && !lead ? (
        <T role="titleLg" accessibilityRole="header" style={{ paddingTop: 4, paddingBottom: 12 }}>
          {title}
        </T>
      ) : null}
      {children}
    </View>
  )
  const padding = {
    paddingTop: top + 8,
    paddingHorizontal: gutter,
    paddingBottom: (dock ? dockHeight + nav : withNav ? nav : insets.bottom) + 28,
  }

  return (
    <View style={{ flex: 1, backgroundColor: p.surface }}>
      <BlurTargetView ref={content} style={{ flex: 1, backgroundColor: p.surface }}>
        <GlowLayer glow={glow} />
        {scroll ? (
          <ScrollView
            contentContainerStyle={padding}
            onScroll={track}
            onScrollEndDrag={track}
            onMomentumScrollEnd={track}
            scrollEventThrottle={32}
            showsVerticalScrollIndicator={false}
            refreshControl={
              refresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={pull}
                  progressViewOffset={top}
                  colors={[p.ember]}
                  progressBackgroundColor={p.raised}
                  tintColor={p.fg2}
                />
              ) : undefined
            }
            automaticallyAdjustKeyboardInsets={ios}
            keyboardDismissMode={ios ? "interactive" : "on-drag"}
            keyboardShouldPersistTaps="handled"
          >
            {body}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, padding]}>{body}</View>
        )}
      </BlurTargetView>
      {/* Clear over the page; once it scrolls, the board's frosted bar with a hairline. */}
      {scrolled ? (
        <Frosted
          target={content}
          fill={mix(p.surface, 88)}
          radius={16}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            paddingTop: insets.top,
            borderBottomWidth: 1,
            borderBottomColor: p.line,
          }}
        >
          {bar}
        </Frosted>
      ) : (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: insets.top }}>{bar}</View>
      )}
      {dock ? (
        <View
          onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
          style={
            {
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: nav,
              paddingTop: 28,
              paddingHorizontal: gutter,
              paddingBottom: withNav ? 12 : 14 + insets.bottom,
              experimental_backgroundImage: `linear-gradient(to top, ${p.surface} 70%, ${mix(p.surface, 0)})`,
            } as ViewStyle
          }
        >
          <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: 8 }}>{dock}</View>
        </View>
      ) : null}
    </View>
  )
}

/**
 * A screen a later stage fills: its title and one line saying so (S02 check 17), as on web. Nothing
 * on it is invented; S10's judged build has none of these.
 */
export function Later({ title, kind = 'pushed', line }: { title: string; kind?: 'root' | 'pushed'; line: string }) {
  return (
    <Screen kind={kind} title={title} withNav={kind === 'root'}>
      <T role="bodySm">{line}</T>
    </Screen>
  )
}
