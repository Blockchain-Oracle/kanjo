import { simulateAtSnapshot } from './rpc'
import { SLIPPAGE_BPS, QUOTE_TTL_MS } from '@kanjo/domain'
import { rawToShown } from '@kanjo/solana'
import {
  getCloseAccountInstruction,
  getCreateAssociatedTokenIdempotentInstruction,
  getSyncNativeInstruction,
  getTransferCheckedInstruction,
} from '@solana-program/token'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithinSizeLimit,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createNoopSigner,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
  type Transaction,
  type TransactionMessageBytesBase64,
} from '@solana/kit'
import { z } from 'zod'
import type { Services } from '../services'
import { ApiError } from '../lib/errors'
import { MAINNET_USDC } from '../market/service'
import type { Bill } from './payment'
import { readHoldings, type Holding } from './holdings'
import { SOL_MINT, TOKEN_PROGRAM, TOKEN_2022_PROGRAM, uiMultiplier } from './service'

const invalid = () => new ApiError(409, 'invalid-swap', 'Couldn’t verify this Jupiter route. Check a new quote or choose another asset.')
const insufficient = () =>
  new ApiError(409, 'not-enough', 'The wallet doesn’t cover this swap and its account costs. Choose another asset.')
const usdc = address(MAINNET_USDC)
const jup = address('JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4')
const amount = z.string().regex(/^[1-9][0-9]{0,19}$/)
const quoteSchema = z.object({
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: amount,
  outAmount: amount,
  otherAmountThreshold: amount,
  swapMode: z.enum(['ExactIn', 'ExactOut']),
  slippageBps: z.literal(SLIPPAGE_BPS),
  priceImpactPct: z.coerce.number().finite().nullish(),
  routePlan: z
    .array(z.object({ swapInfo: z.object({ ammKey: z.string(), label: z.string().max(90).optional() }) }))
    .min(1)
    .max(12),
})
const ixSchema = z.object({
  programId: z.literal(String(jup)),
  accounts: z
    .array(z.object({ pubkey: z.string(), isSigner: z.boolean(), isWritable: z.boolean() }))
    .min(3)
    .max(80),
  data: z.string().max(1650),
})
export const builtSchema = z.object({
  swapInstruction: ixSchema,
  addressLookupTableAddresses: z.array(z.string()).max(10).nullish(),
  addressesByLookupTableAddress: z.record(z.string(), z.array(z.string())).nullish(),
  tokenLedgerInstruction: z.null().optional(),
  tipInstruction: z.null().optional(),
  otherInstructions: z.array(z.unknown()).max(0).nullish(),
})
const ceiling = (v: bigint, d: bigint) => (v + d - 1n) / d
type Price = z.infer<typeof quoteSchema>
export function validated(data: unknown, mint: string, mode: Price['swapMode'], size: bigint, output: string = MAINNET_USDC) {
  const q = quoteSchema.safeParse(data)
  if (
    !q.success ||
    q.data.inputMint !== mint ||
    q.data.outputMint !== output ||
    q.data.swapMode !== mode ||
    BigInt(mode === 'ExactOut' ? q.data.outAmount : q.data.inAmount) !== size
  )
    throw invalid()
  const { inAmount, outAmount, otherAmountThreshold } = q.data
  const threshold = BigInt(otherAmountThreshold)
  const expected =
    mode === 'ExactOut'
      ? ceiling(BigInt(inAmount) * BigInt(10000 + SLIPPAGE_BPS), 10000n)
      : (BigInt(outAmount) * BigInt(10000 - SLIPPAGE_BPS)) / 10000n
  if (mode === 'ExactOut' ? threshold > expected || threshold < BigInt(inAmount) : threshold < expected || threshold > BigInt(outAmount))
    throw invalid()
  return q.data
}
async function route(s: Services, h: Holding, payer: string, target: string, due: bigint, mode: 'auto' | 'change') {
  const limit = BigInt(h.raw)
  const out = mode === 'auto' ? await s.jupiter.paymentQuote(h.mint, String(due), 'ExactOut') : null
  if (out) {
    const q = validated(out, h.mint, 'ExactOut', due)
    if (BigInt(q.otherAmountThreshold) > limit) throw insufficient()
    const build = await s.jupiter.paymentInstructions(out as object, payer, target)
    return { q, build }
  }
  // Size an exact-input trade with integer arithmetic. Only a new, executable
  // build with enough minimum USDC may be used. Keep all surplus in the payer ATA.
  // Probe up to one nominal token rather than sizing from a sale of an entire portfolio.
  const one = 10n ** BigInt(h.decimals)
  const probeAmount = limit > one ? one : limit
  const rate = await s.jupiter.paymentQuote(h.mint, String(probeAmount), 'ExactIn')
  if (!rate) throw new ApiError(409, 'no-route', 'Jupiter has no USDC route for this asset right now.')
  const probe = validated(rate, h.mint, 'ExactIn', probeAmount)
  let size = ceiling(probeAmount * due * 1001n, BigInt(probe.otherAmountThreshold) * 1000n)
  if (size > limit) size = limit
  for (let pass = 0; pass < 3; pass++) {
    const build = await s.jupiter.paymentBuild(h.mint, String(size), payer)
    const q = validated(build, h.mint, 'ExactIn', size)
    const minimum = BigInt(q.otherAmountThreshold)
    const adjusted = ceiling(size * due * 1001n, minimum * 1000n)
    if (minimum >= due && (pass === 2 || minimum * 100n <= due * 102n || adjusted >= size)) return { q, build }
    if (minimum < due && size === limit) throw insufficient()
    size = adjusted > limit ? limit : adjusted
  }
  throw invalid()
}

