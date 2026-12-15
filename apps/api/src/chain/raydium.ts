import { simulateAtSnapshot } from './rpc'
import { CLUSTERS } from '@kanjo/domain'
import { getCreateAssociatedTokenIdempotentInstruction } from '@solana-program/token'
import {
  AccountRole,
  address,
  assertIsTransactionWithinSizeLimit,
  compileTransaction,
  createNoopSigner,
  decompileTransactionMessageFetchingLookupTables,
  getTransactionDecoder,
  getCompiledTransactionMessageDecoder,
  getBase64EncodedWireTransaction,
  setTransactionMessageLifetimeUsingBlockhash,
  type TransactionMessageBytesBase64,
  type Transaction,
  type Instruction,
} from '@solana/kit'
import { z } from 'zod'
import { SOL_MINT, TOKEN_PROGRAM } from './service'
import type { Services } from '../services'
import type { Bill } from './payment'
import type { RaydiumReview } from '../db/schema'
import { ApiError } from '../lib/errors'

const base = 'https://transaction-v1-devnet.raydium.io'
const router = 'DRaybByLpbUL57LJARs3j8BitTxVfzBg351EaMr5UTCd'
const compute = address('ComputeBudget111111111111111111111111111111')
const mint = address(CLUSTERS.devnet.usdcMint)
const units = z.string().regex(/^[1-9]\d{0,19}$/)
const schema = z.object({
  success: z.literal(true),
  data: z.object({
    swapType: z.literal('BaseOut'),
    inputMint: z.literal(SOL_MINT),
    outputMint: z.literal(CLUSTERS.devnet.usdcMint),
    outputAmount: units,
    inputAmount: units,
    otherAmountThreshold: units,
    slippageBps: z.literal(50),
    priceImpactPct: z.number().finite().optional(),
    routePlan: z.array(z.object({ poolId: z.string().min(32), inputMint: z.string(), outputMint: z.string() })).length(2),
  }),
})
const build = z.object({ success: z.literal(true), data: z.array(z.object({ transaction: z.string().max(1644) })).length(1) })
const unavailable = () => new ApiError(409, 'no-route', 'No verified SOL route for this amount right now. Try again or use USDC.')
async function read(endpoint: string, body?: object) {
  try {
    const result = await fetch(base + endpoint, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(8500),
    })
    if (result.ok) return (await result.json()) as unknown
  } catch {
    /* The provider response can include request details. */
  }
  throw new ApiError(503, 'route-offline', 'Couldn’t reach Raydium. Check again in a moment.')
}
function verifyRoute(instructions: readonly Instruction[], review: RaydiumReview) {
  const [wrap, swap, close] = instructions
  if (!wrap || !swap || !close || instructions.length !== 3 || instructions.some((ix) => String(ix.programAddress) !== router))
    throw unavailable()
  const keys = (ix: Instruction) => ix.accounts?.map((x) => String(x.address)) ?? []
  const w = keys(wrap),
    x = keys(swap),
    c = keys(close)
  const a = Buffer.from(wrap.data ?? []),
    b = Buffer.from(swap.data ?? []),
    d = Buffer.from(close.data ?? [])
  if (
    w.length !== 6 ||
    w[0] !== review.payer ||
    w[2] !== SOL_MINT ||
    w[3] !== TOKEN_PROGRAM ||
    a.length !== 9 ||
    a[0] !== 5 ||
    a.readBigUInt64LE(1) !== BigInt(review.maximum) ||
    c.length !== 6 ||
    c[0] !== review.payer ||
    c[1] !== w[1] ||
    c[2] !== review.payer ||
    c[3] !== TOKEN_PROGRAM ||
    d.length !== 1 ||
    d[0] !== 6 ||
    x[0] !== TOKEN_PROGRAM ||
    x[4] !== review.payer ||
    x[6] !== review.via.account ||
    x[8] !== review.via.mint ||
    x[7] !== review.target ||
    x[9] !== mint ||
    !x.includes(SOL_MINT) ||
    !x.includes(w[1]!) ||
    !review.pools.every((key) => x.includes(key)) ||
    b.length !== 17 ||
    b[0] !== 1 ||
    b.readBigUInt64LE(1) !== BigInt(review.maximum) ||
    b.readBigUInt64LE(9) !== BigInt(review.usdcBase)
  )
    throw unavailable()
}
const parsed = (data: unknown, expectedMint: string = mint) => {
  const token = (data as { parsed?: { info?: { mint?: string; owner?: string; tokenAmount?: { amount?: string } } } })?.parsed?.info
  if (!token || token.mint !== expectedMint || !token.tokenAmount?.amount) throw unavailable()
  return { owner: token.owner, amount: BigInt(token.tokenAmount.amount) }
}
// Verify the destination delta independently of the swap provider. Pin fees and
// new account rent on both sides of the approval, and bound total SOL outflow.
export async function simulateRoute(s: Services, tx: Transaction, review: RaydiumReview, approval: boolean) {
  const rpc = s.chain.rpc('devnet'),
    payer = address(review.payer),
    target = address(review.target),
    via = address(review.via.account)
  const [before, minimum, fee] = await Promise.all([
    rpc.getMultipleAccounts([payer, target, via], { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send(),
    rpc
      .getFeeForMessage(Buffer.from(tx.messageBytes).toString('base64') as TransactionMessageBytesBase64, { commitment: 'confirmed' })
      .send(),
  ])
  const [wallet, previous, intermediate] = before.value
  if (!wallet || fee.value == null) throw unavailable()
  const routeRent = intermediate ? 0n : minimum
  const rent = (previous ? 0n : minimum) + routeRent
  if (
    approval &&
    (review.routeRentLamports !== String(routeRent) || review.feeLamports !== String(fee.value) || review.rentLamports !== String(rent))
  )
    throw unavailable()
  if (wallet.lamports < BigInt(review.maximum) + fee.value + rent)
    throw new ApiError(409, 'need-sol', 'Not enough Devnet SOL for the swap, fee and account setup.')
  const simulation = await simulateAtSnapshot(() =>
    rpc
      .simulateTransaction(getBase64EncodedWireTransaction(tx), {
        encoding: 'base64',
        commitment: 'confirmed',
        sigVerify: false,
        minContextSlot: before.context.slot,
        accounts: { encoding: 'jsonParsed', addresses: [payer, target, via] },
      })
      .send(),
  )
  const [remaining, received, routed] = simulation.value.accounts ?? []
  if (
    simulation.value.err ||
    !remaining ||
    !received ||
    !routed ||
    String(routed.owner) !== TOKEN_PROGRAM ||
    String(received.owner) !== TOKEN_PROGRAM
  )
    throw unavailable()
  // A two-pool swap can create a second ATA. Verify it belongs to the payer,
  // preserves any previous tokens, and costs exactly the quoted rent.
  const input = intermediate ? parsed(intermediate.data, review.via.mint) : null
  const output = parsed(routed.data, review.via.mint)
  if (
    output.owner !== payer ||
    (input && input.owner !== payer) ||
    output.amount < (input?.amount ?? 0n) ||
    routed.lamports - (intermediate?.lamports ?? 0n) !== routeRent ||
    received.lamports - (previous?.lamports ?? 0n) !== rent - routeRent
  )
    throw unavailable()
  const after = parsed(received.data)
  const prior = previous ? parsed(previous.data) : null
  const net = wallet.lamports - remaining.lamports - fee.value - rent
  if (
    after.owner !== review.recipient ||
    (prior && prior.owner !== review.recipient) ||
    after.amount - (prior?.amount ?? 0n) !== BigInt(review.usdcBase) ||
    net <= 0n ||
    net > BigInt(review.maximum)
  )
    throw unavailable()
  return { feeLamports: String(fee.value), rentLamports: String(rent), routeRentLamports: String(routeRent) }
}

export async function buildDevnetSwap(s: Services, bill: Bill, payer: string) {
  if (bill.cluster !== 'devnet' || payer === bill.recipient || (bill.kind !== 'request' && bill.kind !== 'charge')) throw unavailable()
  const rpc = s.chain.rpc('devnet')
  const amount = String(bill.usdcBase)
  const params = new URLSearchParams({ inputMint: SOL_MINT, outputMint: mint, amount, slippageBps: '50', txVersion: 'V0' })
  const [source, target, own] = await Promise.all([
    read('/compute/swap-base-out?' + params),
    s.chain.associatedTokenAccount(bill.recipient, mint, TOKEN_PROGRAM),
    s.chain.associatedTokenAccount(payer, mint, TOKEN_PROGRAM),
  ])
  const answer = schema.safeParse(source)
  if (!answer.success || answer.data.data.outputAmount !== amount) throw unavailable()
  const q = answer.data.data
  const [first, second] = q.routePlan
  if (
    !first ||
    !second ||
    first.inputMint !== SOL_MINT ||
    first.outputMint !== second.inputMint ||
    second.outputMint !== mint ||
    first.outputMint === SOL_MINT ||
    first.outputMint === mint
  )
    throw unavailable()
  const via = { mint: first.outputMint, account: await s.chain.associatedTokenAccount(payer, first.outputMint, TOKEN_PROGRAM) }
  const max = BigInt(q.otherAmountThreshold),
    estimate = BigInt(q.inputAmount)
  if (max < estimate || max > (estimate * 10050n + 9999n) / 10000n) throw unavailable()
  const built = build.safeParse(
    await read('/transaction/swap-base-out', {
      swapResponse: source,
      // Raydium refuses an output account that belongs to anyone but the wallet. The recipient's
      // account takes this one's place below, before the route is verified and simulated.
      outputAccount: own,
      computeUnitPriceMicroLamports: '1000',
      txVersion: 'V0',
      wallet: payer,
      wrapSol: true,
      unwrapSol: false,
    }),
  )
  if (!built.success) throw unavailable()
  const raw = getTransactionDecoder().decode(Buffer.from(built.data.data[0]!.transaction, 'base64'))
  const compiled = getCompiledTransactionMessageDecoder().decode(raw.messageBytes)
  if (compiled.version !== 0 || compiled.header.numSignerAccounts !== 1 || String(compiled.staticAccounts[0]) !== payer) throw unavailable()
  const [full, block] = await Promise.all([
    decompileTransactionMessageFetchingLookupTables(compiled, rpc),
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
  ])
  const [priority, limit, ...steps] = full.instructions
  const route = steps.map((ix) => ({
    ...ix,
    accounts: [...(ix.accounts ?? [])].map((x) => (String(x.address) === own ? { address: address(target), role: x.role } : x)),
  }))
  if (priority?.programAddress !== compute || limit?.programAddress !== compute || priority.data?.[0] !== 3 || limit.data?.[0] !== 2)
    throw unavailable()
  const expiresAt = new Date(Math.min(Date.now() + 30000, bill.expiresAt.getTime()))
  const review: RaydiumReview = {
    source: 'raydium',
    via,
    routeRentLamports: '',
    payer,
    recipient: bill.recipient,
    target,
    reference: bill.reference,
    usdcBase: amount,
    estimate: q.inputAmount,
    maximum: q.otherAmountThreshold,
    impact: q.priceImpactPct ?? null,
    feeLamports: '',
    rentLamports: '',
    pools: q.routePlan.map((h) => h.poolId),
    expiresAt: expiresAt.toISOString(),
  }
  verifyRoute(route, review)
  const setup = getCreateAssociatedTokenIdempotentInstruction({
    payer: createNoopSigner(address(payer)),
    owner: address(bill.recipient),
    ata: address(target),
    mint,
  })
  const ref = { ...setup, accounts: [...setup.accounts, { address: address(bill.reference), role: AccountRole.READONLY_SIGNER }] }
  // Our setup instruction consumes compute too. Bound both compute instructions locally.
  const priceBytes = Buffer.alloc(9)
  priceBytes[0] = 3
  priceBytes.writeBigUInt64LE(1000n, 1)
  const limitBytes = Buffer.alloc(5)
  limitBytes[0] = 2
  limitBytes.writeUInt32LE(400000, 1)
  const instructions = [{ programAddress: compute, data: priceBytes }, { programAddress: compute, data: limitBytes }, ref, ...route]
  const tx = compileTransaction(setTransactionMessageLifetimeUsingBlockhash(block.value, { ...full, instructions }))
  if (Object.keys(tx.signatures).join(',') !== payer + ',' + bill.reference) throw unavailable()
  try {
    assertIsTransactionWithinSizeLimit(tx)
  } catch {
    throw new ApiError(409, 'route-size', 'The SOL route won’t fit in one payment. Try another amount or pay in USDC.')
  }
  const costs = await simulateRoute(s, tx, review, false)
  return {
    review: { ...review, ...costs },
    message: Buffer.from(tx.messageBytes).toString('base64'),
    blockhash: block.value.blockhash,
    lastValidBlockHeight: block.value.lastValidBlockHeight,
    expiresAt,
  }
}
