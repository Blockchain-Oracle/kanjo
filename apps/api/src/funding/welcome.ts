/**
 * What a wallet new to Devnet starts with, so nobody has to look at an empty Kanjo: test stocks and
 * coins, a little SOL, and a first payment in test USDC. All of it is real on Devnet and comes from the
 * test desk (chain/desk.ts). The USDC travels as an ordinary Kanjo send, so its receipt is an ordinary
 * receipt. The same desk can be a shop with a bill to pay, or the friend who pays a tester's request.
 */
import { randomBytes } from 'node:crypto'
import { CLUSTERS, JUP_MINT, NVDAX_MINT, SKR_MINT, SOL_MINT, SPYX_MINT, TSLAX_MINT, sendFiatMinor, type FiatCurrency } from '@kanjo/domain'
import { rawToShown } from '@kanjo/solana'
import { getBase64EncodedWireTransaction, getTransactionDecoder, partiallySignTransaction } from '@solana/kit'
import { and, count, eq, gt, sql } from 'drizzle-orm'
import { deskAssets, deskSigner, giveFromDesk, heldBy, landed, worth } from '../chain/desk'
import { paymentCosts } from '../chain/payment-options'
import { prepare, submit } from '../chain/payment'
import { TOKEN_PROGRAM } from '../chain/service'
import { deskGifts, receipts, requests, wallets } from '../db/schema'
import { ApiError, notFound } from '../lib/errors'
import { priceRequest } from '../routes/requests'
import type { Services } from '../services'
import { requestTestMoney, type FaucetToken } from './faucet'

/** In US dollars at CoinGecko's price. Stocks and coins cost the desk nothing to make. */
const STARTER: readonly [mint: string, usd: number][] = [
  [NVDAX_MINT, 240],
  [SPYX_MINT, 180],
  [TSLAX_MINT, 95],
  [JUP_MINT, 40],
  [SKR_MINT, 25],
]
const LAMPORTS = 12_000_000n
const USDC = 2_000_000n
const BILL = 500_000n
const DAY = 86_400_000
const PER_IP = 12
const A_DAY = 150
const PAYS_A_DAY = 3
const PAYS_UP_TO = 2_000_000n
const USDC_MINT = CLUSTERS.devnet.usdcMint

/** Welcomes by IP in the last day. Test money, so a restart may forget them. */
const visits = new Map<string, number[]>()
const recent = (ip: string) => (visits.get(ip) ?? []).filter((at) => at > Date.now() - DAY)
const key = () => randomBytes(18).toString('base64url')

/** The desk signs and sends a Kanjo payment as any payer does: same review, same checks, same receipt. */
async function payFromDesk(s: Services, id: string) {
  const desk = await deskSigner(s)
  if (!desk) throw new ApiError(409, 'desk-closed', 'The test desk is closed right now.')
  const costs = await paymentCosts(s, id, desk.address, 'devnet', true)
  const ready = await prepare(s, id, desk.address, 'devnet', {
    sponsor: costs.sponsor,
    feeLamports: costs.feeLamports,
    rentLamports: costs.rentLamports,
    usdcBase: costs.due,
  })
  const message = getTransactionDecoder().decode(Buffer.from(ready.transaction, 'base64'))
  const signed = await partiallySignTransaction([desk.keyPair], message)
  await submit(s, ready.id, 'devnet', id, [desk.address], getBase64EncodedWireTransaction(signed))
}

async function sendWelcome(s: Services, wallet: string) {
  const desk = await known(s)
  const till = await s.chain.associatedTokenAccount(desk.address, USDC_MINT, TOKEN_PROGRAM)
  if ((await heldBy(s, till)) < USDC) return null
  const issue = await priceRequest(s, 'devnet', 'USD', {
    sender: desk.address,
    exactBase: USDC,
  })
  const key = 'welcome:' + wallet
  const made = await s.db.transaction((tx) =>
    issue(tx, {
      kind: 'send',
      recipient: wallet,
      label: 'Welcome to Kanjo',
      idempotencyKey: key,
      payloadHash: 'welcome',
    }),
  )
  // Tried before: the same payment again, never a second one.
  const bill =
    made ??
    (
      await s.db
        .select()
        .from(requests)
        .where(and(eq(requests.ownerWallet, desk.address), eq(requests.cluster, 'devnet'), eq(requests.idempotencyKey, key)))
    )[0]
  if (!bill) return null
  // Still 'paying' when the network dropped in between. `prepare` refuses a second one while one is on its way.
  if (bill.status === 'open' || bill.status === 'paying') await payFromDesk(s, bill.id)
  return bill.id
}

/** Without a desk, or when it has run out: Coinbase's faucet, and only what the wallet doesn't have. */
async function faucet(s: Services, wallet: string, tokens: FaucetToken[]) {
  const answers = await Promise.allSettled(tokens.map((token) => requestTestMoney(s.config, wallet, token)))
  return answers.some((answer) => answer.status === 'fulfilled')
}