// Only Jupiter's swap instruction survives the provider response. Author the
// account setup, wrapping, transfer, close, priority and reference locally.
export function swapIx(
  raw: z.infer<typeof ixSchema>,
  q: Price,
  payer: string,
  source: string,
  destination: string,
  deny: Set<string>,
): Instruction {
  const data = Buffer.from(raw.data, 'base64')
  const tag = data.subarray(0, 8).toString('hex')
  const out = q.swapMode === 'ExactOut'
  const shared = tag === 'b0d169a89a7d453e' || tag === 'd19853937cfed8e9'
  if (out ? !['d033ef977b2bed5c', 'b0d169a89a7d453e'].includes(tag) : !['bb64facc31c4af14', 'd19853937cfed8e9'].includes(tag))
    throw invalid()
  const offset = out ? data.length - 19 : 8 + Number(shared)
  if (
    offset < 8 ||
    offset + 19 > data.length ||
    data.readBigUInt64LE(offset) !== BigInt(out ? q.outAmount : q.inAmount) ||
    data.readBigUInt64LE(offset + 8) !== BigInt(out ? q.inAmount : q.outAmount) ||
    data.readUInt16LE(offset + 16) !== SLIPPAGE_BPS ||
    data[offset + 18] !== 0
  )
    throw invalid()
  const keys = raw.accounts
  if (
    !keys.some((k) => k.pubkey === payer && k.isSigner) ||
    !keys.some((k) => k.pubkey === source && k.isWritable) ||
    !keys.some((k) => k.pubkey === destination && k.isWritable) ||
    !q.routePlan.every((r) => keys.some((k) => k.pubkey === r.swapInfo.ammKey))
  )
    throw invalid()
  const accounts = keys.map((k) => {
    if ((k.isSigner && k.pubkey !== payer) || deny.has(k.pubkey)) throw invalid()
    return {
      address: address(k.pubkey),
      role: k.isSigner ? AccountRole.READONLY_SIGNER : k.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY,
    }
  })
  return { programAddress: jup, accounts, data }
}

