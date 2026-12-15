/**
 * Kanjo's Devnet test desk. Jupiter trades on Mainnet only and the stocks don't exist on Devnet, so
 * this server wallet stands in for both: it gives each listed stock and coin a Devnet twin, and swaps
 * twins, test USDC and Devnet SOL at CoinGecko's live price in one transaction that it and the
 * person's wallet both sign. It pays every fee and account deposit, so a tester needs no SOL.
 *
 * On screens and in the API an asset keeps its Mainnet mint, so its page, chart and logo are the real
 * ones; only the token accounts use the twin. A twin's address follows from the desk's own address and
 * the Mainnet mint, so there is no list to store. Off when `DEVNET_DESK_KEY` is not set.
 */
import { randomUUID } from 'node:crypto'
import { CLUSTERS, divCeil, formatDecimal, MAINNET_COINS, shownToRawAtLeast, usdcNetwork } from '@kanjo/domain'
import { rawToShown, shownToRaw } from '@kanjo/solana'
import { getCreateAccountWithSeedInstruction, getTransferSolInstruction } from '@solana-program/system'
import {
  getBurnCheckedInstruction,
  getCreateAssociatedTokenIdempotentInstruction,
  getInitializeMint2Instruction,
  getMintToCheckedInstruction,
  getTransferCheckedInstruction,
} from '@solana-program/token'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithinSizeLimit,
  compileTransaction,
  createAddressWithSeed,
  createKeyPairSignerFromBytes,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signBytes,
  signTransactionMessageWithSigners,
  type Instruction,
  type KeyPairSigner,
} from '@solana/kit'
import { and, eq, gt, inArray, sql } from 'drizzle-orm'
import { trades } from '../db/schema'
import { ApiError, badRequest } from '../lib/errors'
import { referenceSigner } from '../routes/requests'
import type { Services } from '../services'
import { hash, partial } from './payment'
import { SOL_MINT, TOKEN_PROGRAM } from './service'
import { changed, outputText, type TradeInput, type TradeReview } from './trade'

/** Longer than a Mainnet quote: someone new is still reading. Inside the 32 blocks a review must have left to sign. */
const DESK_QUOTE_MS = 45_000
export const DESK_NAME = 'Kanjo test desk'
const USDC = CLUSTERS.devnet.usdcMint
/** Every twin has the same decimals; it is our own mint, so it needn't copy the Mainnet one. */
const TWIN_DECIMALS = 8
const MINT_SPACE = 82n
const DAY = 86_400_000
const SWAPS_A_DAY = 60
/** Twins are free to make. Test USDC and SOL come from faucets, so the desk pays out a little a day. */
const PAYOUT = {
  [USDC]: { raw: 10_000_000n, text: '10 test USDC' },
  [SOL_MINT]: { raw: 50_000_000n, text: '0.05 test SOL' },
} as const
/** Kept back for the fees and deposits of the next people. */
const SOL_FLOOR = 100_000_000n

let signer: { key: string; pair: Promise<KeyPairSigner> } | undefined
/** The desk's wallet, or null when there is none. */
export async function deskSigner(s: Services) {
  const key = s.config.DEVNET_DESK_KEY
  if (!key) return null
  if (signer?.key !== key)
    signer = {
      key,
      pair: createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(key) as number[])),
    }
  return signer.pair
}
const closed = () => new ApiError(409, 'desk-closed', 'Test swaps are closed right now. Try again later.')

export interface DeskAsset {
  /** The Mainnet mint: the asset's identity everywhere but on chain. */
  mint: string
  /** Its token on Devnet; SOL's own placeholder for SOL. */
  twin: string
  symbol: string
  name: string
  image: string | null
  coinId: string
  usd: number
  at: string | null
}

const twins = new Map<string, string>()
async function twinOf(desk: KeyPairSigner, mint: string) {
  const key = desk.address + mint
  let twin = twins.get(key)
  if (!twin) {
    twin = await createAddressWithSeed({
      baseAddress: desk.address,
      seed: seedOf(mint),
      programAddress: address(TOKEN_PROGRAM),
    })
    twins.set(key, twin)
  }
  return twin
}
/** A seed holds 32 bytes; the first 32 characters of a mint already tell any two apart. */
const seedOf = (mint: string) => mint.slice(0, 32)

