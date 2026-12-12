// Builds every Ember token file from context/design/DESIGN.md, the one source of the look.
//   node scripts/build.mjs          write the files
//   node scripts/build.mjs --check  fail if any committed file differs from what DESIGN.md gives (CI runs this)
//
// DESIGN.md lives in context/, which stays out of git. The inputs read from it are snapshotted to
// packages/tokens/design-source.json: with DESIGN.md present the build writes the snapshot and --check
// compares it too; without it (CI) the build reads the snapshot, so --check still catches hand edits.
//
// Outputs:
//   packages/tokens/src/ember.ts        colours, glow, type roles, radii, spacing, motion for both apps
//   packages/tokens/src/icons.ts        Phosphor regular paths for the icons the screens use
//   packages/tokens/src/flags.ts        circle-flags SVGs for the display currencies
//   apps/web/src/styles/tokens.css      fonts, theme variables (the board's names) and Tailwind's @theme inline
//   apps/mobile/src/tokens.css          Uniwind light/dark variables and @theme
//   apps/web/public/fonts/*.woff2       self-hosted variable fonts (latin and latin-ext)
//   apps/mobile/assets/fonts/*.ttf      static faces embedded by the expo-font plugin

import { createHash } from 'node:crypto'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const require = createRequire(import.meta.url)
const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..', '..')
const check = process.argv.includes('--check')

const ICONS = [
  'house', 'compass', 'scan', 'qr-code', 'clock-counter-clockwise', 'user-circle', 'arrow-left', 'x', 'bell',
  'eye', 'eye-slash', 'plus', 'paper-plane-tilt', 'hand-coins', 'arrow-down-left', 'arrow-up-right', 'dots-three',
  'dots-three-vertical', 'share-network', 'export', 'link', 'contactless-payment', 'flashlight', 'image',
  'clipboard-text', 'camera', 'camera-slash', 'star', 'bell-ringing', 'bell-slash', 'magnifying-glass', 'caret-right',
  'caret-left', 'caret-down', 'caret-up', 'info', 'shield-check', 'warning', 'warning-circle', 'check-circle',
  'x-circle', 'lock-simple', 'lock-simple-open', 'snowflake', 'coins', 'drop', 'users-three', 'clock', 'chart-line-up',
  'trend-up', 'trend-down', 'arrows-down-up', 'arrows-left-right', 'credit-card', 'bank', 'google-logo', 'apple-logo',
  'wallet', 'minus', 'backspace', 'globe', 'gear', 'question', 'sign-out', 'device-mobile', 'download-simple',
  'storefront', 'tag', 'receipt', 'arrow-clockwise', 'wifi-slash', 'copy', 'check', 'spinner-gap', 'seal-check', 'sun',
  'moon', 'arrow-square-out', 'key', 'arrow-down', 'arrow-up', 'hourglass-medium', 'pause', 'trash', 'pencil-simple',
  'note-pencil', 'calendar-blank', 'arrows-clockwise', 'lightning', 'plus-circle', 'circle-half', 'fingerprint', 'list',
  'squares-four', 'arrow-u-up-left', 'scales', 'basket', 'chart-pie-slice', 'link-break', 'plugs-connected',
]

// circle-flags names for each display currency (packages/domain CURRENCY_FLAG uses the same codes).
const FLAGS = ['us', 'eu', 'gb', 'ca', 'au', 'my', 'ng', 'ph']

const WEB_FONTS = [
  { from: '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2', to: 'apps/web/public/fonts/geist-latin.woff2' },
  { from: '@fontsource-variable/geist/files/geist-latin-ext-wght-normal.woff2', to: 'apps/web/public/fonts/geist-latin-ext.woff2' },
  { from: '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2', to: 'apps/web/public/fonts/jetbrains-mono-latin.woff2' },
  { from: '@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-normal.woff2', to: 'apps/web/public/fonts/jetbrains-mono-latin-ext.woff2' },
]

