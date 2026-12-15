import { getCreateAccountInstruction, getCreateAccountWithSeedInstruction } from '@solana-program/system'
import { randomUUID } from 'node:crypto'
import {
  divCeil,
  formatDecimal,
  parseDecimal,
  shownToRawAtLeast,
  CLUSTERS,
  QUOTE_TTL_MS,
  SLIPPAGE_BPS,
  usdcNetwork,
  type ClusterId,
} from '@kanjo/domain'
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
  createAddressWithSeed,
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
import { ApiError, badRequest, ProviderError } from '../lib/errors'
import { MAINNET_USDC } from '../market/service'
import type { Services } from '../services'
import { referenceSigner } from '../routes/requests'
import { builtSchema, info, swapIx, validated } from './jupiter-payment'
import { hash } from './payment'
import { simulateAtSnapshot } from './rpc'
import { SOL_MINT, TOKEN_PROGRAM, TOKEN_2022_PROGRAM } from './service'

export type TradeInput = { mint: string; counter?: string; side: 'buy' | 'sell'; amount: string; minimumReceive?: string }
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
export const tradeIntent = (r: { id: string; cluster: ClusterId; reference: string }) => ({
  id: tradeId(r.id),
  cluster: r.cluster,
  reference: r.reference,
})
async function tradingMint(s: Services, mint: string) {
  if (usdcNetwork(mint)) throw badRequest('Choose a different Solana market.')
  const facts = await s.chain.mintFacts('mainnet', mint)
  if (!facts || 'notAMint' in facts || !facts.program || !facts.multiplier || facts.decimals == null || facts.decimals > 18)
    throw badRequest('Couldn’t verify the trading units for this mint.')
  if (facts.multiplierChangesAt && Date.parse(facts.multiplierChangesAt) < Date.now() + 120_000) throw changed()
  return {
    mint,
    decimals: facts.decimals,
    multiplier: facts.multiplier,
    symbol: facts.symbol,
    controls: facts.controls,
    program: facts.program === 'token-2022' ? TOKEN_2022_PROGRAM : TOKEN_PROGRAM,
  }
}
const cash = { mint: MAINNET_USDC, decimals: 6, multiplier: '1', symbol: 'USDC', controls: [], program: TOKEN_PROGRAM }
async function pairUnits(s: Services, req: TradeInput) {
  if (req.counter === req.mint) throw badRequest('Choose two different assets.')
  const [asset, other] = await Promise.all([tradingMint(s, req.mint), req.counter ? tradingMint(s, req.counter) : cash])
  const buy = req.side === 'buy'
  return { ...asset, buy, other, from: buy ? other : asset, to: buy ? asset : other }
}
export async function assetUnits(s: Services, req: TradeInput) {
  const pair = await pairUnits(s, req)
  const { decimals: digits, multiplier } = pair.from
  const qty = shownToRaw(req.amount, digits, multiplier)
  if (!qty || qty > 18446744073709551615n || (req.amount.split('.')[1]?.length ?? 0) > digits)
    throw badRequest('Enter a positive amount with up to ' + digits + ' decimal places.')
  return { ...pair, qty }
}
export async function marketEstimate(s: Services, req: TradeInput) {
  const u = await assetUnits(s, req)
  const q = await s.jupiter.quote(req.side, req.mint, String(u.qty), req.counter)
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
    counterMultiplier: u.other.multiplier,
    controls: u.controls,
    pay: rawToShown(u.qty, u.from.decimals, u.from.multiplier),
    receive: rawToShown(BigInt(outAmount), u.to.decimals, u.to.multiplier),
    minimum: rawToShown(BigInt(minimumOut), u.to.decimals, u.to.multiplier),
  }
}
/** Size an exact-input trade from a desired *minimum* receive amount.
 * An ExactOut route is only a sizing hint. Re-quote in the direction that will
 * actually execute, check the worst fill and bind that minimum to the review. */
