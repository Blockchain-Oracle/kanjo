/** The board's stroke icons and Kanjo mark, with flags and fallback icons from @kanjo/tokens. */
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
import { useReducedMotion } from 'react-native-reanimated'
import Svg, { Circle, G, LinearGradient, Path, Stop, SvgXml, Defs } from 'react-native-svg'

import { useEmber } from '@/lib/theme'

export type { IconName }

// The v3 board uses 24-unit strokes. Keep the bundled filled paths for the other glyphs.
const strokes: Partial<Record<IconName, string>> = {
  house: 'M3 10 12 3l9 7v10H3z M10 20v-6h4v6',
  receipt: 'M5 21V3h14v18l-3-2-4 2-4-2zM9 8h6m-6 4h4',
  scan: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M7 7h3v3H7zM14 7h3v3h-3zM7 14h3v3H7zM14 14h3v3',
  'chart-line-up': 'M3 19h18M4 14l5-6 5 4 6-8',
  'clock-counter-clockwise': 'M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v5l3 2',
  'caret-right': 'm9 5 7 7-7 7',
  'caret-down': 'm6 9 6 6 6-6',
  'arrow-left': 'M20 12H4m7-7-7 7 7 7',
  'arrow-down': 'M12 3v18m-7-7 7 7 7-7',
  'paper-plane-tilt': 'M3 10 21 3l-7 18-3-8zM11 13 21 3',
  'dots-three': 'M5 12h.2M12 12h.2M19 12h.2',
  'magnifying-glass': 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  wallet: 'M19 8V4L4 6v14h16V8H4m16 5h-5v3h5',
  bell: 'M5 10a7 7 0 1 1 14 0v4l2 3H3l2-3zM10 20q2 3 4 0',
  plus: 'M12 4v16M4 12h16',
  eye: 'M2 12Q12 -3 22 12 12 27 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  'credit-card': 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18M6 15h3',
  'device-mobile': 'M6 2h12v20H6zM11 19h2',
  moon: 'M21 14a9 9 0 0 1-11-11 9 9 0 1 0 11 11',
  'lock-simple': 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  storefront: 'M3 10l2-7h14l2 7q-3 5-6 0-3 5-6 0-3 5-6 0M5 13v8h14v-8M10 21v-6h4v6',
  basket: 'M3 10h18l-2 10H5zM7 10l4-7m6 7-4-7M10 14v2m4-2v2',
  'arrows-clockwise': 'M3 11a9 9 0 0 1 16-4l2 3m0-6v6h-6M21 13A9 9 0 0 1 5 17l-2-3m0 6v-6h6',
  'contactless-payment': 'M5 9q2 3 0 6M9 6q4 6 0 12M13 4q5 8 0 16M17 2q7 10 0 20',
  link: 'M9 15l6-6M8 10l-4 4a4 4 0 1 0 6 6l4-4M16 14l4-4a4 4 0 1 0-6-6l-4 4',
  image: 'M3 4h18v16H3zM4 17l5-5 4 4 3-3 5 5M16 8v.5',
  lightning: 'M14 2 4 14h7l-1 8 10-12h-7z',
  x: 'M5 5l14 14M5 19 19 5',
  backspace: 'M8 5h13v14H8l-6-7zM11 9l6 6M17 9l-6 6',
}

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
  const stroke = strokes[name]
  const svg = (
    <Svg
      width={size}
      height={size}
      viewBox={stroke ? '0 0 24 24' : ICON_VIEWBOX}
      accessibilityElementsHidden={!label}
      importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      accessibilityLabel={label}
    >
      {stroke ? (
        <Path
          d={stroke}
          fill="none"
          stroke={color ?? p.fg}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <Path d={ICON_PATHS[name]} fill={color ?? p.fg} />
      )}
    </Svg>
  )
  return spin ? <Spinning size={size}>{svg}</Spinning> : svg
}

/** A slow spin for "spinner-gap", still under reduced motion only as a static glyph. */
function Spinning({ size, children }: { size: number; children: React.ReactNode }) {
  const reduced = useReducedMotion()
  const [turn] = useState(() => new Animated.Value(0))
  useEffect(() => {
    if (reduced) return
    const loop = Animated.loop(
      Animated.timing(turn, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }),
    )
    loop.start()
    return () => loop.stop()
  }, [turn, reduced])
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })
  return <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>{children}</Animated.View>
}

/** A wallet app's own mark (the iOS wallet picker), at the row-icon size. Decorative: its name sits beside it. */
export function WalletMark({ name, size = 40 }: { name: WalletMarkName; size?: number }) {
  const mark = WALLET_MARKS[name]
  return 'svg' in mark ? (
    <SvgXml xml={mark.svg} width={size} height={size} />
  ) : (
    <Image
      source={{ uri: `data:image/png;base64,${mark.pngBase64}` }}
      style={{ width: size, height: size, borderRadius: size * 0.24 }}
    />
  )
}

