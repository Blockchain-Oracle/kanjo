import {
  COINGECKO_CREDIT_URL,
  GECKOTERMINAL_CREDIT_URL,
  ago,
  amountParts,
  change as changeText,
  initials,
  shortAddress,
  type ClusterId,
  type FiatCurrency,
} from '@kanjo/domain'
import type { PayMarkName } from '@kanjo/tokens'
import * as Clipboard from 'expo-clipboard'
import { router, type Href } from 'expo-router'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useReducedMotion } from 'react-native-reanimated'
import {
  Animated,
  Easing,
  Image,
  Linking,
  Pressable,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native'

import { imageUrl } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { EASE, mix, useEmber } from '@/lib/theme'

import { Icon, PayMarks, type IconName } from './marks'
import { FACE, T } from './text'

/** The four tabs live once, under every pushed screen: going to one goes back to it, never stacks another. */
const TAB_PATHS = new Set(['/', '/get-paid', '/explore', '/activity', '/you'])
export const go = (href: Href) =>
  typeof href === 'string' && TAB_PATHS.has(href) ? router.dismissTo(href) : router.push(href)

// ---------- layout ----------

export function Stack({
  gap = 16,
  children,
  style,
}: {
  gap?: number
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return <View style={[{ gap }, style]}>{children}</View>
}

export function Spread({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, style]}>
      {children}
    </View>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  return (
    <View
      style={[
        {
          backgroundColor: p.raised,
          borderRadius: compact ? 22 : 28,
          padding: compact ? 16 : 22,
          gap: 14,
          boxShadow: p.name === 'light' ? p.cardShadow : undefined,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}

export function Inset({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = useEmber()
  const compact = useWindowDimensions().width < 360
  return (
    <View style={[{ backgroundColor: p.inset, borderRadius: 18, padding: compact ? 12 : 16, gap: 8 }, style]}>
      {children}
    </View>
  )
}

// ---------- text pieces ----------

export function Label({ children }: { children: ReactNode }) {
  return <T role="label">{children}</T>
}

/** An address inside a label: the label is in capitals, a base58 address never is (test funds #5). */
export function KeepCase({ children }: { children: ReactNode }) {
  return (
    <T role="label" style={{ textTransform: 'none', letterSpacing: 0.22 }}>
      {children}
    </T>
  )
}

export function SectionHead({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}
    >
      <T role="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {title}
      </T>
      {action}
    </View>
  )
}

export function SeeAll({ text = 'See all', href }: { text?: string; href: Href }) {
  const p = useEmber()
  return (
    <TextButton onPress={() => go(href)} color={p.fg2} style={{ paddingRight: 0 }}>
      {text}
      <Icon name="caret-right" size={14} color={p.fg2} />
    </TextButton>
  )
}

export function Change({ value, locale }: { value: number | null | undefined; locale: string }) {
  const p = useEmber()
  const result = changeText(value, locale)
  if (!result)
    return (
      <T role="rowSub" tone="fg3">
        No change data
      </T>
    )
  const color = result.direction === 'up' ? p.up : p.down
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }} accessibilityLabel={result.label}>
      <Icon name={result.direction === 'up' ? 'arrow-up' : 'arrow-down'} size={14} color={color} />
      <T role="rowSub" style={{ color }} tnum>
        {result.text}
      </T>
    </View>
  )
}

// ---------- the amount ----------

export function amountSize(length: number, width: number, inset = 0) {
  const compact = width < 360
  const step = length > 10 ? (compact ? 28 : 33) : length > 7 ? (compact ? 37 : 43) : compact ? 46 : 54
  const available = Math.min(560, width - (compact ? 28 : 40)) - inset
  // The widest digit in the bundled medium face is 0.651 em. Leave room for the input caret.
  return Math.min(step, Math.max(12, Math.floor(available / (Math.max(1, length) * 0.675))))
}

/** Keep the fractional digits high on the line, including comma-decimal currencies. */
export function MoneyDisplay({
  text,
  center = false,
  decimals = '',
  label,
  selectable = false,
}: {
  text: string
  selectable?: boolean
  center?: boolean
  decimals?: string
  label?: string
}) {
  const { width } = useWindowDimensions()
  const [measured, measure] = useState(0)
  const full = Math.min(560, width - (width < 360 ? 28 : 40))
  const size = amountSize(text.length + decimals.length, width, measured ? Math.max(0, full - measured) : 0)
  return (
    <View
      onLayout={(e) => measure(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={label ?? text + decimals}
      style={{
        alignSelf: 'stretch',
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: center ? 'center' : 'flex-start',
        maxWidth: '100%',
      }}
    >
      <T
        role="titleLg"
        selectable={selectable}
        tnum
        numberOfLines={1}
        style={{ flexShrink: 1, fontSize: size, lineHeight: Math.ceil(size * 1.08), letterSpacing: -0.05 * size }}
      >
        {text}
      </T>
      {decimals ? (
        <T
          role="titleLg"
          tnum
          style={{
            fontSize: size * 0.61,
            lineHeight: Math.ceil(size * 0.69),
            letterSpacing: -0.03 * size,
            marginTop: 0.05 * size,
          }}
        >
          {decimals}
        </T>
      ) : null}
    </View>
  )
}

export function Amount({
  value,
  currency,
  locale,
  hidden = false,
  ariaPrefix = '',
}: {
  value: number | null
  currency: FiatCurrency
  locale: string
  hidden?: boolean
  ariaPrefix?: string
}) {
  if (hidden) return <MoneyDisplay text="••••" label="Balance hidden" />
  if (value == null) return <MoneyDisplay text="Unavailable" label={ariaPrefix + 'unavailable'} />
  const parts = amountParts(value, { currency, locale })
  return <RollingAmount text={parts.symbol + parts.whole} decimals={parts.decimals} label={ariaPrefix + parts.label} />
}

type Figure = { text: string; decimals: string; label: string }

// Hidden and unavailable amounts bypass this component so the previous balance disappears immediately.
function RollingAmount(figure: Figure) {
  const reduced = useReducedMotion()
  const last = useRef(figure)
  const [previous, setPrevious] = useState<Figure>()
  const [progress] = useState(() => new Animated.Value(1))
  const { text, decimals, label } = figure
  useLayoutEffect(() => {
    const prior = last.current
    last.current = { text, decimals, label }
    if (reduced || prior.label === label) return
    setPrevious(prior)
    progress.setValue(0)
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 550,
      easing: Easing.bezier(...EASE),
      useNativeDriver: true,
    })
    animation.start(({ finished }) => {
      if (finished) setPrevious(undefined)
    })
    return () => animation.stop()
  }, [text, decimals, label, reduced, progress])
  const offset = (from: number, to: number) => progress.interpolate({ inputRange: [0, 1], outputRange: [from, to] })
  return (
    <View style={{ overflow: 'hidden' }}>
      {previous && (
        <Animated.View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ position: 'absolute', left: 0, right: 0, transform: [{ translateY: offset(0, -64) }] }}
        >
          <MoneyDisplay {...previous} />
        </Animated.View>
      )}
      <Animated.View style={{ transform: [{ translateY: offset(64, 0) }] }}>
        <MoneyDisplay {...figure} />
      </Animated.View>
    </View>
  )
}

