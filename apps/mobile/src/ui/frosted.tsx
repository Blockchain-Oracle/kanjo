/**
 * The design's frosted bars (`backdrop-filter: blur(…)` over a translucent fill): the Android
 * navigation bar, the iOS tab pill and the app bar once the page scrolls. iOS blurs whatever is
 * behind; Android blurs a named BlurTargetView, so the screen content sits in one (`blurTarget`).
 */
import { BlurView } from 'expo-blur'
import type { ComponentRef, ReactNode, RefObject } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

import { useEmber } from '@/lib/theme'

export type FrostTarget = RefObject<ComponentRef<typeof View> | null>

export function Frosted({
  target,
  fill,
  radius = 12,
  style,
  children,
}: {
  /** Android: the BlurTargetView behind this surface. */
  target: FrostTarget
  /** The translucent fill over the blur (the design's color-mix). */
  fill: string
  /** The design's blur radius in px. */
  radius?: number
  style?: StyleProp<ViewStyle>
  children?: ReactNode
}) {
  const p = useEmber()
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <BlurView
        blurTarget={target}
        blurMethod="dimezisBlurViewSdk31Plus"
        // Android divides the intensity by 4 for the blur radius, so this is the design's radius there.
        intensity={Math.min(100, radius * 4)}
        tint={p.name === 'light' ? 'light' : 'dark'}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: fill }]} />
      {children}
    </View>
  )
}
