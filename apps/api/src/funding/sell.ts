import { createHash, createHmac } from 'node:crypto'
import { CLUSTERS, formatUnits, isBase58Address, isFiatCurrency, type FiatCurrency, type ClusterId } from '@kanjo/domain'
import { isSignature, signature } from '@solana/kit'
import { eq, and } from 'drizzle-orm'
import { z } from 'zod'
import { TOKEN_PROGRAM } from '../chain/service'
import { cardOrders, requests } from '../db/schema'
import { ApiError, badRequest } from '../lib/errors'
import { priceRequest } from '../routes/requests'
import type { Services } from '../services'
import type { Order } from './delivery'
import { countries, countryMethods, fundingError, remote, units } from './providers'

const cdp = 'api.developer.coinbase.com',
  moon = 'api.moonpay.com'
const value = z.union([z.string(), z.number()]).transform(String)
const coin = z.object({ currency: z.string(), value })
const details = z.object({ country: z.string(), method: z.string(), destination: z.string().optional() })
const tokens = z.array(
  z.object({
    code: z.string(),
    isSellSupported: z.boolean().nullish(),
    minSellAmount: value.nullish(),
    maxSellAmount: value.nullish(),
    supportsTestMode: z.boolean().optional(),
  }),
)
const options = z.object({
  sell_currencies: z.array(z.object({ symbol: z.string(), networks: z.array(z.object({ name: z.string() })) })),
  cashout_currencies: z.array(z.object({ id: z.string(), limits: z.array(z.object({ id: z.string(), min: value, max: value })) })),
})
const cdpQuote = z.object({ quote_id: z.string(), cashout_total: coin, sell_amount: coin, coinbase_fee: coin })
const moonQuote = z.object({
  baseCurrencyCode: z.string(),
  baseCurrencyAmount: value,
  quoteCurrencyAmount: value,
  quoteCurrency: z.object({ code: z.string() }),
  paymentMethod: z.string(),
  feeAmount: value,
  extraFeeAmount: value.nullish(),
})
const sale = z.object({
  id: z.string(),
  status: z.string(),
  asset: z.string(),
  network: z.string(),
  sell_amount: coin,
  total: coin,
  from_address: z.string().nullish(),
  to_address: z.string().nullish(),
  tx_hash: z.string().nullish(),
})
const testSale = z.object({
  id: z.string(),
  status: z.string(),
  externalTransactionId: z.string(),
  baseCurrency: z.object({ code: z.string() }),
  quoteCurrency: z.object({ code: z.string() }),
  baseCurrencyAmount: value,
  quoteCurrencyAmount: value,
  refundWalletAddress: z.string(),
  depositHash: z.string().nullish(),
  depositWallet: z.object({ walletAddress: z.string() }).nullish(),
})
const payout: Record<string, string> = {
  ACH_BANK_ACCOUNT: 'Bank account (ACH)',
  FIAT_WALLET: 'Coinbase cash balance',
  SEPA_BANK_ACCOUNT: 'Bank account (SEPA)',
  PAYPAL: 'PayPal',
  CARD: 'Card',
}
type Query = { cluster: ClusterId; country?: string; currency: FiatCurrency; amount?: string; method?: string }
export type SaleQuote = { total: string; fee: string; extra: string; method: string; quoteId: string }
export async function sellOptions(s: Services, ip: string | null, input: Query) {
  const { cluster, currency, amount } = input
  const { config: cfg, funding } = s
  const test = cluster === 'devnet'
  const [region, list] = await Promise.all([
    funding.region(ip).catch(() => null),
    funding.read('countries', () => remote(cfg, moon, '/v3/countries', countries)).catch(() => []),
  ])
  const place = input.country ?? region?.alpha2 ?? null
  const locales = new Map(list.map((v) => [v.alpha2, v.name]))
  let methods: { id: string; name: string }[] = [],
    problem: string | null = null,
    quote: SaleQuote | null = null
  const decimals = test ? 9 : 6
  const size = amount ? formatUnits(BigInt(amount), decimals) : null
  if (!place) problem = 'Choose your country to check payout options.'
  else if (test) {
    const assets = await funding.read('sell-tokens', () => remote(cfg, moon, '/v3/currencies', tokens))
    const sol = assets.find((a) => a.code === 'sol')
    if (!region?.isSellAllowed || !list.find((c) => c.alpha2 === place)?.isSellAllowed)
      problem = 'MoonPay doesn’t offer test sales at this location.'
    else if (!sol?.supportsTestMode || !sol.isSellSupported || !cfg.MOONPAY_TEST_PUBLISHABLE_KEY || !cfg.MOONPAY_TEST_SECRET_KEY)
      problem = 'MoonPay test sales are unavailable.'
    else if (!assets.find((a) => a.code === currency.toLowerCase())?.isSellSupported) problem = 'Choose another payout currency.'
    else {
      methods = [{ id: 'sandbox', name: 'MoonPay test payout' }]
      if (amount && size) {
        if (
          (sol.minSellAmount && BigInt(amount) < units(sol.minSellAmount, 9)) ||
          (sol.maxSellAmount && BigInt(amount) > units(sol.maxSellAmount, 9))
        )
          problem = 'Choose an amount between ' + sol.minSellAmount + ' and ' + sol.maxSellAmount + ' SOL.'
        else {
          const args = new URLSearchParams({
            apiKey: cfg.MOONPAY_TEST_PUBLISHABLE_KEY,
            baseCurrencyAmount: size,
            quoteCurrencyCode: currency.toLowerCase(),
          })
          const q = await remote(cfg, moon, '/v3/currencies/sol/sell_quote?' + args, moonQuote)
          if (
            q.baseCurrencyCode !== 'sol' ||
            q.quoteCurrency.code !== currency.toLowerCase() ||
            units(q.baseCurrencyAmount, 9) !== BigInt(amount)
          )
            throw fundingError()
          quote = { total: q.quoteCurrencyAmount, fee: q.feeAmount, extra: q.extraFeeAmount ?? '0', method: q.paymentMethod, quoteId: '' }
        }
      }
    }
  } else {
    const available = await funding.read('sell', () => remote(cfg, cdp, '/onramp/v1/sell/config', countryMethods))
    const names = new Intl.DisplayNames('en', { type: 'region' })
    for (const c of available.countries) if (!locales.has(c.id)) locales.set(c.id, names.of(c.id) ?? c.id)
    const supported =
      available.countries
        .find((c) => c.id === place)
        ?.payment_methods.map((v) => v.id)
        .filter((id) => payout[id]) ?? []
    if (!supported.length) problem = 'Coinbase doesn’t list a cash payout for this country. You can still send USDC to a wallet.'
    else {
      const opts = await funding.read('sell/' + place, () =>
        remote(cfg, cdp, '/onramp/v1/sell/options?country=' + place + '&networks=solana', options),
      )
      const limits = opts.cashout_currencies.find((c) => c.id === currency)?.limits ?? []
      methods = supported.filter((id) => limits.some((l) => l.id === id)).map((id) => ({ id, name: payout[id]! }))
      const choice = methods.find((m) => m.id === input.method) ?? methods[0]
      if (!opts.sell_currencies.some((t) => t.symbol === 'USDC' && t.networks.some((n) => n.name === 'solana')))
        problem = 'Solana USDC sales aren’t available in this country.'
      else if (!choice) problem = 'No payout in ' + currency + ' here. Choose a supported currency.'
      else if (size && amount) {
        const q = await remote(cfg, cdp, '/onramp/v1/sell/quote', cdpQuote, {
          country: place,
          sellCurrency: 'USDC',
          sellNetwork: 'solana',
          sellAmount: size,
          cashoutCurrency: currency,
          paymentMethod: choice.id,
        }).catch(() => null)
        const limit = limits.find((l) => l.id === choice.id)
        if (!q)
          problem =
            'No quote for this amount. ' +
            (limit ? 'Payout range is ' + limit.min + ' to ' + limit.max + ' ' + currency + '.' : 'Try again later.')
        else if (
          q.sell_amount.currency !== 'USDC' ||
          units(q.sell_amount.value, 6) !== BigInt(amount) ||
          q.cashout_total.currency !== currency ||
          q.coinbase_fee.currency !== currency
        )
          throw fundingError()
        else quote = { total: q.cashout_total.value, fee: q.coinbase_fee.value, extra: '0', method: choice.id, quoteId: q.quote_id }
      }
    }
  }
  return {
    cluster,
    currency,
    country: place,
    countryName: place ? (locales.get(place) ?? place) : null,
    countries: [...locales].map(([code, name]) => ({ code, name })).sort((a, b) => a.name.localeCompare(b.name)),
    quote,
    problem,
    methods,
  }
}
export async function launchSale(s: Services, ip: string | null, order: Order, quote: SaleQuote) {
  const cfg = s.config
  const { id, cluster, wallet } = order
  const size = formatUnits(order.assetBase!, cluster === 'devnet' ? 9 : 6)
  if (cluster === 'devnet') {
    const args = new URLSearchParams({
      apiKey: cfg.MOONPAY_TEST_PUBLISHABLE_KEY!,
      baseCurrencyCode: 'sol',
      baseCurrencyAmount: size,
      quoteCurrencyCode: order.fiatCurrency!.toLowerCase(),
      refundWalletAddress: wallet,
      externalTransactionId: id,
      lockAmount: 'true',
      paymentMethod: quote.method,
    })
    const raw = '?' + args.toString()
    const mac = createHmac('sha256', cfg.MOONPAY_TEST_SECRET_KEY!).update(raw).digest('base64')
    return 'https://sell-sandbox.moonpay.com/' + raw + '&signature=' + encodeURIComponent(mac)
  }
  if (cfg.NODE_ENV === 'production' && cfg.CARD_RETURN_ENABLED !== '1')
    throw new ApiError(503, 'return-disabled', 'Coinbase returns are not configured yet.')
  const clientIp = ip ?? (await s.funding.region(ip)).ipAddress
  const { token } = await remote(cfg, cdp, '/onramp/v1/token', z.object({ token: z.string().min(1) }), {
    addresses: [{ address: wallet, blockchains: ['solana'] }],
    assets: ['USDC'],
    clientIp,
  })
  const redirectUrl = new URL('/cash-out?order=' + id, cfg.CARD_RETURN_ENABLED === '1' ? cfg.APP_ORIGIN : 'http://localhost:5173').href
  return (
    'https://pay.coinbase.com/v3/sell/input?' +
    new URLSearchParams({
      partnerUserRef: id,
      sessionToken: token,
      redirectUrl,
      defaultAsset: 'USDC',
      defaultNetwork: 'solana',
      defaultCashoutMethod: quote.method,
      presetCryptoAmount: size,
      fiatCurrency: order.fiatCurrency!,
      disableEdit: 'true',
      quoteId: quote.quoteId,
    })
  )
}
export function saleView(row: Order) {
  return {
    id: row.id,
    wallet: row.wallet,
    cluster: row.cluster,
    status: row.status,
    total: String(row.fiatMinor),
    currency: row.fiatCurrency,
    amount: String(row.assetBase),
    destination: details.parse(row.detail).destination ?? null,
    requestId: row.requestId,
    signature: row.deliverySignature,
    at: row.createdAt.toISOString(),
  }
}
type Event = {
  providerId: string
  stage: 'deposit' | 'processing' | 'failed' | 'review' | 'completed'
  destination?: string
  sig?: string
  total?: bigint
}
async function readSale(s: Services, row: Order): Promise<Event | null> {
  if (row.cluster === 'devnet') {
    const response = await fetch(
      'https://api.moonpay.com/v3/sell_transactions/ext/' +
        row.id +
        '?' +
        new URLSearchParams({ apiKey: s.config.MOONPAY_TEST_PUBLISHABLE_KEY! }),
      { redirect: 'error', signal: AbortSignal.timeout(9000) },
    ).catch(() => null)
    if (!response || (!response.ok && response.status !== 404)) throw fundingError()
    if (response.status === 404) {
      await response.body?.cancel()
      return null
    }
    const o = testSale.parse(await response.json())
    const providerId = o.id
    if (
      o.externalTransactionId !== row.id ||
      o.refundWalletAddress !== row.wallet ||
      o.baseCurrency.code !== 'sol' ||
      o.quoteCurrency.code.toUpperCase() !== row.fiatCurrency ||
      units(o.baseCurrencyAmount, 9) !== row.assetBase
    )
      return { providerId, stage: 'review' }
    if (o.status === 'failed' || o.status === 'cancelled') return { providerId, stage: 'failed' }
    return {
      providerId,
      stage: o.status === 'completed' ? 'completed' : 'processing',
      destination: o.depositWallet?.walletAddress,
      sig: o.depositHash ?? undefined,
      total: units(o.quoteCurrencyAmount, 2),
    }
  }
  const { transactions } = await remote(
    s.config,
    cdp,
    '/onramp/v1/sell/user/' + row.id + '/transactions?page_size=2',
    z.object({ transactions: z.array(sale) }),
  )
  const o = transactions[0]
  if (!o) return null
  const providerId = o.id
  if (
    transactions.length !== 1 ||
    o.network.toLowerCase() !== 'solana' ||
    o.asset !== 'USDC' ||
    o.sell_amount.currency !== 'USDC' ||
    o.total.currency !== row.fiatCurrency ||
    units(o.sell_amount.value, 6) !== row.assetBase ||
    o.from_address !== row.wallet
  )
    return { providerId, stage: 'review' }
  if (o.status === 'TRANSACTION_STATUS_FAILED') return { providerId, stage: 'failed' }
  if (!o.to_address || !isBase58Address(o.to_address) || o.to_address === row.wallet) return { providerId, stage: 'review' }
  return {
    providerId,
    stage:
      o.status === 'TRANSACTION_STATUS_SUCCESS'
        ? 'completed'
        : o.status === 'TRANSACTION_STATUS_STARTED' && !o.tx_hash
          ? 'deposit'
          : 'processing',
    destination: o.to_address,
    sig: o.tx_hash ?? undefined,
    total: units(o.total.value, 2),
  }
}
async function matches(s: Services, row: Order, sig: string, to?: string) {
  if (!isSignature(sig)) return false
  const tx = await s.rpcs[row.cluster]
    .getTransaction(signature(sig), { encoding: 'json', commitment: 'finalized', maxSupportedTransactionVersion: 0 })
    .send()
  if (
    !tx?.meta ||
    tx.meta.err ||
    tx.transaction.signatures[0] !== sig ||
    !tx.blockTime ||
    Number(tx.blockTime) * 1000 < row.createdAt.getTime() - 60000
  )
    return false
  const msg = tx.transaction.message
  const keys: string[] = [...msg.accountKeys, ...(tx.meta.loadedAddresses?.writable ?? []), ...(tx.meta.loadedAddresses?.readonly ?? [])]
  const payer = keys.indexOf(row.wallet)
  if (payer < 0 || payer >= Number(msg.header.numRequiredSignatures)) return false
  if (row.cluster === 'devnet') {
    const delta = (i: number) => tx.meta!.postBalances[i]! - tx.meta!.preBalances[i]!
    // The sell record can contain only the deposit hash. In that case require a
    // single, unambiguous credit of this size in the provider-identified transaction.
    const credits = keys.filter((_, i) => delta(i) === row.assetBase)
    return credits.length === 1 && (!to || credits[0] === to) && -delta(payer) === row.assetBase! + (payer === 0 ? tx.meta.fee : 0n)
  }
  const { preTokenBalances: before, postTokenBalances: after } = tx.meta
  if (!before || !after || !to) return false
  const sum = (tokens: typeof before, w: string) =>
    tokens.reduce(
      (sum, t) =>
        t.owner === w && t.mint === CLUSTERS.mainnet.usdcMint && t.programId === TOKEN_PROGRAM ? sum + BigInt(t.uiTokenAmount.amount) : sum,
      0n,
    )
  return sum(before, row.wallet) - sum(after, row.wallet) === row.assetBase && sum(after, to) - sum(before, to) === row.assetBase
}
export async function syncSale(s: Services, row: Order) {
  if (row.side !== 'sell' || ['completed', 'failed'].includes(row.status)) return row
  const report = await readSale(s, row)
  const detail = details.parse(row.detail)
  const age = Date.now() - row.createdAt.getTime()
  let stage: string = report?.stage ?? (age > 30 * 60_000 && !row.providerOrderId ? 'unpaid' : row.status)
  let sig: string | null = null
  if (report) {
    if (
      (row.providerOrderId && row.providerOrderId !== report.providerId) ||
      (detail.destination && report.destination !== detail.destination) ||
      (report.total !== undefined && report.total !== row.fiatMinor)
    )
      stage = 'review'
    else if (report.destination) detail.destination = report.destination
    if (stage === 'completed') {
      if (report.sig && (await matches(s, row, report.sig, report.destination))) sig = report.sig
      else stage = 'verifying'
    }
  }
  if (stage === 'deposit' && row.requestId) {
    const [bill] = await s.db.select().from(requests).where(eq(requests.id, row.requestId))
    if (bill?.status === 'paid' || bill?.status === 'checking') stage = 'processing'
    else if (!bill || bill.status === 'cancelled' || bill.status === 'expired') stage = 'review'
  }
  if (stage === 'deposit' && (age > 15 * 60_000 || row.status === 'review')) stage = 'review'
  const terminal = ['completed', 'failed'].includes(stage) || (stage === 'unpaid' && age > 24 * 3600_000)
  const [result] = await s.db
    .update(cardOrders)
    .set({
      status: stage,
      detail,
      providerOrderId: row.providerOrderId ?? report?.providerId,
      deliverySignature: sig,
      version: row.version + 1,
      updatedAt: new Date(),
      nextCheckAt: terminal ? null : new Date(Date.now() + (age > 180000 ? 120000 : 15000)),
    })
    .where(and(eq(cardOrders.id, row.id), eq(cardOrders.version, row.version)))
    .returning()
  if (!result) throw new ApiError(409, 'checking', 'Checking this order. Refresh the status.')
  return result
}
export async function reviewDeposit(s: Services, row: Order) {
  const to = details.parse(row.detail).destination
  if (
    row.side !== 'sell' ||
    row.cluster !== 'mainnet' ||
    row.status !== 'deposit' ||
    !to ||
    !row.assetBase ||
    !isFiatCurrency(row.fiatCurrency)
  )
    throw badRequest('Refresh the cash-out status before sending.')
  if (row.requestId) return row.requestId
  const check = await s.chain.sendCheck(row.cluster, to)
  if (check.stale || !check.value.destinationIsWallet) throw badRequest('The payout address needs checking with Coinbase.')
  const issue = await priceRequest(s, row.cluster, row.fiatCurrency, { sender: row.wallet, exactBase: row.assetBase })
  return s.db.transaction(async (tx) => {
    const [latest] = await tx.select().from(cardOrders).where(eq(cardOrders.id, row.id)).for('update')
    if (!latest || latest.version !== row.version || latest.status !== 'deposit') throw badRequest('The order changed. Check its status.')
    if (latest.requestId) return latest.requestId
    const digest = createHash('sha256')
      .update('withdraw:' + row.id)
      .digest('hex')
    const bill = await issue(tx, {
      kind: 'send',
      recipient: to,
      label: 'Coinbase cash-out deposit',
      idempotencyKey: digest,
      payloadHash: digest,
    })
    if (!bill) throw badRequest('Check the existing transfer before continuing.')
    await tx
      .update(cardOrders)
      .set({ requestId: bill.id, version: row.version + 1, updatedAt: new Date() })
      .where(eq(cardOrders.id, row.id))
    return bill.id
  })
}

// A pending provider payout can change after the review opens. Check again before asking for a
// wallet signature and accepting it, including when the user returns from a suspended app.
export async function guardDeposit(s: Services, tx: import('../chain/payment').Tx, bill: typeof requests.$inferSelect) {
  if (bill.kind !== 'send') return
  const [row] = await tx
    .select()
    .from(cardOrders)
    .where(and(eq(cardOrders.side, 'sell'), eq(cardOrders.requestId, bill.id)))
    .for('update')
  if (!row) return
  const event = await readSale(s, row)
  if (
    row.cluster !== bill.cluster ||
    row.wallet !== bill.ownerWallet ||
    row.assetBase !== bill.usdcBase ||
    row.status !== 'deposit' ||
    Date.now() - row.createdAt.getTime() > 900000 ||
    event?.stage !== 'deposit' ||
    event.providerId !== row.providerOrderId ||
    event.total !== row.fiatMinor ||
    event.destination !== bill.recipient
  )
    throw new ApiError(409, 'payout-changed', 'The payout needs checking. Return to Cash out before approving a transfer.')
}