/** Everything the desk swaps, priced by CoinGecko: Kanjo's coins and the listed stock tokens. */
export async function deskAssets(s: Services): Promise<Map<string, DeskAsset>> {
  const desk = await deskSigner(s)
  if (!desk) return new Map()
  const [rates, stocks] = await Promise.all([s.market.rates(), s.market.basketUniverse().catch(() => null)])
  const found = new Map<string, DeskAsset>()
  for (const [mint, coinId] of Object.entries(MAINNET_COINS)) {
    const coin = rates.value.coins[coinId]
    if (!coin?.prices.USD) continue
    const usdc = coinId === 'usd-coin'
    found.set(usdc ? USDC : mint, {
      mint: usdc ? USDC : mint,
      twin: usdc ? USDC : mint === SOL_MINT ? SOL_MINT : await twinOf(desk, mint),
      symbol: coin.symbol ?? mint.slice(0, 5),
      name: coin.name ?? coin.symbol ?? mint.slice(0, 5),
      image: coin.image ?? null,
      coinId,
      usd: coin.prices.USD,
      at: coin.updatedAt,
    })
  }
  for (const stock of stocks?.value ?? [])
    if (stock.price && !found.has(stock.mint))
      found.set(stock.mint, {
        mint: stock.mint,
        twin: await twinOf(desk, stock.mint),
        symbol: stock.symbol,
        name: stock.name,
        image: stock.image,
        coinId: stock.id,
        usd: stock.price,
        at: stock.updatedAt,
      })
  return found
}
const decimalsOf = (mint: string) => (mint === USDC ? 6 : mint === SOL_MINT ? 9 : TWIN_DECIMALS)
/** A price as an integer, so a swap's amounts never pass through a float. */
const scaled = (usd: number) => BigInt(Math.round(usd * 1e12))

/** What `raw` of one asset is worth in base units of another, rounded down; `up` rounds the other way. */
function convert(raw: bigint, from: DeskAsset, to: DeskAsset, up = false) {
  const top = raw * scaled(from.usd) * 10n ** BigInt(decimalsOf(to.mint))
  const bottom = scaled(to.usd) * 10n ** BigInt(decimalsOf(from.mint))
  return up ? divCeil(top, bottom) : top / bottom
}

async function pair(s: Services, req: TradeInput) {
  const desk = await deskSigner(s)
  if (!desk) throw closed()
  if (usdcNetwork(req.mint) || req.counter === req.mint) throw badRequest('Choose two different assets.')
  const assets = await deskAssets(s)
  const asset = assets.get(req.mint),
    other = assets.get(req.counter ?? USDC)
  if (!asset || !other)
    throw new ApiError(409, 'desk-unlisted', 'The test desk doesn’t have this one. Pick a listed stock or coin, or switch to Mainnet.')
  const buy = req.side === 'buy'
  return {
    desk,
    asset,
    other,
    from: buy ? other : asset,
    to: buy ? asset : other,
  }
}
function rawOf(amount: string, asset: DeskAsset) {
  const digits = decimalsOf(asset.mint)
  const raw = (amount.split('.')[1]?.length ?? 0) > digits ? null : shownToRaw(amount, digits, '1')
  if (!raw || raw > 18446744073709551615n) throw badRequest('Enter a positive amount with up to ' + digits + ' decimal places.')
  return raw
}

/** The same answer as a Mainnet estimate. The desk's price is fixed for the quote, so the minimum is the amount. */
export async function deskEstimate(s: Services, req: TradeInput) {
  const { from, to } = await pair(s, req)
  const raw = rawOf(req.amount, from),
    out = convert(raw, from, to)
  if (out <= 0n) throw badRequest('Enter a larger amount.')
  const quotedAt = Date.now(),
    receive = rawToShown(out, decimalsOf(to.mint))
  return {
    side: req.side,
    mint: req.mint,
    inputMint: from.mint,
    outputMint: to.mint,
    inAmount: String(raw),
    outAmount: String(out),
    minimumOut: String(out),
    priceImpactPct: 0,
    slippageBps: 0,
    venues: [DESK_NAME],
    quotedAt: new Date(quotedAt).toISOString(),
    expiresAt: new Date(quotedAt + DESK_QUOTE_MS).toISOString(),
    cluster: 'devnet' as const,
    amount: req.amount,
    multiplier: '1',
    counterMultiplier: '1',
    controls: [] as string[],
    pay: rawToShown(raw, decimalsOf(from.mint)),
    receive,
    minimum: receive,
  }
}
/** The smallest payment that brings at least the wanted amount. */
export async function deskTarget(s: Services, req: TradeInput) {
  const { from, to } = await pair(s, req)
  const raw = convert(rawOf(req.amount, to), to, from, true)
  return deskEstimate(s, {
    ...req,
    amount: formatDecimal({ digits: raw, scale: decimalsOf(from.mint) }),
  })
}

