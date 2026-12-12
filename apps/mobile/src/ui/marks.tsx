/**
 * Marks drawn the same on every platform from one source (S02 checks 3 and 4): Phosphor Regular
 * icons and circle-flags, generated into `@kanjo/tokens`, and Kanjo's comet mark.
 */
import { FLAG_SVGS, ICON_PATHS, ICON_VIEWBOX, type FlagCode, type IconName } from '@kanjo/tokens'
import { useEffect, useState } from 'react'
import { Animated, Easing, View, type StyleProp, type ViewStyle } from 'react-native'
import Svg, { Circle, Defs, LinearGradient, Path, Stop, SvgXml } from 'react-native-svg'

import { useEmber } from '@/lib/theme'

export type { IconName }

/** A Phosphor icon: 20 px by default, in the text colour unless given one. Decorative unless labelled. */
export function Icon({
  name,
  size = 20,
  color,
  spin,
  label,
}: {
  name: IconName
  size?: number
  color?: string
  spin?: boolean
  label?: string
}) {
  const p = useEmber()
  const svg = (
    <Svg
      width={size}
      height={size}
      viewBox={ICON_VIEWBOX}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      accessibilityLabel={label}
    >
      <Path d={ICON_PATHS[name]} fill={color ?? p.fg} />
    </Svg>
  )
  return spin ? <Spinning size={size}>{svg}</Spinning> : svg
}

/** A slow spin for "spinner-gap", still under reduced motion only as a static glyph. */
function Spinning({ size, children }: { size: number; children: React.ReactNode }) {
  const [turn] = useState(() => new Animated.Value(0))
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(turn, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }),
    )
    loop.start()
    return () => loop.stop()
  }, [turn])
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })
  return <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>{children}</Animated.View>
}

/** A round circle-flags flag for a display currency. */
export function Flag({ code, size = 22 }: { code: FlagCode; size?: number }) {
  return <SvgXml xml={FLAG_SVGS[code]} width={size} height={size} />
}

/** Kanjo's comet: an ember tail into a disc (board `cometMark`). */
export function CometMark({ width = 40, style }: { width?: number; style?: StyleProp<ViewStyle> }) {
  const p = useEmber()
  return (
    <View style={style}>
      <Svg width={width} height={(width * 16) / 40} viewBox="0 0 40 16">
        <Defs>
          <LinearGradient id="tail" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={p.ember} stopOpacity={0} />
            <Stop offset="1" stopColor={p.ember} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Path d="M2 8 Q20 6.6 31 5.2 L31 10.8 Q20 9.4 2 8Z" fill="url(#tail)" />
        <Circle cx={32} cy={8} r={6} fill={p.ember} />
      </Svg>
    </View>
  )
}