// ---------- chips, avatars, logos ----------

export function Chip({
  children,
  glyph,
  style,
  tone,
}: {
  children: ReactNode
  glyph?: IconName
  style?: StyleProp<ViewStyle>
  tone?: 'test' | 'paid'
}) {
  const p = useEmber()
  const color = tone === 'test' ? p.testInk : tone === 'paid' ? p.voltInk : p.fg
  return (
    <View
      style={[
        {
          maxWidth: '100%',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 4,
          paddingLeft: glyph ? 8 : 10,
          paddingRight: 10,
          borderRadius: 999,
          backgroundColor: tone === 'test' ? p.test : tone === 'paid' ? p.volt : p.inset,
        },
        style,
      ]}
    >
      {glyph ? <Icon name={glyph} size={14} color={color} /> : null}
      <T role="label" style={{ color, flexShrink: 1 }}>
        {children}
      </T>
    </View>
  )
}

export function ClusterChip({ cluster, short = false }: { cluster: ClusterId; short?: boolean }) {
  return cluster === 'devnet' ? (
    <Chip tone="test">Test money</Chip>
  ) : (
    <Chip>{short ? 'Mainnet' : 'Solana Mainnet'}</Chip>
  )
}

export function Avatar({
  address,
  size = 44,
  neutral = false,
}: {
  address: string | null
  size?: number
  neutral?: boolean
}) {
  const p = useEmber()
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: neutral ? p.inset : p.ember,
      }}
    >
      {neutral ? (
        <Icon name="wallet" size={size <= 32 ? 14 : 20} />
      ) : (
        <T style={{ fontFamily: FACE[600], fontSize: size <= 32 ? 12 : 14, letterSpacing: 0.28, color: p.emberInk }}>
          {initials(address)}
        </T>
      )}
    </View>
  )
}