// Static faces: Android resolves fontFamily + fontWeight through the XML family the expo-font plugin writes;
// iOS reads family and weight from each file, so both platforms use fontFamily "Geist" with a numeric weight.
const NATIVE_FONTS = [
  { from: '@expo-google-fonts/geist/300Light/Geist_300Light.ttf', to: 'apps/mobile/assets/fonts/Geist-Light.ttf', family: 'Geist', weight: 300 },
  { from: '@expo-google-fonts/geist/400Regular/Geist_400Regular.ttf', to: 'apps/mobile/assets/fonts/Geist-Regular.ttf', family: 'Geist', weight: 400 },
  { from: '@expo-google-fonts/geist/500Medium/Geist_500Medium.ttf', to: 'apps/mobile/assets/fonts/Geist-Medium.ttf', family: 'Geist', weight: 500 },
  { from: '@expo-google-fonts/geist/600SemiBold/Geist_600SemiBold.ttf', to: 'apps/mobile/assets/fonts/Geist-SemiBold.ttf', family: 'Geist', weight: 600 },
  { from: '@expo-google-fonts/jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf', to: 'apps/mobile/assets/fonts/JetBrainsMono-Regular.ttf', family: 'JetBrains Mono', weight: 400 },
  { from: '@expo-google-fonts/jetbrains-mono/500Medium/JetBrainsMono_500Medium.ttf', to: 'apps/mobile/assets/fonts/JetBrainsMono-Medium.ttf', family: 'JetBrains Mono', weight: 500 },
]

// ---------- read DESIGN.md ----------

const designPath = join(root, 'context/design/DESIGN.md')
const snapshotPath = join(root, 'packages/tokens/design-source.json')
const design = await readFile(designPath, 'utf8').catch(() => null)

function frontMatter() {
  const fm = design.match(/^---\n([\s\S]*?)\n---\n/)
  if (!fm) throw new Error('DESIGN.md has no front matter')
  return parse(fm[1])
}

function glowTable() {
  const rows = {}
  for (const line of design.split('\n')) {
    const m = line.match(/^\| (Dark|Light) (ember|volt) \| [^|]* \| `([^`]+)` \|$/)
    if (m) rows[`${m[1].toLowerCase()}-${m[2]}`] = m[3].replace(/,(?=\S)/g, ', ')
  }
  for (const key of ['dark-ember', 'dark-volt', 'light-ember', 'light-volt']) {
    if (!rows[key]) throw new Error(`DESIGN.md glow table has no ${key} row`)
  }
  const shape = design.match(/phone `([^`]+)` \(top right\); desktop `([^`]+)` \(bottom left\)/)
  if (!shape) throw new Error('DESIGN.md glow table has no phone/desktop shapes')
  const lightOpacity = design.match(/\| Light ember \| same, at (\d+)% opacity/)
  const grain = design.match(/film-grain overlay \(SVG fractal noise, ([\d.]+)% in dark and ([\d.]+)% in light/)
  const shadow = design.match(/Light raised cards use `([^`]+)`/)
  if (!lightOpacity || !grain || !shadow) throw new Error('DESIGN.md elevation section changed shape')
  return {
    stops: rows,
    shapePhone: shape[1],
    shapeDesk: shape[2],
    lightOpacity: Number(lightOpacity[1]) / 100,
    grain: { dark: Number(grain[1]) / 100, light: Number(grain[2]) / 100 },
    lightCardShadow: shadow[1],
  }
}
const { spec, elevation } = design
  ? { spec: frontMatter(), elevation: glowTable() }
  : JSON.parse(await readFile(snapshotPath, 'utf8'))
const snapshot = `${JSON.stringify({ spec, elevation }, null, 2)}\n`

const px = (v) => Number(String(v).replace('px', ''))
const ms = (v) => Number(String(v).replace('ms', ''))
const alpha = (rgba) => Number(rgba.match(/,\s*([\d.]+)\)$/)[1])

