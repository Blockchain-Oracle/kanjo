import { getCreateAccountInstruction } from '@solana-program/system'
import { randomUUID } from 'node:crypto'
import { CLUSTERS, QUOTE_TTL_MS, SLIPPAGE_BPS, usdcNetwork } from '@kanjo/domain'
import { rawToShown, shownToRaw } from '@kanjo/solana'
import {
  getCloseAccountInstruction,
  getCreateAssociatedTokenIdempotentInstruction,
  getInitializeAccount3Instruction,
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
import { ApiError, badRequest } from '../lib/errors'
import { MAINNET_USDC } from '../market/service'
import type { Services } from '../services'
import { referenceSigner } from '../routes/requests'
import { builtSchema, info, swapIx, validated } from './jupiter-payment'
import { hash } from './payment'
import { simulateAtSnapshot } from './rpc'
import { SOL_MINT, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from './service'

export type TradeInput = { mint: string; side: 'buy' | 'sell'; amount: string }
export type TradeReceipt = {
  signature: string
  slot: string
  time: string | null
  input: string
  output: string
  received: string
  fee: string
  rent: string
}
export const changed = () => new ApiError(409, 'trade-changed', 'The market or account changed. Review a fresh quote.')
const insufficient = (symbol: string) =>
  new ApiError(409, 'trade-balance', 'Not enough ' + symbol + ' in this wallet. Check the balance and leave SOL for fees.')
const tradeId = (id: string) => 'trade:' + id
export const tradeIntent = (r: { id: string; reference: string }) => ({
  id: tradeId(r.id),
  cluster: 'mainnet' as const,
  reference: r.reference,
})
export async function assetUnits(s: Services, req: TradeInput) {
  if (usdcNetwork(req.mint)) throw badRequest('Choose a token to trade against USDC.')
  const facts = await s.chain.mintFacts('mainnet', req.mint)
  if (!facts || 'notAMint' in facts || !facts.program || !facts.multiplier || facts.decimals == null || facts.decimals > 18)
    throw badRequest('Couldn’t verify the trading units for this mint.')
  const buy = req.side === 'buy'
  const digits = buy ? 6 : facts.decimals
  const qty = shownToRaw(req.amount, digits, buy ? '1' : facts.multiplier)
  if (!qty || qty > 18446744073709551615n || (req.amount.split('.')[1]?.length ?? 0) > digits)
    throw badRequest('Enter a positive amount with up to ' + digits + ' decimal places.')
  if (facts.multiplierChangesAt && Date.parse(facts.multiplierChangesAt) < Date.now() + 120_000) throw changed()
  return {
    buy,
    qty,
    decimals: facts.decimals,
    multiplier: facts.multiplier,
    symbol: facts.symbol,
    controls: facts.controls,
    program: facts.program === 'token-2022' ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM,
  }
}
export async function marketEstimate(s: Services, req: TradeInput) {
  const u = await assetUnits(s, req)
  const q = await s.jupiter.quote(req.side, req.mint, String(u.qty))
  if (!q.ok) throw new ApiError(409, 'trade-no-route', 'No Jupiter route is available for this amount.')
  const { inAmount, outAmount, minimumOut, slippageBps } = q.quote
  if (
    inAmount !== String(u.qty) ||
    slippageBps !== SLIPPAGE_BPS ||
    !/^\d+$/.test(minimumOut) ||
    BigInt(minimumOut) <= 0n ||
    BigInt(minimumOut) > BigInt(outAmount) ||
    BigInt(minimumOut) < (BigInt(outAmount) * BigInt(10000 - SLIPPAGE_BPS)) / 10000n
  )
    throw changed()
  return {
    ...q.quote,
    cluster: 'mainnet' as const,
    amount: req.amount,
    multiplier: u.multiplier,
    controls: u.controls,
    pay: rawToShown(u.qty, u.buy ? 6 : u.decimals, u.buy ? '1' : u.multiplier),
    receive: rawToShown(BigInt(outAmount), u.buy ? u.decimals : 6, u.buy ? u.multiplier : '1'),
    minimum: rawToShown(BigInt(minimumOut), u.buy ? u.decimals : 6, u.buy ? u.multiplier : '1'),
  }
}
type Ticket = TradeInput & {
  wallet: string
  input: string
  output: string
  source: string
  target: string
  program: string
  decimals: number
  multiplier: string
  raw: string
  minRaw: string
  symbol: string
}
export type TradeReview = Ticket & {
  cluster: 'mainnet'
  issuer: string | null
  pay: string
  receive: string
  minimum: string
  priceImpactPct: number | null
  slippageBps: number
  fee: string
  rent: string
  venues: string[]
  controls: string[]
  expiresAt: string
  quotedAt: string
  simulated: string
  balance: string
  solBalance: string
}
export const outputText = (r: Ticket, amount: bigint) =>
  r.side === 'buy' ? rawToShown(amount, r.decimals, r.multiplier) : rawToShown(amount, 6)
export async function previewDeltas(s: Services, tx: Transaction, r: Ticket) {
  const rpc = s.chain.rpc('mainnet')
  const accounts = [r.wallet, r.source, r.target].map((k) => address(k))
  const [before, fee, wrapRent] = await Promise.all([
    rpc.getMultipleAccounts(accounts, { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    rpc
      .getFeeForMessage(Buffer.from(tx.messageBytes).toString('base64') as TransactionMessageBytesBase64, { commitment: 'confirmed' })
      .send(),
    rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send(),
  ])
  const [wallet, from, to] = before.value
  const paySol = r.input === SOL_MINT,
    getSol = r.output === SOL_MINT,
    amount = BigInt(r.raw)
  if (fee.value == null) throw changed()
  if (!wallet || wallet.lamports < fee.value + (paySol ? amount : 0n) + (paySol || getSol ? wrapRent : 0n)) throw insufficient('SOL')
  if ((paySol && from) || (getSol && to)) throw changed()
  const src = (a: unknown) => info(a, r.wallet, r.input, r.side === 'buy' ? TOKEN_PROGRAM : r.program)
  const dst = (a: unknown) => info(a, r.wallet, r.output, r.side === 'buy' ? r.program : TOKEN_PROGRAM)
  const available = paySol ? wallet.lamports : src(from)
  if (available < amount) throw insufficient(r.side === 'buy' ? 'USDC' : r.symbol)
  const result = await simulateAtSnapshot(() =>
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
  const [after, spent, credited] = result.value.accounts ?? []
  if (
    result.value.err ||
    !after ||
    (paySol ? (spent?.lamports ?? 0n) !== 0n : !spent) ||
    (getSol ? (credited?.lamports ?? 0n) !== 0n : !credited)
  )
    throw new ApiError(
      409,
      'trade-simulation',
      'The trade could not be simulated. Check available SOL for account setup, issuer restrictions and the current route.',
    )
  if (!paySol && spent?.lamports !== from?.lamports) throw changed()
  const rent = getSol ? 0n : (credited?.lamports ?? 0n) - (to?.lamports ?? 0n)
  if (rent < 0n || (!getSol && to && rent !== 0n)) throw changed()
  if (
    !getSol &&
    !to &&
    credited &&
    rent !== (await rpc.getMinimumBalanceForRentExemption(credited.space, { commitment: 'confirmed' }).send())
  )
    throw changed()
  const sol = wallet.lamports - after.lamports - fee.value - rent
  const debit = paySol ? sol : available - src(spent)
  const credit = getSol ? -sol : dst(credited) - dst(to)
  if ((!paySol && !getSol && sol !== 0n) || debit !== amount || credit < BigInt(r.minRaw)) throw changed()
  return {
    fee: String(fee.value),
    rent: String(rent),
    simulated: outputText(r, credit),
    balance: rawToShown(available, r.side === 'buy' ? 6 : r.decimals, r.side === 'buy' ? '1' : r.multiplier),
    solBalance: rawToShown(wallet.lamports, 9),
  }
}

export async function buildTrade(s: Services, wallet: string, req: TradeInput) {
  const id = randomUUID(),
    rpc = s.chain.rpc('mainnet'),
    mint = req.mint
  const [u, reference, meta] = await Promise.all([
    assetUnits(s, req),
    referenceSigner(s, 'mainnet', tradeId(id)),
    s.market.tokenMeta([mint]).catch(() => null),
  ])

  const { buy, program, qty, decimals, multiplier } = u
  const input = buy ? MAINNET_USDC : mint,
    output = buy ? mint : MAINNET_USDC
  const [sourceAta, targetAta, stocks, build] = await Promise.all([
    s.chain.associatedTokenAccount(wallet, input, buy ? TOKEN_PROGRAM : program),
    s.chain.associatedTokenAccount(wallet, output, buy ? program : TOKEN_PROGRAM),
    s.market.stocks().catch(() => null),
    s.jupiter.tradeBuild(input, output, String(qty), wallet),
  ])
  const source = input === SOL_MINT ? String(reference.address) : sourceAta
  const target = output === SOL_MINT ? String(reference.address) : targetAta
  const quotedAt = new Date(),
    expiresAt = new Date(quotedAt.getTime() + QUOTE_TTL_MS)
  const q = validated(build, input, 'ExactIn', qty, output)
  const parsed = builtSchema.safeParse(build)
  if (!parsed.success || !BigInt(q.otherAmountThreshold)) throw changed()
  const plan = parsed.data
  // Reuse the unique reference signer as a temporary token account. No
  // existing wrapped SOL account is funded, debited or closed by this trade.
  const wrapped = mint === SOL_MINT ? (buy ? targetAta : sourceAta) : null
  if (wrapped) {
    if (plan.swapInstruction.accounts.some((a) => a.pubkey === reference.address)) throw changed()
    for (const account of plan.swapInstruction.accounts) if (account.pubkey === wrapped) account.pubkey = String(reference.address)
  }
  const swap = await checkedSwap(s, plan, q, wallet, source, target, new Set([wrapped ?? String(reference.address)]))
  const keys = plan.addressLookupTableAddresses ?? Object.keys(plan.addressesByLookupTableAddress ?? {})
  if (keys.length > 10) throw changed()
  const [tables, bh] = await Promise.all([
    keys.length
      ? fetchAddressesForLookupTables(
          keys.map((k) => address(k)),
          rpc,
        )
      : {},
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
  ])
  const payer = createNoopSigner(address(wallet))
  const limit = Buffer.alloc(5)
  limit[0] = 2
  limit.writeUInt32LE(700000, 1)
  const price = Buffer.alloc(9)
  price[0] = 3
  price.writeBigUInt64LE(1000n, 1)
  const compute = address('ComputeBudget111111111111111111111111111111')
  const ata = (key: string, token: string, ownerProgram: string) =>
    getCreateAssociatedTokenIdempotentInstruction({
      payer,
      ata: address(key),
      owner: payer.address,
      mint: address(token),
      tokenProgram: address(ownerProgram),
    })
  const ixs: Instruction[] = [
    { programAddress: compute, data: limit },
    { programAddress: compute, data: price },
  ]
  if (wrapped) {
    const rent = await rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send()
    ixs.push(
      getCreateAccountInstruction({
        payer,
        newAccount: createNoopSigner(reference.address),
        lamports: rent + (buy ? 0n : qty),
        space: 165n,
        programAddress: address(TOKEN_PROGRAM),
      }),
      getInitializeAccount3Instruction({ account: reference.address, mint: address(SOL_MINT), owner: payer.address }),
    )
  }
  if (output !== SOL_MINT) {
    const out = ata(target, output, buy ? program : TOKEN_PROGRAM)
    ixs.push(wrapped ? out : { ...out, accounts: [...out.accounts, { address: reference.address, role: AccountRole.READONLY_SIGNER }] })
  }
  ixs.push(swap)
  if (mint === SOL_MINT)
    ixs.push(getCloseAccountInstruction({ account: address(buy ? target : source), destination: payer.address, owner: payer }))
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(payer.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(bh.value, m),
    (m) => appendTransactionMessageInstructions(ixs, m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, tables),
  )
  const tx = compileTransaction(message)
  if (Object.keys(tx.signatures).join(',') !== wallet + ',' + reference.address) throw changed()
  try {
    assertIsTransactionWithinSizeLimit(tx)
  } catch {
    throw new ApiError(409, 'route-size', 'This route is too large. Refresh for another route.')
  }
  const stock = stocks?.value.flatMap((r) => ('solana' in r && r.solana ? r.solana : [])).find((t) => t.mint === mint)
  const symbol = stock?.symbol || u.symbol || meta?.get(mint)?.symbol || mint.slice(0, 5) + '…'
  const ticket: Ticket = {
    ...req,
    mint,
    source,
    target,
    wallet,
    input,
    output,
    symbol,
    program,
    decimals,
    multiplier,
    raw: String(qty),
    minRaw: q.otherAmountThreshold,
  }
  const costs = await previewDeltas(s, tx, ticket)
  if (expiresAt.getTime() <= Date.now()) throw changed()
  const review: TradeReview = {
    ...ticket,
    ...costs,
    cluster: 'mainnet',
    issuer: stock?.issuer ?? null,
    controls: u.controls,
    quotedAt: quotedAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    priceImpactPct: q.priceImpactPct ?? null,
    slippageBps: SLIPPAGE_BPS,
    venues: [...new Set(q.routePlan.map((r) => r.swapInfo.label ?? 'Jupiter'))],
    pay: rawToShown(qty, buy ? 6 : decimals, buy ? '1' : multiplier),
    receive: outputText(ticket, BigInt(q.outAmount)),
    minimum: outputText(ticket, BigInt(q.otherAmountThreshold)),
  }
  return {
    id,
    cluster: CLUSTERS.mainnet.id,
    wallet,
    mint,
    reference: String(reference.address),
    message: Buffer.from(tx.messageBytes).toString('base64'),
    messageHash: hash(Buffer.from(tx.messageBytes)),
    lastValidBlockHeight: bh.value.lastValidBlockHeight,
    review,
  }
}

export async function checkedSwap(
  s: Services,
  plan: import('zod').infer<typeof builtSchema>,
  q: ReturnType<typeof validated>,
  wallet: string,
  source: string,
  target: string,
  deny: Set<string>,
) {
  const rpc = s.chain.rpc('mainnet')
  // Check just the writable accounts supplied by the route. Enumerating a large
  // wallet can time out and misses its zero-balance accounts.
  const extras = [
    ...new Set(
      plan.swapInstruction.accounts.filter((a) => a.isWritable && ![wallet, source, target].includes(a.pubkey)).map((a) => a.pubkey),
    ),
  ]
  if (extras.length) {
    const other = await rpc
      .getMultipleAccounts(
        extras.map((k) => address(k)),
        { encoding: 'jsonParsed', commitment: 'confirmed' },
      )
      .send()
    other.value.forEach((a, i) => {
      if (!a || ![TOKEN_PROGRAM, TOKEN_2022_PROGRAM].includes(String(a.owner))) return
      const data = a.data as { parsed?: { type: string; info?: { owner?: string; delegate?: string; closeAuthority?: string } } }
      const fields = data.parsed?.info
      if (!fields || [fields.owner, fields.delegate, fields.closeAuthority].includes(wallet)) deny.add(extras[i]!)
    })
  }
  return swapIx(plan.swapInstruction, q, wallet, source, target, deny)
}