/** A token logo through the image proxy, or the token's initial (never a generic icon or dot). */
export function Logo({ src, symbol, size = 40 }: { src: string | null | undefined; symbol: string; size?: number }) {
  const p = useEmber()
  const url = imageUrl(src)
  const [failed, setFailed] = useState<string | null>(null)
  if (!url || failed === url) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: 999,
          backgroundColor: p.inset,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <T style={{ fontFamily: FACE[600], fontSize: 13, color: p.fg2 }}>{symbol.slice(0, 1).toUpperCase()}</T>
      </View>
    )
  }
  return (
    <Image
      source={{ uri: url }}
      onError={() => setFailed(url)}
      style={{ width: size, height: size, borderRadius: 999, backgroundColor: p.inset }}
      accessibilityIgnoresInvertColors
    />
  )
}

// ---------- buttons ----------

type ButtonKind = 'primary' | 'secondary' | 'tonal'

export function Button({
  children,
  kind = 'primary',
  small = false,
  glyph,
  trailing,
  onInset = false,
  busy = false,
  disabled = false,
  onPress,
  href,
  style,
  label,
}: {
  children: ReactNode
  kind?: ButtonKind
  small?: boolean
  glyph?: IconName
  trailing?: IconName
  onInset?: boolean
  busy?: boolean
  disabled?: boolean
  onPress?: () => void
  href?: Href
  style?: StyleProp<ViewStyle>
  label?: string
}) {
  const p = useEmber()
  const off = disabled || busy
  const items = Array.isArray(children) ? children : [children]
  const plain = items.every(
    (child) => child == null || typeof child === 'boolean' || typeof child === 'string' || typeof child === 'number',
  )
  const raisedTonal = kind === 'tonal' && onInset && !off
  const bg = off
    ? p.inset
    : kind === 'primary'
      ? p.ember
      : raisedTonal
        ? p.raised
        : kind === 'tonal'
          ? p.inset
          : 'transparent'
  const fg = off ? p.fg3 : kind === 'primary' ? p.emberInk : p.fg
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={href ? () => go(href) : onPress}
      style={({ pressed }) => [
        {
          minHeight: small ? 48 : 50,
          maxWidth: '100%',
          paddingVertical: 8,
          paddingHorizontal: small ? 12 : 16,
          borderRadius: 999,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          alignSelf: small ? 'flex-start' : 'stretch',
          transform: [{ scale: pressed && !off ? 0.99 : 1 }],
        },
        (kind === 'secondary' && !off) || raisedTonal ? { borderWidth: 1, borderColor: p.line } : null,
        style,
      ]}
    >
      {busy ? <Icon name="spinner-gap" spin color={fg} /> : glyph ? <Icon name={glyph} color={fg} /> : null}
      {plain ? (
        <T role={small ? 'buttonSm' : 'button'} style={{ color: fg, flexShrink: 1, textAlign: 'center' }}>
          {items.filter((item) => typeof item !== 'boolean').join('')}
        </T>
      ) : (
        children
      )}
      {trailing ? <Icon name={trailing} color={fg} /> : null}
    </Pressable>
  )
}

export function IconButton({
  glyph,
  label,
  onPress,
  size = 22,
  style,
}: {
  glyph: IconName
  label: string
  onPress: () => void
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          width: 44,
          height: 44,
          borderRadius: 999,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? p.state : 'transparent',
        },
        style,
      ]}
    >
      <Icon name={glyph} size={size} />
    </Pressable>
  )
}

