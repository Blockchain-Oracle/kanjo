import { COINGECKO_CREDIT_URL } from '@kanjo/domain'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { BlurTargetView } from 'expo-blur'
import { router, type Href } from 'expo-router'
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { queryClient } from '@/lib/api'
import { EASE, mix, useEmber } from '@/lib/theme'
import { useGutter } from '@/lib/view'

import { Frosted } from './frosted'
import { KanjoMark } from './marks'
import { useNavHeight } from './nav'
import { CreditLink, IconButton, go } from './parts'
import { NetworkChip } from './preferences'
import { T } from './text'

const RISE = 8
/**
 * The page settles into place. It moves and never fades: Reanimated's `entering` hides a view until
 * its animation starts, and on Android that start is sometimes missed, which left whole pages blank.
 */
function useRise(still: boolean) {
  const y = useSharedValue(still ? 0 : RISE)
  useEffect(() => {
    y.set(withTiming(0, { duration: 350, easing: Easing.bezier(...EASE) }))
  }, [y])
  return useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }))
}
const ios = Platform.OS === 'ios'

function back(fallback: Href | (() => void)) {
  if (typeof fallback === 'function') return fallback()
  if (router.canGoBack()) router.back()
  else router.replace(fallback)
}

/** Kanjo's mark on every tab opens You: the person's own page, with every setting. */
function MarkButton() {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="You and settings"
      onPress={() => go('/you')}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? p.state : p.inset,
      })}
    >
      <KanjoMark size={22} />
    </Pressable>
  )
}

export function Screen({
  kind,
  title,
  lead,
  actions,
  pinned,
  fixedBar = false,
  prices,
  back: fallback = '/',
  close = false,
  paper = false,
  dock,
  withNav = false,
  children,
  scroll = true,
  refresh = false,
}: {
  kind: 'root' | 'pushed'
  title: string
  /** Beside the mark in the app bar (Home's wallet). */
  lead?: ReactNode
  actions?: ReactNode
  /** Persistent control directly below the app bar, outside the page reveal and scroll area. */
  pinned?: ReactNode
  fixedBar?: boolean
  prices?: boolean
  back?: Href | (() => void)
  /** A close (×) instead of back. */
  close?: boolean
  paper?: boolean
  dock?: ReactNode
  /** The dock sits above the tab bar (root screens). */
  withNav?: boolean
  children: ReactNode
  scroll?: boolean
  /** Pull to refresh: refetches every query the screen is showing (the design's "Pull to refresh"). */
  refresh?: boolean
}) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const gutter = useGutter()
  const [scrolled, setScrolled] = useState(false)
  // Throttled scroll events can skip the last one at the top after a fling; the end events settle it.
  const track = (event: NativeSyntheticEvent<NativeScrollEvent>) => setScrolled(event.nativeEvent.contentOffset.y > 4)
  const content = useRef<ComponentRef<typeof View> | null>(null)
  const rise = useRise(!!pinned)
  const [refreshing, setRefreshing] = useState(false)
  const pull = () => {
    setRefreshing(true)
    void queryClient.refetchQueries({ type: 'active' }).finally(() => setRefreshing(false))
  }
  const [dockHeight, setDockHeight] = useState(0)
  const background = paper ? (p.name === 'light' ? '#edece8' : '#1c1c1a') : p.surface
  const nav = useNavHeight() * Number(withNav)
  const fixed = fixedBar || withNav || !!pinned || !!prices
  const barHeight = fixed ? 46 : 52
  const top = fixed ? 0 : insets.top + barHeight
  const bar = (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: barHeight, paddingHorizontal: gutter, gap: 6 }}>
      {kind === 'pushed' ? (
        <IconButton
          size={fixed ? 24 : 22}
          glyph={close ? 'x' : 'arrow-left'}
          label={close ? 'Close' : 'Back'}
          onPress={() => back(fallback)}
          style={{ marginLeft: -10 }}
        />
      ) : (
        <MarkButton />
      )}
      {lead}
      <View style={{ flex: 1 }} />
      {actions === undefined ? <NetworkChip still={kind === 'pushed'} /> : actions}
    </View>
  )
  const body = (
    <Animated.View style={[{ flexGrow: fixed ? 1 : 0, width: '100%', maxWidth: 560, alignSelf: 'center' }, rise]}>
      {!lead && title ? (
        <T role="titleLg" accessibilityRole="header" style={{ marginBottom: 16 }}>
          {title}
        </T>
      ) : null}
      {children}
    </Animated.View>
  )
  const padding = {
    flexGrow: fixed ? 1 : 0,
    paddingTop: pinned ? 16 : fixed ? 10 : top + 8,
    paddingHorizontal: gutter,
    paddingBottom: fixed ? 16 : (dock ? dockHeight : insets.bottom) + 28,
  }

  return (
    <View style={{ flex: 1, backgroundColor: background, paddingBottom: fixed ? (withNav ? nav : insets.bottom) : 0 }}>
      {fixed && (
        <View style={{ paddingTop: insets.top }}>
          {bar}
          {pinned && <View style={{ marginHorizontal: gutter, marginTop: 10, alignSelf: 'stretch' }}>{pinned}</View>}
        </View>
      )}
      <BlurTargetView ref={content} style={{ flex: 1, backgroundColor: background }}>
        {scroll ? (
          <ScrollView
            contentContainerStyle={padding}
            onScroll={fixed ? undefined : track}
            onScrollEndDrag={fixed ? undefined : track}
            onMomentumScrollEnd={fixed ? undefined : track}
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
            keyboardDismissMode={ios ? 'interactive' : 'on-drag'}
            keyboardShouldPersistTaps="handled"
          >
            {body}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, padding]}>{body}</View>
        )}
      </BlurTargetView>
      {/* Clear over the page; once it scrolls, the design's frosted bar with a hairline. */}
      {fixed ? null : scrolled ? (
        <Frosted
          target={content}
          fill={mix(background, 94)}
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
      {fixed && dock ? <View style={{ paddingHorizontal: gutter, paddingBottom: 16, gap: 8 }}>{dock}</View> : null}
      {(prices ?? withNav) && (
        // The room is padding, not line height: a taller line drops CoinGecko's mark below its words.
        <View style={{ paddingVertical: 5 }}>
          <T role="credit" style={{ textAlign: 'center' }}>
            Price data provided by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink>
          </T>
        </View>
      )}
      {!fixed && dock ? (
        <View
          onLayout={(event) => setDockHeight(event.nativeEvent.layout.height)}
          style={
            {
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: nav,
              paddingTop: 16,
              paddingHorizontal: gutter,
              paddingBottom: 14 + insets.bottom,
              experimental_backgroundImage: `linear-gradient(to top, ${background} 76%, ${mix(background, 0)})`,
            } as ViewStyle
          }
        >
          <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: 8 }}>{dock}</View>
        </View>
      ) : null}
    </View>
  )
}
