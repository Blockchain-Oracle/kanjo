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
  // Hermes on iOS lacks formatToParts. The server caps amounts at 14 minor digits.
  // Convert only at this display boundary, where every cent remains distinguishable.
  const exact = formatUnits(BigInt(minor), 2)
  if (minor.length > 14) return exact + ' ' + code
  const formatter = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return formatter.format(Number(exact)) + ' ' + code
}

/** Wallets require an HTTPS transaction request. Local HTTP builds share their ordinary Kanjo link. */
export function solanaPayLink(origin: string, id: string) {
  if (!PublicIdSchema.safeParse(id).success) return null
  try {
    const url = new URL('/v1/requests/' + id + '/solana-pay', origin)
    if (url.protocol !== 'https:' || url.username || url.password) return null
    return 'solana:' + url.href
  } catch {
    return null
  }
}

/** A self-contained print job. Never load the merchant’s text, a QR or fonts from a remote source. */
export function counterSheet(url: string, name: string, instruction: string, destination: string) {
  const escape = (value: string) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
  const { size, path } = qrPath(url)
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Kanjo</title><style>body{font:20px system-ui,sans-serif;text-align:center;color:#171613}article{margin:12mm auto 0;padding:10mm;max-width:118mm;border-radius:20px;border:1px solid #ddd;border-top:6px solid #ff5000;break-inside:avoid;overflow-wrap:anywhere}h1{font-size:30px}svg{width:96mm;max-width:100%;display:block;margin:auto}small{display:block;margin:6mm auto;font:14px monospace}</style></head><body><article><b>Kanjo</b><h1>' +
    escape(name) +
    '</h1><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    size +
    ' ' +
    size +
    '"><path d="' +
    path +
    '"/></svg><p>' +
    escape(instruction) +
    '</p><small>' +
    escape(destination) +
    '</small><small>' +
    escape(url) +
    '</small></article></body></html>'
  )
}

const SendDraftSchema = z.object({
  to: z.string().max(128),
  amount: z.string().max(24),
  key: PublicIdSchema,
  last: z.object({ id: PublicIdSchema, sender: AddressSchema }).nullable(),
})
const ContactList = z.array(z.object({ name: z.string().trim().min(1).max(32), address: AddressSchema }))
export type SendDraft = z.infer<typeof SendDraftSchema>
export type Contacts = z.infer<typeof ContactList>
export const parseContacts = (raw: unknown) => ContactList.safeParse(raw).data ?? null
export const parseSendDraft = (raw: unknown) => SendDraftSchema.safeParse(raw).data ?? null
export const blankSend = (): SendDraft => ({ to: '', amount: '', key: billKey(), last: null })
