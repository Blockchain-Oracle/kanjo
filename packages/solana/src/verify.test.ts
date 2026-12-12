/// <reference types="node" />
// Core tests 3 and 4 (PLAN §13): receipt verification and paid-twice / underpaid classification,
// against real finalized transactions recorded from public RPC on 12 Dec:
// - Devnet, the 9 Dec phone walk: two 1 USDC payments from 9dBw…FK4 to Em87…eqAg under one
//   reference, 80 s apart (3VQf…, 3CKq…); a payment whose fee a separate fee payer signed for
//   (5Wkg…); a test-USDC funding that created the receiver's account in the same transaction
//   (5YdP…); a SOL-only transfer (4oR6…).
// - Mainnet: a plain 0.401 USDC transferChecked (4zHz…), and a swap that created the wallet's
//   USDC account (34GF…).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { classifyCredit, readCredit, type ParsedTransaction } from './verify'

const fixture = (cluster: string, signature: string): ParsedTransaction =>
  JSON.parse(readFileSync(new URL(`../fixtures/${cluster}/${signature}.json`, import.meta.url), 'utf8'))

const FIRST = '3VQfoneHiHCg7k6H8bFzCGNGAbT6HdmqiGciQcBLgA4xgfL5HQbRAUwzUvEv2fQErF8iJK9YrYtJM2csRtzDDwLc'
const SECOND = '3CKqzwC1zJ9DXDvmUNBB5VBhmGQpzTaLCP572vkuAZBP462BpUYnugB6gBxqXDMF5akv42QyWVaaLxfKEjVL5kCq'
const SPONSORED = '5Wkg126rAMhrrovTt98LE2WuVNMxPk4Hf8sE9vdEc5oPE9n8CDoU8RhDL9vK8rLCPrn2UBs1K7NyQ2VB7TdQr5s6'
const NEW_ACCOUNT = '5YdPJXLiQHtdz97dT1UGodkrspw9Wy27oLmtExcpi4EwKeD44Gn7kykWJCayLC5Ce8eBfXyM8rXbMZcsPnhFM9H2'
const SOL_ONLY = '4oR6TRaFvV4F5hjTmEL8MARKSQUrmvnE4msLFkueX8NnUTpTTA2B3bH2z9oxekNDPH18BaaWC3aG8vMroHN6bg4P'
const MAINNET_TRANSFER = '4zHzq8oviLhTcqhRQruLxi5noBSrjbKhVhuJrvsmfpioRf1JmNiXeeJNUbpq6JJBVr7NoJyGqXiuwCHGEBv74tkg'
const MAINNET_NEW_ACCOUNT = '34GFf3dkMZ5CKK8Hc5hMZSyYRqCQD3moGD4T6H8CERPizaUGygtDg7CmjG8KGUbGh72W2uzRKf6mNL8CrnWS7V8i'

const RECIPIENT = 'Em87gMXGEWsaZ9kxM66cTUDW2WcbKWeBf9EN6Fz6eqAg'
const PAYER = '9dBwmy54AP9bHTTbYaeXh82Vi8wpDb9Nm7ye8zkgwFK4'
const FEE_PAYER = '9xf96PriqBBwWEsPFLGK2etV8uYQrWAJJuxEEy6qZGqt'
const SECOND_PAYER = 'EDFwu8tk2PDagfh6tPSURuwAdNbq6z4V1GKv2oMwQuTp'
const REFERENCE = '4sZVqH7zftQBsaFHmxki61o5gVVA6zsYYYopR6gDeGyP'
const TRADER = '9c5oYzDhWagxmmK4YnsrgkkhqUg2omQUYb1vh94oCE3e'

