/**
 * The board's components (preview/app components.css) on native: the same sizes, radii, colours and
 * copy, drawn with React Native views. Names follow the web app's `ui/parts.tsx`, so a screen reads
 * the same on both.
 */
import {
  CLUSTERS,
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
import { useEffect, useState, type ReactNode } from 'react'
import { Animated, Image, Linking, Pressable, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native'

import { imageUrl } from '@/lib/api'
import { clusterName } from '@/lib/format'
import { mix, useEmber } from '@/lib/theme'

import { Icon, PayMarks, type IconName } from './marks'
import { FACE, T } from './text'

/** The four tabs live once, under every pushed screen: going to one goes back to it, never stacks another. */
const TAB_PATHS = new Set(['/', '/explore', '/activity', '/you'])
export const go = (href: Href) => (typeof href === 'string' && TAB_PATHS.has(href) ? router.dismissTo(href) : router.push(href))

// ---------- layout ----------

export function Stack({ gap = 24, children, style }: { gap?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ gap }, style]}>{children}</View>
}

export function Spread({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, style]}>{children}</View>
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const p = useEmber()
  return (
    <View
      style={[
        { backgroundColor: p.raised, borderWidth: 1, borderColor: p.line, borderRadius: 28, padding: 10 },
        p.name === 'light' ? CARD_SHADOW : null,
        style,
      ]}
    >
      {children}
    </View>
  )
}

const CARD_SHADOW: ViewStyle = {
  boxShadow: '0 1px 2px rgba(0,0,0,.06), 0 2px 4px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.06)',
}

// ---------- text pieces ----------

export function Label({ children }: { children: ReactNode }) {
  return <T role="label">/ {children}</T>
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
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
      <T role="title" accessibilityRole="header">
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

/** The light amount: sign, whole, decimals at half size and dimmer; `••••` when hidden (board `amount`). */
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
  const p = useEmber()
  const { width } = useWindowDimensions()
  const gutter = width <= 374 ? 16 : 20
  const column = Math.min(width, 560) - gutter * 2 - 4
  const size = (em: number) => Math.min(Math.max(64, Math.min(width * 0.19, 84)), Math.floor(column / Math.max(em, 1)))
  const base = { fontFamily: FACE[300], letterSpacing: 0 } as const

  if (hidden) {
    const s = size(4 * 0.56)
    return (
      <T
        accessibilityLabel="Balance hidden"
        style={[base, { fontSize: s, lineHeight: s * 0.92 + 8, color: p.fg2, letterSpacing: s * 0.02 }]}
      >
        ••••
      </T>
    )
  }
  if (value == null) {
    const s = size(11 * 0.56)
    return (
      <T
        accessibilityLabel={`${ariaPrefix}unavailable`}
        style={[base, { fontSize: s, lineHeight: s * 0.92 + 8, color: p.fg3, letterSpacing: -s * 0.05 }]}
      >
        Unavailable
      </T>
    )
  }
  const parts = amountParts(value, { currency, locale })
  const em = parts.whole.length * 0.56 + (parts.symbol ? parts.symbol.length * 0.36 + 0.06 : 0) + parts.decimals.length * 0.28
  const s = size(em)
  return (
    <View accessible accessibilityLabel={`${ariaPrefix}${parts.label}`} style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      {parts.symbol ? (
        <T
          style={[
            base,
            {
              fontSize: s * 0.62,
              lineHeight: s * 0.62,
              letterSpacing: -s * 0.62 * 0.02,
              marginRight: s * 0.04,
              alignSelf: 'flex-start',
              marginTop: s * 0.12,
            },
          ]}
        >
          {parts.symbol}
        </T>
      ) : null}
      <T tnum style={[base, { fontSize: s, lineHeight: s * 0.92 + 4, letterSpacing: -s * 0.05 }]}>
        {parts.whole}
      </T>
      {parts.decimals ? (
        <T
          tnum
          style={[
            base,
            {
              fontSize: s * 0.5,
              lineHeight: s * 0.5,
              color: p.fg2,
              letterSpacing: -s * 0.5 * 0.03,
              marginBottom: s * 0.07,
            },
          ]}
        >
          {parts.decimals}
        </T>
      ) : null}
    </View>
  )
}