export function TextButton({
  children,
  onPress,
  color,
  style,
  label,
}: {
  children: ReactNode
  onPress: () => void
  color?: string
  style?: StyleProp<ViewStyle>
  label?: string
}) {
  const p = useEmber()
  const items = Array.isArray(children) ? children : [children]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        {
          minHeight: 44,
          maxWidth: '100%',
          flexShrink: 1,
          paddingVertical: 8,
          paddingHorizontal: 6,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
        },
        style,
      ]}
    >
      {items.map((child, i) =>
        typeof child === 'string' ? (
          <T key={i} role="buttonSm" style={{ color: color ?? p.fg, flexShrink: 1 }}>
            {child}
          </T>
        ) : (
          <View key={i}>{child}</View>
        ),
      )}
    </Pressable>
  )
}

/** A copy button that confirms with a check (and "Copied" for screen readers). */
export function CopyButton({ text, label = 'Copy address' }: { text: string; label?: string }) {
  const p = useEmber()
  const [copied, setCopied] = useState(false)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copied ? 'Copied' : label}
      hitSlop={14}
      onPress={() => void Clipboard.setStringAsync(text).then(() => setCopied(true))}
      style={{ paddingLeft: 6 }}
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} color={p.fg2} />
    </Pressable>
  )
}

// ---------- notices ----------

export function Banner({
  glyph = 'info',
  fail = false,
  children,
  action,
}: {
  glyph?: IconName
  fail?: boolean
  children: ReactNode
  action?: ReactNode
}) {
  const p = useEmber()
  // At 374 points and below the action moves under the text, so the sentence keeps the row's width (Home #4).
  const { width } = useWindowDimensions()
  const stack = action != null && width < 375
  return (
    <View
      accessibilityRole={fail ? 'alert' : 'summary'}
      style={{
        gap: 4,
        paddingVertical: 12,
        paddingLeft: 16,
        paddingRight: 12,
        borderRadius: 18,
        backgroundColor: fail ? mix(p.fail, 10) : p.inset,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name={glyph} color={fail ? p.fail : p.fg2} />
        <T role="small" style={{ flex: 1 }}>
          {children}
        </T>
        {stack ? null : action}
      </View>
      {stack ? <View style={{ alignSelf: 'flex-start', marginLeft: 28 }}>{action}</View> : null}
    </View>
  )
}

/** A problem notice; `warning-circle` for the board's wrong-network notice, which blocks nothing yet. */
export function Problem({ children, glyph = 'x-circle' }: { children: ReactNode; glyph?: IconName }) {
  const p = useEmber()
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 10,
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderRadius: 18,
        backgroundColor: mix(p.fail, 10),
      }}
    >
      <View style={{ marginTop: 1 }}>
        <Icon name={glyph} color={p.fail} />
      </View>
      <T role="small" style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  )
}

export function StatusBlock({
  glyph,
  tone = '',
  title,
  children,
  inCard = false,
  center = false,
}: {
  glyph: IconName
  tone?: '' | 'ember' | 'fail'
  title: string
  children?: ReactNode
  inCard?: boolean
  center?: boolean
}) {
  const p = useEmber()
  const bg = tone === 'ember' ? mix(p.ember, 16) : tone === 'fail' ? mix(p.fail, 14) : p.inset
  const fg = tone === 'ember' ? p.ember : tone === 'fail' ? p.fail : p.fg
  return (
    <View
      style={{
        paddingTop: inCard ? 18 : 28,
        paddingHorizontal: inCard ? 10 : 14,
        paddingBottom: inCard ? 12 : 18,
        gap: 10,
        alignItems: center ? 'center' : 'flex-start',
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 999,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={glyph} size={24} color={fg} spin={glyph === 'spinner-gap'} />
      </View>
      <T role="title" accessibilityRole="header" style={{ marginTop: 6, textAlign: center ? 'center' : 'left' }}>
        {title}
      </T>
      {children ? (
        <T role="bodySm" style={{ textAlign: center ? 'center' : 'left' }}>
          {children}
        </T>
      ) : null}
    </View>
  )
}

/** A bone: an inset block that shimmers while loading (still under reduced motion). */
export function Bone({
  width = '70%',
  height = 12,
  radius = 6,
  style,
}: {
  width?: ViewStyle['width']
  height?: number
  radius?: number
  style?: StyleProp<ViewStyle>
}) {
  const p = useEmber()
  const [fade] = useState(() => new Animated.Value(1))
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(fade, { toValue: 0.45, duration: 700, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [fade, reduced])
  return (
    <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: p.inset, opacity: fade }, style]} />
  )
}

