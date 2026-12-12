import { isIP } from 'node:net'
import { getConnInfo } from '@hono/node-server/conninfo'
import { formatUnits, type ClusterId, type FiatCurrency } from '@kanjo/domain'
import type { Context } from 'hono'
import { LRUCache } from 'lru-cache'
import { z } from 'zod'
import type { Config } from '../config'
import { ApiError } from '../lib/errors'
import { moonpayUrl, cdpAuth } from './signing'

const cdp = 'api.developer.coinbase.com'
const platform = 'api.cdp.coinbase.com'
const moon = 'api.moonpay.com'
const amount = z
  .union([z.string(), z.number()])
  .transform(String)
  .pipe(z.string().regex(/^\d+(\.\d+)?$/))
export const method = z.enum(['card', 'apple', 'google'])
type Method = z.infer<typeof method>
export type FundingInput = { cluster: ClusterId; country?: string; currency: FiatCurrency; method: Method; minor?: string }
const methods = { card: 'credit_debit_card', apple: 'apple_pay', google: 'google_pay' } as const
const place = z.object({ alpha2: z.string().optional(), ipAddress: z.string(), isBuyAllowed: z.boolean(), isSellAllowed: z.boolean() })
export const countries = z.array(z.object({ alpha2: z.string(), name: z.string(), isBuyAllowed: z.boolean(), isSellAllowed: z.boolean() }))
const currencies = z.array(
  z.object({
    code: z.string(),
    type: z.string(),
    minBuyAmount: amount.nullish(),
    maxBuyAmount: amount.nullish(),
    supportsTestMode: z.boolean().optional(),
  }),
)
export const countryMethods = z.object({
  countries: z.array(z.object({ id: z.string(), payment_methods: z.array(z.object({ id: z.string() })) })),
})
const currenciesByCountry = z.object({
  purchase_currencies: z.array(z.object({ symbol: z.string(), networks: z.array(z.object({ name: z.string() })) })),
  payment_currencies: z.array(z.object({ id: z.string(), limits: z.array(z.object({ id: z.string(), min: amount, max: amount })) })),
})
const buyQuote = z.object({
  quoteCurrencyAmount: amount,
  feeAmount: amount,
  networkFeeAmount: amount,
  extraFeeAmount: amount.nullish(),
  totalAmount: amount,
})
const coin = z.object({ value: amount, currency: z.string() })
const cdpQuote = z.object({ purchase_amount: coin, payment_total: coin, coinbase_fee: coin, network_fee: coin })
export function fundingError() {
  return new ApiError(503, 'provider-unavailable', 'The provider is unavailable. Check again or use Receive.')
}
function cleanIp(raw?: string) {
  const ip = raw?.trim().replace(/^::ffff:/i, '')
  return ip && isIP(ip) ? ip : null
}
export function sourceIp(c: Context, cfg: Config) {
  const peer = cleanIp(getConnInfo(c).remote.address)
  if (!peer) throw fundingError()
  // Only the configured proxy peer can assert an address. It appends the address it saw.
  if (cfg.CARD_PROXY_IP && cleanIp(cfg.CARD_PROXY_IP) === peer) {
    const client = cleanIp(c.req.header('x-forwarded-for')?.split(',').at(-1))
    if (!client) throw fundingError()
    return client
  }
  if (/^(::1$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|(fe80:|fc[\da-f]{2}:|fd[\da-f]{2}:))/i.test(peer)) {
    if (cfg.NODE_ENV === 'production') throw fundingError()
    return null
  }
  return peer
}
export function units(raw: string, decimals: number) {
  if (!/^\d{1,18}(\.\d+)?$/.test(raw)) throw fundingError()
  const [whole, fraction = ''] = raw.split('.')
  if (/[1-9]/.test(fraction.slice(decimals))) throw fundingError()
  return BigInt(whole! + fraction.slice(0, decimals).padEnd(decimals, '0'))
}
export async function remote<T>(
  cfg: Config,
  host: string,
  path: string,
  shape: z.ZodType<T>,
  body?: unknown,
  privateMoon = false,
): Promise<T> {
  const verb = body ? 'POST' : 'GET'
  try {
    const response = await fetch('https://' + host + path, {
      method: verb,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: {
        ...(host !== moon
          ? { Authorization: cdpAuth(cfg, verb, host, path) }
          : privateMoon
            ? { Authorization: 'Api-Key ' + cfg.MOONPAY_TEST_SECRET_KEY }
            : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw fundingError()
    }
    return shape.parse(await response.json())
  } catch {
    throw fundingError()
  }
}
type Price = { total: string; fee: string; network: string; extra: string; quotedBase: string; deliveryBase: string; at: string }
export class Funding {
  private readonly cache = new LRUCache<string, Promise<unknown>>({ max: 550, ttl: 900000 })
  constructor(private readonly cfg: Config) {}
  read<T>(key: string, fn: () => Promise<T>) {
    const hit = this.cache.get(key)
    if (hit) return hit as Promise<T>
    const pending = fn().catch((e) => {
      this.cache.delete(key)
      throw e
    })
    this.cache.set(key, pending)
    return pending
  }
  async region(ip: string | null) {
    const apiKey = this.cfg.MOONPAY_TEST_PUBLISHABLE_KEY
    if (!apiKey) throw fundingError()
    return this.read('region/' + (ip ?? 'local'), () =>
      remote(this.cfg, moon, '/v4/ip_address?' + new URLSearchParams({ apiKey, ...(ip ? { ipAddress: ip } : {}) }), place),
    )
  }
  async terms(ip: string | null, input: FundingInput) {
    const { cluster, currency, minor } = input
    const test = cluster === 'devnet',
      cfg = this.cfg
    const [region, list] = await Promise.all([
      this.region(ip).catch(() => null),
      this.read('countries', () => remote(cfg, moon, '/v3/countries', countries)).catch(() => []),
    ])
    const where = input.country ?? region?.alpha2 ?? null
    const countryMap = new Map(list.map((c) => [c.alpha2, c.name]))
    const names = new Intl.DisplayNames('en', { type: 'region' })
    const money = minor ? formatUnits(BigInt(minor), 2) : null
    let min: string | null = null,
      max: string | null = null
    let quote: Price | null = null,
      problem: string | null = null,
      choices: Method[] = []
    const keyed = test
      ? !!(cfg.MOONPAY_TEST_PUBLISHABLE_KEY && cfg.MOONPAY_TEST_SECRET_KEY)
      : !!(cfg.CDP_API_KEY_ID && cfg.CDP_API_KEY_SECRET)
    const country = list.find((c) => c.alpha2 === where)
    let supported = false
    if (test) {
      const all = await this.read('currencies', () => remote(cfg, moon, '/v3/currencies', currencies))
      const fiat = all.find((c) => c.type === 'fiat' && c.code === currency.toLowerCase())
      if (country?.isBuyAllowed && region?.isBuyAllowed) choices = ['card', 'apple', 'google']
      min = fiat?.minBuyAmount ?? null
      max = fiat?.maxBuyAmount ?? null
      supported = !!(choices.length && min && max && all.some((c) => c.code === 'sol' && c.supportsTestMode))
    } else if (keyed) {
      const all = await this.read('buy', () => remote(cfg, cdp, '/onramp/v1/buy/config', countryMethods))
      for (const { id } of all.countries) if (!countryMap.has(id)) countryMap.set(id, names.of(id) ?? id)
      const local = all.countries.find((c) => c.id === where)?.payment_methods ?? []
      if (local.some((m) => m.id === 'CARD')) choices.push('card')
      if (local.some((m) => m.id === 'APPLE_PAY')) choices.push('apple')
      if (choices.length) {
        const opts = await this.read('buy/' + where, () =>
          remote(cfg, cdp, '/onramp/v1/buy/options?country=' + where + '&networks=solana', currenciesByCountry),
        )
        const limits = opts.payment_currencies.find((f) => f.id === currency)?.limits
        const limit = limits?.find((l) => l.id === (input.method === 'apple' ? 'APPLE_PAY' : 'CARD'))
        min = limit?.min ?? null
        max = limit?.max ?? null
        supported = !!limit && opts.purchase_currencies.some((c) => c.symbol === 'USDC' && c.networks.some((n) => n.name === 'solana'))
      }
    }
    const outside = !test && keyed && !!where && countryMap.has(where) && !choices.length
    if (!keyed) problem = 'Card funding is unavailable on this network.'
    else if (!where || !countryMap.has(where)) problem = 'Choose your country to check available methods.'
    else if (!choices.length)
      problem = test
        ? 'MoonPay doesn’t offer purchases at this location.'
        : 'Coinbase doesn’t list a card for this country. You can check options in your Coinbase account.'
    else if (!choices.includes(input.method)) problem = 'Choose an available payment method.'
    else if (!supported) problem = 'This currency is unavailable for this method. Choose another currency.'
    else if (minor && min && max && (BigInt(minor) < units(min, 2) || BigInt(minor) > units(max, 2)))
      problem = 'Enter an amount between ' + min + ' and ' + max + ' ' + currency + '.'
    const trial = (!test && currency !== 'USD') || (!test && minor !== undefined && BigInt(minor) > 500n)
    if (!test && keyed && trial) problem = 'Coinbase trial purchases are limited to 5 USD. Choose USD and enter up to 5.'
    if (!problem && money && where) {
      if (test) {
        const p = new URLSearchParams({
          apiKey: cfg.MOONPAY_TEST_PUBLISHABLE_KEY!,
          baseCurrencyCode: currency.toLowerCase(),
          baseCurrencyAmount: money,
          areFeesIncluded: 'true',
          paymentMethod: methods[input.method],
        })
        const result = await remote(cfg, moon, '/v3/currencies/sol/buy_quote?' + p, buyQuote)
        const base = units(result.quoteCurrencyAmount, 9)
        quote = {
          total: result.totalAmount,
          fee: result.feeAmount,
          network: result.networkFeeAmount,
          extra: result.extraFeeAmount ?? '0',
          quotedBase: String(base),
          deliveryBase: String(base / 100n),
          at: new Date().toISOString(),
        }
      } else {
        const q = await remote(cfg, cdp, '/onramp/v1/buy/quote', cdpQuote, {
          purchaseCurrency: 'USDC',
          purchaseNetwork: 'solana',
          paymentAmount: money,
          paymentCurrency: currency,
          paymentMethod: input.method === 'apple' ? 'APPLE_PAY' : 'CARD',
          country: where,
        })
        if (q.purchase_amount.currency !== 'USDC' || [q.payment_total, q.network_fee, q.coinbase_fee].some((m) => m.currency !== currency))
          throw fundingError()
        const base = units(q.purchase_amount.value, 6)
        quote = {
          total: q.payment_total.value,
          fee: q.coinbase_fee.value,
          network: q.network_fee.value,
          extra: '0',
          quotedBase: String(base),
          deliveryBase: String(base),
          at: new Date().toISOString(),
        }
      }
      if (String(units(quote.total, 2)) !== minor || BigInt(quote.deliveryBase) <= 0n) throw fundingError()
    }
    return {
      cluster,
      currency,
      provider: test ? 'MoonPay' : 'Coinbase',
      asset: test ? 'SOL' : 'USDC',
      country: where,
      countryName: where ? (countryMap.get(where) ?? where) : null,
      countries: [...countryMap].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name)),
      choices,
      min,
      max,
      quote,
      problem,
      canCheck: outside && !trial && !!minor && input.method === 'card',
      detected: region?.alpha2 ?? null,
    }
  }
  async start(
    ip: string | null,
    input: FundingInput & { minor: string; country: string; wallet: string; theme: 'light' | 'dark' },
    id: string,
    checkOnly: boolean,
  ) {
    const cfg = this.cfg
    const clientIp = ip ?? cleanIp((await this.region(ip)).ipAddress)
    if (!clientIp) throw fundingError()
    const paymentAmount = formatUnits(BigInt(input.minor), 2)
    const redirectUrl = cfg.CARD_RETURN_ENABLED === '1' ? new URL('/card?order=' + id, cfg.APP_ORIGIN).href : undefined
    if (input.cluster === 'devnet') {
      const params = new URLSearchParams({
        apiKey: cfg.MOONPAY_TEST_PUBLISHABLE_KEY!,
        currencyCode: 'sol',
        walletAddress: input.wallet,
        baseCurrencyCode: input.currency.toLowerCase(),
        baseCurrencyAmount: paymentAmount,
        lockAmount: 'true',
        paymentMethod: methods[input.method],
        theme: input.theme,
        externalTransactionId: id,
        ...(redirectUrl ? { redirectURL: redirectUrl } : {}),
      })
      return moonpayUrl(params, cfg.MOONPAY_TEST_SECRET_KEY!, clientIp)
    }
    const { session } = await remote(
      cfg,
      platform,
      '/platform/v2/onramp/sessions',
      z.object({ session: z.object({ onrampUrl: z.string().url() }) }),
      {
        destinationAddress: input.wallet,
        purchaseCurrency: 'USDC',
        destinationNetwork: 'solana',
        paymentAmount,
        paymentCurrency: input.currency,
        ...(checkOnly ? {} : { country: input.country, paymentMethod: input.method === 'apple' ? 'APPLE_PAY' : 'CARD' }),
        clientIp,
        partnerUserRef: id,
        redirectUrl,
      },
    )
    const url = new URL(session.onrampUrl)
    if (!['https://pay.coinbase.com', 'https://buy.coinbase.com'].includes(url.origin) || url.username || url.password) throw fundingError()
    return url.href
  }
}
