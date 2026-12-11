/**
 * Our WebSocket hub at `/v1/ws` (PLAN §2.7, S01 check 15, pre-mortem #7).
 *
 * Channels: `price:<coinId>` and `request:<id>` are public (a request event carries public fields
 * only, from S03); `order:<id>` only for a session whose wallet owns the order. Browsers can't set
 * headers on a WebSocket, so a session token comes in an `auth` message.
 *
 * Limits: sockets per IP, channels per socket, message size and rate, a slow client's send buffer
 * (closed past the cap; it reconnects and refetches), and a ping that drops dead sockets.
 *
 * Events are hints over the REST truth: each carries an id and a version that only grows, and a
 * client that reconnects refetches before applying more.
 */
import {
  ClientMessageSchema,
  WS_MAX_BUFFERED_BYTES,
  WS_MAX_CHANNELS_PER_SOCKET,
  WS_MAX_MESSAGE_BYTES,
  WS_MAX_SOCKETS_PER_IP,
  WS_PING_MS,
  type Channel,
  type LivePrice,
  type ServerMessage,
  type WsErrorCode,
} from '@kanjo/domain'
import type { WSContext } from 'hono/ws'
import type { WebSocket } from 'ws'

import type { Auth } from '../auth/siws'
import type { LiveListener, LivePrices } from '../market/live'

const RATE_WINDOW_MS = 10_000
const RATE_MAX_MESSAGES = 40

interface Client {
  id: number
  ws: WSContext
  ip: string
  channels: Set<Channel>
  wallets: Set<string>
  alive: boolean
  windowStart: number
  windowCount: number
}

export interface HubEvent {
  id: string
  version: number
  at: string
  data: unknown
}

export interface HubDeps {
  auth: Auth
  /** Whether any of these wallets owns the card order. */
  ownsOrder: (wallets: string[], orderId: string) => Promise<boolean>
  /** The REST price to show at once when a coin can't stream (30 s, from the hot set). */
  restPrice: (id: string) => LivePrice | null
}

export class Hub implements LiveListener {
  private clients = new Set<Client>()
  private channels = new Map<Channel, Set<Client>>()
  private perIp = new Map<string, number>()
  private nextId = 1
  private pingTimer: NodeJS.Timeout | null = null
  private live: LivePrices | null = null
  readonly stats = { opened: 0, refused: 0, messagesIn: 0, eventsOut: 0, closedSlow: 0, closedDead: 0, closedAbuse: 0 }

  constructor(private readonly deps: HubDeps) {}

  attachLive(live: LivePrices) {
    this.live = live
  }

  canConnect(ip: string) {
    const ok = (this.perIp.get(ip) ?? 0) < WS_MAX_SOCKETS_PER_IP
    if (!ok) this.stats.refused += 1
    return ok
  }

  open(ws: WSContext, ip: string): Client {
    const client: Client = { id: this.nextId++, ws, ip, channels: new Set(), wallets: new Set(), alive: true, windowStart: Date.now(), windowCount: 0 }
    this.clients.add(client)
    this.perIp.set(ip, (this.perIp.get(ip) ?? 0) + 1)
    this.stats.opened += 1
    raw(ws)?.on('pong', () => {
      client.alive = true
    })
    this.send(client, { type: 'ready', maxChannels: WS_MAX_CHANNELS_PER_SOCKET })
    return client
  }

  close(client: Client) {
    if (!this.clients.delete(client)) return
    for (const channel of client.channels) this.leave(client, channel)
    const count = (this.perIp.get(client.ip) ?? 1) - 1
    if (count > 0) this.perIp.set(client.ip, count)
    else this.perIp.delete(client.ip)
  }

  async message(client: Client, data: unknown) {
    this.stats.messagesIn += 1
    const now = Date.now()
    if (now - client.windowStart > RATE_WINDOW_MS) {
      client.windowStart = now
      client.windowCount = 0
    }
    client.windowCount += 1
    if (client.windowCount > RATE_MAX_MESSAGES) {
      this.error(client, 'rate-limited', 'Too many messages')
      this.stats.closedAbuse += 1
      client.ws.close(1008, 'rate limited')
      return
    }
    const text = typeof data === 'string' ? data : null
    if (!text || Buffer.byteLength(text) > WS_MAX_MESSAGE_BYTES) {
      this.error(client, 'bad-message', 'Messages are JSON text up to 2 KB')
      return
    }
    let parsed: ReturnType<typeof ClientMessageSchema.safeParse>
    try {
      parsed = ClientMessageSchema.safeParse(JSON.parse(text))
    } catch {
      parsed = { success: false } as typeof parsed
    }
    if (!parsed.success) {
      this.error(client, 'bad-message', 'Unknown message')
      return
    }
    const message = parsed.data
    switch (message.type) {
      case 'ping':
        this.send(client, { type: 'pong' })
        return
      case 'auth': {
        const session = await this.deps.auth.session(message.token).catch(() => null)
        if (!session) {
          this.error(client, 'unauthenticated', 'Session not found or expired')
          return
        }
        client.wallets = new Set(session.wallets)
        this.send(client, { type: 'authed', wallets: session.wallets })
        return
      }
      case 'unsubscribe':
        if (client.channels.has(message.channel)) this.leave(client, message.channel)
        this.send(client, { type: 'unsubscribed', channel: message.channel })
        return
      case 'subscribe':
        await this.subscribe(client, message.channel)
    }
  }