export async function targetEstimate(s: Services, req: TradeInput) {
  const u = await pairUnits(s, req)
  const { mint: input, decimals: inDecimals, multiplier: inScale } = u.from
  const { mint: output, decimals: outDecimals, multiplier: outScale } = u.to
  const due = shownToRawAtLeast(req.amount, outDecimals, outScale)
  const limit = 18446744073709551615n
  if (!due || due > limit || (req.amount.split('.')[1]?.length ?? 0) > outDecimals)
    throw badRequest('Enter a positive target with up to ' + outDecimals + ' decimal places.')
  const reverse = await s.jupiter.paymentQuote(input, String(due), 'ExactOut', output).catch((err: unknown) => {
    // The output router can fail independently on large orders. The forward
    // path still requires a validated, live market quote and minimum.
    if (err instanceof ProviderError && err.provider === 'jupiter' && err.status != null && err.status >= 500) return null
    throw err
  })
  let qty: bigint
  if (reverse) {
    const q = validated(reverse, input, 'ExactOut', due, output)
    qty = BigInt(q.otherAmountThreshold)
  } else {
    // Some venues only support exact input. Use a real forward quote for the initial size.
    const unit = 10n ** BigInt(inDecimals)
    const probe = await s.jupiter.quote(req.side, req.mint, String(unit), req.counter)
    if (!probe.ok || !/^\d+$/.test(probe.quote.minimumOut) || BigInt(probe.quote.minimumOut) === 0n)
      throw new ApiError(409, 'trade-no-route', 'No quote for this target. Try entering the amount to pay.')
    qty = divCeil(unit * due, BigInt(probe.quote.minimumOut))
  }
  for (let pass = 0; pass < 3; pass++) {
    if (!qty || qty > limit) break
    // Represent the input as display units that round-trip through the regular form.
    const scale = parseDecimal(inScale)
    const shown = formatDecimal({ digits: divCeil(qty * scale.digits, 10n ** BigInt(scale.scale)), scale: inDecimals })
    const q = await marketEstimate(s, { ...req, amount: shown })
    if (q.multiplier !== u.multiplier || q.counterMultiplier !== u.other.multiplier) throw changed()
    const min = BigInt(q.minimumOut)
    if (min >= due && (min * 1000n <= due * 1002n || qty === 1n || (pass === 2 && min * 100n <= due * 102n))) return q
    if (min * 2n < due) break
    qty = divCeil(BigInt(q.inAmount) * due * 10001n, min * 10000n)
  }
  throw new ApiError(409, 'target-unavailable', 'Can’t quote that amount right now. Try a smaller target or enter the amount to pay.')
}

