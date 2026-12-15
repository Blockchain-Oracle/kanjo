import Animated, { Easing, FadeInDown } from 'react-native-reanimated'
import { BlurTargetView } from 'expo-blur'
import { router, type Href } from 'expo-router'
import { useRef, useState, type ComponentRef, type ReactNode } from 'react'
import {
  Platform,
  RefreshControl,
  ScrollView,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { usePrefs } from '@/lib/prefs'
import { queryClient } from '@/lib/api'
import { EASE, mix, useEmber } from '@/lib/theme'

import { Frosted } from './frosted'
import { KanjoMark } from './marks'
import { useNavHeight } from './nav'
import { ClusterChip, IconButton } from './parts'
import { T } from './text'

const reveal = FadeInDown.duration(1000)
  .delay(100)
  .easing(Easing.bezier(...EASE))
  .withInitialValues({ transform: [{ translateY: 12 }] })
const ios = Platform.OS === 'ios'

export const useGutter = () => (useWindowDimensions().width < 360 ? 14 : 20)

function back(fallback: Href | (() => void)) {
  if (typeof fallback === 'function') return fallback()
  if (router.canGoBack()) router.back()
  else router.replace(fallback)
}

function CurrentNetwork() {
  const { cluster } = usePrefs()
  return <ClusterChip cluster={cluster} short />
}

export function Screen({
  kind,
  title,
  lead,
  actions,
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
  /** Custom leading content for the app bar. */
  lead?: ReactNode
  actions?: ReactNode
  back?: Href | (() => void)
  /** A close (×) instead of back. */
  close?: boolean
  paper?: boolean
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
  const background = paper ? (p.name === 'light' ? '#edece8' : '#1c1c1a') : p.surface
  const nav = useNavHeight() * Number(withNav)
  const top = insets.top + 52
  const bar = (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: 52, paddingHorizontal: gutter, gap: 6 }}>
      {kind === 'pushed' ? (
        <IconButton
          glyph={close ? 'x' : ios ? 'caret-left' : 'arrow-left'}
          label={close ? 'Close' : 'Back'}
          onPress={() => back(fallback)}
          style={{ marginLeft: -10 }}
        />
      ) : lead ? null : (
        <KanjoMark size={24} />
      )}
      {lead}
      <View style={{ flex: 1 }} />
      {actions === undefined ? <CurrentNetwork /> : actions}
    </View>
  )
  const body = (
    <Animated.View entering={reveal} style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>
      {!lead && title ? (
        <T role={kind === 'root' ? 'titleLg' : 'page'} accessibilityRole="header" style={{ marginBottom: 16 }}>
          {title}
        </T>
      ) : null}
      {children}
    </Animated.View>
  )
  const padding = {
    paddingTop: top + 8,
    paddingHorizontal: gutter,
    paddingBottom: (dock ? dockHeight + nav : withNav ? nav : insets.bottom) + 28,
  }

  return (
    <View style={{ flex: 1, backgroundColor: background }}>
      <BlurTargetView ref={content} style={{ flex: 1, backgroundColor: background }}>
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
            keyboardDismissMode={ios ? 'interactive' : 'on-drag'}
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
      {dock ? (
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
              paddingBottom: withNav ? (ios ? 10 : 20) : 14 + insets.bottom,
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