export async function welcome(s: Services, wallet: string, ip: string) {
  const desk = await deskSigner(s)
  const { value: now } = await s.chain.holdings('devnet', wallet)
  const needs: FaucetToken[] = []
  if (BigInt(now.lamports) === 0n) needs.push('sol')
  if (!now.tokens.some((token) => token.mint === USDC_MINT && BigInt(token.raw) > 0n)) needs.push('usdc')
  const [before] = await s.db.select().from(deskGifts).where(eq(deskGifts.wallet, wallet))
  const held = before !== undefined || needs.length === 0
  if (before) return { stocks: false, money: false, held }
  const [today] = await s.db
    .select({ total: count() })
    .from(deskGifts)
    .where(gt(deskGifts.createdAt, new Date(Date.now() - DAY)))
  if (!desk || recent(ip).length >= PER_IP || (today?.total ?? 0) >= A_DAY)
    return {
      stocks: false,
      money: needs.length > 0 && (await faucet(s, wallet, needs)),
      held,
    }

  const assets = await deskAssets(s)
  const gifts = STARTER.flatMap(([mint, usd]) => {
    const asset = assets.get(mint)
    return asset ? [{ asset, raw: worth(asset, usd), usd }] : []
  })
  const items = gifts.map(({ asset, raw, usd }) => ({
    mint: asset.mint,
    symbol: asset.symbol,
    image: asset.image,
    amount: rawToShown(raw, 8),
    usd,
  }))
  // The row is the lock: two taps at once, or two phones with one wallet, still make one welcome.
  const [mine] = await s.db.insert(deskGifts).values({ wallet, items }).onConflictDoNothing().returning()
  if (!mine) return { stocks: false, money: false, held: true }
  visits.set(ip, [...recent(ip), Date.now()])
  const sol = assets.get(SOL_MINT)
  let sent = false
  try {
    const id = await giveFromDesk(s, wallet, [...gifts, ...(sol ? [{ asset: sol, raw: LAMPORTS }] : [])])
    sent = true
    await s.db.update(deskGifts).set({ signature: id }).where(eq(deskGifts.wallet, wallet))
    await landed(s, id)
    s.chain.recheck('devnet', wallet)
  } catch (error) {
    // Already on its way: it may still land, so it stays the one gift.
    if (sent) return { stocks: true, money: false, held: true }
    await s.db.delete(deskGifts).where(eq(deskGifts.wallet, wallet))
    console.error('Test desk could not welcome a wallet: ' + (error instanceof Error ? error.name : 'error'))
    return {
      stocks: false,
      money: needs.length > 0 && (await faucet(s, wallet, needs)),
      held,
    }
  }
  // The money follows as a payment of its own, so nobody waits on two in a row.
  void deliver(s, wallet, needs.includes('usdc')).catch(() => {})
  return { stocks: true, money: true, held: true }
}

/** Solana's RPC drops out now and then, and nobody asks for this money twice, so it tries for two minutes. */
const TRY_AGAIN_MS = [5_000, 15_000, 30_000, 60_000]
async function deliver(s: Services, wallet: string, fallback: boolean) {
  let request: string | null = null
  for (const wait of [...TRY_AGAIN_MS, null]) {
    try {
      request = await sendWelcome(s, wallet)
      break
    } catch {
      if (wait === null) console.error('Test desk could not send a welcome payment')
      else await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
  if (request) await s.db.update(deskGifts).set({ requestId: request }).where(eq(deskGifts.wallet, wallet))
  else if (!fallback || !(await faucet(s, wallet, ['usdc']))) return
  const account = await s.chain.associatedTokenAccount(wallet, USDC_MINT, TOKEN_PROGRAM)
  for (let i = 0; i < 30 && (await heldBy(s, account)) === 0n; i++) await new Promise((resolve) => setTimeout(resolve, 1000))
  s.chain.recheck('devnet', wallet)
}

/** The desk's own row among the wallets, so it can own requests and sends. */
async function known(s: Services) {
  const desk = await deskSigner(s)
  if (!desk) throw new ApiError(409, 'desk-closed', 'The test desk is closed right now.')
  await s.db.insert(wallets).values({ address: desk.address }).onConflictDoNothing()
  return desk
}
/** A bill from Kanjo's test café, for someone with nobody to pay yet. */
export async function testBill(s: Services, currency: FiatCurrency) {
  const desk = await known(s)
  const rate = (await s.market.rates()).value.usdc[currency]
  if (!rate) throw new ApiError(503, 'rate-unavailable', 'A fresh USDC rate is unavailable. Try again shortly.')
  const issue = await priceRequest(s, 'devnet', currency, String(sendFiatMinor(BILL, currency, rate)))
  const bill = await s.db.transaction((tx) =>
    issue(tx, {
      kind: 'request',
      recipient: desk.address,
      label: 'Kanjo test café · Flat white',
      idempotencyKey: key(),
      payloadHash: 'test-bill',
    }),
  )
  if (!bill) throw new ApiError(503, 'desk-slow', 'Couldn’t write the test bill. Try again.')
  return { id: bill.id }
}

/** The desk pays a tester's own small request, so they can watch one get paid. */
export async function testPayer(s: Services, id: string, owners: readonly string[]) {
  const desk = await known(s)
  const [bill] = await s.db.select().from(requests).where(eq(requests.id, id))
  if (!bill || bill.cluster !== 'devnet' || bill.kind === 'send' || !owners.includes(bill.ownerWallet))
    throw notFound('This request could not be found.')
  if (bill.usdcBase > PAYS_UP_TO) throw new ApiError(409, 'desk-limit', 'The test desk pays requests of up to 2 test USDC.')
  const [paid] = await s.db
    .select({ total: count() })
    .from(receipts)
    .where(
      and(
        eq(receipts.cluster, 'devnet'),
        gt(receipts.createdAt, new Date(Date.now() - DAY)),
        sql`${receipts.body}->>'payer' = ${String(desk.address)} and ${receipts.body}->>'recipient' = ${bill.ownerWallet}`,
      ),
    )
  // The welcome itself is one of them.
  if ((paid?.total ?? 0) > PAYS_A_DAY)
    throw new ApiError(409, 'desk-limit', 'The test desk has paid you ' + PAYS_A_DAY + ' times today. Try again tomorrow.')
  await payFromDesk(s, id)
  return { ok: true }
}
