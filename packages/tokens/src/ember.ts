// Generated from context/design/kanjo/DESIGN.md by packages/tokens/scripts/build.mjs. Do not edit.

export const themes = {
  "dark": {
    "surface": "#111110",
    "raised": "#1A1917",
    "inset": "#24231F",
    "line": "#2B2A26",
    "fg": "#F4F2EC",
    "fg2": "#C9C6BD",
    "fg3": "#A3A097",
    "ember": "#F4F2EC",
    "emberInk": "#131311",
    "volt": "#10261B",
    "voltInk": "#7FCCA2",
    "up": "#7FCCA2",
    "down": "#F59585",
    "fail": "#F59585",
    "test": "#2B2416",
    "testInk": "#E9C98F",
    "state": "rgba(244, 242, 236, 0.08)",
    "glowEmber": "transparent 0%, transparent 100%",
    "glowVolt": "transparent 0%, transparent 100%",
    "glowOpacity": 0,
    "grainOpacity": 0,
    "cardShadow": "none"
  },
  "light": {
    "surface": "#FFFFFF",
    "raised": "#FFFFFF",
    "inset": "#F5F4F0",
    "line": "#E6E5DF",
    "fg": "#131311",
    "fg2": "#55534A",
    "fg3": "#686761",
    "ember": "#131311",
    "emberInk": "#FFFFFF",
    "volt": "#E5F4E9",
    "voltInk": "#116843",
    "up": "#116843",
    "down": "#B42318",
    "fail": "#B42318",
    "test": "#F4EBD8",
    "testInk": "#7A4A08",
    "state": "rgba(19, 19, 17, 0.06)",
    "glowEmber": "transparent 0%, transparent 100%",
    "glowVolt": "transparent 0%, transparent 100%",
    "glowOpacity": 0,
    "grainOpacity": 0,
    "cardShadow": "0 1px 3px rgba(23, 22, 14, 0.04), 0 30px 60px -24px rgba(24, 21, 9, 0.19)"
  }
} as const

export const fixed = {
  "qr": "#FFFFFF"
} as const

export const glow = {
  "shapePhone": "closest-side",
  "shapeDesk": "closest-side"
} as const

