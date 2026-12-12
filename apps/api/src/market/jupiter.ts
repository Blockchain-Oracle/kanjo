/**
 * Jupiter (PLAN §2.5, S01 check 13, pre-mortem #10). The free plan allows 1 request a second for the
 * whole organisation, so every call waits in one bounded queue: a person's quote goes ahead of the
 * route sweep, and a full queue refuses with a plain error instead of growing.
 *
 * Quotes are cached 15 s with an absolute `expiresAt` and never served stale: a quote past its time
 * is refetched or the call fails. "No route" is said only on Jupiter's own no-route answer; any
 * other failure is "unknown".
 */
import { JUPITER_QUEUE_MAX, JUPITER_RPS, QUOTE_TTL_MS, ROUTE_CHECK_TTL_MS, ROUTE_SWEEP_GAP_MS, SLIPPAGE_BPS } from '@kanjo/domain'
import { eq } from 'drizzle-orm'

import type { Db } from '../db/client'
import { marketSnapshots } from '../db/schema'
import { ApiError, ProviderError } from '../lib/errors'
import type { Usage } from '../lib/usage'
import { sleep } from './cache'
import { MAINNET_USDC } from './service'

const BASE = 'https://api.jup.ag'
const GAP_MS = Math.ceil(1000 / JUPITER_RPS) + 100
const TIMEOUT_MS = 12_000
/** Quote API codes that mean "there is no route", seen 12 Dec (`TOKEN_NOT_TRADABLE`) and documented. */
const NO_ROUTE_CODES = new Set(['COULD_NOT_FIND_ANY_ROUTE', 'NO_ROUTES_FOUND', 'TOKEN_NOT_TRADABLE'])
/** The build API says it in words only: `{"error":"No routes found"}` (seen 12 Dec). */
const NO_ROUTE_TEXT = 'No routes found'
/** The 2 USDC basket-leg build the sweep asks for, as a basket of five would (64 accounts in all). */
const SWEEP_AMOUNT = '2000000'
const SWEEP_MAX_ACCOUNTS = '24'
/** A public wallet for the sweep's builds (the recorded Devnet payer; nothing is signed). */
const SWEEP_TAKER = 'EDFwu8tk2PDagfh6tPSURuwAdNbq6z4V1GKv2oMwQuTp'
const ROUTES_KEY = 'jupiter:routes'

type Lane = 'quote' | 'sweep'

export interface TradeQuote {
  side: 'buy' | 'sell'
  mint: string
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  minimumOut: string
  priceImpactPct: number | null
  slippageBps: number
  venues: string[]
  quotedAt: string
  expiresAt: string
}

export type QuoteOutcome = { ok: true; quote: TradeQuote } | { ok: false; reason: 'no-route'; code: string }

export interface RouteState {
  ok: boolean
  checkedAt: number
}

export class Jupiter {
  private lanes: Record<Lane, (() => Promise<void>)[]> = { quote: [], sweep: [] }
  private draining = false
  private last = 0
  private quotes = new Map<string, { outcome: QuoteOutcome; expiresAt: number }>()
  private inflight = new Map<string, Promise<QuoteOutcome>>()
  readonly routes = new Map<string, RouteState>()
  private sweeping = false
  private stopped = false
  sweepStats = { passes: 0, asked: 0, lastPassAt: null as string | null, lastError: null as string | null }

  constructor(
    private readonly apiKey: string,
    private readonly usage: Usage,
    private readonly db: Db,
  ) {}

  /** ExactIn Mainnet quote. USDC remains the default for the single-market views. */
  quote(side: 'buy' | 'sell', mint: string, amount: string, counter: string = MAINNET_USDC): Promise<QuoteOutcome> {
    const key = `${side}:${mint}:${counter}:${amount}`
    const cached = this.quotes.get(key)
    if (cached && Date.now() < cached.expiresAt) return Promise.resolve(cached.outcome)
    const running = this.inflight.get(key)
    if (running) return running
    const [inputMint, outputMint] = side === 'buy' ? [counter, mint] : [mint, counter]
    const work = (async (): Promise<QuoteOutcome> => {
      try {
        const answer = await this.call<RawQuote>('quote', '/swap/v1/quote', {
          inputMint,
          outputMint,
          amount,
          slippageBps: String(SLIPPAGE_BPS),
          swapMode: 'ExactIn',
        })
        if (answer.inputMint !== inputMint || answer.outputMint !== outputMint || !/^\d+$/.test(answer.outAmount ?? '')) {
          throw new ProviderError('jupiter', null, 'Jupiter returned a quote for something else')
        }
        const quotedAt = Date.now()
        const outcome: QuoteOutcome = {
          ok: true,
          quote: {
            side,
            mint,
            inputMint,
            outputMint,
            inAmount: answer.inAmount,
            outAmount: answer.outAmount,
            minimumOut: answer.otherAmountThreshold,
            priceImpactPct: answer.priceImpactPct != null ? Number(answer.priceImpactPct) : null,
            slippageBps: answer.slippageBps,
            venues: [...new Set((answer.routePlan ?? []).map((step) => step.swapInfo?.label).filter((label): label is string => !!label))],
            quotedAt: new Date(quotedAt).toISOString(),
            expiresAt: new Date(quotedAt + QUOTE_TTL_MS).toISOString(),
          },
        }
        this.quotes.set(key, { outcome, expiresAt: quotedAt + QUOTE_TTL_MS })
        return outcome
      } catch (error) {
        const code = noRouteCode(error)
        if (!code) throw error
        const outcome: QuoteOutcome = { ok: false, reason: 'no-route', code }
        this.quotes.set(key, { outcome, expiresAt: Date.now() + QUOTE_TTL_MS })
        return outcome
      } finally {
        this.inflight.delete(key)
        if (this.quotes.size > 2_000) for (const [k, v] of this.quotes) if (Date.now() >= v.expiresAt) this.quotes.delete(k)
      }
    })()
    this.inflight.set(key, work)
    return work
  }

