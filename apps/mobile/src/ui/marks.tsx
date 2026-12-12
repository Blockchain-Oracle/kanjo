/**
 * Marks drawn the same on every platform from one source (S02 checks 3 and 4): Phosphor Regular
 * icons and circle-flags, generated into `@kanjo/tokens`, and Kanjo's comet mark.
 */
import {
  FLAG_SVGS,
  ICON_PATHS,
  ICON_VIEWBOX,
  MASTERCARD,
  PAY_MARKS,
  WALLET_MARKS,
  payMarkLabel,
  type FlagCode,
  type IconName,
  type PayMarkName,
  type WalletMarkName,
} from '@kanjo/tokens'
import { useEffect, useState } from 'react'
import { Animated, Easing, Image, View, type StyleProp, type ViewStyle } from 'react-native'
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
    const loop = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [turn])
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })
  return <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>{children}</Animated.View>
}

/** A wallet app's own mark (the iOS wallet picker), at the row-icon size. Decorative: its name sits beside it. */
export function WalletMark({ name, size = 40 }: { name: WalletMarkName; size?: number }) {
  const mark = WALLET_MARKS[name]
  return 'svg' in mark ? (
    <SvgXml xml={mark.svg} width={size} height={size} />
  ) : (
    <Image source={{ uri: `data:image/png;base64,${mark.pngBase64}` }} style={{ width: size, height: size, borderRadius: size * 0.24 }} />
  )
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

/**
 * Payment acceptance marks on their white tiles (34 × 22, radius 5, a hairline edge), only where a
 * payment method is chosen (DESIGN.md). Apple Pay brings its own outline and fills its tile.
 */
export function PayMarks({ names }: { names: PayMarkName[] }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      {names.map((name) => {
        const outlined = name !== 'mastercard' && PAY_MARKS[name].outline
        return (
          <View
            key={name}
            accessible
            accessibilityRole="image"
            accessibilityLabel={payMarkLabel(name)}
            style={{
              width: 34,
              height: 22,
              borderRadius: outlined ? 4 : 5,
              backgroundColor: '#FFFFFF',
              borderWidth: outlined ? 0 : 1,
              borderColor: 'rgba(0,0,0,0.12)',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {name === 'mastercard' ? (
              <Svg width={28} height={16} viewBox={MASTERCARD.box}>
                {MASTERCARD.circles.map((circle) => (
                  <Circle key={circle.cx} cx={circle.cx} cy={circle.cy} r={circle.r} fill={circle.fill} />
                ))}
                <Path d={MASTERCARD.overlap.d} fill={MASTERCARD.overlap.fill} />
              </Svg>
            ) : (
              <Svg width={outlined ? 34 : 28} height={outlined ? 22 : 16} viewBox={PAY_MARKS[name].box}>
                <Path d={PAY_MARKS[name].d} fill={PAY_MARKS[name].fill} />
              </Svg>
            )}
          </View>
        )
      })}
    </View>
  )
}