// ---------- chips, avatars, logos ----------

export function Chip({ children, glyph, style }: { children: ReactNode; glyph?: IconName; style?: StyleProp<ViewStyle> }) {
  const p = useEmber()
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 4,
          paddingLeft: glyph ? 8 : 10,
          paddingRight: 10,
          borderRadius: 999,
          backgroundColor: p.inset,
        },
        style,
      ]}
    >
      {glyph ? <Icon name={glyph} size={14} color={p.fg2} /> : null}
      <T role="monoSm" numberOfLines={1}>
        {children}
      </T>
    </View>
  )
}

export function ClusterChip({ cluster, short = false }: { cluster: ClusterId; short?: boolean }) {
  return <Chip glyph="globe">{short ? CLUSTERS[cluster].label : clusterName(cluster)}</Chip>
}

export function Avatar({ address, size = 44, neutral = false }: { address: string | null; size?: number; neutral?: boolean }) {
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
        <T style={{ fontFamily: FACE[600], fontSize: size <= 32 ? 12 : 14, letterSpacing: 0.28, color: p.emberInk }}>{initials(address)}</T>
      )}
    </View>
  )
}

/** A token logo through the image proxy, or the token's initial (never a generic icon or dot). */
export function Logo({ src, symbol, size = 40 }: { src: string | null | undefined; symbol: string; size?: number }) {
  const p = useEmber()
  const url = imageUrl(src)
  const [failed, setFailed] = useState(false)
  if (!url || failed) {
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
      onError={() => setFailed(true)}
      style={{ width: size, height: size, borderRadius: 999, backgroundColor: p.inset }}
      accessibilityIgnoresInvertColors
    />
  )
}

// ---------- buttons ----------

type ButtonKind = 'primary' | 'secondary' | 'tonal'

/**
 * The board's 56 px pill: ember, outlined (secondary) or inset (tonal); `small` is 48 px and hugs its
 * label. `trailing` puts an icon after the label (a link out); `onInset` is the board's tonal button
 * on an inset card (`.step .button.tonal`): the raised fill with a hairline.
 */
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
  const plain = items.every((child) => typeof child === 'string' || typeof child === 'number')
  const raisedTonal = kind === 'tonal' && onInset && !off
  const bg = off ? p.inset : kind === 'primary' ? p.ember : raisedTonal ? p.raised : kind === 'tonal' ? p.inset : 'transparent'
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
          height: small ? 48 : 56,
          paddingHorizontal: small ? 18 : 24,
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
        <T role={small ? 'buttonSm' : 'button'} style={{ color: fg, flexShrink: 1, textAlign: 'center' }} numberOfLines={2}>
          {items.join('')}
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
  size = 24,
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
          width: 48,
          height: 48,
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
          minHeight: 48,
          paddingVertical: 12,
          paddingHorizontal: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
        },
        style,
      ]}
    >
      {items.map((child, i) =>
        typeof child === 'string' ? (
          <T key={i} role="buttonSm" style={{ color: color ?? p.fg }}>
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
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(fade, { toValue: 0.45, duration: 700, useNativeDriver: true }),
        Animated.timing(fade, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    )
    loop.start()
    return () => loop.stop()
  }, [fade])
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: p.inset, opacity: fade }, style]} />
}

export function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <View style={{ gap: 2 }} accessibilityLabel="Loading">
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64 }}>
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
    <T role="credit" accessibilityRole="link" onPress={() => void Linking.openURL(url)} style={{ textDecorationLine: 'underline' }}>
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

/** "Price data by CoinGecko · 2 minutes ago" (S02 check 15, R4). */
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
      {prefix}Price data by <CreditLink url={COINGECKO_CREDIT_URL}>CoinGecko</CreditLink>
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

