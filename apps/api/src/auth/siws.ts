/**
 * Sign In With Solana and bearer sessions (PLAN §2.6, S01 check 14, pre-mortem #5).
 *
 * - The server issues the SIWS input and stores it under its nonce. Sign-in verifies the wallet's
 *   signed message against that stored copy (`verifySignIn` compares every field and checks the
 *   ed25519 signature), then checks the times itself, because `verifySignIn` checks none.
 * - The nonce is consumed (`delete … returning`, unexpired only) in the same transaction that creates
 *   the session, so it works once. A failed check still consumes it: the transaction commits the
 *   delete and returns the refusal.
 * - The session is a random bearer token; only its SHA-256 is stored. Wallets are durable rows linked
 *   to the session, each proved by its own SIWS.
 */
import {
  SESSION_TTL_MS,
  SIWS_CLOCK_SKEW_MS,
  SIWS_NONCE_TTL_MS,
  type ClusterId,
  type SignInInput,
  type SignInOutput,
} from '@kanjo/domain'
import { verifySignIn } from '@solana/wallet-standard-util'
import { and, eq, gt, isNull, lt } from 'drizzle-orm'
import { createHash, randomBytes } from 'node:crypto'

import type { Db } from '../db/client'
import { sessionWallets, sessions, signInNonces, wallets } from '../db/schema'
import { ApiError } from '../lib/errors'

type Refusal = 'nonce-expired' | 'nonce-wrong-session' | 'not-yet-valid' | 'expired' | 'bad-signature' | 'bad-output'

const REFUSALS: Record<Refusal, string> = {
  'nonce-expired': 'This sign-in request has expired or was already used. Start again.',
  'nonce-wrong-session': 'This sign-in request belongs to another session.',
  'not-yet-valid': 'This sign-in request is not valid yet. Check the phone’s clock.',
  expired: 'This sign-in request has expired. Start again.',
  'bad-signature': 'The wallet’s signature does not match this sign-in request.',
  'bad-output': 'The wallet sent an answer we can’t read.',
}

const ALPHANUMERIC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

export interface SessionInfo {
  id: string
  wallets: string[]
  expiresAt: string
}

export class Auth {
  private readonly domain: string
  private readonly uri: string

  constructor(
    private readonly db: Db,
    appOrigin: string,
  ) {
    const origin = new URL(appOrigin)
    this.domain = origin.host
    this.uri = origin.origin
  }

  /** A fresh SIWS input, stored under its nonce. With `sessionId` it links a wallet to that session. */
  async issue(cluster: ClusterId, sessionId: string | null = null): Promise<SignInInput> {
    const now = new Date()
    const input: SignInInput = {
      domain: this.domain,
      statement: 'Sign in to Kanjo.',
      uri: this.uri,
      version: '1',
      chainId: `solana:${cluster}`,
      nonce: randomNonce(),
      issuedAt: now.toISOString(),
      expirationTime: new Date(now.getTime() + SIWS_NONCE_TTL_MS).toISOString(),
    }
    await this.db.insert(signInNonces).values({ nonce: input.nonce, cluster, input, sessionId, expiresAt: new Date(input.expirationTime) })
    return input
  }

  /** Consumes the nonce, verifies, and starts a session for the wallet. */
  async signIn(nonce: string, output: SignInOutput): Promise<{ token: string; session: SessionInfo }> {
    const token = randomBytes(32).toString('base64url')
    const result = await this.db.transaction(async (tx) => {
      const checked = await consume(tx, nonce, output, null)
      if ('refusal' in checked) return checked
      const now = new Date()
      await tx.insert(wallets).values({ address: checked.address, lastSignInAt: now }).onConflictDoUpdate({ target: wallets.address, set: { lastSignInAt: now } })
      const expiresAt = new Date(now.getTime() + SESSION_TTL_MS)
      const [session] = await tx.insert(sessions).values({ tokenHash: hashToken(token), expiresAt, lastSeenAt: now }).returning({ id: sessions.id })
      await tx.insert(sessionWallets).values({ sessionId: session!.id, wallet: checked.address })
      return { session: { id: session!.id, wallets: [checked.address], expiresAt: expiresAt.toISOString() } }
    })
    if ('refusal' in result) throw refuse(result.refusal)
    return { token, session: result.session }
  }

