import { View } from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useEmber } from '@/lib/theme'

/** Ember's corner glow. v3 has no glows, so it draws nothing while the theme's glow opacity is 0. */
export function EmberCorner({ top = false }: { top?: boolean }) {
  const p = useEmber()
  if (p.glowOpacity === 0) return null
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        right: 0,
        ...(top ? { top: 0 } : { bottom: 0 }),
        width: 120,
        height: 108,
        borderRadius: top ? 27 : 23,
        overflow: 'hidden',
      }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="corner" cx="100%" cy={top ? '0%' : '100%'} rx="100%" ry="100%">
            <Stop offset="0" stopColor={p.ember} stopOpacity={p.name === 'light' ? 0.31 : 0.42} />
            <Stop offset="1" stopColor={p.ember} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#corner)" />
      </Svg>
    </View>
  )
}
