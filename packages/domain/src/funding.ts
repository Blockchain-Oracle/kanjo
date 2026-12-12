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
