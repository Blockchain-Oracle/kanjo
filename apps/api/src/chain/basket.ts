import { randomUUID } from 'node:crypto'
import { basketAllocation, basketSell, rebalance, microUsd, formatUnits, QUOTE_TTL_MS, Recipe, transferBase } from '@kanjo/domain'
import { rawToShown } from '@kanjo/solana'
import { getCreateAssociatedTokenIdempotentInstruction } from '@solana-program/token'
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  compressTransactionMessageUsingAddressLookupTables,
  createNoopSigner,
  createTransactionMessage,
  fetchAddressesForLookupTables,
  getBase64EncodedWireTransaction,
  getTransactionSize,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
  type Transaction,
  type TransactionMessageBytesBase64,
} from '@solana/kit'
import type { Services } from '../services'
import { ApiError, badRequest } from '../lib/errors'
import { MAINNET_USDC as USDC } from '../market/service'
import { referenceSigner } from '../routes/requests'
import { builtSchema, info, validated } from './jupiter-payment'
import { hash } from './payment'
import { simulateAtSnapshot } from './rpc'
import { TOKEN_PROGRAM } from './service'
import { assetUnits, checkedSwap, changed } from './trade'

export type BasketAction = 'buy' | 'sell' | 'rebalance'
export type BasketFill = { symbol: string; mint: string; side: 'buy' | 'sell'; units: string }
export type BasketLegReview = {
  mint: string
  symbol: string
  side: 'buy' | 'sell'
  program: string
  account: string
  decimals: number
  multiplier: string
  raw: string
  minimum: string
  pay: string
  receive: string
  minReceive: string
  venues: string[]
  impact: number | null
  controls: string[]
}
export type BasketProof = { received: BasketFill[]; netUsdc: string; fee: string; rent: string; slot: string; time: string | null }
export type BatchPart = {
  id: string
  reference: string
  message: string
  messageHash: string
  height: string
  fee: string
  rent: string
  bytes: number
  accounts: number
  usdc: string
  legs: BasketLegReview[]
  state: 'quoted' | 'approving' | 'sent' | 'confirmed' | 'expired' | 'failed' | 'checking'
  signature: string | null
  signedTransaction: string | null
  receipt: BasketProof | null
}
const reject = (msg: string) => new ApiError(409, 'basket-order', msg)
const sum = (amounts: bigint[]) => amounts.reduce((a, b) => a + b, 0n)
export const partIntent = (g: Pick<BatchPart, 'id' | 'reference'>) => ({
  id: 'basket:' + g.id,
  cluster: 'mainnet' as const,
  reference: g.reference,
})
export async function basketPositions(s: Services, wallet: string, recipe: Recipe) {
  const basket = Recipe.parse(recipe)
  const [universe, usdc, rate, units] = await Promise.all([
    s.market.basketUniverse(),
    s.chain.associatedTokenAccount(wallet, USDC, TOKEN_PROGRAM),
    s.market.rates(),
    Promise.all(basket.legs.map((l) => assetUnits(s, { mint: l.mint, amount: '1', side: 'buy' }))),
  ])
  if (universe.directoryStale || universe.stale || rate.stale || !rate.value.usdc.USD)
    throw reject('Updated stock and USDC prices are needed. Check again.')
  const accounts = await Promise.all(basket.legs.map((l, i) => s.chain.associatedTokenAccount(wallet, l.mint, units[i]!.program)))
  const balances = await s.chain
    .rpc('mainnet')
    .getMultipleAccounts(
      [wallet, usdc, ...accounts].map((k) => address(k)),
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    )
    .send()
  const rows = basket.legs.map((l, i) => {
    const stock = universe.value.find((t) => t.mint === l.mint && t.id === l.id)
    if (!stock?.price || stock.price <= 0) throw reject('A stock is unavailable or has changed issuers. Check the original mint.')
    const { program, decimals, multiplier, controls } = units[i]!
    const raw = info(balances.value[i + 2], wallet, l.mint, program)
    const shown = rawToShown(raw, decimals, multiplier)
    return {
      ...l,
      program,
      decimals,
      multiplier,
      controls,
      symbol: stock.symbol,
      account: accounts[i]!,
      shown,
      raw: String(raw),
      value: String(microUsd(shown, stock.price)),
      at: stock.updatedAt,
    }
  })
  const drift = rebalance(
    rows.map((l) => ({ ...l, raw: BigInt(l.raw), value: BigInt(l.value) })),
    rate.value.usdc.USD,
  )
  const positions = rows.map((l, i) => ({
    ...l,
    currentBps: drift[i]!.currentBps,
    sell: String(drift[i]!.sell),
    buy: String(drift[i]!.buy),
  }))
  return {
    positions,
    usdc,
    usdcBase: String(info(balances.value[1], wallet, USDC, TOKEN_PROGRAM)),
    sol: String(balances.value[0]?.lamports ?? 0n),
    slot: String(balances.context.slot),
    usdcUsd: rate.value.usdc.USD,
    at: universe.fetchedAt,
  }
}
type Positions = Awaited<ReturnType<typeof basketPositions>>
type Position = Positions['positions'][number]
type Plan = { position: Position; side: 'buy' | 'sell'; amount: bigint }
function planOrder(input: Positions, action: BasketAction, amount: string): Plan[] {
  const items = input.positions
  if (action === 'buy') {
    const total = transferBase(amount)
    const { parts, valid, minimum } = basketAllocation(total, items)
    if (!valid) throw badRequest('Enter at least ' + formatUnits(minimum, 6) + ' USDC so each stock receives at least 1 USDC.')
    if (total > BigInt(input.usdcBase)) throw reject('Not enough USDC in this wallet for the entire basket.')
    return items.map((position, i) => ({ position, side: 'buy', amount: parts[i]! }))
  }
  if (action === 'sell') {
    if (!/^(?:2[5-9]|[3-9]\d|100)$/.test(amount)) throw badRequest('Sell between 25% and 100% of your holdings.')
    const sell = items
      .map((position) => ({ position, side: 'sell' as const, amount: basketSell(BigInt(position.raw), Number(amount)) }))
      .filter((l) => l.amount > 0n)
    if (!sell.length) throw reject('No eligible balance to sell in this basket.')
    return sell
  }
  const sells = items
    .filter((l) => BigInt(l.sell) > 0n)
    .map((position) => ({ position, side: 'sell' as const, amount: BigInt(position.sell) }))
  const buys = items.filter((l) => BigInt(l.buy) > 0n).map((position) => ({ position, side: 'buy' as const, amount: BigInt(position.buy) }))
  if (!sells.length) throw reject('No position is overweight by both two percentage points and US$1.')
  return [...sells, ...buys]
}
async function quote(s: Services, wallet: string, usdc: string, plan: Plan, maxAccounts: number) {
  const { position: l, side, amount } = plan
  const buy = side === 'buy',
    input = buy ? USDC : l.mint,
    output = buy ? l.mint : USDC
  if (!amount) throw reject(l.symbol + ' is too small to trade. No order was placed.')
  const build = await s.jupiter.tradeBuild(input, output, String(amount), wallet, maxAccounts)
  const at = Date.now()
  const q = validated(build, input, 'ExactIn', amount, output)
  const parsed = builtSchema.safeParse(build)
  if (!parsed.success) throw changed()
  const ix = await checkedSwap(s, parsed.data, q, wallet, buy ? usdc : l.account, buy ? l.account : usdc, new Set())
  const keys = parsed.data.addressLookupTableAddresses ?? Object.keys(parsed.data.addressesByLookupTableAddress ?? {})
  const shown = (raw: string) => (buy ? rawToShown(BigInt(raw), l.decimals, l.multiplier) : formatUnits(BigInt(raw), 6))
  const leg: BasketLegReview = {
    mint: l.mint,
    symbol: l.symbol,
    side,
    program: l.program,
    account: l.account,
    decimals: l.decimals,
    multiplier: l.multiplier,
    controls: l.controls,
    raw: String(amount),
    minimum: q.otherAmountThreshold,
    pay: buy ? formatUnits(amount, 6) : rawToShown(amount, l.decimals, l.multiplier),
    receive: shown(q.outAmount),
    minReceive: shown(q.otherAmountThreshold),
    venues: [...new Set(q.routePlan.map((x) => x.swapInfo.label ?? 'Jupiter'))],
    impact: q.priceImpactPct ?? null,
  }
  return { keys, ix, leg, at }
}
type Ready = Awaited<ReturnType<typeof quote>>
export const netFloor = (legs: BasketLegReview[]) => sum(legs.map((l) => (l.side === 'buy' ? -BigInt(l.raw) : BigInt(l.minimum))))
export async function checkPart(s: Services, wallet: string, usdc: string, legs: BasketLegReview[], tx: Transaction) {
  const rpc = s.chain.rpc('mainnet')
  const accounts = [wallet, usdc, ...legs.map((l) => l.account)].map((a) => address(a))
  const [before, fee] = await Promise.all([
    rpc.getMultipleAccounts(accounts, { encoding: 'jsonParsed', commitment: 'confirmed' }).send(),
    rpc
      .getFeeForMessage(Buffer.from(tx.messageBytes).toString('base64') as TransactionMessageBytesBase64, { commitment: 'confirmed' })
      .send(),
  ])
  if (!before.value[0] || fee.value === null) throw reject('Check the wallet SOL balance and request a new quote.')
  const sim = await simulateAtSnapshot(() =>
    rpc
      .simulateTransaction(getBase64EncodedWireTransaction(tx), {
        sigVerify: false,
        encoding: 'base64',
        commitment: 'confirmed',
        minContextSlot: before.context.slot,
        accounts: { encoding: 'jsonParsed', addresses: accounts },
      })
      .send(),
  )
  const after = sim.value.accounts
  if (sim.value.err || !after?.[0] || !after[1])
    throw reject('This group could not be simulated. Check token restrictions, available SOL and USDC. No order was placed.')
  const change = info(after[1], wallet, USDC, TOKEN_PROGRAM) - info(before.value[1], wallet, USDC, TOKEN_PROGRAM)
  const floor = netFloor(legs)
  if (change < floor || (!legs.some((l) => l.side === 'sell') && change !== floor)) throw changed()
  for (const [i, l] of legs.entries()) {
    if (!after[i + 2]) throw changed()
    const delta = info(after[i + 2], wallet, l.mint, l.program) - info(before.value[i + 2], wallet, l.mint, l.program)
    if (l.side === 'buy' ? delta < BigInt(l.minimum) : delta !== -BigInt(l.raw)) throw changed()
  }
  const sizes = new Map<bigint, Promise<bigint>>()
  let rent = 0n
  for (let i = 1; i < after.length; i++) {
    const next = after[i]!,
      old = before.value[i]
    if (old && old.lamports !== next.lamports) throw changed()
    if (!old) {
      if (!sizes.has(next.space))
        sizes.set(next.space, rpc.getMinimumBalanceForRentExemption(next.space, { commitment: 'confirmed' }).send())
      const minimum = await sizes.get(next.space)
      if (minimum !== next.lamports) throw changed()
      rent += minimum
    }
  }
  if (before.value[0].lamports - after[0].lamports !== rent + fee.value) throw changed()
  return { fee: String(fee.value), rent: String(rent) }
}
function unfilled(balances: Positions, previous: BatchPart[]): Plan[] {
  const remaining = previous.filter((g) => g.state === 'failed' || g.state === 'expired').flatMap((g) => g.legs)
  if (!remaining.length) throw changed()
  const needed = remaining.filter((l) => l.side === 'buy').reduce((a, l) => a + BigInt(l.raw), 0n)
  const sells = remaining.filter((l) => l.side === 'sell')
  if (!sells.length && needed > BigInt(balances.usdcBase)) throw reject('Not enough USDC to finish the remaining stocks.')
  return remaining.map((l) => {
    const position = balances.positions.find((p) => p.mint === l.mint)
    if (
      !position ||
      position.program !== l.program ||
      position.decimals !== l.decimals ||
      (l.side === 'sell' && BigInt(l.raw) > BigInt(position.raw))
    )
      throw changed()
    return { position, side: l.side, amount: BigInt(l.raw) }
  })
}
export async function buildBasket(
  s: Services,
  wallet: string,
  recipe: Recipe,
  action: BasketAction,
  amount: string,
  previous?: BatchPart[],
) {
  const balances = await basketPositions(s, wallet, recipe)
  const plans = previous ? unfilled(balances, previous) : planOrder(balances, action, amount),
    rpc = s.chain.rpc('mainnet')
  const budget = plans.length === 5 ? 16 : plans.length === 4 ? 20 : 24
  const ready: Ready[] = []
  const wanted = sum(plans.filter((l) => l.side === 'buy').map((l) => l.amount))
  let freed = previous?.reduce((a, g) => a + BigInt(g.receipt?.netUsdc ?? 0), 0n) ?? 0n
  if (previous && !plans.some((p) => p.side === 'sell')) freed = wanted
  for (const plan of plans) {
    if (plan.side === 'buy' && action === 'rebalance' && freed < wanted) {
      if (freed <= 0n) throw changed()
      plan.amount = (plan.amount * freed) / wanted
    }
    try {
      const part = await quote(s, wallet, balances.usdc, plan, budget)
      if (plan.side === 'sell') freed += BigInt(part.leg.minimum)
      ready.push(part)
    } catch (e) {
      if (e instanceof ApiError) throw e
      throw reject('Couldn’t verify a route for ' + plan.position.symbol + '. No stocks were traded. Refresh or edit a copy of the basket.')
    }
  }
  const keys = [...new Set(ready.flatMap((r) => r.keys))]
  if (keys.length > 48) throw changed()
  const [tables, block] = await Promise.all([
    keys.length
      ? fetchAddressesForLookupTables(
          keys.map((k) => address(k)),
          rpc,
        )
      : {},
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
  ])
  const payer = createNoopSigner(address(wallet))
  const parts: BatchPart[] = []
  for (let start = 0; start < ready.length;) {
    const id = randomUUID(),
      signer = await referenceSigner(s, 'mainnet', 'basket:' + id)
    let added = false
    for (let end = ready.length; end > start; end--) {
      const group = ready.slice(start, end),
        legs = group.map((g) => g.leg)
      const limit = Buffer.alloc(5),
        price = Buffer.alloc(9)
      limit[0] = 2
      limit.writeUInt32LE(Math.min(1_400_000, 700000 * group.length), 1)
      price[0] = 3
      price.writeBigUInt64LE(1000n, 1)
      const budgetProgram = address('ComputeBudget111111111111111111111111111111')
      const setup = new Map<string, Instruction>()
      for (const l of legs) {
        const buy = l.side === 'buy',
          target = buy ? l.account : balances.usdc
        const ata = getCreateAssociatedTokenIdempotentInstruction({
          payer,
          owner: payer.address,
          ata: address(target),
          mint: address(buy ? l.mint : USDC),
          tokenProgram: address(buy ? l.program : TOKEN_PROGRAM),
        })
        if (!setup.has(target))
          setup.set(
            target,
            setup.size ? ata : { ...ata, accounts: [...ata.accounts, { address: signer.address, role: AccountRole.READONLY_SIGNER }] },
          )
      }
      const ixs: Instruction[] = [
        { programAddress: budgetProgram, data: limit },
        { programAddress: budgetProgram, data: price },
        ...setup.values(),
        ...group.map((g) => g.ix),
      ]
      const accounts = new Set(ixs.flatMap((ix) => [ix.programAddress, ...(ix.accounts ?? []).map((a) => a.address)])).size
      if (accounts > 64) continue
      const message = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayer(payer.address, m),
        (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
        (m) => appendTransactionMessageInstructions(ixs, m),
        (m) => compressTransactionMessageUsingAddressLookupTables(m, tables),
      )
      const tx = compileTransaction(message)
      if (Object.keys(tx.signatures).join(',') !== wallet + ',' + signer.address) throw changed()
      const bytes = getTransactionSize(tx)
      if (bytes > 1232) continue
      const costs = await checkPart(s, wallet, balances.usdc, legs, tx)
      parts.push({
        ...costs,
        legs,
        accounts,
        bytes,
        usdc: balances.usdc,
        id,
        reference: signer.address,
        messageHash: hash(Buffer.from(tx.messageBytes)),
        message: Buffer.from(tx.messageBytes).toString('base64'),
        height: String(block.value.lastValidBlockHeight),
        state: 'quoted',
        signature: null,
        signedTransaction: null,
        receipt: null,
      })
      start = end
      added = true
      break
    }
    if (!added) throw reject('A route is too large for a Solana transaction. Check a new quote.')
  }
  if (sum(parts.map((p) => BigInt(p.fee) + BigInt(p.rent))) > BigInt(balances.sol))
    throw reject('Not enough SOL for fees and account setup.')
  const expiresAt = new Date(Math.min(...ready.map((r) => r.at)) + QUOTE_TTL_MS)
  if (Date.now() >= expiresAt.getTime()) throw changed()
  return { groups: parts, expiresAt }
}
