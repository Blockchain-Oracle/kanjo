/**
 * How numbers, money, times and addresses read on every screen (DESIGN.md, Voice & Content). The web
 * and native apps import these, so a value reads the same on Android, iOS and the web.
 *
 * Locale-aware through `Intl`. Hermes (React Native) lacks some Intl APIs on some builds
 * (`RelativeTimeFormat`, `DisplayNames`, `Locale`, `formatToParts`), so each use has a plain fallback.
 * Display only: money maths for payments lives in `money.ts`, in bigint.
 */
import { FIAT_CURRENCIES, type FiatCurrency } from './currencies'

export const UNAVAILABLE = 'Unavailable'

// Creating Intl formatters is slow on Hermes; screens format hundreds of values, so cache them.
const formatters = new Map<string, Intl.NumberFormat>()
function numberFormat(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`
  let format = formatters.get(key)
  if (!format) {
    try {
      format = new Intl.NumberFormat(locale, options)
    } catch {
      format = new Intl.NumberFormat('en-US', options)
    }
    formatters.set(key, format)
  }
  return format
}

/**
 * The currency format for this locale. Where the locale prints a bare code (`NGN 1,365`), use the
 * narrow sign (`₦1,365`). `CA$`, `A$` and `US$` stay, so a dollar is never ambiguous.
 */
function currencyFormat(locale: string, currency: FiatCurrency, options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const base: Intl.NumberFormatOptions = { style: 'currency', currency, ...options }
  const probe = numberFormat(locale, base).format(1)
  return probe.includes(currency) ? numberFormat(locale, { ...base, currencyDisplay: 'narrowSymbol' }) : numberFormat(locale, base)
}

const finite = (value: number | null | undefined): value is number => value != null && Number.isFinite(value)

export function money(value: number | null | undefined, currency: FiatCurrency, locale: string, options?: Intl.NumberFormatOptions): string {
  return finite(value) ? currencyFormat(locale, currency, options).format(value) : UNAVAILABLE
}

/** A price: under 1 it keeps four significant digits ($0.00001834). */
export function price(value: number | null | undefined, currency: FiatCurrency, locale: string): string {
  if (!finite(value)) return UNAVAILABLE
  if (Math.abs(value) >= 1) return money(value, currency, locale)
  return money(value, currency, locale, { maximumSignificantDigits: 4, minimumSignificantDigits: 2 })
}

export function compactMoney(value: number | null | undefined, currency: FiatCurrency, locale: string): string {
  return finite(value) ? currencyFormat(locale, currency, { notation: 'compact', maximumFractionDigits: 2 }).format(value) : UNAVAILABLE
}

/** Signed money for profit and loss: the sign is text ("−", "+"); colour only repeats it. */
export function signedMoney(value: number | null | undefined, currency: FiatCurrency, locale: string, compactFrom = 100_000): string {
  if (!finite(value)) return UNAVAILABLE
  const size = Math.abs(value)
  const body = size >= compactFrom ? compactMoney(Number(size.toPrecision(3)), currency, locale) : money(size, currency, locale)
  return `${value < 0 ? '−' : value > 0 ? '+' : ''}${body}`
}

export function count(value: number | null | undefined, locale: string): string {
  return finite(value) ? numberFormat(locale, {}).format(value) : UNAVAILABLE
}

/** A percentage given in percent units (12.5 → "12.5%"). `signed` adds + or −. */
export function percent(value: number | null | undefined, locale: string, { digits = 2, signed = false } = {}): string {
  if (!finite(value)) return UNAVAILABLE
  return numberFormat(locale, { style: 'percent', maximumFractionDigits: digits, signDisplay: signed ? 'exceptZero' : 'auto' }).format(value / 100)
}

/** A 24-hour change: its direction as a word for screen readers, and the size without a sign. */
export function change(value: number | null | undefined, locale: string): { direction: 'up' | 'down'; text: string; label: string } | null {
  if (!finite(value)) return null
  const direction = value >= 0 ? 'up' : 'down'
  const text = percent(Math.abs(value), locale)
  return { direction, text, label: `${direction === 'up' ? 'Up' : 'Down'} ${text}` }
}

/**
 * A token amount given as a decimal string (the API's exact `shown`), for display. From 10 million up it
 * is compact ("5.25B"): a full figure that long is cut mid-number on a 320 px row.
 */
export function tokenAmount(shown: string | number | null | undefined, locale: string, { max, min = 2 }: { max?: number; min?: number } = {}): string {
  if (shown == null) return UNAVAILABLE
  const value = Number(shown)
  if (!Number.isFinite(value)) return UNAVAILABLE
  if (Math.abs(value) >= 10_000_000) return numberFormat(locale, { notation: 'compact', maximumFractionDigits: 2 }).format(value)
  const most = max ?? (Math.abs(value) < 1 && value !== 0 ? 6 : 4)
  return numberFormat(locale, { maximumFractionDigits: most, minimumFractionDigits: Math.min(min, most) }).format(value)
}

/** The parts of a light amount: the sign at .62em, the whole, and the decimals at half size (DESIGN.md, Typography). */
export interface AmountParts {
  symbol: string
  whole: string
  decimals: string
  /** The whole value for screen readers ("$1,240.50"). */
  label: string
}

export function amountParts(value: number, { currency, locale, decimals = 2 }: { currency?: FiatCurrency; locale: string; decimals?: number }): AmountParts {
  const format = currency
    ? currencyFormat(locale, currency, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
    : numberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  const label = format.format(value)
  let symbol = ''
  let whole = ''
  let fraction = ''
  if (typeof format.formatToParts === 'function') {
    for (const part of format.formatToParts(value)) {
      if (part.type === 'currency') symbol += part.value
      else if (part.type === 'decimal' || part.type === 'fraction') fraction += part.value
      else if (part.type !== 'literal') whole += part.value
    }
  } else {
    // No formatToParts: split the formatted text at the locale's decimal mark.
    const mark = numberFormat(locale, { minimumFractionDigits: 1 }).format(1.5).replace(/\d/g, '') || '.'
    const at = decimals > 0 ? label.lastIndexOf(mark) : -1
    const head = at >= 0 ? label.slice(0, at) : label
    fraction = at >= 0 ? label.slice(at) : ''
    const match = /^([^\d-−]*)(.*)$/.exec(head)
    symbol = match?.[1]?.trim() ?? ''
    whole = match?.[2] ?? head
  }
  return { symbol, whole, decimals: fraction, label }
}

/** The locale's decimal mark, for the keypad. */
export function decimalMark(locale: string): string {
  const parts = numberFormat(locale, { minimumFractionDigits: 1 })
  if (typeof parts.formatToParts === 'function') return parts.formatToParts(1.5).find((part) => part.type === 'decimal')?.value ?? '.'
  return parts.format(1.5).replace(/\d/g, '') || '.'
}

// ---------- time ----------

const toMs = (at: string | number | Date): number => (at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(at))

/** "just now", "2 minutes ago", "in 3 hours", "yesterday". */
export function ago(at: string | number | Date | null | undefined, locale: string, now = Date.now()): string {
  if (at == null) return 'time unknown'
  const ms = toMs(at)
  if (!Number.isFinite(ms)) return 'time unknown'
  const minutes = Math.round((ms - now) / 60_000)
  if (minutes === 0) return 'just now'
  const hours = Math.round(minutes / 60)
  const [amount, unit]: [number, Intl.RelativeTimeFormatUnit] =
    Math.abs(minutes) < 60 ? [minutes, 'minute'] : Math.abs(hours) < 48 ? [hours, 'hour'] : [Math.round(hours / 24), 'day']
  if (typeof Intl.RelativeTimeFormat === 'function') {
    try {
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(amount, unit)
    } catch {
      // fall through to English
    }
  }
  const size = Math.abs(amount)
  const word = `${size} ${unit}${size === 1 ? '' : 's'}`
  return amount < 0 ? `${word} ago` : `in ${word}`
}

export function timeOnly(at: string | number | Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(toMs(at)))
}

export function dateTime(at: string | number | Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(toMs(at)))
}

// ---------- addresses and names ----------

/** `Em87…eqAg`: the first four and last four characters. */
export const shortAddress = (address: string | null | undefined): string => (address ? `${address.slice(0, 4)}…${address.slice(-4)}` : '')

/** The avatar's two letters. */
export const initials = (address: string | null | undefined): string => (address ? address.slice(0, 2).toUpperCase() : '··')

const CURRENCY_NAMES_EN: Record<FiatCurrency, string> = {
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'British Pound',
  CAD: 'Canadian Dollar',
  AUD: 'Australian Dollar',
  MYR: 'Malaysian Ringgit',
  NGN: 'Nigerian Naira',
  PHP: 'Philippine Peso',
}

/** The currency's name in the reader's language ("Nigerian Naira"). */
export function currencyName(currency: FiatCurrency, locale: string): string {
  if (typeof Intl.DisplayNames === 'function') {
    try {
      return new Intl.DisplayNames([locale], { type: 'currency' }).of(currency) ?? CURRENCY_NAMES_EN[currency]
    } catch {
      // fall through
    }
  }
  return CURRENCY_NAMES_EN[currency]
}

// ---------- the default currency ----------

const EURO_REGIONS = new Set(['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK'])
const REGION_CURRENCY: Record<string, FiatCurrency> = { NG: 'NGN', GB: 'GBP', CA: 'CAD', AU: 'AUD', MY: 'MYR', PH: 'PHP', US: 'USD' }

/** The region of a BCP 47 tag ("en-NG" → "NG"), or null. */
export function localeRegion(locale: string): string | null {
  try {
    if (typeof Intl.Locale === 'function') {
      const region = new Intl.Locale(locale).maximize().region
      if (region) return region.toUpperCase()
    }
  } catch {
    // fall through to parsing
  }
  const match = /[-_]([A-Za-z]{2}|\d{3})(?:[-_]|$)/.exec(locale)
  return match?.[1]?.toUpperCase() ?? null
}

/** The display currency a person in this region most likely wants (DESIGN.md: "from the locale's region"). */
export function regionCurrency(region: string | null | undefined): FiatCurrency {
  if (!region) return 'USD'
  const code = region.toUpperCase()
  if (EURO_REGIONS.has(code)) return 'EUR'
  return REGION_CURRENCY[code] ?? 'USD'
}

/** circle-flags file name for each currency's flag. */
export const CURRENCY_FLAG: Record<FiatCurrency, string> = { USD: 'us', EUR: 'eu', GBP: 'gb', CAD: 'ca', AUD: 'au', MYR: 'my', NGN: 'ng', PHP: 'ph' }

export const DISPLAY_CURRENCIES = FIAT_CURRENCIES
