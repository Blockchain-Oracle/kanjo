/**
 * The board's type roles (preview/app ember.css) on native. One face per weight, named as its file
 * (GoogleSansFlex-Medium, its PostScript name), because React Native picks a face by family name, not by weight.
 */
import { Text, type TextProps, type TextStyle } from 'react-native'

import { useEmber, type Palette } from '@/lib/theme'

export const FACE = {
  300: 'GoogleSansFlex-Light',
  400: 'GoogleSansFlex-Regular',
  500: 'GoogleSansFlex-Medium',
  600: 'GoogleSansFlex-SemiBold',
  700: 'GoogleSansFlex-Bold',
  mono: 'JetBrainsMono-Regular',
} as const

type Tone = 'fg' | 'fg2' | 'fg3' | 'ember' | 'up' | 'down' | 'fail' | 'emberInk' | 'voltInk'

const ROLES = {
  label: { fontFamily: FACE[500], fontSize: 13, lineHeight: 18 },
  mono: { fontFamily: FACE.mono, fontSize: 13, lineHeight: 18 },
  monoSm: { fontFamily: FACE.mono, fontSize: 12, lineHeight: 16 },
  title: { fontFamily: FACE[500], fontSize: 22, lineHeight: 28, letterSpacing: -0.44 },
  titleLg: { fontFamily: FACE[500], fontSize: 34, lineHeight: 40, letterSpacing: -0.68 },
  welcome: { fontFamily: FACE[500], fontSize: 40, lineHeight: 44, letterSpacing: -1.2 },
  body: { fontFamily: FACE[400], fontSize: 16, lineHeight: 24 },
  bodySm: { fontFamily: FACE[400], fontSize: 15, lineHeight: 22 },
  rowTitle: { fontFamily: FACE[500], fontSize: 15, lineHeight: 20 },
  rowSub: { fontFamily: FACE[400], fontSize: 13, lineHeight: 18 },
  valueSm: { fontFamily: FACE[400], fontSize: 14, lineHeight: 20 },
  credit: { fontFamily: FACE[400], fontSize: 12, lineHeight: 16 },
  small: { fontFamily: FACE[400], fontSize: 14, lineHeight: 20 },
  navLabel: { fontFamily: FACE[500], fontSize: 12, lineHeight: 16 },
  tabLabel: { fontFamily: FACE[500], fontSize: 11, lineHeight: 13 },
  action: { fontFamily: FACE[500], fontSize: 13, lineHeight: 18 },
  button: { fontFamily: FACE[500], fontSize: 16, lineHeight: 24, letterSpacing: -0.16 },
  buttonSm: { fontFamily: FACE[500], fontSize: 15, lineHeight: 22 },
  iosTitle: { fontFamily: FACE[500], fontSize: 17, lineHeight: 22, letterSpacing: -0.17 },
} satisfies Record<string, TextStyle>

export type Role = keyof typeof ROLES

/** Each role's colour as the board gives it. */
const ROLE_TONE: Partial<Record<Role, Tone>> = {
  label: 'fg3',
  mono: 'fg2',
  monoSm: 'fg2',
  bodySm: 'fg2',
  rowSub: 'fg2',
  credit: 'fg3',
}

export const toneColor = (p: Palette, tone: Tone) => p[tone]

export function T({
  role = 'body',
  tone,
  tnum,
  style,
  ...props
}: Omit<TextProps, 'role'> & { role?: Role; tone?: Tone; tnum?: boolean }) {
  const p = useEmber()
  return (
    <Text
      // Credits fill the column (balanced breaks made two-line credits narrow, You review #16); their
      // ages are glued by no-break spaces, so "now" never sits alone. iOS pushes a short last line out.
      {...(role === 'credit' ? { textBreakStrategy: 'highQuality', lineBreakStrategyIOS: 'push-out' } as const : null)}
      {...props}
      style={[
        ROLES[role],
        { color: p[tone ?? ROLE_TONE[role] ?? 'fg'] },
        tnum ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  )
}