  /** Adds a wallet to a signed-in session; the nonce must have been issued to that session. */
  async link(session: SessionInfo, nonce: string, output: SignInOutput): Promise<SessionInfo> {
    const result = await this.db.transaction(async (tx) => {
      const checked = await consume(tx, nonce, output, session.id)
      if ('refusal' in checked) return checked
      const now = new Date()
      await tx.insert(wallets).values({ address: checked.address, lastSignInAt: now }).onConflictDoUpdate({ target: wallets.address, set: { lastSignInAt: now } })
      await tx.insert(sessionWallets).values({ sessionId: session.id, wallet: checked.address }).onConflictDoNothing()
      return { address: checked.address }
    })
    if ('refusal' in result) throw refuse(result.refusal)
    return { ...session, wallets: [...new Set([...session.wallets, result.address])] }
  }

  /** The live session for a bearer token, or null. */
  async session(token: string): Promise<SessionInfo | null> {
    const rows = await this.db
      .select({ id: sessions.id, expiresAt: sessions.expiresAt, wallet: sessionWallets.wallet })
      .from(sessions)
      .leftJoin(sessionWallets, eq(sessionWallets.sessionId, sessions.id))
      .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())))
    const first = rows[0]
    if (!first) return null
    return { id: first.id, expiresAt: first.expiresAt.toISOString(), wallets: rows.map((row) => row.wallet).filter((w): w is string => w != null) }
  }

  async revoke(sessionId: string) {
    await this.db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId))
  }

  /**
   * Takes one wallet off the session (Disconnect on a device holding several). Removing the last
   * wallet revokes the session, so a token never outlives every wallet that proved it.
   */
  async unlink(session: SessionInfo, wallet: string): Promise<SessionInfo | null> {
    return this.db.transaction(async (tx) => {
      await tx.delete(sessionWallets).where(and(eq(sessionWallets.sessionId, session.id), eq(sessionWallets.wallet, wallet)))
      const left = session.wallets.filter((address) => address !== wallet)
      if (left.length === 0) {
        await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, session.id))
        return null
      }
      return { ...session, wallets: left }
    })
  }

  /** Drops expired nonces (they can't be used anyway; this keeps the table small). */
  async sweepNonces() {
    await this.db.delete(signInNonces).where(lt(signInNonces.expiresAt, new Date()))
  }
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

async function consume(tx: Tx, nonce: string, output: SignInOutput, sessionId: string | null): Promise<{ address: string } | { refusal: Refusal }> {
  const now = Date.now()
  const [row] = await tx
    .delete(signInNonces)
    .where(and(eq(signInNonces.nonce, nonce), gt(signInNonces.expiresAt, new Date(now))))
    .returning()
  if (!row) return { refusal: 'nonce-expired' }
  if (row.sessionId !== sessionId) return { refusal: 'nonce-wrong-session' }
  const input = row.input
  if (Date.parse(input.issuedAt) - now > SIWS_CLOCK_SKEW_MS) return { refusal: 'not-yet-valid' }
  if (now - Date.parse(input.expirationTime) > SIWS_CLOCK_SKEW_MS) return { refusal: 'expired' }
  let bytes: { publicKey: Uint8Array; signedMessage: Uint8Array; signature: Uint8Array }
  try {
    bytes = {
      publicKey: Buffer.from(output.account.publicKey, 'base64'),
      signedMessage: Buffer.from(output.signedMessage, 'base64'),
      signature: Buffer.from(output.signature, 'base64'),
    }
  } catch {
    return { refusal: 'bad-output' }
  }
  const ok = verifySignIn(input, {
    account: { address: output.account.address, publicKey: bytes.publicKey, chains: [input.chainId], features: [] },
    signedMessage: bytes.signedMessage,
    signature: bytes.signature,
    signatureType: 'ed25519',
  })
  if (!ok) return { refusal: 'bad-signature' }
  return { address: output.account.address }
}

function refuse(refusal: Refusal) {
  return new ApiError(401, refusal, REFUSALS[refusal])
}

function randomNonce(length = 24) {
  const bytes = randomBytes(length)
  let out = ''
  for (const byte of bytes) out += ALPHANUMERIC[byte % ALPHANUMERIC.length]
  return out
}