  /** Sends an event to everyone on a channel. */
  publish(channel: Channel, event: HubEvent) {
    const members = this.channels.get(channel)
    if (!members?.size) return 0
    const message: ServerMessage = { type: 'event', channel, ...event }
    for (const client of members) this.send(client, message)
    return members.size
  }

  // LiveListener
  onPrice(price: LivePrice) {
    this.publish(`price:${price.id}`, { id: `${price.id}@${price.at}`, version: Date.parse(price.at), at: price.at, data: price })
  }

  onStatus(id: string, live: boolean, reason?: string) {
    const channel: Channel = `price:${id}`
    for (const client of this.channels.get(channel) ?? []) this.send(client, { type: 'status', channel, live, ...(reason ? { reason } : {}) })
  }

  /** Coins with viewers that the live socket isn't streaming (they get 30 s REST prices). */
  restCoins(): string[] {
    return this.live?.fallbackIds() ?? []
  }

  start() {
    this.pingTimer ??= setInterval(() => {
      for (const client of this.clients) {
        if (!client.alive) {
          this.stats.closedDead += 1
          raw(client.ws)?.terminate()
          this.close(client)
          continue
        }
        client.alive = false
        try {
          raw(client.ws)?.ping()
        } catch {
          // closing already
        }
      }
    }, WS_PING_MS)
  }

  /** Shutdown: tell clients to reconnect elsewhere, then stop pinging. */
  stop() {
    if (this.pingTimer) clearInterval(this.pingTimer)
    this.pingTimer = null
    for (const client of this.clients) client.ws.close(1012, 'server restarting')
  }

  report() {
    const channels: Record<string, number> = {}
    for (const [channel, members] of this.channels) channels[channel] = members.size
    return { sockets: this.clients.size, ips: this.perIp.size, channels, ...this.stats }
  }

  private async subscribe(client: Client, channel: Channel) {
    if (client.channels.has(channel)) {
      this.send(client, { type: 'subscribed', channel })
      return
    }
    if (client.channels.size >= WS_MAX_CHANNELS_PER_SOCKET) {
      this.error(client, 'too-many-channels', `At most ${WS_MAX_CHANNELS_PER_SOCKET} channels per connection`, channel)
      return
    }
    if (channel.startsWith('order:')) {
      if (!client.wallets.size) {
        this.error(client, 'unauthenticated', 'Send your session first', channel)
        return
      }
      const owns = await this.deps.ownsOrder([...client.wallets], channel.slice('order:'.length)).catch(() => false)
      if (!owns) {
        this.error(client, 'forbidden', 'Not your order', channel)
        return
      }
    }
    if (!this.clients.has(client)) return // closed while we checked
    client.channels.add(channel)
    let members = this.channels.get(channel)
    if (!members) {
      members = new Set()
      this.channels.set(channel, members)
    }
    members.add(client)
    this.send(client, { type: 'subscribed', channel })

    if (channel.startsWith('price:')) {
      const id = channel.slice('price:'.length)
      const state = members.size === 1 && this.live ? this.live.want(id) : this.priceState(id)
      this.send(client, { type: 'status', channel, live: state.live, ...(state.capped ? { capped: true } : {}), ...(state.reason ? { reason: state.reason } : {}) })
      const last = this.live?.latest.get(id) ?? this.deps.restPrice(id)
      if (last) this.send(client, { type: 'event', channel, id: `${last.id}@${last.at}`, version: Date.parse(last.at), at: last.at, data: last })
    }
  }

  private priceState(id: string): { live: boolean; capped?: boolean; reason?: string } {
    const report = this.live?.report()
    if (!report) return { live: false, reason: 'unavailable' }
    if (report.subscribed && report.streaming.includes(id)) return { live: true }
    if (report.waiting.includes(id)) return { live: false, capped: true, reason: 'capped' }
    return { live: false, reason: 'connecting' }
  }

  private leave(client: Client, channel: Channel) {
    client.channels.delete(channel)
    const members = this.channels.get(channel)
    if (!members) return
    members.delete(client)
    if (!members.size) {
      this.channels.delete(channel)
      if (channel.startsWith('price:')) this.live?.unwant(channel.slice('price:'.length))
    }
  }

  private error(client: Client, code: WsErrorCode, message: string, channel?: Channel) {
    this.send(client, { type: 'error', code, message, ...(channel ? { channel } : {}) })
  }

  private send(client: Client, message: ServerMessage) {
    const socket = raw(client.ws)
    if (socket && socket.bufferedAmount > WS_MAX_BUFFERED_BYTES) {
      // A client that can't keep up is closed rather than buffered without end; it reconnects and refetches.
      this.stats.closedSlow += 1
      client.ws.close(1013, 'too slow')
      this.close(client)
      return
    }
    try {
      client.ws.send(JSON.stringify(message))
      if (message.type === 'event') this.stats.eventsOut += 1
    } catch {
      // the socket closed between checks; onClose cleans up
    }
  }
}

/** The `ws` socket under Hono's context (Node's adapter passes it as `raw`). */
function raw(ws: WSContext): WebSocket | undefined {
  return ws.raw as WebSocket | undefined
}