export interface JupiterReview {
  source: 'jupiter'
  mode: 'ExactOut' | 'ExactIn'
  input: string
  program: string
  symbol: string
  image: string | null
  multiplier: string
  decimals: number
  sourceAccount: string
  changeAccount: string | null
  payer: string
  recipient: string
  target: string
  reference: string
  usdcBase: string
  estimateShown: string
  maximumShown: string
  issuer: string | null
  estimate: string
  maximum: string
  change: string
  minimumChange: string
  impact: number | null
  feeLamports: string
  rentLamports: string
  routeRentLamports: string
  pools: string[]
  venues: string[]
  marks: { name: string; base: string | null; quote: string | null; liquidity: number | null }[]
  priceUsd: number | null
  priceAt: string | null
  expiresAt: string
}
export function info(account: unknown, expectedOwner: string, mint: string, program: string) {
  const row = account as {
    owner?: string
    data?: { parsed?: { info?: { owner: string; mint: string; state: string; tokenAmount: { amount: string } } } }
  } | null
  if (!row) return 0n
  const token = row.data?.parsed?.info
  if (String(row.owner) !== program || !token || token.state !== 'initialized' || token.owner !== expectedOwner || token.mint !== mint)
    throw invalid()
  return BigInt(token.tokenAmount.amount)
}
export async function simulateJupiter(s: Services, tx: Transaction, r: JupiterReview, approval: boolean) {
  const rpc = s.chain.rpc('mainnet')
  const accounts = [r.payer, r.target, r.sourceAccount, ...(r.changeAccount ? [r.changeAccount] : [])].map((key) => address(key))
  const native = r.input === SOL_MINT
  const [before, minimum, fee] = await Promise.all([
    rpc.getMultipleAccounts(accounts, { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send(),
    rpc
      .getFeeForMessage(Buffer.from(tx.messageBytes).toString('base64') as TransactionMessageBytesBase64, { commitment: 'confirmed' })
      .send(),
  ])
  const [wallet, recipient, from, change] = before.value
  if (!wallet || fee.value == null || (!native && !from)) throw invalid()
  if (native && from)
    throw new ApiError(409, 'wrapped-sol', 'This wallet already holds wrapped SOL. Choose another asset to keep that account intact.')
  const setup = recipient ? 0n : minimum
  const extra = r.changeAccount && !change ? minimum : 0n
  const rent = setup + extra
  const max = BigInt(r.maximum)
  if (approval && (String(fee.value) !== r.feeLamports || String(rent) !== r.rentLamports || String(extra) !== r.routeRentLamports))
    throw invalid()
  if (wallet.lamports < fee.value + rent + (native ? max + minimum : 0n) || (!native && info(from, r.payer, r.input, r.program) < max))
    throw insufficient()
  if (!native && r.program === TOKEN_2022_PROGRAM) {
    const cfg = await s.chain.mintConfigs('mainnet', [r.input])
    if (uiMultiplier(cfg.get(r.input)) !== r.multiplier) throw invalid()
  }
  const sim = await simulateAtSnapshot(() =>
    rpc
      .simulateTransaction(getBase64EncodedWireTransaction(tx), {
        encoding: 'base64',
        commitment: 'confirmed',
        minContextSlot: before.context.slot,
        sigVerify: false,
        accounts: { encoding: 'jsonParsed', addresses: accounts },
      })
      .send(),
  )
  const [after, to, spent, remaining] = sim.value.accounts ?? []
  if (sim.value.err || !after || !to || (native ? (spent?.lamports ?? 0n) !== 0n : !spent)) throw invalid()
  if (
    to.lamports - (recipient?.lamports ?? 0n) !== setup ||
    info(to, r.recipient, MAINNET_USDC, TOKEN_PROGRAM) - info(recipient, r.recipient, MAINNET_USDC, TOKEN_PROGRAM) !== BigInt(r.usdcBase)
  )
    throw invalid()
  const delta = wallet.lamports - after.lamports - fee.value - rent
  const paid = native ? delta : info(from, r.payer, r.input, r.program) - info(spent, r.payer, r.input, r.program)
  if ((!native && delta !== 0n) || paid <= 0n || paid > max || (r.mode === 'ExactIn' && paid !== max)) throw invalid()
  if (r.changeAccount) {
    if (
      !remaining ||
      remaining.lamports - (change?.lamports ?? 0n) !== extra ||
      info(remaining, r.payer, MAINNET_USDC, TOKEN_PROGRAM) - info(change, r.payer, MAINNET_USDC, TOKEN_PROGRAM) < BigInt(r.minimumChange)
    )
      throw invalid()
  }
  return { feeLamports: String(fee.value), rentLamports: String(rent), routeRentLamports: String(extra) }
}

export async function buildJupiter(s: Services, bill: Bill, payer: string, mint: string, mode: 'auto' | 'change' = 'auto') {
  if (bill.cluster !== 'mainnet' || payer === bill.recipient || mint === MAINNET_USDC || bill.status !== 'open') throw invalid()
  const native = mint === SOL_MINT
  const [snapshot, target, wrapped, ownUsdc] = await Promise.all([
    readHoldings(s.chain, s.market, 'mainnet', payer),
    s.chain.associatedTokenAccount(bill.recipient, MAINNET_USDC, TOKEN_PROGRAM),
    s.chain.associatedTokenAccount(payer, SOL_MINT, TOKEN_PROGRAM),
    s.chain.associatedTokenAccount(payer, MAINNET_USDC, TOKEN_PROGRAM),
  ])
  if (snapshot.stale) throw invalid()
  const assets = snapshot.value.holdings
  const candidate = assets.find((h) => h.mint === mint && (native ? h.program === 'native' : h.program !== 'native'))
  if (!candidate) throw insufficient()
  const program = candidate.program === 'token-2022' ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM
  const source = native ? wrapped : await s.chain.associatedTokenAccount(payer, mint, program)
  const h = native ? candidate : assets.find((t) => t.account === source && t.mint === mint)
  if (
    !h ||
    !h.multiplier ||
    h.matchesRpc === false ||
    h.raw === '0' ||
    !h.shown ||
    rawToShown(BigInt(h.raw), h.decimals, h.multiplier) !== h.shown
  )
    throw invalid()
  const { q, build } = await route(s, h, payer, ownUsdc, bill.usdcBase, mode)
  const parsed = builtSchema.safeParse(build)
  if (!parsed.success) throw invalid()
  const plan = parsed.data
  const exact = q.swapMode === 'ExactOut'
  const max = exact ? q.otherAmountThreshold : q.inAmount
  if (!exact && BigInt(q.outAmount) * 100n > bill.usdcBase * 103n)
    throw new ApiError(409, 'swap-change', 'This route would sell too much. Choose a different asset.')
  // Route through the payer’s ATA on both paths. A separate checked transfer fixes the exact recipient credit.
  const destination = ownUsdc
  const deny = new Set([
    bill.reference,
    bill.recipient,
    ...assets.flatMap((a) => (a.account && a.account !== source && a.account !== destination ? [a.account] : [])),
  ])
  deny.add(target)
  const swap = swapIx(plan.swapInstruction, q, payer, source, destination, deny)
  const rpc = s.chain.rpc('mainnet')
  const tableKeys = plan.addressLookupTableAddresses ?? Object.keys(plan.addressesByLookupTableAddress ?? {})
  if (tableKeys.length > 10) throw invalid()
  const pools = [...new Set(q.routePlan.map((i) => i.swapInfo.ammKey))]
  const [tables, block, details, listings] = await Promise.all([
    tableKeys.length
      ? fetchAddressesForLookupTables(
          tableKeys.map((id) => address(id)),
          rpc,
        )
      : {},
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
    s.market.poolDetails(pools).catch(() => []),
    h.program === 'token-2022' ? s.market.stocks().catch(() => null) : null,
  ])
  const who = createNoopSigner(address(payer))
  const ata = (key: string, owner: string, token = MAINNET_USDC) =>
    getCreateAssociatedTokenIdempotentInstruction({ payer: who, ata: address(key), owner: address(owner), mint: address(token) })
  const recipientAta = ata(target, bill.recipient)
  const limit = Buffer.alloc(5)
  limit[0] = 2
  limit.writeUInt32LE(600000, 1)
  const price = Buffer.alloc(9)
  price[0] = 3
  price.writeBigUInt64LE(1000n, 1)
  const compute = address('ComputeBudget111111111111111111111111111111')
  const instructions: Instruction[] = [
    { programAddress: compute, data: limit },
    { programAddress: compute, data: price },
    { ...recipientAta, accounts: [...recipientAta.accounts, { address: address(bill.reference), role: AccountRole.READONLY_SIGNER }] },
  ]
  instructions.push(ata(ownUsdc, payer))
  if (native) {
    const transfer = Buffer.alloc(12)
    transfer.writeUInt32LE(2)
    transfer.writeBigUInt64LE(BigInt(max), 4)
    instructions.push(
      ata(source, payer, SOL_MINT),
      {
        programAddress: address('11111111111111111111111111111111'),
        data: transfer,
        accounts: [
          { address: who.address, role: AccountRole.WRITABLE_SIGNER },
          { address: address(source), role: AccountRole.WRITABLE },
        ],
      },
      getSyncNativeInstruction({ account: address(source) }),
    )
  }
  instructions.push(swap)
  if (native) instructions.push(getCloseAccountInstruction({ account: address(source), destination: who.address, owner: who }))
  instructions.push(
    getTransferCheckedInstruction({
      source: address(ownUsdc),
      mint: usdc,
      destination: address(target),
      authority: who,
      amount: bill.usdcBase,
      decimals: 6,
    }),
  )
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(who.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, tables),
  )
  const tx = compileTransaction(message)
  if (Object.keys(tx.signatures).join(',') !== payer + ',' + bill.reference) throw invalid()
  try {
    assertIsTransactionWithinSizeLimit(tx)
  } catch {
    throw new ApiError(409, 'route-size', 'This route won’t fit in one payment. Choose another asset.')
  }
  const expiresAt = new Date(Math.min(Date.now() + QUOTE_TTL_MS, bill.expiresAt.getTime()))
  const stock = listings?.value.flatMap((row) => ('solana' in row && row.solana ? row.solana : [])).find((x) => x.mint === mint)
  const review: JupiterReview = {
    issuer: stock?.issuer ?? null,
    estimateShown: rawToShown(BigInt(q.inAmount), h.decimals, h.multiplier),
    maximumShown: rawToShown(BigInt(max), h.decimals, h.multiplier),
    source: 'jupiter',
    mode: q.swapMode,
    input: mint,
    program,
    symbol: stock?.symbol || h.symbol || mint.slice(0, 5) + '…',
    image: h.image,
    multiplier: h.multiplier,
    decimals: h.decimals,
    sourceAccount: source,
    changeAccount: ownUsdc,
    payer,
    recipient: bill.recipient,
    target,
    reference: bill.reference,
    usdcBase: String(bill.usdcBase),
    estimate: q.inAmount,
    maximum: max,
    change: String(BigInt(q.outAmount) - bill.usdcBase),
    minimumChange: exact ? '0' : String(BigInt(q.otherAmountThreshold) - bill.usdcBase),
    impact: q.priceImpactPct == null ? null : q.priceImpactPct * 100,
    feeLamports: '',
    rentLamports: '',
    routeRentLamports: '',
    pools,
    venues: [...new Set(q.routePlan.flatMap((i) => (i.swapInfo.label ? [i.swapInfo.label] : [])))],
    marks: details
      .filter((p) => p.address && pools.includes(p.address))
      .map((p) => ({ name: p.name, base: p.base?.image ?? null, quote: p.quote?.image ?? null, liquidity: p.liquidity })),
    priceUsd: snapshot.value.prices.stale ? null : h.priceUsd,
    priceAt: h.priceAt,
    expiresAt: expiresAt.toISOString(),
  }
  const costs = await simulateJupiter(s, tx, review, false)
  return {
    review: { ...review, ...costs },
    message: Buffer.from(tx.messageBytes).toString('base64'),
    blockhash: block.value.blockhash,
    lastValidBlockHeight: block.value.lastValidBlockHeight,
    expiresAt,
  }
}