/** A round circle-flags flag for a display currency. */
export function Flag({ code, size = 22 }: { code: FlagCode; size?: number }) {
  return <SvgXml xml={FLAG_SVGS[code]} width={size} height={size} />
}

/** Google’s own mark, in its own colours, on Continue with Google. */
export const GoogleMark = ({ size = 18 }: { size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 18 18">
    <Path
      fill="#4285F4"
      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
    />
    <Path
      fill="#34A853"
      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"
    />
    <Path fill="#FBBC05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33z" />
    <Path
      fill="#EA4335"
      d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"
    />
  </Svg>
)

/** Kanjo's mark (v3): one bill split into two halves, the two sides of every payment. */
export function KanjoMark({
  size = 28,
  color,
  style,
}: {
  size?: number
  color?: string
  style?: StyleProp<ViewStyle>
}) {
  const p = useEmber()
  const fill = color ?? p.fg
  return (
    <View style={style}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M10.8 2a10 10 0 0 0 0 20z" fill={fill} />
        <Path d="M13.2 2a10 10 0 0 1 0 20z" fill={fill} />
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

// sol-disc.svg from the board's local marks.
export function SolanaMark({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 160 160">
      <Circle cx={80} cy={80} r={80} fill="#000" />
      <Defs>
        <LinearGradient id="sol" x1="8.52558" y1="90.0973" x2="88.9933" y2="-3.01622" gradientUnits="userSpaceOnUse">
          <Stop offset="0.08" stopColor="#9945FF" />
          <Stop offset="0.3" stopColor="#8752F3" />
          <Stop offset="0.5" stopColor="#5497D5" />
          <Stop offset="0.6" stopColor="#43B4CA" />
          <Stop offset="0.72" stopColor="#28E0B9" />
          <Stop offset="0.97" stopColor="#19FB9B" />
        </LinearGradient>
      </Defs>
      <G transform="translate(36.5 42) scale(0.86)">
        <Path
          fill="url(#sol)"
          d="M100.48 69.3817L83.8068 86.8015C83.4444 87.1799 83.0058 87.4816 82.5185 87.6878C82.0312 87.894 81.5055 88.0003 80.9743 88H1.93563C1.55849 88 1.18957 87.8926 0.874202 87.6912C0.558829 87.4897 0.31074 87.2029 0.160416 86.8659C0.0100923 86.529 -0.0359181 86.1566 0.0280382 85.7945C0.0919944 85.4324 0.263131 85.0964 0.520422 84.8278L17.2061 67.408C17.5676 67.0306 18.0047 66.7295 18.4904 66.5234C18.9762 66.3172 19.5002 66.2104 20.0301 66.2095H99.0644C99.4415 66.2095 99.8104 66.3169 100.126 66.5183C100.441 66.7198 100.689 67.0067 100.84 67.3436C100.99 67.6806 101.036 68.0529 100.972 68.415C100.908 68.7771 100.737 69.1131 100.48 69.3817ZM83.8068 34.3032C83.4444 33.9248 83.0058 33.6231 82.5185 33.4169C82.0312 33.2108 81.5055 33.1045 80.9743 33.1048H1.93563C1.55849 33.1048 1.18957 33.2121 0.874202 33.4136C0.558829 33.6151 0.31074 33.9019 0.160416 34.2388C0.0100923 34.5758 -0.0359181 34.9482 0.0280382 35.3103C0.0919944 35.6723 0.263131 36.0083 0.520422 36.277L17.2061 53.6968C17.5676 54.0742 18.0047 54.3752 18.4904 54.5814C18.9762 54.7875 19.5002 54.8944 20.0301 54.8952H99.0644C99.4415 54.8952 99.8104 54.7879 100.126 54.5864C100.441 54.3849 100.689 54.0981 100.84 53.7612C100.99 53.4242 101.036 53.0518 100.972 52.6897C100.908 52.3277 100.737 51.9917 100.48 51.723L83.8068 34.3032ZM1.93563 21.7905H80.9743C81.5055 21.7907 82.0312 21.6845 82.5185 21.4783C83.0058 21.2721 83.4444 20.9704 83.8068 20.592L100.48 3.17219C100.737 2.90357 100.908 2.56758 100.972 2.2055C101.036 1.84342 100.99 1.47103 100.84 1.13408C100.689 0.79713 100.441 0.510296 100.126 0.308823C99.8104 0.107349 99.4415 1.24074e-05 99.0644 0L20.0301 0C19.5002 0.000878397 18.9762 0.107699 18.4904 0.313848C18.0047 0.519998 17.5676 0.821087 17.2061 1.19848L0.524723 18.6183C0.267681 18.8866 0.0966198 19.2223 0.0325185 19.5839C-0.0315829 19.9456 0.0140624 20.3177 0.163856 20.6545C0.31365 20.9913 0.561081 21.2781 0.875804 21.4799C1.19053 21.6817 1.55886 21.7896 1.93563 21.7905Z"
        />
      </G>
    </Svg>
  )
}