/** Test USDC and SOL are finite, so each wallet gets a daily share, and the desk must hold it. */
async function canPay(s: Services, desk: KeyPairSigner, wallet: string, mint: string, raw: bigint) {
  const today = and(
    eq(trades.cluster, 'devnet'),
    eq(trades.wallet, wallet),
    gt(trades.createdAt, new Date(Date.now() - DAY)),
    inArray(trades.status, ['approving', 'sent', 'checking', 'confirmed']),
  )
  const [used] = await s.db
    .select({
      swaps: sql<number>`count(*)::int`,
      paid: sql<string>`coalesce(sum((${trades.review}->>'minRaw')::numeric) filter (where ${trades.review}->>'output' = ${mint}), 0)::text`,
    })
    .from(trades)
    .where(today)
  if ((used?.swaps ?? 0) >= SWAPS_A_DAY)
    throw new ApiError(409, 'desk-limit', 'That’s ' + SWAPS_A_DAY + ' test swaps today, the most the test desk makes. Come back tomorrow.')
  const limit = PAYOUT[mint as keyof typeof PAYOUT]
  if (!limit) return
  if (BigInt(used?.paid ?? '0') + raw > limit.raw)
    throw new ApiError(
      409,
      'desk-limit',
      'The test desk pays out up to ' + limit.text + ' a day. Try less, or swap into another stock or coin.',
    )
  const rpc = s.chain.rpc('devnet')
  const held =
    mint === SOL_MINT
      ? (await rpc.getBalance(desk.address, { commitment: 'confirmed' }).send()).value - SOL_FLOOR
      : await heldBy(s, await s.chain.associatedTokenAccount(desk.address, mint, TOKEN_PROGRAM))
  if (held < raw)
    throw new ApiError(
      409,
      'desk-empty',
      'The test desk is out of ' + (mint === SOL_MINT ? 'SOL' : 'USDC') + ' right now. Swap into another stock or coin.',
    )
}
/** A token account's balance, zero when there is none. */
export async function heldBy(s: Services, account: string) {
  const { value } = await s.chain
    .rpc('devnet')
    .getAccountInfo(address(account), {
      encoding: 'jsonParsed',
      commitment: 'confirmed',
    })
    .send()
  const data = value?.data as { parsed?: { info?: { tokenAmount?: { amount?: string } } } } | undefined
  return BigInt(data?.parsed?.info?.tokenAmount?.amount ?? '0')
}

/** The instructions that make the twins that don't exist yet, at the desk's cost. */
async function openTwins(s: Services, desk: KeyPairSigner, assets: DeskAsset[]) {
  const own = assets.filter((asset) => asset.twin !== asset.mint)
  if (!own.length) return []
  const rpc = s.chain.rpc('devnet')
  const { value } = await rpc
    .getMultipleAccounts(
      own.map((asset) => address(asset.twin)),
      { encoding: 'base64', commitment: 'confirmed' },
    )
    .send()
  const missing = own.filter((_, i) => !value[i])
  if (!missing.length) return []
  const rent = await rpc.getMinimumBalanceForRentExemption(MINT_SPACE, { commitment: 'confirmed' }).send()
  return missing.map((asset): Instruction[] => [
    getCreateAccountWithSeedInstruction({
      payer: desk,
      newAccount: address(asset.twin),
      baseAccount: desk,
      base: desk.address,
      seed: seedOf(asset.mint),
      amount: rent,
      space: MINT_SPACE,
      programAddress: address(TOKEN_PROGRAM),
    }),
    getInitializeMint2Instruction({
      mint: address(asset.twin),
      decimals: TWIN_DECIMALS,
      mintAuthority: desk.address,
      freezeAuthority: null,
    }),
  ])
}
const accountOf = async (s: Services, owner: string, asset: DeskAsset) =>
  asset.mint === SOL_MINT ? owner : await s.chain.associatedTokenAccount(owner, asset.twin, TOKEN_PROGRAM)

