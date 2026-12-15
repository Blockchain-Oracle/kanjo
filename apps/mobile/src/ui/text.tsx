import { Text, useWindowDimensions, type TextProps, type TextStyle } from 'react-native'

import { useEmber, type Palette } from '@/lib/theme'

export const FACE = {
  300: 'GoogleSansFlex-Light',
  400: 'GoogleSansFlex-Regular',
  500: 'GoogleSansFlex-Medium',
  600: 'GoogleSansFlex-SemiBold',
  700: 'GoogleSansFlex-Bold',
  mono: 'JetBrainsMono-Regular',
} as const

/** Text that must stay unseen. Android reads fully transparent as “no colour” and paints it black. */
export const UNSEEN = '#00000001'

type Tone = 'fg' | 'fg2' | 'fg3' | 'ember' | 'up' | 'down' | 'fail' | 'emberInk' | 'voltInk' | 'testInk'

// The design sets Google Sans Flex with its optical sizes, which open small text up. These static faces
// carry none, so each size gets the spacing that gives the design's measured width.
const ROLES = {
  label: { fontFamily: FACE[500], fontSize: 13, lineHeight: 18, letterSpacing: 0.42 },
  mono: { fontFamily: FACE.mono, fontSize: 13, lineHeight: 18 },
  monoSm: { fontFamily: FACE.mono, fontSize: 12, lineHeight: 16 },
  title: { fontFamily: FACE[500], fontSize: 21, lineHeight: 26, letterSpacing: -0.62 },
  titleLg: { fontFamily: FACE[500], fontSize: 34, lineHeight: 38, letterSpacing: -1.38 },
  page: { fontFamily: FACE[500], fontSize: 31, lineHeight: 35, letterSpacing: -1.22 },
  sheet: { fontFamily: FACE[500], fontSize: 26, lineHeight: 29, letterSpacing: -0.98 },
  welcome: { fontFamily: FACE[500], fontSize: 34, lineHeight: 38, letterSpacing: -1.38 },
  body: { fontFamily: FACE[400], fontSize: 15, lineHeight: 21, letterSpacing: 0.29 },
  bodySm: { fontFamily: FACE[400], fontSize: 15, lineHeight: 22, letterSpacing: 0.29 },
  rowTitle: { fontFamily: FACE[500], fontSize: 15, lineHeight: 20, letterSpacing: 0.29 },
  rowSub: { fontFamily: FACE[400], fontSize: 13, lineHeight: 18, letterSpacing: 0.42 },
  valueSm: { fontFamily: FACE[400], fontSize: 14, lineHeight: 20, letterSpacing: 0.36 },
  credit: { fontFamily: FACE[400], fontSize: 12, lineHeight: 16, letterSpacing: 0.46 },
  small: { fontFamily: FACE[400], fontSize: 14, lineHeight: 20, letterSpacing: 0.36 },
  navLabel: { fontFamily: FACE[500], fontSize: 12, lineHeight: 16, letterSpacing: 0.46 },
  tabLabel: { fontFamily: FACE[500], fontSize: 11, lineHeight: 13, letterSpacing: 0.48 },
  action: { fontFamily: FACE[500], fontSize: 13, lineHeight: 18, letterSpacing: 0.42 },
  button: { fontFamily: FACE[500], fontSize: 15, lineHeight: 21, letterSpacing: 0.14 },
  buttonSm: { fontFamily: FACE[500], fontSize: 15, lineHeight: 22, letterSpacing: 0.29 },
} satisfies Record<string, TextStyle>

export type Role = keyof typeof ROLES

/** Each role's colour as the design gives it. */
const ROLE_TONE: Partial<Record<Role, Tone>> = {
  label: 'fg3',
  mono: 'fg2',
  monoSm: 'fg2',
  bodySm: 'fg2',
  rowSub: 'fg3',
  credit: 'fg3',
}

export const toneColor = (p: Palette, tone: Tone) => p[tone]

const compactSize: Partial<Record<Role, number>> = { rowTitle: 14, rowSub: 12, sheet: 23, action: 12, navLabel: 11 }

export function T({
  role = 'body',
  tone,
  tnum,
  style,
  ...props
}: Omit<TextProps, 'role'> & { role?: Role; tone?: Tone; tnum?: boolean }) {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  const size = compact ? compactSize[role] : undefined
  return (
    <Text
      // Credits fill the column (balanced breaks made two-line credits narrow, You review #16); their
      // ages are glued by no-break spaces, so "now" never sits alone. iOS pushes a short last line out.
      {...(role === 'credit'
        ? ({ textBreakStrategy: 'highQuality', lineBreakStrategyIOS: 'push-out' } as const)
        : null)}
      adjustsFontSizeToFit={props.numberOfLines === 1}
      {...props}
      style={[
        ROLES[role],
        size ? { fontSize: size } : null,
        { color: p[tone ?? ROLE_TONE[role] ?? 'fg'] },
        tnum ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  )
}
