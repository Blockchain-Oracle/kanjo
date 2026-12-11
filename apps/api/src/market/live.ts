/**
 * Live coin prices: one CoinGecko WebSocket for the whole server (channel C1, CGSimplePrice), shared
 * by every viewer through our hub (PLAN §2.7, S01 check 12). Ported from the board's `live.mjs`.
 *
 * - It streams only coins someone has open, at most `LIVE_PRICE_TOKEN_CAP`. Slots are given one coin
 *   at a time as viewers arrive; past the cap a coin waits and gets 30 s REST prices (`live: false`)
 *   until a slot frees.
 * - Each message costs 0.1 credit and is counted; nothing streams while nobody watches; the socket
 *   closes `LIVE_IDLE_CLOSE_MS` after the last viewer; in budget reserve it doesn't run at all.
 * - The key goes in a header, never in the URL. Drops reconnect with exponential backoff.
 */
import { CG_SOCKET_CREDIT_PER_MESSAGE, LIVE_IDLE_CLOSE_MS, LIVE_PRICE_TOKEN_CAP, type LivePrice } from '@kanjo/domain'
import WebSocket from 'ws'

import type { Usage } from '../lib/usage'
import type { Budget } from './budget'

const STREAM = 'wss://stream.coingecko.com/v1'
const CHANNEL = JSON.stringify({ channel: 'CGSimplePrice' })

export interface LiveListener {
  onPrice(price: LivePrice): void
  onStatus(id: string, live: boolean, reason?: string): void
}

export class LivePrices {
  private socket: WebSocket | null = null
  private subscribed = false
  private streaming = new Set<string>()
  private slots = new Set<string>()
  private waiting: string[] = []
  private retryMs = 1_000
  private retryTimer: NodeJS.Timeout | null = null
  private idleTimer: NodeJS.Timeout | null = null
  private closing = false
  readonly latest = new Map<string, LivePrice>()
  readonly stats = { messages: 0, prices: 0, connects: 0, drops: 0, lastPriceAt: null as string | null }

  constructor(
    private readonly apiKey: string,
    private readonly usage: Usage,
    private readonly budget: Budget,
    private readonly listener: LiveListener,
  ) {}

  /** A coin got its first viewer. Says whether it streams live now, and why not. */
  want(id: string): { live: boolean; capped: boolean; reason?: string } {
    if (this.slots.has(id)) return this.state(id)
    if (this.waiting.includes(id)) return { live: false, capped: !this.budget.reserve, reason: this.budget.reserve ? 'budget' : 'capped' }
    if (this.budget.reserve) {
      this.waiting.push(id)
      return { live: false, capped: false, reason: 'budget' }
    }
    if (this.slots.size >= LIVE_PRICE_TOKEN_CAP) {
      this.waiting.push(id)
      return { live: false, capped: true, reason: 'capped' }
    }
    this.slots.add(id)
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = null
    this.connect()
    this.sync()
    return this.state(id)
  }

