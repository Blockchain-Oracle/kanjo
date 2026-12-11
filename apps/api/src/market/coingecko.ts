/**
 * The one way out to CoinGecko (PLAN §2.5). The key travels in a header, never in a URL. One queue
 * spaces calls 300 ms apart (200 a minute, under the plan's 500), serves request-pricing calls
 * first, and refuses discretionary calls when the budget is in reserve. Every call is counted.
 */
import { ApiError, ProviderError } from '../lib/errors'
import type { Usage } from '../lib/usage'
import type { Budget } from './budget'
import { sleep } from './cache'

const BASE = 'https://pro-api.coingecko.com/api/v3'
const GAP_MS = 300
const TIMEOUT_MS = 12_000
const MAX_RETRY_WAIT_MS = 15_000

/** `rate`: prices that lock requests. `normal`: what a screen asks for. `discretionary`: stops in reserve. */
export type Priority = 'rate' | 'normal' | 'discretionary'

interface Job {
  run: () => Promise<void>
}

export interface CallOptions {
  /** `/onchain` endpoints (pools, tokens, holders, PnL). */
  onchain?: boolean
  priority?: Priority
}

export class CoinGecko {
  private queues: Record<Priority, Job[]> = { rate: [], normal: [], discretionary: [] }
  private draining = false
  private last = 0

  constructor(
    private readonly apiKey: string,
    private readonly usage: Usage,
    private readonly budget: Budget,
  ) {}

  /**
   * GET a CoinGecko path. `endpoint` is the label calls are counted under (a template such as
   * `/coins/{id}/market_chart`), so the counts stay readable and bounded.
   */
  get<T>(endpoint: string, path: string, params: Record<string, string> = {}, options: CallOptions = {}): Promise<T> {
    const priority = options.priority ?? 'normal'
    if (priority === 'discretionary' && this.budget.reserve) {
      return Promise.reject(new ApiError(503, 'budget-reserve', 'CoinGecko data is paused to keep the monthly budget for payments'))
    }
    const url = new URL(`${BASE}${options.onchain ? '/onchain' : ''}${path}`)
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
    return new Promise<T>((resolve, reject) => {
      this.queues[priority].push({
        run: () => this.fetchJson<T>(url, endpoint).then(resolve, reject),
      })
      void this.drain()
    })
  }

  get queued() {
    return this.queues.rate.length + this.queues.normal.length + this.queues.discretionary.length
  }

  private async drain() {
    if (this.draining) return
    this.draining = true
    try {
      for (;;) {
        const job = this.queues.rate.shift() ?? this.queues.normal.shift() ?? this.queues.discretionary.shift()
        if (!job) return
        const wait = this.last + GAP_MS - Date.now()
        if (wait > 0) await sleep(wait)
        this.last = Date.now()
        await job.run()
      }
    } finally {
      this.draining = false
    }
  }

  private async fetchJson<T>(url: URL, endpoint: string, retried = false): Promise<T> {
    this.usage.count('coingecko', endpoint)
    let response: Response
    try {
      response = await fetch(url, {
        headers: { accept: 'application/json', 'x-cg-pro-api-key': this.apiKey },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch (error) {
      throw new ProviderError('coingecko', null, `CoinGecko unreachable: ${(error as Error).name}`)
    }
    if (response.status === 429 && !retried) {
      const retryAfter = Number(response.headers.get('retry-after'))
      await sleep(Math.min(MAX_RETRY_WAIT_MS, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 10_000))
      return this.fetchJson<T>(url, endpoint, true)
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null)
      throw new ProviderError('coingecko', response.status, `CoinGecko HTTP ${response.status} on ${endpoint}`, body)
    }
    return (await response.json()) as T
  }
}