export function RpcCredit({ cluster, at, locale }: { cluster: ClusterId; at: string | number | null | undefined; locale: string }) {
  return (
    <T role="credit">
      Balances from {clusterName(cluster)} RPC{age(at, locale)}
    </T>
  )
}

/** A credit line with its own text, the CoinGecko link at the end ("… · Price data by CoinGecko"). */
export function LinkedCredit({ before, linkText, url }: { before: string; linkText: string; url: string }) {
  return (
    <T role="credit">
      {before}
      <CreditLink url={url}>{linkText}</CreditLink>
    </T>
  )
}

// ---------- rows, groups, options ----------

export function RowIcon({ glyph, tone = '', size = 40 }: { glyph: IconName; tone?: '' | 'ember' | 'fail'; size?: number }) {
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
  subLines = 1,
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
        <T role="rowTitle" numberOfLines={1} style={{ color: tone === 'fail' ? p.fail : disabled ? p.fg2 : p.fg }}>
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
    gap: width <= 374 ? 10 : 12,
    minHeight: 64,
    padding: width <= 374 ? 10 : 12,
    borderRadius: 22,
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
  const p = useEmber()
  return (
    <View>
      {title ? (
        <View style={{ paddingHorizontal: 4, paddingBottom: 10 }}>
          <T role="label" accessibilityRole="header">
            / {title}
          </T>
        </View>
      ) : null}
      <View
        style={[
          { backgroundColor: p.raised, borderWidth: 1, borderColor: p.line, borderRadius: 28, padding: 6, gap: 2 },
          p.name === 'light' ? CARD_SHADOW : null,
        ]}
      >
        {children}
      </View>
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
          gap: 14,
          padding: 16,
          borderRadius: 22,
          borderWidth: checked ? 1.5 : 1,
          borderColor: checked ? p.ember : p.line,
          backgroundColor: checked ? p.raised : mix(p.raised, 80),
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

export function Step({ n, state, title, sub, action }: { n: number; state: StepState; title: string; sub: string; action?: ReactNode }) {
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
            // The ring carries the state; the number stays on-surface (ember text on white is 3.4:1).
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

export function WalletChip({ address, onOpen }: { address: string | null; onOpen: () => void }) {
  const p = useEmber()
  const style = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 40,
    paddingVertical: 4,
    paddingLeft: 4,
    paddingRight: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: p.line,
    backgroundColor: mix(p.raised, 70),
  } as const
  if (!address) {
    return (
      <Pressable accessibilityRole="button" onPress={() => go('/connect')} style={style}>
        <Avatar address={null} size={32} neutral />
        <T role="mono" style={{ color: p.fg }}>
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
      <Avatar address={address} size={32} />
      <T role="mono" style={{ color: p.fg }}>
        {shortAddress(address)}
      </T>
      <Icon name="caret-down" size={14} color={p.fg2} />
    </Pressable>
  )
}

// ---------- quick actions ----------

function Action({ glyph, text, onPress }: { glyph: IconName; text: string; onPress: () => void }) {
  const p = useEmber()
  const { width } = useWindowDimensions()
  const d = width <= 374 ? 52 : 56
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
              backgroundColor: mix(p.raised, 80),
              borderWidth: 1,
              borderColor: p.line,
              transform: [{ scale: pressed ? 0.96 : 1 }],
            }}
          >
            <Icon name={glyph} size={22} />
          </View>
          <T role="action">{text}</T>
        </>
      )}
    </Pressable>
  )
}

export function QuickActions({ onMore, guest = false }: { onMore: () => void; guest?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Action glyph="hand-coins" text="Request" onPress={() => go('/request')} />
      {guest ? <Action glyph="storefront" text="Charge" onPress={() => go('/charge')} /> : null}
      <Action glyph="plus" text="Add money" onPress={() => go('/add')} />
      {!guest ? <Action glyph="paper-plane-tilt" text="Send" onPress={() => go('/send')} /> : null}
      <Action glyph="dots-three" text="More" onPress={onMore} />
    </View>
  )
}
