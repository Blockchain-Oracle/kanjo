/**
 * Ember on native: the palette for the theme showing now, from the tokens DESIGN.md generates
 * (`@kanjo/tokens`), plus the colour mixes the board's CSS writes with `color-mix`.
 */
import { fixed, themes, type ThemeName } from '@kanjo/tokens'
import { createContext, useContext } from 'react'

export type Palette = (typeof themes)[ThemeName] & typeof fixed & { name: ThemeName }

export const palette = (name: ThemeName): Palette => ({ ...themes[name], ...fixed, name })

export const ThemeContext = createContext<Palette>(palette('dark'))

/** The palette for the theme showing now. */
export const useEmber = () => useContext(ThemeContext)

/** `color-mix(in srgb, <color> <percent>%, transparent)`: the colour at that opacity. */
export function mix(color: string, percent: number) {
  const alpha = percent / 100
  const hex = /^#([0-9a-f]{6})$/i.exec(color)
  if (hex) {
    const n = parseInt(hex[1], 16)
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
  }
  const rgba = /^rgba?\(([^,]+),([^,]+),([^,)]+)(?:,([^)]+))?\)$/.exec(color.replace(/\s/g, ''))
  if (rgba) return `rgba(${rgba[1]}, ${rgba[2]}, ${rgba[3]}, ${Number(rgba[4] ?? 1) * alpha})`
  return color
}

/** The house curve, for Reanimated and Animated timing. */
export const EASE = [0.22, 1, 0.36, 1] as const
