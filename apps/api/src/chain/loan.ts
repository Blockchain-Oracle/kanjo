import { AddressSchema, loanChange, loanHealthAt, transferBase, type LoanAction, type LoanTerms } from '@kanjo/domain'
import { rawToShown, shownToRaw } from '@kanjo/solana'
import { address, getProgramDerivedAddress } from '@solana/kit'
import { z } from 'zod'
import { ApiError, badRequest, notFound } from '../lib/errors'
import { MAINNET_USDC } from '../market/service'
import type { Services } from '../services'
import { info } from './jupiter-payment'
import { TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from './service'

export const VAULT_PROGRAM = address('jupr81YtYssSyPt8jbnGuiWon5f6x9TcDEFxYe3Bdzi')
export const invalidLoan = () => new ApiError(409, 'loan-changed', 'The loan or the wallet has changed. Refresh to check current terms.')
export const missingLoan = () => notFound('No matching loan for this wallet and vault.')
const raw = z.string().regex(/^\d{1,39}$/)
const basis = raw.transform(Number).pipe(z.number().int().nonnegative())
const token = z.object({
  address: AddressSchema,
  symbol: z.string().max(36),
  decimals: z.number().int().min(0).max(18),
  name: z.string(),
  logoUrl: z.string().nullable().optional(),
})
const vault = z.object({
  id: z.number().int().positive().max(65535),
  address: AddressSchema,
  supplyToken: token,
  borrowToken: token,
  oracle: AddressSchema,
  oraclePrice: raw,
  oracleTimestamp: z.number().int().positive(),
  oracleSources: z.array(z.object({ suspended: z.boolean(), sourceType: z.record(z.string(), z.unknown()) })).min(1),
  collateralFactor: basis,
  liquidationThreshold: basis,
  liquidationPenalty: basis,
  borrowRate: basis,
  borrowFee: basis,
  minimumBorrowing: raw,
  borrowable: raw,
  withdrawable: raw,
})
const position = z.object({
  id: z.number().int().positive(),
  vaultId: z.number().int().positive(),
  ownerAddress: AddressSchema,
  address: AddressSchema,
  supply: raw,
  borrow: raw,
  isLiquidated: z.boolean(),
})
const unavailable = () => new ApiError(503, 'loan-unavailable', 'Jupiter Lend could not verify current terms. Try again.')
const ids = (id: number) => {
  const b = Buffer.alloc(2)
  b.writeUInt16LE(id)
  return b
}
export async function loanPda(name: 'vault_config' | 'vault_state' | 'position' | 'position_mint', vaultId: number, positionId?: number) {
  const seeds = [Buffer.from(name), ids(vaultId)]
  if (positionId !== undefined) {
    const n = Buffer.alloc(4)
    n.writeUInt32LE(positionId)
    seeds.push(n)
  }
  return (await getProgramDerivedAddress({ programAddress: VAULT_PROGRAM, seeds }))[0] as string
}
async function parseVault(s: Services, record: unknown) {
  const v = vault.parse(record),
    t = v.supplyToken
  const [config, state, facts] = await Promise.all([
    loanPda('vault_config', v.id),
    loanPda('vault_state', v.id),
    s.chain.mintFacts('mainnet', t.address),
  ])
  if (
    config !== v.address ||
    v.borrowToken.address !== MAINNET_USDC ||
    v.borrowToken.decimals !== 6 ||
    !facts ||
    'notAMint' in facts ||
    !facts.multiplier ||
    facts.decimals !== t.decimals ||
    facts.program !== 'token-2022'
  )
    throw unavailable()
  const terms: LoanTerms = {
    decimals: t.decimals,
    multiplier: facts.multiplier,
    oracle: v.oraclePrice,
    limit: v.collateralFactor,
    liquidation: v.liquidationThreshold,
    penalty: v.liquidationPenalty,
    rate: v.borrowRate,
    fee: v.borrowFee,
    minimum: v.minimumBorrowing,
    available: v.borrowable,
    withdrawable: v.withdrawable,
  }
  const oracleName = v.oracleSources.every((x) => Object.hasOwn(x.sourceType, 'chainlinkDataStreams'))
    ? 'Chainlink Data Streams'
    : 'Jupiter Lend oracle'
  return {
    id: v.id,
    config,
    state,
    mint: t.address,
    symbol: t.symbol,
    name: t.name,
    image: t.logoUrl ?? null,
    oracle: v.oracle,
    oracleName,
    at: v.oracleTimestamp,
    suspended: v.oracleSources.some((x) => x.suspended),
    terms,
    price: loanHealthAt(terms, 0n, 0n).price,
  }
}
export async function loanVaults(s: Services, force = false) {
  const result = await s.cache.get('jupiter:stock-vaults:1', {
    source: 'jupiter',
    ttlMs: 30000,
    force,
    stretch: false,
    waitMs: 15000,
    load: async () => {
      const list = z.array(z.unknown()).parse(await s.jupiter.loanVaults())
      const stocks = list.filter((item) => {
        const v = item as { borrowToken?: { address?: string }; supplyToken?: { name?: string; symbol?: string } }
        return v?.borrowToken?.address === MAINNET_USDC && v.supplyToken?.name?.endsWith(' xStock') && v.supplyToken.symbol?.endsWith('x')
      })
      if (!stocks.length) throw unavailable()
      const results = await Promise.allSettled(stocks.map((v) => parseVault(s, v)))
      const items = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
      if (!items.length) throw unavailable()
      return { value: { items, incomplete: items.length !== stocks.length } }
    },
  })
  return {
    at: result.fetchedAt,
    incomplete: result.value.incomplete,
    items: result.value.items.map((v) => ({
      ...v,
      stale: result.stale || v.suspended || v.at > Date.now() + 15000 || Date.now() - v.at > 120000,
    })),
  }
}
export type LoanVault = {
  id: number
  config: string
  state: string
  mint: string
  symbol: string
  name: string
  image: string | null
  oracle: string
  oracleName: string
  at: number
  suspended: boolean
  terms: LoanTerms
  price: string
  stale: boolean
}
export async function loanPositions(s: Services, wallet: string, force = false, prices?: Awaited<ReturnType<typeof loanVaults>>) {
  const [vaults, raw] = await Promise.all([
    prices ?? loanVaults(s, force),
    s.cache.get('jupiter:stock-positions:' + wallet, {
      source: 'jupiter',
      ttlMs: 12000,
      force,
      stretch: false,
      persist: false,
      waitMs: 15000,
      load: async () => {
        const entries = z.array(position).safeParse(await s.jupiter.loanPositions(wallet))
        if (!entries.success || entries.data.some((l) => l.ownerAddress !== wallet)) throw unavailable()
        return { value: entries.data }
      },
    }),
  ])
  if (raw.stale) throw unavailable()
  const items = raw.value.flatMap((p) => {
    const vault = vaults.items.find((v) => v.id === p.vaultId)
    if (!vault || (p.supply === '0' && p.borrow === '0')) return []
    return [
      {
        id: p.id,
        vaultId: p.vaultId,
        nft: p.address,
        liquidated: p.isLiquidated,
        supply: p.supply,
        debt: p.borrow,
        shown: rawToShown(BigInt(p.supply), vault.terms.decimals, vault.terms.multiplier),
        vault,
        health: loanHealthAt(vault.terms, BigInt(p.supply), BigInt(p.borrow)),
      },
    ]
  })
  return { items, incomplete: vaults.incomplete, at: raw.fetchedAt }
}
export async function loanAccount(s: Services, wallet: string, vaultId: number, positionId: number, force = false) {
  const prices = await loanVaults(s, force)
  const v = prices.items.find((v) => v.id === vaultId)
  if (!v) throw missingLoan()
  const [loans, stock, usdc] = await Promise.all([
    positionId ? loanPositions(s, wallet, force, prices) : null,
    s.chain.associatedTokenAccount(wallet, v.mint, TOKEN_2022_PROGRAM),
    s.chain.associatedTokenAccount(wallet, MAINNET_USDC, TOKEN_PROGRAM),
  ])
  const current = loans?.items.find((p) => p.vaultId === vaultId && p.id === positionId)
  if (positionId && !current) throw missingLoan()
  const rpc = s.chain.rpc('mainnet')
  const data = await rpc
    .getMultipleAccounts(
      [wallet, stock, usdc].map((a) => address(a)),
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    )
    .send()
  const free = info(data.value[1], wallet, v.mint, TOKEN_2022_PROGRAM)
  const balances = {
    free: String(free),
    supply: current?.supply ?? '0',
    debt: current?.debt ?? '0',
    usdc: String(info(data.value[2], wallet, MAINNET_USDC, TOKEN_PROGRAM)),
  }
  return {
    wallet,
    stock,
    usdc,
    positionId,
    sol: String(data.value[0]?.lamports ?? 0n),
    nft: current?.nft ?? null,
    vault: v,
    balances,
    shown: rawToShown(free, v.terms.decimals, v.terms.multiplier),
    locked: current?.shown ?? '0',
  }
}
export type LoanAccount = Awaited<ReturnType<typeof loanAccount>>
export type LoanInput = { wallet: string; action: LoanAction; vaultId: number; positionId: number; amount: string; all: boolean }
export function previewLoan(account: LoanAccount, r: LoanInput) {
  const { vault: v, balances: b } = account
  if (v.stale) throw unavailable()
  if ((r.action === 'borrow') !== (r.positionId === 0) || (r.all && (!['repay', 'withdraw'].includes(r.action) || r.amount !== '')))
    throw invalidLoan()
  if (!r.all && !/^\d{1,14}(?:\.\d{1,18})?$/.test(r.amount)) throw badRequest('Enter a positive amount.')
  const stock = r.action === 'add' || r.action === 'withdraw'
  const amount = r.all ? 0n : stock ? shownToRaw(r.amount, v.terms.decimals, v.terms.multiplier) : transferBase(r.amount)
  if (stock && !r.all && (r.amount.split('.')[1]?.length ?? 0) > v.terms.decimals) throw badRequest('Check the number of decimal places.')
  if (amount > 18446744073709551615n) throw badRequest('Amount too large.')
  const change = loanChange(v.terms, b, r.action, amount, r.all)
  if (change.problem) throw badRequest(change.problem)
  return change
}