// The state layer (pressed fill) is the text colour at 8% in dark and 6% in light, as on the board.
function stateLayer(onSurface, a) {
  const hex = onSurface.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function theme(name) {
  const c = spec.colors[name]
  return {
    surface: c.surface,
    raised: c['surface-raised'],
    inset: c['surface-inset'],
    line: c.outline,
    fg: c['on-surface'],
    fg2: c['on-surface-variant'],
    fg3: c['on-surface-muted'],
    ember: c.primary,
    up: c.up,
    down: c.down,
    fail: c.error,
    state: stateLayer(c['on-surface'], name === 'dark' ? 0.08 : 0.06),
    glowEmber: elevation.stops[`${name}-ember`],
    glowVolt: elevation.stops[`${name}-volt`],
    glowOpacity: name === 'dark' ? 1 : elevation.lightOpacity,
    grainOpacity: elevation.grain[name],
    cardShadow: name === 'dark' ? 'none' : elevation.lightCardShadow,
  }
}

const themes = { dark: theme('dark'), light: theme('light') }
const fixed = {
  emberInk: spec.colors['on-primary'],
  volt: spec.colors.settled,
  voltInk: spec.colors['on-settled'],
  qr: spec.colors['qr-background'],
}

function typeRole(t) {
  const size = px(t.fontSize)
  const lh = t.lineHeight === undefined ? undefined : String(t.lineHeight).endsWith('px') ? px(t.lineHeight) : Math.round(Number(t.lineHeight) * size * 100) / 100
  const ls = t.letterSpacing === undefined ? undefined : Math.round(parseFloat(t.letterSpacing) * size * 100) / 100
  return {
    family: t.fontFamily === 'JetBrains Mono' ? 'mono' : 'sans',
    size,
    weight: Number(t.fontWeight),
    ...(lh === undefined ? {} : { lineHeight: lh }),
    ...(ls === undefined ? {} : { letterSpacing: ls, letterSpacingEm: parseFloat(t.letterSpacing) }),
    ...(t.fontFeature ? { tabular: true } : {}),
  }
}
const type = Object.fromEntries(Object.entries(spec.typography).map(([k, v]) => [k, typeRole(v)]))
const radii = Object.fromEntries(Object.entries(spec.rounded).map(([k, v]) => [k, px(v)]))
const { gutter, ...spaceRest } = spec.spacing
const spacing = Object.fromEntries(Object.entries(spaceRest).map(([k, v]) => [k, px(v)]))
const gutters = Object.fromEntries(Object.entries(gutter).map(([k, v]) => [k, px(v)]))
const motion = Object.fromEntries(
  Object.entries(spec.motion).map(([k, v]) => [k, { duration: ms(v.duration), delay: ms(v.delay), easing: v.timingFunction }]),
)
const ease = spec.motion['surface-enter'].timingFunction
const bezier = ease.match(/cubic-bezier\(([^)]+)\)/)[1].split(',').map(Number)

// ---------- ember.ts ----------

const camel = (s) => s.replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase())
const camelKeys = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [camel(k), v]))

const emberTs = `// Generated from context/design/DESIGN.md by packages/tokens/scripts/build.mjs. Do not edit.

export const themes = ${JSON.stringify(themes, null, 2)} as const

export const fixed = ${JSON.stringify(fixed, null, 2)} as const

export const glow = ${JSON.stringify({ shapePhone: elevation.shapePhone, shapeDesk: elevation.shapeDesk }, null, 2)} as const

export const type = ${JSON.stringify(camelKeys(type), null, 2)} as const

export const radii = ${JSON.stringify(camelKeys(radii), null, 2)} as const

export const spacing = ${JSON.stringify(camelKeys(spacing), null, 2)} as const

export const gutters = ${JSON.stringify(gutters, null, 2)} as const

export const motion = ${JSON.stringify(camelKeys(motion), null, 2)} as const

/** The house curve, cubic-bezier(${bezier.join(', ')}), for Reanimated's Easing.bezier. */
export const easeBezier = ${JSON.stringify(bezier)} as const

export const fonts = { sans: 'Geist', mono: 'JetBrains Mono' } as const

export type ThemeName = keyof typeof themes
export type Theme = (typeof themes)[ThemeName]
export type TypeRole = keyof typeof type
`

// ---------- icons.ts and flags.ts ----------

async function iconPath(name) {
  const svg = await readFile(require.resolve(`@phosphor-icons/core/assets/regular/${name}.svg`), 'utf8')
  const paths = [...svg.matchAll(/<path d="([^"]+)"\/>/g)].map((m) => m[1])
  const body = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
  if (paths.length !== 1 || body !== `<path d="${paths[0]}"/>`) throw new Error(`Phosphor ${name} is not a single path`)
  return paths[0]
}
const icons = {}
for (const name of [...new Set(ICONS)].sort()) icons[name] = await iconPath(name)

