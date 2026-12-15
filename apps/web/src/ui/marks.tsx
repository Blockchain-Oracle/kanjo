import { CURRENCY_FLAG, type FiatCurrency } from '@kanjo/domain'
import {
  FLAG_SVGS,
  ICON_PATHS,
  ICON_VIEWBOX,
  MASTERCARD,
  PAY_MARKS,
  payMarkLabel,
  type FlagCode,
  type IconName,
  type PayMarkName,
} from '@kanjo/tokens'
import { useState } from 'react'

import { imageUrl } from '@/lib/api'

/** A Phosphor Regular icon (check 3), drawn in `currentColor`. Decorative unless given a `label`. */
export function Icon({
  name,
  size,
  className = '',
  label,
}: {
  name: IconName
  size?: 'sm' | 'lg'
  className?: string
  label?: string
}) {
  return (
    <svg
      className={`icon${size ? ` icon-${size}` : ''} ${className}`.trim()}
      viewBox={ICON_VIEWBOX}
      fill="currentColor"
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

/** Google’s own mark, in its own colours, on Continue with Google. */
export const GoogleMark = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
    />
    <path
      fill="#34A853"
      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"
    />
    <path fill="#FBBC05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33z" />
    <path
      fill="#EA4335"
      d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"
    />
  </svg>
)

/** Kanjo's mark (v3): one bill split into two halves, the two sides of every payment. Takes the text colour. */
export function KanjoMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="kanjo-mark">
      <path d="M10.8 2a10 10 0 0 0 0 20z" fill="currentColor" />
      <path d="M13.2 2a10 10 0 0 1 0 20z" fill="currentColor" />
    </svg>
  )
}

// Each flag's SVG defines its own mask id; as an <img> each one keeps its ids to itself.
const flagSrc = new Map<string, string>()
const flagUrl = (code: FlagCode) => {
  let src = flagSrc.get(code)
  if (!src) {
    src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(FLAG_SVGS[code])}`
    flagSrc.set(code, src)
  }
  return src
}

/** A round circle-flags flag for a display currency (check 4). */
export function Flag({
  currency,
  className = 'flag',
  size = 22,
}: {
  currency: FiatCurrency
  className?: string
  size?: number
}) {
  return (
    <img className={className} src={flagUrl(CURRENCY_FLAG[currency] as FlagCode)} alt="" width={size} height={size} />
  )
}

/** A token logo through the image proxy, or the token's initial (never a generic icon or dot). */
export function Logo({
  src,
  symbol,
  size = '',
}: {
  src: string | null | undefined
  symbol: string
  size?: '' | 'sm' | 'xs' | 'lg'
}) {
  const url = imageUrl(src)
  const [broken, failed] = useState('')
  if (!url || broken === url) {
    return (
      <span className={`logo logo-fallback ${size}`} aria-hidden="true">
        {symbol.slice(0, 1).toUpperCase()}
      </span>
    )
  }
  return (
    <img
      className={`logo ${size}`}
      src={url}
      alt=""
      onError={() => failed(url)}
      loading={size === 'lg' ? 'eager' : 'lazy'}
      decoding="async"
    />
  )
}

/** Payment acceptance marks on their white tiles, only where a payment method is chosen (DESIGN.md). */
export function PayMarks({ names }: { names: PayMarkName[] }) {
  return (
    <span className="pay-marks">
      {names.map((name) => (
        <span
          key={name}
          className={`pay-mark ${name !== 'mastercard' && PAY_MARKS[name].outline ? 'outlined' : ''}`.trim()}
          role="img"
          aria-label={payMarkLabel(name)}
        >
          {name === 'mastercard' ? (
            <svg viewBox={MASTERCARD.box} aria-hidden="true">
              {MASTERCARD.circles.map((circle) => (
                <circle key={circle.cx} {...circle} />
              ))}
              <path d={MASTERCARD.overlap.d} fill={MASTERCARD.overlap.fill} />
            </svg>
          ) : (
            <svg viewBox={PAY_MARKS[name].box} aria-hidden="true">
              <path fill={PAY_MARKS[name].fill} d={PAY_MARKS[name].d} />
            </svg>
          )}
        </span>
      ))}
    </span>
  )
}