describe('readCredit on recorded Devnet payments', () => {
  it('reads the exact credit, the payer, the signer and the reference', () => {
    const credit = readCredit(fixture('devnet', FIRST), {
      cluster: 'devnet',
      recipient: RECIPIENT,
      reference: REFERENCE,
    })
    expect(credit).toMatchObject({
      signature: FIRST,
      succeeded: true,
      credited: 1_000_000n,
      account: '6qsGP3YjUh7Tx4ZnQt3igpBLhXP6zFx9LjB4d8A6XD8q',
      from: PAYER,
      signers: [PAYER],
      feePayer: PAYER,
      feeLamports: 5_000n,
      hasReference: true,
    })
  })

  it('reads the second payment under the same reference as its own 1 USDC credit', () => {
    const credit = readCredit(fixture('devnet', SECOND), {
      cluster: 'devnet',
      recipient: RECIPIENT,
      reference: REFERENCE,
    })
    expect(credit.credited).toBe(1_000_000n)
    expect(credit.hasReference).toBe(true)
  })

  it('names the paying wallet, not the fee payer, when someone else paid the fee', () => {
    const credit = readCredit(fixture('devnet', SPONSORED), {
      cluster: 'devnet',
      recipient: RECIPIENT,
    })
    expect(credit.credited).toBe(1_000_000n)
    expect(credit.from).toBe(SECOND_PAYER)
    expect(credit.feePayer).toBe(FEE_PAYER)
    expect(credit.signers).toEqual([FEE_PAYER, SECOND_PAYER])
  })

  it('counts a missing pre-balance as zero (the account was created in the same transaction)', () => {
    const tx = fixture('devnet', NEW_ACCOUNT)
    expect(tx.meta?.preTokenBalances?.some((balance) => balance.owner === SECOND_PAYER)).toBe(false)
    expect(readCredit(tx, { cluster: 'devnet', recipient: SECOND_PAYER }).credited).toBe(2_000_000n)
  })

  it('finds no credit in a transaction that moved only SOL', () => {
    expect(
      readCredit(fixture('devnet', SOL_ONLY), {
        cluster: 'devnet',
        recipient: SECOND_PAYER,
      }).credited,
    ).toBe(0n)
  })

  it('finds no credit for a wallet that was not paid, and no reference that is absent', () => {
    const credit = readCredit(fixture('devnet', FIRST), {
      cluster: 'devnet',
      recipient: SECOND_PAYER,
      reference: 'Jp7rng73THMA41SnUKWF7FYYDpfoo4j8PzTSGf99zuH',
    })
    expect(credit.credited).toBe(0n)
    expect(credit.hasReference).toBe(false)
  })
})

describe('readCredit is bound to the cluster', () => {
  it('reads a Mainnet USDC transfer on Mainnet', () => {
    const credit = readCredit(fixture('mainnet', MAINNET_TRANSFER), {
      cluster: 'mainnet',
      recipient: TRADER,
    })
    expect(credit.credited).toBe(401_000n)
    expect(credit.from).toBe('zBWgbKnu6KVRSwERFuwkD95b5BX5pBJriq3VNmzp5oN')
  })

  it('counts a missing pre-balance as zero on Mainnet too', () => {
    expect(
      readCredit(fixture('mainnet', MAINNET_NEW_ACCOUNT), {
        cluster: 'mainnet',
        recipient: TRADER,
      }).credited,
    ).toBe(404_748n)
  })

  it('never counts Mainnet USDC as a Devnet credit, or Devnet test USDC as a Mainnet one', () => {
    expect(
      readCredit(fixture('mainnet', MAINNET_TRANSFER), {
        cluster: 'devnet',
        recipient: TRADER,
      }).credited,
    ).toBe(0n)
    expect(
      readCredit(fixture('devnet', FIRST), {
        cluster: 'mainnet',
        recipient: RECIPIENT,
      }).credited,
    ).toBe(0n)
  })
})

describe('readCredit on a failed transaction', () => {
  it('reports nothing credited, whatever the balances say', () => {
    const tx = fixture('devnet', FIRST)
    const failed: ParsedTransaction = {
      ...tx,
      meta: { ...tx.meta!, err: { InstructionError: [0, 'Custom'] } },
    }
    const credit = readCredit(failed, {
      cluster: 'devnet',
      recipient: RECIPIENT,
    })
    expect(credit.succeeded).toBe(false)
    expect(credit.credited).toBe(0n)
  })
})

describe('classifyCredit: paid, paid twice, underpaid', () => {
  const due = 1_000_000n

  it('settles a request with the exact amount', () => {
    expect(classifyCredit(1_000_000n, due, false)).toEqual({
      kind: 'paid',
      extra: 0n,
      missing: 0n,
    })
  })

  it('settles with the overage recorded when more arrived', () => {
    expect(classifyCredit(1_250_000n, due, false)).toEqual({
      kind: 'paid',
      extra: 250_000n,
      missing: 0n,
    })
  })

  it('marks the 9 Dec second payment as paid twice, all of it extra', () => {
    const second = readCredit(fixture('devnet', SECOND), {
      cluster: 'devnet',
      recipient: RECIPIENT,
      reference: REFERENCE,
    })
    expect(classifyCredit(second.credited, due, true)).toEqual({
      kind: 'paid-twice',
      extra: 1_000_000n,
      missing: 0n,
    })
  })

  it('holds a short credit as underpaid with what is missing', () => {
    expect(classifyCredit(400_000n, due, false)).toEqual({
      kind: 'short',
      extra: 0n,
      missing: 600_000n,
    })
  })

  it('treats a short credit after the request was paid as extra, not underpaid', () => {
    expect(classifyCredit(400_000n, due, true)).toEqual({
      kind: 'paid-twice',
      extra: 400_000n,
      missing: 0n,
    })
  })

  it('ignores a transaction that credited nothing', () => {
    expect(classifyCredit(0n, due, false).kind).toBe('none')
    expect(classifyCredit(0n, due, true).kind).toBe('none')
  })
})
