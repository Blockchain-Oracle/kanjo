// Generated from context/design/DESIGN.md by packages/tokens/scripts/build.mjs. Do not edit.

export const themes = {
  "dark": {
    "surface": "#050505",
    "raised": "#111111",
    "inset": "#1A1A1A",
    "line": "rgba(255, 255, 255, 0.08)",
    "fg": "#F5F3EC",
    "fg2": "rgba(245, 243, 236, 0.62)",
    "fg3": "rgba(245, 243, 236, 0.48)",
    "ember": "#FF6A12",
    "up": "#3DDC84",
    "down": "#FF5A4E",
    "fail": "#FF5A4E",
    "state": "rgba(245, 243, 236, 0.08)",
    "glowEmber": "#FF6A12 0%, #F2470C 18%, #C4240B 36%, #6E1007 55%, rgba(30, 4, 2, .6) 70%, transparent 82%",
    "glowVolt": "#DAFC32 0%, #B5E21C 18%, #7FA80E 36%, #3C5206 55%, rgba(20, 26, 2, .6) 70%, transparent 82%",
    "glowOpacity": 1,
    "grainOpacity": 0.07,
    "cardShadow": "none"
  },
  "light": {
    "surface": "#FAFAF7",
    "raised": "#FFFFFF",
    "inset": "#F2F1EC",
    "line": "rgba(10, 10, 10, 0.08)",
    "fg": "#0B0B0B",
    "fg2": "rgba(11, 11, 11, 0.68)",
    "fg3": "rgba(11, 11, 11, 0.57)",
    "ember": "#F45500",
    "up": "#0E7F3F",
    "down": "#D92D20",
    "fail": "#D92D20",
    "state": "rgba(11, 11, 11, 0.06)",
    "glowEmber": "#FF6A12 0%, #FF8A3D 22%, rgba(255, 150, 80, .45) 44%, rgba(255, 190, 140, .16) 64%, transparent 80%",
    "glowVolt": "#DAFC32 0%, #E2FD5C 22%, rgba(226, 253, 92, .5) 44%, rgba(236, 253, 150, .18) 64%, transparent 80%",
    "glowOpacity": 0.6,
    "grainOpacity": 0.035,
    "cardShadow": "0 1px 2px rgba(0,0,0,.06), 0 2px 4px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.06)"
  }
} as const

export const fixed = {
  "emberInk": "#160700",
  "volt": "#DAFC32",
  "voltInk": "#0E1400",
  "qr": "#FFFFFF"
} as const

export const glow = {
  "shapePhone": "125% 58% at 96% -6%",
  "shapeDesk": "82% 100% at -8% 112%"
} as const

export const type = {
  "amountDisplay": {
    "family": "sans",
    "size": 176,
    "weight": 300,
    "lineHeight": 161.92,
    "letterSpacing": -8.8,
    "letterSpacingEm": -0.05,
    "tabular": true
  },
  "amountDisplaySm": {
    "family": "sans",
    "size": 84,
    "weight": 300,
    "lineHeight": 77.28,
    "letterSpacing": -4.2,
    "letterSpacingEm": -0.05,
    "tabular": true
  },
  "headlineLg": {
    "family": "sans",
    "size": 34,
    "weight": 500,
    "lineHeight": 40,
    "letterSpacing": -0.68,
    "letterSpacingEm": -0.02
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
    "letterSpacing": -0.44,
    "letterSpacingEm": -0.02
  },
  "titleInline": {
    "family": "sans",
    "size": 17,
    "weight": 500,
    "lineHeight": 22,
    "letterSpacing": -0.17,
    "letterSpacingEm": -0.01
  },
  "amountCompact": {
    "family": "sans",
    "size": 56,
    "weight": 300,
    "lineHeight": 51.52,
    "letterSpacing": -2.8,
    "letterSpacingEm": -0.05,
    "tabular": true
  },
  "amountCompactLg": {
    "family": "sans",
    "size": 96,
    "weight": 300,
    "lineHeight": 88.32,
    "letterSpacing": -4.8,
    "letterSpacingEm": -0.05,
    "tabular": true
  },
  "amountEntryShort": {
    "family": "sans",
    "size": 60,
    "weight": 300,
    "lineHeight": 55.2,
    "letterSpacing": -3,
    "letterSpacingEm": -0.05,
    "tabular": true
  },
  "quoteValue": {
    "family": "sans",
    "size": 30,
    "weight": 400,
    "lineHeight": 34,
    "letterSpacing": -0.9,
    "letterSpacingEm": -0.03,
    "tabular": true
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
    "family": "mono",
    "size": 11,
    "weight": 400,
    "lineHeight": 14,
    "letterSpacing": 1.32,
    "letterSpacingEm": 0.12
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
    "letterSpacing": -0.16,
    "letterSpacingEm": -0.01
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
    "letterSpacing": 0.28,
    "letterSpacingEm": 0.02
  },
  "fxValue": {
    "family": "sans",
    "size": 18,
    "weight": 400,
    "letterSpacing": -0.18,
    "letterSpacingEm": -0.01
  }
} as const

export const radii = {
  "xs": 2,
  "sm": 6,
  "smPlus": 10,
  "md": 18,
  "mdPlus": 22,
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
    "duration": 800,
    "delay": 100,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "stateChange": {
    "duration": 250,
    "delay": 0,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
  },
  "digitRoll": {
    "duration": 350,
    "delay": 0,
    "easing": "cubic-bezier(0.22, 1, 0.36, 1)"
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

export const fonts = { sans: 'Geist', mono: 'JetBrains Mono' } as const

export type ThemeName = keyof typeof themes
export type Theme = (typeof themes)[ThemeName]
export type TypeRole = keyof typeof type
