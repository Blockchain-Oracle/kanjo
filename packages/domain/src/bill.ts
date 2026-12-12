import qrCode from 'qrcode-generator'
import { z } from 'zod'
import { FiatCurrencySchema, PublicIdSchema, AddressSchema } from './schemas'
import { formatUnits } from './money'

export type BillKind = 'request' | 'charge'
export const amountEntry = /^\d{0,12}(?:[.,]\d{0,2})?$/
export function requestMinor(text: string) {
  if (!amountEntry.test(text)) return 0n
  const [whole = '', fraction = ''] = text.split(/[.,]/)
  return BigInt(whole || '0') * 100n + BigInt(fraction.padEnd(2, '0'))
}
export const BillDraftSchema = z.object({
  amount: z.string().regex(amountEntry),
  currency: FiatCurrencySchema,
  label: z.string().max(100),
  key: PublicIdSchema,
  last: z.object({ id: PublicIdSchema, address: AddressSchema }).nullable(),
})
export type BillDraft = z.infer<typeof BillDraftSchema>
export const parseBillDraft = (raw: unknown) => BillDraftSchema.safeParse(raw).data ?? null
export function billKey() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
export function blankDraft(currency: BillDraft['currency']): BillDraft {
  return { currency, amount: '', label: '', key: billKey(), last: null }
}
export function qrPath(text: string) {
  const qr = qrCode(0, 'H')
  qr.addData(text, 'Byte')
  qr.make()
  const n = qr.getModuleCount()
  let path = ''
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!qr.isDark(y, x)) continue
      const left = x
      while (x + 1 < n && qr.isDark(y, x + 1)) x++
      const width = x - left + 1
      path += 'M' + (left + 4) + ' ' + (y + 4) + 'h' + width + 'v1h-' + width + 'Z'
    }
  return { size: n + 8, path }
}
export const statusText: Record<string, string> = {
  open: 'Waiting for payment',
  paying: 'Waiting for approval',
  checking: 'Checking payment',
  paid: 'Payment received',
  underpaid: 'Partial payment received',
  expired: 'This request expired',
  cancelled: 'Request cancelled',
}
export const usdcAmount = (raw: string) => formatUnits(BigInt(raw), 6) + ' USDC'

/** An already locked fiat amount has exactly two decimal places in the eight request currencies. */
export function lockedFiat(minor: string, code: string, locale: string) {
  const value = BigInt(minor)
  const formatter = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const fractional = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2, useGrouping: false }).format(value % 100n)
  return (
    formatter
      .formatToParts(value / 100n)
      .map((part) => (part.type === 'fraction' ? fractional : part.value))
      .join('') +
    ' ' +
    code
  )
}
