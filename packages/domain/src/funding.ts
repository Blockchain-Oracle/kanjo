import { z } from 'zod'
import { amountEntry, billKey } from './bill'
import { FiatCurrencySchema, PublicIdSchema } from './schemas'
import type { FiatCurrency } from './currencies'
const savedCard = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  currency: FiatCurrencySchema,
  amount: z.string().regex(amountEntry),
  method: z.enum(['card', 'apple', 'google']),
  key: PublicIdSchema,
  order: z
    .string()
    .regex(/^kanjo-[0-9a-f-]{36}$/)
    .nullable(),
})
export type CardDraft = z.infer<typeof savedCard>
export const blankCard = (currency: FiatCurrency): CardDraft => ({ currency, amount: '', method: 'card', key: billKey(), order: null })
export const parseCard = (value: unknown) => savedCard.safeParse(value).data ?? null
export const cardMethods = { card: 'Debit or credit card', apple: 'Apple Pay', google: 'Google Pay' }
export const cardStatus: Record<string, string> = {
  starting: 'Opening checkout',
  waiting: 'Waiting for checkout',
  check: 'Provider checks in progress',
  sending: 'Transfer in progress',
  verifying: 'Checking Solana',
  review: 'Delivery needs review',
  failed: 'Top-up unsuccessful',
  unpaid: 'No payment found',
  arrived: 'Funds received',
}
const cashDraft = z.object({
  currency: FiatCurrencySchema,
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  amount: z.string().regex(/^\d{0,10}([.,]\d{0,9})?$/),
  method: z.string().max(40).optional(),
  key: PublicIdSchema,
  order: z
    .string()
    .regex(/^kanjo-[0-9a-f-]{36}$/)
    .nullable(),
})
export type CashDraft = z.infer<typeof cashDraft>
export const blankCash = (currency: FiatCurrency): CashDraft => ({ currency, amount: '', key: billKey(), order: null })
export const parseCash = (raw: unknown) => cashDraft.safeParse(raw).data ?? null
export function saleUnits(value: string, test: boolean) {
  const [whole = '', fraction = ''] = value.split(/[.,]/)
  const decimals = test ? 9 : 6
  if (!/^\d{0,10}([.,]\d{0,9})?$/.test(value) || fraction.length > decimals) return null
  const raw = BigInt(whole + fraction.padEnd(decimals, '0'))
  return raw > 0n && raw <= 99999999999999999n ? String(raw) : null
}
export const cashSteps: Record<string, [string, string]> = {
  waiting: ['Waiting for provider', 'Complete the provider’s checks, then return here. Check this order before starting another sale.'],
  deposit: ['Review the deposit', 'Check the exact address and amount. The provider must receive your transfer before it can pay out.'],
  processing: ['Provider processing', 'Check again before sending any more funds.'],
  verifying: ['Checking the transfer', 'The provider reported a payout. We’re checking the transaction on Solana.'],
  completed: ['Payout confirmed', 'The provider confirmed the payout and Solana finalized the deposit.'],
  failed: ['Cash-out unsuccessful', 'Check with the provider about any pending deposit or refund.'],
  unpaid: ['No sale found', 'Check your provider account before trying again.'],
  review: [
    'Check with the provider',
    'The order details or timing changed. Keep the order ID and contact the provider before sending funds.',
  ],
}

/** Provider decimals stay strings. Keep all quoted precision and show at least two fractional digits. */
export function quotedFiat(value: string) {
  const [whole, decimals = ''] = value.split('.')
  return whole + '.' + decimals.padEnd(2, '0')
}