/** Everything the desk gives: a twin is made on the spot, test USDC and SOL come from its own balance. */
async function give(s: Services, desk: KeyPairSigner, to: string, asset: DeskAsset, raw: bigint): Promise<Instruction[]> {
  if (asset.mint === SOL_MINT)
    return [
      getTransferSolInstruction({
        source: desk,
        destination: address(to),
        amount: raw,
      }),
    ]
  const account = address(await accountOf(s, to, asset)),
    mint = address(asset.twin)
  const open = getCreateAssociatedTokenIdempotentInstruction({
    payer: desk,
    owner: address(to),
    ata: account,
    mint,
  })
  const credit =
    asset.mint === USDC
      ? getTransferCheckedInstruction({
          source: address(await accountOf(s, desk.address, asset)),
          mint,
          destination: account,
          authority: desk,
          amount: raw,
          decimals: 6,
        })
      : getMintToCheckedInstruction({
          mint,
          token: account,
          mintAuthority: desk,
          amount: raw,
          decimals: TWIN_DECIMALS,
        })
  return [open, credit]
}
/** Everything the desk takes: a twin is burned, test USDC and SOL go back to its balance. */
async function take(s: Services, desk: KeyPairSigner, from: string, asset: DeskAsset, raw: bigint): Promise<Instruction[]> {
  const owner = createNoopSigner(address(from))
  if (asset.mint === SOL_MINT)
    return [
      getTransferSolInstruction({
        source: owner,
        destination: desk.address,
        amount: raw,
      }),
    ]
  const account = address(await accountOf(s, from, asset)),
    mint = address(asset.twin)
  if (asset.mint !== USDC)
    return [
      getBurnCheckedInstruction({
        account,
        mint,
        authority: owner,
        amount: raw,
        decimals: TWIN_DECIMALS,
      }),
    ]
  const till = address(await accountOf(s, desk.address, asset))
  return [
    getCreateAssociatedTokenIdempotentInstruction({
      payer: desk,
      owner: desk.address,
      ata: till,
      mint,
    }),
    getTransferCheckedInstruction({
      source: account,
      mint,
      destination: till,
      authority: owner,
      amount: raw,
      decimals: 6,
    }),
  ]
}

/** A swap ready to review: the same shape as a Mainnet one, with nothing for the person to pay in fees. */
export async function buildDeskTrade(s: Services, wallet: string, req: TradeInput) {
  const id = randomUUID(),
    rpc = s.chain.rpc('devnet')
  const { desk, asset, other, from, to } = await pair(s, req)
  if (wallet === desk.address) throw badRequest('Choose another wallet.')
  const raw = rawOf(req.amount, from),
    out = convert(raw, from, to)
  if (out <= 0n) throw badRequest('Enter a larger amount.')
  if (req.minimumReceive) {
    const due = shownToRawAtLeast(req.minimumReceive, decimalsOf(to.mint), '1')
    if (!due || out < due)
      throw new ApiError(409, 'trade-target-changed', 'The new quote falls below your target. Refresh the amount before reviewing.')
  }
  const [reference, source, target, , opening, taken, given, block, sol] = await Promise.all([
    referenceSigner(s, 'devnet', 'trade:' + id),
    accountOf(s, wallet, from),
    accountOf(s, wallet, to),
    canPay(s, desk, wallet, to.mint, out),
    openTwins(s, desk, [to]),
    take(s, desk, wallet, from, raw),
    give(s, desk, wallet, to, out),
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
    rpc.getBalance(address(wallet), { commitment: 'confirmed' }).send(),
  ])
  const held = from.mint === SOL_MINT ? sol.value : await heldBy(s, source)
  // The whole SOL balance can't go: an account left with less than its deposit is refused by the network.
  if (held < raw || (from.mint === SOL_MINT && sol.value - raw !== 0n && sol.value - raw < 890_880n))
    throw new ApiError(409, 'trade-balance', 'Not enough ' + from.symbol + ' in this wallet. Try a smaller amount.')
  const steps = [...opening.flat(), ...taken, ...given]
  // The reference signs along, so the swap can be found again from its own address.
  const last = steps.pop()!
  steps.push({
    ...last,
    accounts: [...(last.accounts ?? []), { address: reference.address, role: AccountRole.READONLY_SIGNER }],
  })
  const tx = compileTransaction(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayer(desk.address, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
      (m) => appendTransactionMessageInstructions(steps, m),
    ),
  )
  if (Object.keys(tx.signatures).length !== 3) throw changed()
  assertIsTransactionWithinSizeLimit(tx)
  const quotedAt = Date.now()
  const ticket = {
    ...req,
    other: req.counter
      ? {
          program: TOKEN_PROGRAM,
          decimals: decimalsOf(other.mint),
          multiplier: '1',
          controls: [],
          issuer: null,
          symbol: other.symbol,
        }
      : undefined,
    source,
    target,
    wallet,
    input: from.mint,
    output: to.mint,
    symbol: asset.symbol,
    program: TOKEN_PROGRAM,
    decimals: decimalsOf(asset.mint),
    multiplier: '1',
    raw: String(raw),
    minRaw: String(out),
  }
  const review: TradeReview = {
    ...ticket,
    cluster: 'devnet',
    desk: {
      input: from.twin,
      output: to.twin,
      usd: (Number(rawToShown(raw, decimalsOf(from.mint))) * from.usd).toFixed(6),
    },
    issuer: null,
    controls: [],
    quotedAt: new Date(quotedAt).toISOString(),
    expiresAt: new Date(quotedAt + DESK_QUOTE_MS).toISOString(),
    priceImpactPct: 0,
    slippageBps: 0,
    venues: [DESK_NAME],
    fee: '0',
    rent: '0',
    pay: rawToShown(raw, decimalsOf(from.mint)),
    receive: outputText(ticket, out),
    minimum: outputText(ticket, out),
    simulated: outputText(ticket, out),
    balance: rawToShown(held, decimalsOf(from.mint)),
    solBalance: rawToShown(sol.value, 9),
  }
  const message = Buffer.from(tx.messageBytes)
  return {
    id,
    cluster: CLUSTERS.devnet.id,
    wallet,
    mint: req.mint,
    reference: String(reference.address),
    message: message.toString('base64'),
    messageHash: hash(message),
    lastValidBlockHeight: block.value.lastValidBlockHeight,
    review,
  }
}