export const type = {
  "display": {
    "family": "sans",
    "size": 68,
    "weight": 500,
    "lineHeight": 69.36,
    "letterSpacing": -2.04,
    "letterSpacingEm": -0.03
  },
  "section": {
    "family": "sans",
    "size": 44,
    "weight": 400,
    "lineHeight": 46.64,
    "letterSpacing": -1.1,
    "letterSpacingEm": -0.025
  },
  "amountDisplay": {
    "family": "sans",
    "size": 72,
    "weight": 500,
    "lineHeight": 72,
    "letterSpacing": -2.52,
    "letterSpacingEm": -0.035,
    "tabular": true
  },
  "amountDisplaySm": {
    "family": "sans",
    "size": 56,
    "weight": 500,
    "lineHeight": 56,
    "letterSpacing": -1.68,
    "letterSpacingEm": -0.03,
    "tabular": true
  },
  "amountCompact": {
    "family": "sans",
    "size": 40,
    "weight": 500,
    "lineHeight": 42,
    "letterSpacing": -1.2,
    "letterSpacingEm": -0.03,
    "tabular": true
  },
  "amountCompactLg": {
    "family": "sans",
    "size": 64,
    "weight": 500,
    "lineHeight": 64,
    "letterSpacing": -2.24,
    "letterSpacingEm": -0.035,
    "tabular": true
  },
  "amountEntryShort": {
    "family": "sans",
    "size": 48,
    "weight": 500,
    "lineHeight": 48,
    "letterSpacing": -1.44,
    "letterSpacingEm": -0.03,
    "tabular": true
  },
  "quoteValue": {
    "family": "sans",
    "size": 28,
    "weight": 500,
    "lineHeight": 32,
    "letterSpacing": -0.7,
    "letterSpacingEm": -0.025,
    "tabular": true
  },
  "headlineLg": {
    "family": "sans",
    "size": 32,
    "weight": 500,
    "lineHeight": 38,
    "letterSpacing": -0.8,
    "letterSpacingEm": -0.025
  },
  "headlineMd": {
    "family": "sans",
    "size": 26,
    "weight": 500,
    "lineHeight": 32,
    "letterSpacing": -0.52,
    "letterSpacingEm": -0.02
  },
  "headlineSm": {
    "family": "sans",
    "size": 22,
    "weight": 500,
    "lineHeight": 28,
    "letterSpacing": -0.33,
    "letterSpacingEm": -0.015
  },
  "titleInline": {
    "family": "sans",
    "size": 17,
    "weight": 500,
    "lineHeight": 22,
    "letterSpacing": -0.17,
    "letterSpacingEm": -0.01
  },
  "bodyMd": {
    "family": "sans",
    "size": 16,
    "weight": 400,
    "lineHeight": 24
  },
  "bodySm": {
    "family": "sans",
    "size": 15,
    "weight": 400,
    "lineHeight": 22
  },
  "rowTitle": {
    "family": "sans",
    "size": 15,
    "weight": 500,
    "lineHeight": 20
  },
  "rowSub": {
    "family": "sans",
    "size": 13,
    "weight": 400,
    "lineHeight": 18
  },
  "labelSm": {
    "family": "sans",
    "size": 13,
    "weight": 500,
    "lineHeight": 18,
    "letterSpacing": 0,
    "letterSpacingEm": 0
  },
  "monoMd": {
    "family": "mono",
    "size": 13,
    "weight": 400,
    "lineHeight": 18
  },
  "monoSm": {
    "family": "mono",
    "size": 12,
    "weight": 400,
    "lineHeight": 16
  },
  "button": {
    "family": "sans",
    "size": 16,
    "weight": 500,
    "lineHeight": 24,
    "letterSpacing": -0.08,
    "letterSpacingEm": -0.005
  },
  "credit": {
    "family": "sans",
    "size": 12,
    "weight": 400,
    "lineHeight": 16
  },
  "valueSm": {
    "family": "sans",
    "size": 14,
    "weight": 400,
    "lineHeight": 20
  },
  "chipLabel": {
    "family": "sans",
    "size": 14,
    "weight": 500
  },
  "initials": {
    "family": "sans",
    "size": 14,
    "weight": 600,
    "letterSpacing": 0.14,
    "letterSpacingEm": 0.01
  },
  "fxValue": {
    "family": "sans",
    "size": 18,
    "weight": 500,
    "letterSpacing": -0.18,
    "letterSpacingEm": -0.01
  }
} as const

export const radii = {
  "xs": 4,
  "sm": 10,
  "smPlus": 12,
  "md": 16,
  "mdPlus": 20,
  "lg": 28,
  "full": 999
} as const

export const spacing = {
  "2xs": 2,
  "xs": 4,
  "xsPlus": 6,
  "sm": 8,
  "smPlus": 10,
  "md": 12,
  "mdPlus": 14,
  "lg": 16,
  "lgPlus": 18,
  "xl": 24,
  "xlPlus": 28,
  "2xl": 32,
  "3xl": 40,
  "4xl": 56,
  "5xl": 64,
  "6xl": 96
} as const

export const gutters = {
  "xs": 16,
  "sm": 20,
  "md": 32,
  "lg": 48
} as const

export const motion = {
  "surfaceEnter": {
    "duration": 800,
    "delay": 0,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "surfaceEnterFollow": {
    "duration": 1000,
    "delay": 100,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "stateChange": {
    "duration": 250,
    "delay": 0,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "digitRoll": {
    "duration": 550,
    "delay": 0,
    "easing": "cubic-bezier(0.23, 1, 0.32, 1)"
  },
  "checkingBreathe": {
    "duration": 2400,
    "delay": 0,
    "easing": "ease-in-out"
  },
  "settle": {
    "duration": 900,
    "delay": 0,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "settleCheck": {
    "duration": 600,
    "delay": 150,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "quoteDrain": {
    "duration": 30000,
    "delay": 0,
    "easing": "linear"
  },
  "skeletonShimmer": {
    "duration": 1400,
    "delay": 0,
    "easing": "ease-in-out"
  },
  "spinner": {
    "duration": 1000,
    "delay": 0,
    "easing": "linear"
  }
} as const

/** The house curve, cubic-bezier(0.22, 1, 0.36, 1), for Reanimated's Easing.bezier. */
export const easeBezier = [0.22,1,0.36,1] as const

export const fonts = { sans: 'Google Sans Flex', mono: 'JetBrains Mono' } as const

export type ThemeName = keyof typeof themes
export type Theme = (typeof themes)[ThemeName]
export type TypeRole = keyof typeof type