export function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <View style={{ gap: 2 }} accessibilityLabel="Loading">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 62 }}>
          <Bone width={40} height={40} radius={999} />
          <View style={{ flex: 1, gap: 8 }}>
            <Bone width="60%" />
            <Bone width="40%" />
          </View>
          <View style={{ gap: 8, alignItems: 'flex-end', width: 64 }}>
            <Bone width={64} />
            <Bone width={48} />
          </View>
        </View>
      ))}
    </View>
  )
}

// ---------- credits ----------

export function CreditLink({ url, children }: { url: string; children: string }) {
  return (
    <T
      role="credit"
      accessibilityRole="link"
      onPress={() => void Linking.openURL(url)}
      style={{ textDecorationLine: 'underline' }}
    >
      {children}
    </T>
  )
}

/** The page's credit block: one line per source, as the board writes them. */
export function Credits({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return <View style={{ paddingTop: 4, paddingHorizontal: flush ? 0 : 4 }}>{children}</View>
}

/** " · 2 minutes ago" joined by no-break spaces, so a wrapped credit never strands "now" or splits "2" from "minutes". */
function age(at: string | number | null | undefined, locale: string, prefix = '') {
  return at == null ? '' : ` · ${`${prefix}${ago(at, locale)}`.replace(/ /g, ' ')}`
}

/** "Prices by CoinGecko · 2 minutes ago" (S02 check 15, R4). */
export function PriceCredit({
  at,
  stale = false,
  locale,
  prefix = '',
}: {
  at: string | number | null | undefined
  stale?: boolean
  locale: string
  prefix?: string
}) {
  return (
    <T role="credit">
      {prefix}Prices by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink>
      {age(at, locale, stale ? 'last update ' : '')}
    </T>
  )
}

export function TerminalCredit({ at, locale }: { at: string | number | null | undefined; locale: string }) {
  return (
    <T role="credit">
      On-chain data by <CreditLink url={GECKOTERMINAL_CREDIT_URL}>GeckoTerminal</CreditLink>, a CoinGecko product
      {age(at, locale)}
    </T>
  )
}

export function RpcCredit({
  cluster,
  at,
  locale,
}: {
  cluster: ClusterId
  at: string | number | null | undefined
  locale: string
}) {
  return (
    <T role="credit">
      Balances from {clusterName(cluster)} RPC{age(at, locale)}
    </T>
  )
}

/** A credit line with its own text, the CoinGecko link at the end ("… · Prices by CoinGecko"). */
export function LinkedCredit({ before, linkText, url }: { before: string; linkText: string; url: string }) {
  return (
    <T role="credit">
      {before}
      <CreditLink url={url}>{linkText}</CreditLink>
    </T>
  )
}

// ---------- rows, groups, options ----------

export function RowIcon({
  glyph,
  tone = '',
  size = 40,
}: {
  glyph: IconName
  tone?: '' | 'ember' | 'fail'
  size?: number
}) {
  const p = useEmber()
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 999,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tone === 'ember' ? mix(p.ember, 16) : p.inset,
      }}
    >
      <Icon name={glyph} color={tone === 'ember' ? p.ember : p.fg} />
    </View>
  )
}

/** A settings row: icon, title over sub, then a chevron (link), a control, or nothing. */
export function Row({
  glyph,
  title,
  sub,
  end,
  tone = '',
  href,
  onPress,
  disabled = false,
  subLines,
}: {
  glyph: IconName
  title: string
  sub?: string
  end?: ReactNode
  tone?: '' | 'ember' | 'fail'
  href?: Href
  onPress?: () => void
  disabled?: boolean
  subLines?: number
}) {
  const p = useEmber()
  const { width } = useWindowDimensions()
  const action = href ? () => go(href) : onPress
  const body = (
    <>
      <RowIcon glyph={glyph} tone={tone === 'fail' ? '' : tone} size={width <= 374 ? 32 : 40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role="rowTitle" style={{ color: tone === 'fail' ? p.fail : disabled ? p.fg2 : p.fg }}>
          {title}
        </T>
        {sub ? (
          <T role="rowSub" numberOfLines={subLines}>
            {sub}
          </T>
        ) : null}
      </View>
      {end ?? (action ? <Icon name={disabled ? 'lock-simple' : 'caret-right'} color={p.fg3} /> : null)}
    </>
  )
  const style = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: width < 360 ? 7 : 12,
    minHeight: 62,
    paddingVertical: 7,
    borderRadius: 18,
  } as const
  if (action) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={action}
        style={({ pressed }) => [style, pressed ? { backgroundColor: mix(p.inset, 70) } : null]}
      >
        {body}
      </Pressable>
    )
  }
  return <View style={style}>{body}</View>
}

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View>
      {title ? <SectionHead title={title} /> : null}
      {children}
    </View>
  )
}

