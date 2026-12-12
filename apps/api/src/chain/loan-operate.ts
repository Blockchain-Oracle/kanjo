import { randomUUID } from 'node:crypto'
import { AddressSchema, type LoanAction, type loanChange } from '@kanjo/domain'
import { getCreateAssociatedTokenIdempotentInstruction } from '@solana-program/token'
import {
  address,
  AccountRole,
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
import { ApiError } from '../lib/errors'
import { MAINNET_USDC } from '../market/service'
import { referenceSigner } from '../routes/requests'
import type { Services } from '../services'
import { info } from './jupiter-payment'
import { invalidLoan, loanAccount, loanPda, previewLoan, VAULT_PROGRAM, type LoanAccount, type LoanInput, type LoanVault } from './loan'
import { hash } from './payment'
import { simulateAtSnapshot } from './rpc'
import { ATA_PROGRAM, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from './service'

const operation = z.object({
  nftId: z.number().int().positive().max(0xffffffff),
  instructions: z
    .array(
      z.object({
        programId: AddressSchema,
        data: z.string().max(2048),
        accounts: z.array(z.object({ pubkey: AddressSchema, isSigner: z.boolean(), isWritable: z.boolean() })).max(64),
      }),
    )
    .min(1)
    .max(6),
  addressLookupTableAddresses: z.array(AddressSchema).max(12),
})
const fail = () =>
  new ApiError(
    409,
    'loan-preview',
    'Couldn’t verify the vault transaction. Check available SOL, collateral and current terms before trying again.',
  )
const i128 = (n: string) => {
  const value = BigInt.asUintN(128, BigInt(n)),
    b = Buffer.alloc(16)
  b.writeBigUInt64LE(BigInt.asUintN(64, value))
  b.writeBigUInt64LE(value >> 64n, 8)
  return b
}
export const loanIntent = (r: { id: string; reference: string }) => ({
  id: 'loan:' + r.id,
  reference: r.reference,
  cluster: 'mainnet' as const,
})
type Expected = {
  wallet: string
  stock: string
  usdc: string
  mint: string
  position: string
  positionToken: string
  positionMint: string
  action: LoanAction
  all: boolean
  collateralDelta: string
  debtDelta: string
  reserve: string
}
export type LoanProof = {
  signature: string
  time: string | null
  slot: string
  fee: string
  setup: string
  stockDelta: string
  usdcDelta: string
}
export function loanMovement(expected: Expected, stock: bigint, usdc: bigint) {
  if (stock !== -BigInt(expected.collateralDelta)) return false
  if (expected.action === 'repay' && expected.all) return usdc < 0n && -usdc <= BigInt(expected.reserve)
  return usdc === BigInt(expected.debtDelta)
}
export async function checkOperation(s: Services, tx: Transaction, q: Expected) {
  const rpc = s.chain.rpc('mainnet')
  const accounts = [q.wallet, q.stock, q.usdc, q.position, q.positionToken].map((k) => address(k))
  const [before, fee] = await Promise.all([
    rpc.getMultipleAccounts(accounts, { commitment: 'confirmed', encoding: 'jsonParsed' }).send(),
    rpc
      .getFeeForMessage(Buffer.from(tx.messageBytes).toString('base64') as TransactionMessageBytesBase64, { commitment: 'confirmed' })
      .send(),
  ])
  if (!before.value[0] || fee.value === null) throw fail()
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
  if (
    sim.value.err ||
    !after?.[0] ||
    !after[3] ||
    after[3].owner !== VAULT_PROGRAM ||
    info(after[4], q.wallet, q.positionMint, TOKEN_PROGRAM) !== 1n
  )
    throw fail()
  const stock = info(after[1], q.wallet, q.mint, TOKEN_2022_PROGRAM) - info(before.value[1], q.wallet, q.mint, TOKEN_2022_PROGRAM)
  const usdc = info(after[2], q.wallet, MAINNET_USDC, TOKEN_PROGRAM) - info(before.value[2], q.wallet, MAINNET_USDC, TOKEN_PROGRAM)
  const setup = before.value[0].lamports - after[0].lamports - fee.value
  if (!loanMovement(q, stock, usdc) || setup < 0n) throw invalidLoan()
  return { fee: String(fee.value), setup: String(setup), previewStock: String(stock), previewUsdc: String(usdc) }
}
async function instructions(s: Services, a: LoanAccount, r: LoanInput, change: ReturnType<typeof previewLoan>) {
  const v = a.vault
  const parsed = operation.safeParse(
    await s.jupiter.loanInstructions({
      signer: r.wallet,
      vaultId: v.id,
      positionId: r.positionId,
      colAmount: change.colAmount,
      debtAmount: change.debtAmount,
    }),
  )
  if (!parsed.success) throw fail()
  const { nftId, instructions, addressLookupTableAddresses } = parsed.data
  if (r.positionId && r.positionId !== nftId) throw invalidLoan()
  const [position, positionMint] = await Promise.all([loanPda('position', v.id, nftId), loanPda('position_mint', v.id, nftId)])
  if (a.nft && a.nft !== positionMint) throw invalidLoan()
  const positionToken = await s.chain.associatedTokenAccount(r.wallet, positionMint, TOKEN_PROGRAM)
  const out: Instruction[] = []
  const expectedTag = Buffer.from('d96ad06374972a87', 'hex')
  const args = Buffer.concat([expectedTag, i128(change.colAmount), i128(change.debtAmount)])
  let init = false,
    operated = false
  const operate = instructions.find((ix) => Buffer.from(ix.data, 'base64').subarray(0, 8).equals(expectedTag))
  if (!operate) throw fail()
  const key = (n: number) => operate.accounts[n]?.pubkey
  const setupTags = new Set<string>()
  for (const ix of instructions) {
    // Reconstruct the two allowed token accounts locally. Jupiter can include setup instructions.
    if (ix.programId === ATA_PROGRAM) continue
    const keys = ix.accounts.map((k) => k.pubkey)
    const data = Buffer.from(ix.data, 'base64')
    if (
      ix.programId !== VAULT_PROGRAM ||
      keys[0] !== r.wallet ||
      !ix.accounts[0]?.isSigner ||
      ix.accounts.slice(1).some((k) => k.isSigner) ||
      operated
    )
      throw fail()
    const tag = data.subarray(0, 8).toString('hex')
    // A new debt ratio can require the vault's destination tick or its liquidation record.
    // Only fund the precise accounts consumed by this operation.
    if (tag === '160d3e8d4959b21d' || tag === '386e79a998f156b7' || tag === 'a25b3917e45d6f15') {
      const liquidation = tag === '386e79a998f156b7',
        branch = tag === 'a25b3917e45d6f15'
      if (
        setupTags.has(tag) ||
        keys.length !== 4 ||
        keys[1] !== (liquidation ? key(14) : v.config) ||
        keys[2] !== key(liquidation ? 16 : branch ? 17 : 14) ||
        keys[3] !== '11111111111111111111111111111111' ||
        data.length !== (liquidation ? 18 : 14) ||
        data.readUInt16LE(8) !== v.id
      )
        throw fail()
      setupTags.add(tag)
    } else if (data.length === 14 && tag === 'c5140a0161a0b15b') {
      if (
        init ||
        r.positionId ||
        data.readUInt16LE(8) !== v.id ||
        data.readUInt32LE(10) !== nftId ||
        keys[2] !== v.state ||
        keys[3] !== position ||
        keys[4] !== positionMint ||
        keys[5] !== positionToken
      )
        throw fail()
      init = true
    } else {
      const wanted = [
        r.wallet,
        a.stock,
        a.usdc,
        VAULT_PROGRAM,
        VAULT_PROGRAM,
        VAULT_PROGRAM,
        v.config,
        v.state,
        v.mint,
        MAINNET_USDC,
        v.oracle,
        position,
        positionToken,
      ]
      if (
        !data.subarray(0, 40).equals(args) ||
        data[40] !== 1 ||
        data[41] !== 1 ||
        wanted.some((k, i) => keys[i] !== k) ||
        keys[31] !== TOKEN_2022_PROGRAM ||
        keys[32] !== TOKEN_PROGRAM ||
        keys[33] !== ATA_PROGRAM ||
        keys[34] !== '11111111111111111111111111111111'
      )
        throw fail()
      operated = true
    }
    out.push({
      programAddress: VAULT_PROGRAM,
      data,
      accounts: ix.accounts.map((k) => ({
        address: address(k.pubkey),
        role: k.isSigner ? AccountRole.WRITABLE_SIGNER : k.isWritable ? AccountRole.WRITABLE : AccountRole.READONLY,
      })),
    })
  }
  if (!operated || init !== (r.positionId === 0)) throw fail()
  return { out, position, positionToken, positionMint, nftId, keys: addressLookupTableAddresses }
}
export async function buildLoan(s: Services, r: LoanInput) {
  const a = await loanAccount(s, r.wallet, r.vaultId, r.positionId, true),
    v = a.vault
  const change = previewLoan(a, r)
  const selected = await instructions(s, a, r, change)
  const rpc = s.chain.rpc('mainnet'),
    id = randomUUID()
  const [ref, tables, block] = await Promise.all([
    referenceSigner(s, 'mainnet', 'loan:' + id),
    selected.keys.length
      ? fetchAddressesForLookupTables(
          selected.keys.map((k) => address(k)),
          rpc,
        )
      : {},
    rpc.getLatestBlockhash({ commitment: 'confirmed' }).send(),
  ])
  const payer = createNoopSigner(address(r.wallet))
  const setup = (ata: string, mint: string, program: string) =>
    getCreateAssociatedTokenIdempotentInstruction({
      payer,
      owner: payer.address,
      ata: address(ata),
      mint: address(mint),
      tokenProgram: address(program),
    })
  const stock = setup(a.stock, v.mint, TOKEN_2022_PROGRAM),
    usdc = setup(a.usdc, MAINNET_USDC, TOKEN_PROGRAM)
  const budget = address('ComputeBudget111111111111111111111111111111'),
    limit = Buffer.alloc(5),
    price = Buffer.alloc(9)
  limit[0] = 2
  limit.writeUInt32LE(1400000, 1)
  price[0] = 3
  price.writeBigUInt64LE(1000n, 1)
  const steps: Instruction[] = [
    { programAddress: budget, data: limit },
    { programAddress: budget, data: price },
    stock,
    { ...usdc, accounts: [...usdc.accounts, { address: ref.address, role: AccountRole.READONLY_SIGNER }] },
    ...selected.out,
  ]
  if (new Set(steps.flatMap((i) => [i.programAddress, ...(i.accounts ?? []).map((k) => k.address)])).size > 64) throw fail()
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(payer.address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(block.value, m),
    (m) => appendTransactionMessageInstructions(steps, m),
    (m) => compressTransactionMessageUsingAddressLookupTables(m, tables),
  )
  const tx = compileTransaction(msg)
  assertIsTransactionWithinSizeLimit(tx)
  if (Object.keys(tx.signatures).join(',') !== r.wallet + ',' + ref.address) throw fail()
  const { position, positionToken, positionMint, nftId } = selected
  const details = {
    wallet: r.wallet,
    vaultId: v.id,
    positionId: r.positionId,
    amount: r.amount,
    action: r.action,
    all: r.all,
    stock: a.stock,
    usdc: a.usdc,
    mint: v.mint,
    collateralDelta: change.collateralDelta,
    debtDelta: change.debtDelta,
    reserve: change.before.reserve,
    position,
    positionToken,
    positionMint,
    nftId,
  }
  const costs = await checkOperation(s, tx, details)
  return {
    id,
    reference: ref.address,
    mint: v.mint,
    messageHash: hash(Buffer.from(tx.messageBytes)),
    message: Buffer.from(tx.messageBytes).toString('base64'),
    lastValidBlockHeight: block.value.lastValidBlockHeight as bigint,
    review: {
      ...details,
      ...costs,
      vault: v,
      change,
      locked: a.locked,
      free: a.shown,
      expiresAt: new Date(Date.now() + 30000).toISOString(),
    },
  }
}
export type LoanReview = Expected &
  LoanInput & {
    vault: LoanVault
    change: ReturnType<typeof loanChange>
    nftId: number
    locked: string
    free: string
    expiresAt: string
    fee: string
    setup: string
    previewStock: string
    previewUsdc: string
  }