const iconsTs = `// Generated from @phosphor-icons/core (regular, MIT) by packages/tokens/scripts/build.mjs. Do not edit.
// Each icon is one path on a 256 × 256 grid, drawn with fill="currentColor".

export const ICON_VIEWBOX = '0 0 256 256'

export const ICON_PATHS = {
${Object.entries(icons).map(([k, d]) => `  ${JSON.stringify(k)}: ${JSON.stringify(d)},`).join('\n')}
} as const

export type IconName = keyof typeof ICON_PATHS
`

const flags = {}
for (const code of FLAGS) {
  flags[code] = (await readFile(join(here, '..', 'vendor/circle-flags/flags', `${code}.svg`), 'utf8')).trim()
}
const flagsTs = `// Generated from circle-flags v2.9.0 (MIT, vendor/circle-flags) by packages/tokens/scripts/build.mjs. Do not edit.

export const FLAG_SVGS = {
${Object.entries(flags).map(([k, svg]) => `  ${k}: ${JSON.stringify(svg)},`).join('\n')}
} as const

export type FlagCode = keyof typeof FLAG_SVGS
`

// ---------- web CSS ----------

const webVars = (t) => `  --bg: ${t.surface};
  --raised: ${t.raised};
  --inset: ${t.inset};
  --line: ${t.line};
  --text: ${t.fg};
  --text-2: ${t.fg2};
  --text-3: ${t.fg3};
  --ember: ${t.ember};
  --up: ${t.up};
  --down: ${t.down};
  --fail: ${t.fail};
  --state-layer: ${t.state};
  --card-shadow: ${t.cardShadow};
  --glow-ember: ${t.glowEmber};
  --glow-volt: ${t.glowVolt};
  --glow-opacity: ${t.glowOpacity};
  --grain-opacity: ${t.grainOpacity};`

const latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
const latinExt = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'
const face = (family, file, weights, range) =>
  `@font-face { font-family: "${family}"; src: url("/fonts/${file}") format("woff2"); font-weight: ${weights}; font-style: normal; font-display: swap; unicode-range: ${range}; }`

const radiusVars = Object.entries(radii).map(([k, v]) => `  --radius-${k}: ${v}px;`).join('\n')

const webCss = `/* Generated from context/design/DESIGN.md by packages/tokens/scripts/build.mjs. Do not edit.
   Variable names match the board (preview/app/public/css/ember.css), so its component CSS ports as written. */

${face('Geist', 'geist-latin.woff2', '100 900', latin)}
${face('Geist', 'geist-latin-ext.woff2', '100 900', latinExt)}
${face('JetBrains Mono', 'jetbrains-mono-latin.woff2', '100 800', latin)}
${face('JetBrains Mono', 'jetbrains-mono-latin-ext.woff2', '100 800', latinExt)}

:root {
  --ease: ${ease};
  --rise: 8px;
  --gutter: ${gutters.sm}px;
  --radius-card: ${radii.lg}px;
  --radius-row: ${radii.md}px;
  --radius-handoff: ${radii['md-plus']}px;
  --radius-qr: ${radii['sm-plus']}px;
  --ember-ink: ${fixed.emberInk};
  --volt: ${fixed.volt};
  --volt-ink: ${fixed.voltInk};
  --qr-bg: ${fixed.qr};
  --glow-shape: ${elevation.shapePhone};
  --glow-shape-desk: ${elevation.shapeDesk};
  --top-h: 0px;
  --bottom-h: 0px;
}

:root, [data-theme="dark"] {
  color-scheme: dark;
${webVars(themes.dark)}
}

[data-theme="light"] {
  color-scheme: light;
${webVars(themes.light)}
}

@theme inline {
  --color-*: initial;
  --color-transparent: transparent;
  --color-current: currentColor;
  --color-surface: var(--bg);
  --color-raised: var(--raised);
  --color-inset: var(--inset);
  --color-line: var(--line);
  --color-fg: var(--text);
  --color-fg-2: var(--text-2);
  --color-fg-3: var(--text-3);
  --color-ember: var(--ember);
  --color-ember-ink: var(--ember-ink);
  --color-volt: var(--volt);
  --color-volt-ink: var(--volt-ink);
  --color-up: var(--up);
  --color-down: var(--down);
  --color-fail: var(--fail);
  --font-sans: "Geist", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;
  --breakpoint-*: initial;
  --breakpoint-tablet: 810px;
  --breakpoint-desk: 1200px;
  --ease-ember: var(--ease);
${radiusVars}
}
`

