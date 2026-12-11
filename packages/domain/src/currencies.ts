/** The eight currencies a request can be made in. ISO 4217 minor units are 2 for each. */
export const FIAT_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'MYR', 'NGN', 'PHP'] as const
export type FiatCurrency = (typeof FIAT_CURRENCIES)[number]

export const FIAT_MINOR_DIGITS: Record<FiatCurrency, 2> = {
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  AUD: 2,
  MYR: 2,
  NGN: 2,
  PHP: 2,
}

export function isFiatCurrency(value: unknown): value is FiatCurrency {
  return typeof value === 'string' && (FIAT_CURRENCIES as readonly string[]).includes(value)
}
