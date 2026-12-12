/**
 * The board's bottom sheet (components.css `.sheet`): the raised surface with a 28 px top radius
 * and a 1 px line, the 32 × 4 handle, a title with a close button, over a 56% black scrim. Drawn
 * with a React Native Modal so both platforms show the same handle and corners (S02 check 12): the
 * native form sheet draws no handle on Android.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { AccessibilityInfo, Animated, Easing, Modal, Pressable, ScrollView, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { mix, useEmber } from '@/lib/theme'

import { Icon } from './marks'
import { IconButton } from './parts'
import { useGutter } from './screen'
import { T } from './text'

export function Sheet({
  open,
  onClose,
  title,
  label,
  locked = false,
  children,
}: {
  open: boolean
  onClose: () => void
  /** The sheet's heading; a sheet without one (waiting on a wallet) names itself with `label`. */
  title?: string
  label?: string
  /** Closes only through its own buttons (and Android back, which cancels): the scrim does nothing. */
  locked?: boolean
  children: ReactNode
}) {
  const p = useEmber()
  const insets = useSafeAreaInsets()
  const gutter = useGutter()
  const { height } = useWindowDimensions()
  const [rise] = useState(() => new Animated.Value(0))
  // Stays mounted until the closing slide ends; opening mounts it in the same render.
  const [shown, setShown] = useState(open)
  if (open && !shown) setShown(true)

  useEffect(() => {
    let cancelled = false
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return
      Animated.timing(rise, {
        toValue: open ? 1 : 0,
        duration: reduce ? 0 : open ? 450 : 250,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !open) setShown(false)
      })
    })
    return () => {
      cancelled = true
    }
  }, [open, rise])

  const translateY = rise.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] })
  return (
    <Modal visible={shown} transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <Animated.View style={{ position: 'absolute', inset: 0, backgroundColor: 'rgba(0,0,0,0.56)', opacity: rise }}>
        <Pressable accessibilityLabel="Close" disabled={locked} style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View
        accessibilityViewIsModal
        accessibilityLabel={title ?? label}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: height * 0.82,
          backgroundColor: p.raised,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          borderWidth: 1,
          borderBottomWidth: 0,
          borderColor: p.line,
          transform: [{ translateY }],
          boxShadow: p.name === 'light' ? '0 -8px 24px rgba(0,0,0,.08)' : undefined,
        }}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          bounces={false}
          contentContainerStyle={{ paddingTop: 8, paddingHorizontal: gutter, paddingBottom: 16 + insets.bottom }}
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
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
              <T role="title" accessibilityRole="header">
                {title}
              </T>
              <IconButton glyph="x" label="Close" onPress={onClose} style={{ marginRight: -12 }} />
            </View>
          ) : null}
          {children}
        </ScrollView>
      </Animated.View>
    </Modal>
  )
}

/** A selectable row in a sheet list (currency, wallets): the board's `.holding` radio row. */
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
  lead: ReactNode
  title: string
  sub: string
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
        minHeight: 64,
        padding: 10,
        borderRadius: 18,
        borderWidth: 1.5,
        borderColor: checked ? p.ember : 'transparent',
        backgroundColor: checked ? p.inset : pressed ? mix(p.inset, 70) : 'transparent',
      })}
    >
      {lead}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role={mono ? 'mono' : 'rowTitle'} numberOfLines={1} style={mono ? { color: p.fg, fontSize: 14, lineHeight: 20 } : null}>
          {title}
        </T>
        {/* Wraps to a second line between tokens, never inside "USDC" (You review #14). */}
        <T role="rowSub" numberOfLines={2}>
          {sub}
        </T>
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