// ---------- native CSS (Uniwind) ----------

const nativeVars = (t, indent) =>
  [
    ['surface', t.surface], ['raised', t.raised], ['inset', t.inset], ['line', t.line],
    ['fg', t.fg], ['fg-2', t.fg2], ['fg-3', t.fg3], ['ember', t.ember],
    ['up', t.up], ['down', t.down], ['fail', t.fail], ['state', t.state],
  ].map(([k, v]) => `${indent}--color-${k}: ${v};`).join('\n')

const nativeCss = `/* Generated from context/design/DESIGN.md by packages/tokens/scripts/build.mjs. Do not edit.
   Theme colours switch with Uniwind.setTheme('light' | 'dark' | 'system'); type roles live in src/tokens (ember.ts). */

@theme {
  --color-*: initial;
  --color-transparent: transparent;
  --color-ember-ink: ${fixed.emberInk};
  --color-volt: ${fixed.volt};
  --color-volt-ink: ${fixed.voltInk};
  --color-qr: ${fixed.qr};
  --font-sans: 'Geist';
  --font-mono: 'JetBrains Mono';
${radiusVars}
}

@layer theme {
  :root {
    @variant dark {
${nativeVars(themes.dark, '      ')}
    }
    @variant light {
${nativeVars(themes.light, '      ')}
    }
  }
}
`

// ---------- write or check ----------

const outputs = [
  ['packages/tokens/design-source.json', snapshot],
  ['packages/tokens/src/ember.ts', emberTs],
  ['packages/tokens/src/icons.ts', iconsTs],
  ['packages/tokens/src/flags.ts', flagsTs],
  ['apps/web/src/styles/tokens.css', webCss],
  ['apps/mobile/src/tokens.css', nativeCss],
]
const binaries = [...WEB_FONTS, ...NATIVE_FONTS].map((f) => [f.to, require.resolve(f.from)])

const sha = (buf) => createHash('sha256').update(buf).digest('hex')
const drift = []

for (const [file, text] of outputs) {
  const path = join(root, file)
  if (check) {
    const current = await readFile(path, 'utf8').catch(() => null)
    if (current !== text) drift.push(file)
  } else {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, text)
  }
}
for (const [file, source] of binaries) {
  const path = join(root, file)
  const want = await readFile(source)
  if (check) {
    const current = await readFile(path).catch(() => null)
    if (!current || sha(current) !== sha(want)) drift.push(file)
  } else {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, want)
  }
}

if (check) {
  if (drift.length) {
    console.error(`Token files differ from DESIGN.md; run npm run tokens -w @kanjo/tokens:\n  ${drift.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`Tokens match ${relative(root, design ? designPath : snapshotPath)} (${outputs.length + binaries.length} files).`)
} else {
  console.log(`Wrote ${outputs.length + binaries.length} files from ${relative(root, design ? designPath : snapshotPath)}.`)
}

// The expo-font plugin entry for app.json, printed so it can be checked against the app config.
export const expoFontPlugin = {
  android: {
    fonts: ['Geist', 'JetBrains Mono'].map((family) => ({
      fontFamily: family,
      fontDefinitions: NATIVE_FONTS.filter((f) => f.family === family).map((f) => ({
        path: `./${relative(join(root, 'apps/mobile'), join(root, f.to))}`,
        weight: f.weight,
      })),
    })),
  },
  ios: { fonts: NATIVE_FONTS.map((f) => `./${relative(join(root, 'apps/mobile'), join(root, f.to))}`) },
}
if (process.argv.includes('--print-expo-font')) console.log(JSON.stringify(expoFontPlugin, null, 2))