  /** Route state for a mint: true, false, or null before its first check or past its time. */
  route(mint: string): { route: boolean | null; routeCheckedAt: string | null } {
    const known = this.routes.get(mint)
    if (!known || Date.now() - known.checkedAt > 2 * ROUTE_CHECK_TTL_MS)
      return { route: null, routeCheckedAt: known ? new Date(known.checkedAt).toISOString() : null }
    return { route: known.ok, routeCheckedAt: new Date(known.checkedAt).toISOString() }
  }

  /** Loads the persisted sweep answers, so a restart knows the routes at once. */
  async loadRoutes() {
    const [row] = await this.db.select().from(marketSnapshots).where(eq(marketSnapshots.key, ROUTES_KEY)).limit(1)
    for (const [mint, state] of Object.entries((row?.value ?? {}) as Record<string, RouteState>)) this.routes.set(mint, state)
  }

  /**
   * Asks Jupiter, one stock every 4 s, whether each xStock routes for a 2 USDC basket leg. Answers
   * count for 30 minutes; between passes it rests a minute. On 11 Dec 33 of 84 had no route, and
   * pool liquidity didn't predict which, so each is asked directly.
   */
  async sweep(universe: () => Promise<string[]>) {
    if (this.sweeping) return
    this.sweeping = true
    while (!this.stopped) {
      try {
        const mints = await universe()
        for (const mint of mints) {
          if (this.stopped) break
          const known = this.routes.get(mint)
          if (known && Date.now() - known.checkedAt < ROUTE_CHECK_TTL_MS) continue
          await this.checkRoute(mint)
          this.sweepStats.asked += 1
          await sleep(ROUTE_SWEEP_GAP_MS)
        }
        this.sweepStats.passes += 1
        this.sweepStats.lastPassAt = new Date().toISOString()
        this.sweepStats.lastError = null
      } catch (error) {
        this.sweepStats.lastError = (error as Error).message
      }
      for (let waited = 0; waited < 60_000 && !this.stopped; waited += 1_000) await sleep(1_000)
    }
    this.sweeping = false
  }

  stop() {
    this.stopped = true
  }

  report() {
    const states = [...this.routes.values()]
    return {
      queued: { quote: this.lanes.quote.length, sweep: this.lanes.sweep.length },
      cachedQuotes: this.quotes.size,
      routes: { known: states.length, routed: states.filter((s) => s.ok).length, noRoute: states.filter((s) => !s.ok).length },
      sweep: this.sweepStats,
    }
  }

  private async checkRoute(mint: string) {
    try {
      await this.call('sweep', '/swap/v2/build', {
        inputMint: MAINNET_USDC,
        outputMint: mint,
        amount: SWEEP_AMOUNT,
        taker: SWEEP_TAKER,
        slippageBps: String(SLIPPAGE_BPS),
        maxAccounts: SWEEP_MAX_ACCOUNTS,
      })
      await this.noteRoute(mint, true)
    } catch (error) {
      if (noRouteCode(error)) await this.noteRoute(mint, false)
      // Any other failure says nothing about the route; it is asked again next pass.
    }
  }