export function Radio({ checked }: { checked: boolean }) {
  const p = useEmber()
  return (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: 999,
        borderWidth: 1.5,
        borderColor: checked ? p.ember : p.line,
        backgroundColor: checked ? p.ember : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <Icon name="check" size={13} color={p.emberInk} /> : null}
    </View>
  )
}

/** A radio option with its facts (the welcome, the network sheet, the ways to connect). */
export function Option({
  checked,
  glyph,
  lead,
  tone = '',
  title,
  sub,
  facts = [],
  marks = [],
  onSelect,
  chevron = false,
  disabled = false,
}: {
  checked?: boolean
  glyph?: IconName
  lead?: ReactNode
  tone?: '' | 'ember'
  title: string
  /** What sets this option apart; left out where it would only repeat its neighbours. */
  sub?: string
  facts?: string[]
  /** Payment marks before the facts (Add money's card row). */
  marks?: PayMarkName[]
  onSelect: () => void
  /** A way to go somewhere (connect) rather than a choice: a chevron instead of the radio. */
  chevron?: boolean
  disabled?: boolean
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole={chevron ? 'button' : 'radio'}
      accessibilityState={{ checked: chevron ? undefined : Boolean(checked), disabled }}
      disabled={disabled}
      onPress={onSelect}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: 10,
          paddingVertical: 10,
          minHeight: 62,
          borderRadius: 18,
          backgroundColor: checked || pressed ? p.inset : 'transparent',
          transform: [{ scale: pressed ? 0.99 : 1 }],
        },
      ]}
    >
      {lead ?? (glyph ? <RowIcon glyph={glyph} tone={tone} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T role="rowTitle" style={{ color: disabled ? p.fg2 : p.fg }}>
          {title}
        </T>
        {sub ? <T role="rowSub">{sub}</T> : null}
        {facts.length || marks.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 }}>
            {marks.length ? <PayMarks names={marks} /> : null}
            {facts.map((fact) => (
              <Chip key={fact}>{fact}</Chip>
            ))}
          </View>
        ) : null}
      </View>
      {chevron ? <Icon name="caret-right" color={p.fg3} /> : <Radio checked={Boolean(checked)} />}
    </Pressable>
  )
}

export function Switch({
  on,
  label,
  onChange,
  disabled = false,
}: {
  on: boolean
  label: string
  onChange: (next: boolean) => void
  /** A setting whose job lands in a later build: shown off, and its row says so (check 17). */
  disabled?: boolean
}) {
  const p = useEmber()
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={() => onChange(!on)}
      style={{
        width: 52,
        height: 32,
        borderRadius: 999,
        borderWidth: 2,
        borderColor: on ? p.ember : p.line,
        backgroundColor: on ? p.ember : p.inset,
        opacity: disabled ? 0.48 : 1,
      }}
    >
      <View
        style={{
          position: 'absolute',
          top: 4,
          left: on ? 24 : 4,
          width: 20,
          height: 20,
          borderRadius: 999,
          backgroundColor: on ? p.emberInk : p.fg3,
        }}
      />
    </Pressable>
  )
}

// ---------- steps ----------

export type StepState = 'done' | 'waiting' | 'checking' | 'todo'