  /** A coin's last viewer left. Its slot goes to the coin that has waited longest. */
  unwant(id: string) {
    this.waiting = this.waiting.filter((entry) => entry !== id)
    if (this.slots.delete(id)) {
      this.latest.delete(id)
      const next = this.budget.reserve ? undefined : this.waiting.shift()
      if (next) {
        this.slots.add(next)
        this.connect()
      }
      this.sync()
      if (next) {
        const state = this.state(next)
        this.listener.onStatus(next, state.live, state.reason)
      }
    }
    if (!this.slots.size && this.socket && !this.idleTimer) {
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null
        if (!this.slots.size) this.close()
      }, LIVE_IDLE_CLOSE_MS)
    }
  }

  /** Coins that need 30 s REST prices: waiting past the cap, or in a slot while the socket is down. */
  fallbackIds(): string[] {
    return [...new Set([...this.waiting, ...[...this.slots].filter((id) => !this.isLive(id))])]
  }

  /** Called every minute: in budget reserve the socket closes and every coin falls back to REST. */
  checkBudget() {
    if (!this.budget.reserve || !this.slots.size) return
    for (const id of this.slots) {
      this.waiting.push(id)
      this.listener.onStatus(id, false, 'budget')
    }
    this.slots.clear()
    this.close()
  }

  close() {
    this.closing = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    this.retryTimer = null
    this.socket?.close()
    this.socket = null
    this.subscribed = false
    this.streaming = new Set()
  }

  report() {
    return {
      connected: this.socket?.readyState === WebSocket.OPEN,
      subscribed: this.subscribed,
      slots: [...this.slots],
      streaming: [...this.streaming],
      waiting: [...this.waiting],
      cap: LIVE_PRICE_TOKEN_CAP,
      ...this.stats,
    }
  }

  private isLive(id: string) {
    return this.subscribed && this.streaming.has(id)
  }

  private state(id: string) {
    return this.isLive(id) ? { live: true, capped: false } : { live: false, capped: false, reason: 'connecting' }
  }

  private connect() {
    if (this.socket || this.budget.reserve) return
    this.closing = false
    const socket = new WebSocket(STREAM, { headers: { 'x-cg-pro-api-key': this.apiKey } })
    this.socket = socket
    this.subscribed = false
    this.streaming = new Set()
    this.stats.connects += 1
    socket.on('message', (data) => this.onMessage(socket, String(data)))
    socket.on('error', () => {}) // 'close' follows and reconnects
    socket.on('close', (code) => {
      if (this.socket !== socket) return
      this.socket = null
      this.subscribed = false
      this.streaming = new Set()
      if (this.closing) return
      this.stats.drops += 1
      console.warn(`live: CoinGecko stream closed (${code})${this.slots.size ? ', reconnecting' : ''}`)
      for (const id of this.slots) this.listener.onStatus(id, false, 'reconnecting')
      if (this.slots.size) {
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null
          this.connect()
        }, this.retryMs)
        this.retryMs = Math.min(this.retryMs * 2, 60_000)
      }
    })
  }

  private onMessage(socket: WebSocket, text: string) {
    this.stats.messages += 1
    let message: { type?: string; c?: string; i?: string; p?: number | string; pp?: number | string | null; t?: number | string }
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    if (message.type === 'welcome') {
      socket.send(JSON.stringify({ command: 'subscribe', identifier: CHANNEL }))
    } else if (message.type === 'confirm_subscription') {
      this.subscribed = true
      this.retryMs = 1_000
      this.sync()
    } else if (message.c === 'C1' && message.i && message.p != null) {
      this.usage.count('coingecko', 'socket:C1', { calls: 0, credits: CG_SOCKET_CREDIT_PER_MESSAGE })
      this.stats.prices += 1
      // `t` is the price's own time: seconds on 11 Dec; milliseconds accepted too.
      const t = Number(message.t)
      const at = new Date(Number.isFinite(t) && t > 0 ? (t > 1e12 ? t : t * 1000) : Date.now()).toISOString()
      const price: LivePrice = {
        id: message.i,
        usd: Number(message.p),
        change24h: message.pp != null ? Number(message.pp) : null,
        at,
        source: 'coingecko-socket',
      }
      this.stats.lastPriceAt = at
      if (!this.slots.has(price.id)) return
      this.latest.set(price.id, price)
      this.listener.onPrice(price)
    }
  }

  /** Makes the socket's coins match the slots, one `set_tokens` / `unset_tokens` per change. */
  private sync() {
    const socket = this.socket
    if (!socket || !this.subscribed || socket.readyState !== WebSocket.OPEN) return
    const add = [...this.slots].filter((id) => !this.streaming.has(id))
    const drop = [...this.streaming].filter((id) => !this.slots.has(id))
    const send = (action: 'set_tokens' | 'unset_tokens', ids: string[]) =>
      socket.send(JSON.stringify({ command: 'message', identifier: CHANNEL, data: JSON.stringify({ coin_id: ids, vs_currencies: ['usd'], action }) }))
    if (drop.length) send('unset_tokens', drop)
    if (add.length) send('set_tokens', add)
    this.streaming = new Set(this.slots)
    for (const id of add) this.listener.onStatus(id, true)
  }
}
