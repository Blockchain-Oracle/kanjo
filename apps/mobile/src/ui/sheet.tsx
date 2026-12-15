import { router, useNavigation, useRoute } from 'expo-router'
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Animated,
  BackHandler,
  Easing,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mix, useEmber } from '@/lib/theme'
import { useGutter } from '@/lib/view'

import { Icon } from './marks'
import { IconButton } from './parts'
import { T } from './text'

const IN = 450
const OUT = 250
/** Runs `then` once a closing sheet is gone: iOS drops a page or sheet presented while one is leaving. */
export const afterSheet = (then: () => void) => setTimeout(then, OUT + 50)

type SheetProps = {
  onClose: () => void
  /** The sheet's heading; a sheet without one (waiting on a wallet) names itself with `label`. */
  title?: string
  label?: string
  /** Goes back a step inside the sheet, beside the heading. */
  onBack?: () => void
  /** Closes only through its own buttons (and Android back, which cancels): the scrim does nothing. */
  locked?: boolean
  children: ReactNode
}

/** 0 closed, 1 open. Slides unless the person asked for less motion. */
function useSlide(open: boolean, from: 0 | 1, closed: () => void) {
  const [rise] = useState(() => new Animated.Value(from))
  const done = useEffectEvent(closed)
  useEffect(() => {
    let cancelled = false
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return
      Animated.timing(rise, {
        toValue: open ? 1 : 0,
        duration: reduce ? 0 : open ? IN : OUT,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !open) done()
      })
    })
    return () => {
      cancelled = true
    }
  }, [open, rise])
  return rise
}

/** How far the keyboard covers the screen on Android, where a sheet has to make room itself; iOS scrolls. */
function useKeyboardCover(barBelow: number) {
  const [cover, setCover] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    // Android reports the keyboard without the navigation bar under it.
    const show = Keyboard.addListener('keyboardDidShow', (e) => setCover(e.endCoordinates.height + barBelow))
    const hide = Keyboard.addListener('keyboardDidHide', () => setCover(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [barBelow])
  return cover
}

export function Sheet({ open, ...props }: SheetProps & { open: boolean }) {
  // Stays mounted until the closing slide ends; opening mounts it in the same render.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)
  const rise = useSlide(open, 0, () => setShown(false))
  return (
    <Modal
      visible={shown}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      <Panel rise={rise} {...props} />
    </Modal>
  )
}

/**
 * The same sheet as a page of its own (`/connect`, `/add`, `/receive`), over whatever opened it. Links
 * and Android's back work as for any page. Leave it with `replace` or `dismissTo`, never `push`: iOS
 * shows a page pushed over a modal as a floating card.
 */
export function SheetPage({
  onClose,
  settled = false,
  ...props
}: Omit<SheetProps, 'onClose'> & { onClose?: () => void; /** Already open: no slide in. */ settled?: boolean }) {
  const p = useEmber()
  const [open, setOpen] = useState(true)
  // Is this the first page there is? The stack may not list a page that is still being pushed, so ask
  // who is at the bottom of it, not how tall it is.
  const navigation = useNavigation()
  const route = useRoute()
  const [under] = useState(() => navigation.getState()?.routes[0]?.key !== route.key)
  const rise = useSlide(open, settled ? 1 : 0, () => (under ? router.back() : router.replace('/')))
  const close = onClose ?? (() => setOpen(false))
  const back = useEffectEvent(() => {
    ;(props.onBack ?? close)()
    return true
  })
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => back())
    return () => subscription.remove()
  }, [])
  // Opened from outside the app there is nothing underneath to show.
  return (
    <View style={{ flex: 1, backgroundColor: under ? 'transparent' : p.surface }}>
      <Panel rise={rise} {...props} onClose={close} />
    </View>
  )
}

function Panel({
  rise,
  onClose,
  title,
  label,
  onBack,
  locked = false,
  children,
}: SheetProps & { rise: Animated.Value }) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const gutter = useGutter()
  const { height, width } = useWindowDimensions()
  const cover = useKeyboardCover(insets.bottom)
  const translateY = rise.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] })
  return (
    <>
      <Animated.View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(19,19,17,0.40)', opacity: rise }}>
        <Pressable accessibilityLabel="Close" disabled={locked} style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={title ?? label}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: cover,
          maxHeight: height - insets.top - 18 - cover,
          backgroundColor: p.raised,
          borderTopLeftRadius: width < 360 ? 22 : 28,
          borderTopRightRadius: width < 360 ? 22 : 28,
          transform: [{ translateY }],
          boxShadow: p.name === 'light' ? p.cardShadow : undefined,
        }}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          bounces={false}
          contentContainerStyle={{
            paddingTop: 8,
            paddingHorizontal: gutter,
            paddingBottom: 16 + (cover ? 0 : insets.bottom),
          }}
        >
          <View
            style={{
              width: 32,
              height: 4,
              borderRadius: 999,
              backgroundColor: p.fg3,
              opacity: 0.5,
              alignSelf: 'center',
              marginTop: 6,
              marginBottom: 14,
            }}
          />
          {title ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 14,
              }}
            >
              {onBack ? (
                <IconButton
                  glyph="arrow-left"
                  label="Back"
                  onPress={onBack}
                  style={{ marginLeft: -12, marginRight: -8 }}
                />
              ) : null}
              <T role="sheet" accessibilityRole="header" style={{ flex: 1 }}>
                {title}
              </T>
              {locked ? null : <IconButton glyph="x" label="Close" onPress={onClose} style={{ marginRight: -12 }} />}
            </View>
          ) : null}
          {children}
        </ScrollView>
      </Animated.View>
    </>
  )
}

/** A selectable row in a sheet list (currency, wallets): the design's `.holding` radio row. */
export function SheetRadioRow({
  checked,
  lead,
  title,
  sub,
  end,
  mono = false,
  onPress,
}: {
  checked: boolean
  lead?: ReactNode
  title: string
  sub?: string
  end?: ReactNode
  mono?: boolean
  onPress: () => void
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 54,
        padding: 7,
        borderRadius: 18,
        borderWidth: 1.5,
        borderColor: 'transparent',
        backgroundColor: checked ? p.inset : pressed ? mix(p.inset, 70) : 'transparent',
      })}
    >
      {lead}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T
          role={mono ? 'mono' : 'rowTitle'}
          numberOfLines={1}
          style={mono ? { color: p.fg, fontSize: 14, lineHeight: 20 } : null}
        >
          {title}
        </T>
        {/* Wraps to a second line between tokens, never inside "USDC" (You review #14). */}
        {sub ? <T role="rowSub">{sub}</T> : null}
      </View>
      {end}
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 999,
          borderWidth: 1.5,
          borderColor: checked ? p.ember : p.line,
          backgroundColor: checked ? p.ember : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Icon name="check" size={13} color={p.emberInk} /> : null}
      </View>
    </Pressable>
  )
}
