import type { LivePrice } from '@kanjo/domain'
import { useEffect, useState } from 'react'

/** A connected socket alone does not make a quote live. Accept only recent ticks for this exact coin. */
export function useMarketPrice(origin: string, id: string) {
  const [recent, setRecent] = useState<LivePrice | null>(null)
  const [streaming, setStreaming] = useState(false)
  useEffect(() => {
    setRecent(null)
    setStreaming(false)
    if (!origin || !id) return
    let disposed = false
    let retry: ReturnType<typeof setTimeout> | undefined
    let expire: ReturnType<typeof setTimeout> | undefined
    let socket: WebSocket | undefined
    let latest = 0
    let failures = 0
    const channel = 'price:' + id
    const reconnect = () => {
      if (!disposed) retry = setTimeout(connect, Math.min(30000, 1500 * 2 ** failures++))
    }
    function connect() {
      if (disposed) return
      try {
        const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/v1/ws')
        socket = ws
        ws.onopen = () => {
          if (!disposed) ws.send(JSON.stringify({ type: 'subscribe', channel }))
        }
        ws.onmessage = (e) => {
          if (disposed || ws !== socket) return
          try {
            const msg = JSON.parse(String(e.data))
            if (msg.channel !== channel) return
            if (msg.type === 'status') {
              setStreaming(msg.live === true)
              return
            }
            const tick = msg.data as LivePrice
            if (msg.type !== 'event' || tick?.id !== id || !Number.isFinite(tick.usd) || tick.usd <= 0) return
            const time = Date.parse(tick.at),
              age = Date.now() - time
            if (!Number.isFinite(time) || time <= latest || age > 90000 || age < -30000) return
            latest = time
            failures = 0
            clearTimeout(expire)
            setRecent(tick)
            expire = setTimeout(() => setRecent(null), 90000 - age)
          } catch {
            /* Ignore malformed frames. The HTTP price remains usable. */
          }
        }
        ws.onclose = () => {
          if (!disposed) {
            setStreaming(false)
            reconnect()
          }
        }
        ws.onerror = () => ws.close()
      } catch {
        reconnect()
      }
    }
    connect()
    return () => {
      disposed = true
      clearTimeout(retry)
      clearTimeout(expire)
      socket?.close()
    }
  }, [origin, id])
  const tick = recent?.id === id ? recent : null
  return { tick, live: !!tick && tick.source === 'coingecko-socket' && streaming }
}
