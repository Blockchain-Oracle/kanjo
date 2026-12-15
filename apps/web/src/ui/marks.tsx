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
import { useId, useState } from 'react'

import { imageUrl } from '@/lib/api'

/** A Phosphor Regular icon (check 3), drawn in `currentColor`. Decorative unless given a `label`. */
export function Icon({ name, size, className = '', label }: { name: IconName; size?: 'sm' | 'lg'; className?: string; label?: string }) {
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
export function Flag({ currency, className = 'flag', size = 22 }: { currency: FiatCurrency; className?: string; size?: number }) {
  return <img className={className} src={flagUrl(CURRENCY_FLAG[currency] as FlagCode)} alt="" width={size} height={size} />
}

/** A token logo through the image proxy, or the token's initial (never a generic icon or dot). */
export function Logo({ src, symbol, size = '' }: { src: string | null | undefined; symbol: string; size?: '' | 'sm' | 'xs' | 'lg' }) {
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