export function Step({
  n,
  state,
  title,
  sub,
  action,
}: {
  n: number
  state: StepState
  title: string
  sub: string
  action?: ReactNode
}) {
  const p = useEmber()
  const waiting = state === 'waiting' || state === 'checking'
  // Under 375 the faucet button is wider than the body column: it spans the step, under the dot.
  const narrow = useWindowDimensions().width < 375
  return (
    <View style={{ paddingVertical: 14, paddingHorizontal: 12, borderRadius: 18, backgroundColor: p.inset, gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 999,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: state === 'done' ? p.fg : p.raised,
            borderWidth: state === 'done' ? 0 : 1,
            borderColor: waiting ? p.ember : p.line,
          }}
        >
          {state === 'done' ? (
            <Icon name="check" color={p.surface} label="Done" />
          ) : state === 'checking' ? (
            <Icon name="spinner-gap" spin color={p.ember} label="Checking" />
          ) : (
            <T style={{ fontFamily: FACE[600], fontSize: 14, color: p.fg }}>{n}</T>
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <T role="rowTitle">{title}</T>
          <T role="rowSub">{sub}</T>
        </View>
      </View>
      {action ? <View style={narrow ? null : { marginLeft: 54 }}>{action}</View> : null}
    </View>
  )
}

// ---------- the wallet chip ----------

export function WalletChip({
  address,
  name,
  onOpen,
}: {
  address: string | null
  name?: string | null
  onOpen: () => void
}) {
  const p = useEmber()
  const style = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
    flexShrink: 1,
  } as const
  if (!address) {
    return (
      <Pressable accessibilityRole="button" onPress={() => go('/connect')} style={style}>
        <Avatar address={null} size={32} neutral />
        <T role="rowTitle" style={{ color: p.fg }}>
          Connect
        </T>
      </Pressable>
    )
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Wallet ${shortAddress(address)}, switch wallet`}
      onPress={onOpen}
      style={style}
    >
      <View style={{ flexShrink: 1 }}>
        {!!name && (
          <T role="rowTitle" numberOfLines={1}>
            {name}
          </T>
        )}
        <T role={name ? 'monoSm' : 'mono'} numberOfLines={1} tone={name ? 'fg2' : 'fg'}>
          {shortAddress(address)}
        </T>
      </View>
      <Icon name="caret-down" size={14} color={p.fg2} />
    </Pressable>
  )
}

// ---------- quick actions ----------

function Action({ glyph, text, onPress }: { glyph: IconName; text: string; onPress: () => void }) {
  const p = useEmber()
  const { width } = useWindowDimensions()
  const d = width < 360 ? 48 : 54
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ flex: 1, alignItems: 'center', gap: 8 }}>
      {({ pressed }) => (
        <>
          <View
            style={{
              width: d,
              height: d,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: p.inset,
              transform: [{ scale: pressed ? 0.96 : 1 }],
            }}
          >
            <Icon name={glyph} size={22} />
          </View>
          <T role="action" numberOfLines={1}>
            {text}
          </T>
        </>
      )}
    </Pressable>
  )
}

export function QuickActions({ onMore }: { onMore: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      <Action glyph="plus" text="Add money" onPress={() => go('/add')} />
      <Action glyph="paper-plane-tilt" text="Send" onPress={() => go('/send')} />
      <Action glyph="arrow-down" text="Receive" onPress={() => go('/receive')} />
      <Action glyph="dots-three" text="More" onPress={onMore} />
    </View>
  )
}

export function Keypad({ disabled, press }: { disabled: boolean; press: (digit: string) => void }) {
  const p = useEmber()
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from('123456789.0⌫').map((n) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={n === '⌫' ? 'Delete last digit' : n}
          key={n}
          disabled={disabled}
          onPress={() => press(n)}
          style={({ pressed }) => ({
            width: '33.33%',
            minHeight: 50,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? p.inset : 'transparent',
          })}
        >
          {n === '⌫' ? (
            <Icon name="backspace" size={24} />
          ) : (
            <T role="sheet" tnum>
              {n}
            </T>
          )}
        </Pressable>
      ))}
    </View>
  )
}

export function PayeeTabs({ shop, onChange, disabled }: { shop: boolean; onChange: () => void; disabled?: boolean }) {
  const p = useEmber()
  return (
    <View
      accessibilityRole="tablist"
      style={{ flexDirection: 'row', backgroundColor: p.inset, borderRadius: 999, padding: 4 }}
    >
      {['Friend', 'Shop'].map((name, i) => {
        const selected = shop === (i === 1)
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            disabled={disabled || selected}
            onPress={onChange}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 999,
              backgroundColor: selected ? p.raised : 'transparent',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <T role="rowTitle" tone={selected ? 'fg' : 'fg3'}>
              {name}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}