  private async noteRoute(mint: string, ok: boolean) {
    this.routes.set(mint, { ok, checkedAt: Date.now() })
    const value = Object.fromEntries(this.routes)
    const now = new Date()
    try {
      await this.db
        .insert(marketSnapshots)
        .values({
          key: ROUTES_KEY,
          value,
          source: 'jupiter',
          updatedAt: now,
          sourceAt: now,
          expiresAt: new Date(now.getTime() + ROUTE_CHECK_TTL_MS),
        })
        .onConflictDoUpdate({
          target: marketSnapshots.key,
          set: { value, updatedAt: now, sourceAt: now, expiresAt: new Date(now.getTime() + ROUTE_CHECK_TTL_MS) },
        })
    } catch (error) {
      console.error('route save failed', (error as Error).message)
    }
  }

  // Payment builds share the same bounded lane and per-organisation budget as prices.
  async paymentQuote(mint: string, amount: string, swapMode: 'ExactOut' | 'ExactIn', outputMint: string = MAINNET_USDC) {
    try {
      return await this.call<unknown>('quote', '/swap/v1/quote', {
        inputMint: mint,
        outputMint,
        amount,
        slippageBps: String(SLIPPAGE_BPS),
        swapMode,
        maxAccounts: '30',
        restrictIntermediateTokens: 'true',
      })
    } catch (e) {
      if (noRouteCode(e)) return null
      throw e
    }
  }
  paymentInstructions(quoteResponse: object, userPublicKey: string, destinationTokenAccount: string) {
    return this.call<unknown>(
      'quote',
      '/swap/v1/swap-instructions',
      {},
      {
        quoteResponse,
        userPublicKey,
        destinationTokenAccount,
        wrapAndUnwrapSol: true,
        skipUserAccountsRpcCalls: false,
        dynamicComputeUnitLimit: false,
      },
    )
  }
  paymentBuild(mint: string, amount: string, taker: string) {
    return this.tradeBuild(mint, MAINNET_USDC, amount, taker)
  }

  tradeBuild(inputMint: string, outputMint: string, amount: string, taker: string, maxAccounts = 24) {
    return this.call<unknown>('quote', '/swap/v2/build', {
      inputMint,
      outputMint,
      amount,
      taker,
      slippageBps: String(SLIPPAGE_BPS),
      maxAccounts: String(maxAccounts),
    })
  }

  loanVaults() {
    return this.call<unknown>('quote', '/lend/v1/borrow/vaults', {})
  }
  loanPositions(wallet: string) {
    return this.call<unknown>('quote', '/lend/v1/borrow/positions', { users: wallet })
  }
  loanInstructions(request: { vaultId: number; positionId: number; signer: string; colAmount: string; debtAmount: string }) {
    return this.call<unknown>('quote', '/lend/v1/borrow/operate-instructions', {}, request)
  }

  private call<T>(lane: Lane, path: string, params: Record<string, string>, body?: object): Promise<T> {
    if (this.lanes.quote.length + this.lanes.sweep.length >= JUPITER_QUEUE_MAX) {
      return Promise.reject(new ApiError(503, 'jupiter-busy', 'Quotes are busy; try again in a few seconds', 2))
    }
    const url = new URL(`${BASE}${path}`)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
    return new Promise<T>((resolve, reject) => {
      this.lanes[lane].push(() => this.fetchJson<T>(url, path, body).then(resolve, reject))
      void this.drain()
    })
  }

  private async drain() {
    if (this.draining) return
    this.draining = true
    try {
      for (;;) {
        const job = this.lanes.quote.shift() ?? this.lanes.sweep.shift()
        if (!job) return
        const wait = this.last + GAP_MS - Date.now()
        if (wait > 0) await sleep(wait)
        this.last = Date.now()
        await job()
      }
    } finally {
      this.draining = false
    }
  }

  private async fetchJson<T>(url: URL, endpoint: string, body?: object): Promise<T> {
    this.usage.count('jupiter', endpoint)
    let response: Response
    try {
      response = await fetch(url, {
        method: body ? 'POST' : 'GET',
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'error',
        headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), 'x-api-key': this.apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (error) {
      throw new ProviderError('jupiter', null, `Jupiter unreachable: ${(error as Error).name}`)
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      throw new ProviderError('jupiter', response.status, `Jupiter HTTP ${response.status} on ${endpoint}`, body)
    }
    return (await response.json()) as T
  }
}

/** Jupiter's own no-route answer, or null for any other failure. */
function noRouteCode(error: unknown): string | null {
  if (!(error instanceof ProviderError) || error.provider !== 'jupiter' || error.status !== 400) return null
  const body = error.body as { errorCode?: unknown; error?: unknown } | null
  if (typeof body?.errorCode === 'string' && NO_ROUTE_CODES.has(body.errorCode)) return body.errorCode
  if (body?.error === NO_ROUTE_TEXT) return 'NO_ROUTES_FOUND'
  return null
}

interface RawQuote {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  otherAmountThreshold: string
  priceImpactPct?: string
  slippageBps: number
  routePlan?: { swapInfo?: { label?: string } }[]
}
