/** Sign In With Solana and the session (PLAN §2.6). */
import { AddressSchema, SignInRequestSchema, SignInSubmitSchema } from '@kanjo/domain'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'

import type { SessionInfo } from '../auth/siws'
import { notFound, unauthorized } from '../lib/errors'
import { clientIp } from '../lib/limits'
import { valid } from '../lib/validate'
import type { Services } from '../services'

export type SessionEnv = { Variables: { session: SessionInfo } }

const bearer = (header: string | undefined) => (header?.startsWith('Bearer ') ? header.slice(7).trim() : null)

/** Requires `Authorization: Bearer <token>` for a live session; sets `c.var.session`. */
export async function currentSession(s: Services, header: string | undefined) {
  const token = bearer(header)
  return token ? s.auth.session(token) : null
}
export function requireSession(s: Services) {
  return createMiddleware<SessionEnv>(async (c, next) => {
    const session = await currentSession(s, c.req.header('authorization'))
    if (!session) throw unauthorized()
    c.set('session', session)
    await next()
  })
}

/** How long Privy's answer stands: a dashboard change reaches the apps within a minute. */
const METHODS_TTL_MS = 60_000

type SignInMethods = {
  google: boolean | null
  apple: boolean | null
  checkedAt: string
}

/**
 * Which sign-ins create a wallet right now, read from Privy's public app config (the same answer
 * its SDK reads). An unknown result calls for a retry. Never reuse an expired answer to
 * send someone to a login method that may have been switched off.
 */
function signInMethods(appId: string | undefined) {
  let cached: { at: number; value: SignInMethods } | null = null
  return async (): Promise<SignInMethods> => {
    if (cached && Date.now() - cached.at < METHODS_TTL_MS) return cached.value
    const unknown = {
      google: null,
      apple: null,
      checkedAt: new Date().toISOString(),
    }
    if (!appId) return unknown
    try {
      const response = await fetch(`https://auth.privy.io/api/v1/apps/${appId}`, {
        headers: { 'privy-app-id': appId },
        signal: AbortSignal.timeout(5_000),
      })
      if (!response.ok) return unknown
      const config = (await response.json()) as {
        google_oauth?: unknown
        apple_oauth?: unknown
      }
      const value = {
        google: typeof config.google_oauth === 'boolean' ? config.google_oauth : null,
        apple: typeof config.apple_oauth === 'boolean' ? config.apple_oauth : null,
        checkedAt: new Date().toISOString(),
      }
      cached = { at: Date.now(), value }
      return value
    } catch {
      return unknown
    }
  }
}

export function authRoutes(s: Services) {
  const signedIn = requireSession(s)
  const methods = signInMethods(s.config.PRIVY_APP_ID)

  return (
    new Hono<SessionEnv>()
      .get('/methods', async (c) => c.json(await methods()))
      .post('/sign-in-input', valid('json', SignInRequestSchema), async (c) => {
        s.signInIssues.take(clientIp(c))
        // With a session, the input links another wallet to it; without, it starts a new session.
        const token = bearer(c.req.header('authorization'))
        const session = token ? await s.auth.session(token) : null
        const input = await s.auth.issue(c.req.valid('json').cluster, session?.id ?? null)
        return c.json({
          input,
          purpose: session ? ('link' as const) : ('sign-in' as const),
        })
      })
      .post('/sign-in', valid('json', SignInSubmitSchema), async (c) => {
        const { nonce, output } = c.req.valid('json')
        const { token, session } = await s.auth.signIn(nonce, output)
        return c.json({ token, session })
      })
      .post('/link', signedIn, valid('json', SignInSubmitSchema), async (c) => {
        const { nonce, output } = c.req.valid('json')
        return c.json({
          session: await s.auth.link(c.var.session, nonce, output),
        })
      })
      .get('/session', signedIn, (c) => c.json({ session: c.var.session }))
      .delete('/session', signedIn, async (c) => {
        await s.auth.revoke(c.var.session.id)
        return c.json({ ok: true as const })
      })
      // Disconnect one wallet: it leaves the session; the last one out ends the session (session: null).
      .delete('/wallets/:address', signedIn, valid('param', z.object({ address: AddressSchema })), async (c) => {
        const { address } = c.req.valid('param')
        if (!c.var.session.wallets.includes(address)) throw notFound('That wallet is not on this session', 'wallet-not-linked')
        return c.json({
          session: await s.auth.unlink(c.var.session, address),
        })
      })
  )
}