type Row = Pick<typeof trades.$inferSelect, 'id' | 'cluster' | 'wallet' | 'reference' | 'message' | 'messageHash'>
/** A trade's message as its signers see it. On Devnet the desk is the fee payer and signs that exact message. */
export async function tradeMessage(s: Services, r: Row) {
  const own = {
    message: r.message,
    messageHash: r.messageHash,
    payer: r.wallet,
  }
  if (r.cluster !== 'devnet') return own
  const desk = await deskSigner(s)
  if (!desk) throw closed()
  const signature = await signBytes(desk.keyPair.privateKey, Buffer.from(r.message, 'base64'))
  return {
    ...own,
    sponsor: {
      address: String(desk.address),
      reason: 'low-sol' as const,
      signature: Buffer.from(signature).toString('base64'),
      feeLamports: '0',
      rentLamports: '0',
    },
  }
}
/** Signed by the desk and the reference, simulated, and waiting only for the person's own signature. */
export async function deskApproval(s: Services, r: Row & { review: TradeReview }) {
  const desk = await deskSigner(s)
  if (!desk) throw closed()
  await canPay(s, desk, r.wallet, r.review.output, BigInt(r.review.minRaw))
  const signed = await partial(s, { id: 'trade:' + r.id, cluster: 'devnet', reference: r.reference }, await tradeMessage(s, r))
  const result = await s.chain
    .rpc('devnet')
    .simulateTransaction(getBase64EncodedWireTransaction(signed), {
      encoding: 'base64',
      sigVerify: false,
      commitment: 'confirmed',
    })
    .send()
  if (result.value.err) throw changed()
  return signed
}

/** Sends test stocks and SOL from the desk alone. Returns the signature once it is on its way. */
export async function giveFromDesk(s: Services, to: string, gifts: { asset: DeskAsset; raw: bigint }[]) {
  const desk = await deskSigner(s)
  if (!desk) throw closed()
  const opening = await openTwins(
    s,
    desk,
    gifts.map((gift) => gift.asset),
  )
  // Making a twin takes room, so new ones go out first, three at a time; after the first tester there are none.
  for (let i = 0; i < opening.length; i += 3) await landed(s, await send(s, desk, opening.slice(i, i + 3).flat()))
  const steps = await Promise.all(gifts.map((gift) => give(s, desk, to, gift.asset, gift.raw)))
  return send(s, desk, steps.flat())
}
async function send(s: Services, desk: KeyPairSigner, steps: Instruction[]) {
  const rpc = s.chain.rpc('devnet')
  const { value } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send()
  const signed = await signTransactionMessageWithSigners(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(desk, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
      (m) => appendTransactionMessageInstructions(steps, m),
    ),
  )
  assertIsTransactionWithinSizeLimit(signed)
  return rpc
    .sendTransaction(getBase64EncodedWireTransaction(signed), {
      encoding: 'base64',
      preflightCommitment: 'confirmed',
    })
    .send()
}
/** Waits until the network has confirmed a transaction of the desk's own. */
export async function landed(s: Services, id: Awaited<ReturnType<typeof send>>) {
  const rpc = s.chain.rpc('devnet')
  for (let i = 0; i < 40; i++) {
    const [status] = (await rpc.getSignatureStatuses([id]).send()).value
    if (status?.err) break
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new ApiError(503, 'desk-slow', 'Devnet didn’t confirm this in time. Try again in a minute.')
}
/** Base units of an asset worth `usd`. */
export const worth = (asset: DeskAsset, usd: number) => (scaled(usd) * 10n ** BigInt(decimalsOf(asset.mint))) / scaled(asset.usd)