type Ticket = TradeInput & {
  bridge?: string
  other?: { symbol: string; program: string; decimals: number; multiplier: string; issuer: string | null; controls: string[] }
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
  cluster: ClusterId
  /** On Devnet: the test desk's own mints behind this pair, and what the swap was worth (chain/desk.ts). */
  desk?: { input: string; output: string; usd: string }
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
  r.side === 'buy' ? rawToShown(amount, r.decimals, r.multiplier) : rawToShown(amount, r.other?.decimals ?? 6, r.other?.multiplier ?? '1')
export async function previewDeltas(s: Services, tx: Transaction, r: Ticket) {
  const rpc = s.chain.rpc('mainnet')
  const accounts = [r.wallet, r.source, r.target, ...(r.bridge ? [r.bridge] : [])].map((k) => address(k))
  const [before, fee, wrapRent] = await Promise.all([
    rpc.getMultipleAccounts(accounts, { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    rpc
      .getFeeForMessage(Buffer.from(tx.messageBytes).toString('base64') as TransactionMessageBytesBase64, { commitment: 'confirmed' })
      .send(),
    rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send(),
  ])
  const [wallet, from, to, intermediary] = before.value
  if (r.bridge && intermediary) throw changed()
  const paySol = r.input === SOL_MINT,
    getSol = r.output === SOL_MINT,
    amount = BigInt(r.raw)
  if (fee.value == null) throw changed()
  if (!wallet || wallet.lamports < fee.value + (paySol ? amount : 0n) + (paySol || getSol ? wrapRent : 0n) + (r.bridge ? wrapRent : 0n))
    throw insufficient('SOL')
  if ((paySol && from) || (getSol && to)) throw changed()
  const src = (a: unknown) => info(a, r.wallet, r.input, r.side === 'buy' ? (r.other?.program ?? TOKEN_PROGRAM) : r.program)
  const dst = (a: unknown) => info(a, r.wallet, r.output, r.side === 'buy' ? r.program : (r.other?.program ?? TOKEN_PROGRAM))
  const available = paySol ? wallet.lamports : src(from)
  if (available < amount) throw insufficient(r.side === 'buy' ? (r.other?.symbol ?? 'USDC') : r.symbol)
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
  const [after, spent, credited, leftover] = result.value.accounts ?? []
  if (
    result.value.err ||
    !after ||
    (r.bridge && (leftover?.lamports ?? 0n) !== 0n) ||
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
    balance:
      r.side === 'buy'
        ? rawToShown(available, r.other?.decimals ?? 6, r.other?.multiplier ?? '1')
        : rawToShown(available, r.decimals, r.multiplier),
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
    s.market.tokenMeta(req.counter ? [mint, req.counter] : [mint]).catch(() => null),
  ])

  const { from, to, program, qty, decimals, multiplier } = u
  const input = from.mint,
    output = to.mint
  const [sourceAta, targetAta, stocks, build] = await Promise.all([
    s.chain.associatedTokenAccount(wallet, input, from.program),
    s.chain.associatedTokenAccount(wallet, output, to.program),
    s.market.stocks().catch(() => null),
    s.jupiter.tradeBuild(input, output, String(qty), wallet),
  ])
  const source = input === SOL_MINT ? String(reference.address) : sourceAta
  const target = output === SOL_MINT ? String(reference.address) : targetAta
  const quotedAt = new Date(),
    expiresAt = new Date(quotedAt.getTime() + QUOTE_TTL_MS)
  const q = validated(build, input, 'ExactIn', qty, output)
  if (req.minimumReceive) {
    const due = shownToRawAtLeast(req.minimumReceive, to.decimals, to.multiplier)
    if (!due || BigInt(q.otherAmountThreshold) < due)
      throw new ApiError(409, 'trade-target-changed', 'The new quote falls below your target. Refresh the amount before reviewing.')
  }
  const parsed = builtSchema.safeParse(build)
  if (!parsed.success || !BigInt(q.otherAmountThreshold)) throw changed()
  const plan = parsed.data
  // Reuse the unique reference signer as a temporary token account. No
  // existing wrapped SOL account is funded, debited or closed by this trade.
  const wrapped = input === SOL_MINT ? sourceAta : output === SOL_MINT ? targetAta : null
  // A multi-hop route may name the payer's USDC account. Replace it with a new,
  // empty account that must close in this same transaction. Keep the original
  // account on the deny list. Never fund a pre-existing intermediate account.
  const cashAta = req.counter ? await s.chain.associatedTokenAccount(wallet, MAINNET_USDC, TOKEN_PROGRAM) : null
  const viaCash = cashAta && plan.swapInstruction.accounts.some((a) => a.pubkey === cashAta && a.isWritable)
  const seed = 'usdc'
  const bridge = !viaCash
    ? undefined
    : !wrapped
      ? reference.address
      : await createAddressWithSeed({ baseAddress: reference.address, programAddress: address(TOKEN_PROGRAM), seed })
  const deny = new Set<string>()
  if (wrapped) deny.add(wrapped)
  if (cashAta) deny.add(cashAta)
  for (const account of plan.swapInstruction.accounts) {
    if (account.pubkey === reference.address || account.pubkey === bridge) throw changed()
    if (wrapped && account.pubkey === wrapped) account.pubkey = reference.address
    if (bridge && account.pubkey === cashAta) account.pubkey = bridge
  }
  const swap = await checkedSwap(s, plan, q, wallet, source, target, deny)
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
  const rent = wrapped || bridge ? await rpc.getMinimumBalanceForRentExemption(165n, { commitment: 'confirmed' }).send() : 0n
  if (bridge) {
    const base = createNoopSigner(reference.address)
    const account = { payer, space: 165n, programAddress: address(TOKEN_PROGRAM) }
    ixs.push(
      wrapped
        ? getCreateAccountWithSeedInstruction({
            ...account,
            newAccount: bridge,
            base: reference.address,
            baseAccount: base,
            seed,
            amount: rent,
          })
        : getCreateAccountInstruction({ ...account, newAccount: base, lamports: rent }),
      getInitializeAccount3Instruction({ account: bridge, mint: address(MAINNET_USDC), owner: payer.address }),
    )
  }
  if (wrapped) {
    ixs.push(
      getCreateAccountInstruction({
        payer,
        newAccount: createNoopSigner(reference.address),
        lamports: rent + (input === SOL_MINT ? qty : 0n),
        space: 165n,
        programAddress: address(TOKEN_PROGRAM),
      }),
      getInitializeAccount3Instruction({ account: reference.address, mint: address(SOL_MINT), owner: payer.address }),
    )
  }
  if (output !== SOL_MINT) {
    const out = ata(target, output, to.program)
    ixs.push(
      wrapped || bridge ? out : { ...out, accounts: [...out.accounts, { address: reference.address, role: AccountRole.READONLY_SIGNER }] },
    )
  }
  ixs.push(swap)
  if (bridge) ixs.push(getCloseAccountInstruction({ account: bridge, destination: payer.address, owner: payer }))
  if (wrapped) ixs.push(getCloseAccountInstruction({ account: reference.address, destination: payer.address, owner: payer }))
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
  const tokens = stocks?.value.flatMap((r) => ('solana' in r && r.solana ? r.solana : []))
  const stock = tokens?.find((t) => t.mint === mint)
  const other = req.counter ? tokens?.find((t) => t.mint === req.counter) : undefined
  const symbol = stock?.symbol || u.symbol || meta?.get(mint)?.symbol || mint.slice(0, 5) + '…'
  const ticket: Ticket = {
    ...req,
    bridge,
    other: req.counter
      ? {
          program: u.other.program,
          decimals: u.other.decimals,
          multiplier: u.other.multiplier,
          controls: u.other.controls,
          issuer: other?.issuer ?? null,
          symbol: other?.symbol || u.other.symbol || meta?.get(req.counter)?.symbol || req.counter.slice(0, 5) + '…',
        }
      : undefined,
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
    pay: rawToShown(qty, from.decimals, from.multiplier),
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
