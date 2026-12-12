/// <reference lib="dom" />
/**
 * What a scanned, pasted, photographed or tapped code is (acceptance S03 check 18). Pure parsing:
 * whether a bare key is a wallet or a token mint needs RPC, so it comes back as `key` and the
 * screen asks `GET /v1/accounts/:address`.
 *
 * Solana Pay URLs follow spec 1.1: `solana:<recipient>?amount=…&spl-token=…&reference=…&label=…`
 * (a transfer request) or `solana:<https link>` (a transaction request, the link URL-encoded when
 * it has its own query).
 */
import { PublicIdSchema } from './schemas'
import { fromBase58 } from './wallet'

export type Scanned =
  /** One of our requests: open its pay review. */
  | { kind: 'request'; id: string }
  | { kind: 'counter'; id: string }
  /** A Solana Pay transfer request from anyone. */
  | {
      kind: 'transfer'
      recipient: string
      /** Decimal string in the token's units, as the URL gave it. */
      amount: string | null
      /** The SPL mint; null means SOL. */
      splToken: string | null
      references: string[]
      label: string | null
      message: string | null
      memo: string | null
    }
  /** A Solana Pay transaction request served by someone else. */
  | { kind: 'transaction-request'; link: string }
  /** A bare address: a wallet or a token mint (ask the server which). */
  | { kind: 'key'; address: string }
  | { kind: 'unsupported' }

/** A base58 string that decodes to a 32-byte public key. */
export function isBase58Address(value: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return false
  try {
    return fromBase58(value).length === 32
  } catch {
    return false
  }
}

/**
 * @param text what the camera, clipboard, photo or tag gave
 * @param appOrigins the origins our request links live on (`https://app.<domain>`, and the API's
 *   origin for its Solana Pay transaction-request URL)
 */
export function resolveScan(text: string, appOrigins: readonly string[]): Scanned {
  const input = text.trim()
  if (!input || input.length > 4096) return { kind: 'unsupported' }

  if (/^solana:/i.test(input)) return solanaPay(input.slice('solana:'.length), appOrigins)
  if (/^https?:\/\//i.test(input)) return ourRequest(input, appOrigins) ?? { kind: 'unsupported' }
  // A link pasted without its scheme ("app.kanjo.xyz/r/…").
  if (/^[a-z0-9.-]+\.[a-z]{2,}\/(?:r|c)\//i.test(input)) return ourRequest(`https://${input}`, appOrigins) ?? { kind: 'unsupported' }
  if (isBase58Address(input)) return { kind: 'key', address: input }
  return { kind: 'unsupported' }
}

function solanaPay(rest: string, appOrigins: readonly string[]): Scanned {
  // A transaction request: the link is the whole rest, URL-encoded when it carries a query.
  if (/^https(:|%3A)/i.test(rest)) {
    let link: string
    try {
      link = rest.includes('%') ? decodeURIComponent(rest) : rest
      new URL(link)
    } catch {
      return { kind: 'unsupported' }
    }
    return ourRequest(link, appOrigins) ?? { kind: 'transaction-request', link }
  }

  const [recipient = '', query = ''] = rest.split('?', 2)
  if (!isBase58Address(recipient)) return { kind: 'unsupported' }
  const params = new URLSearchParams(query)
  const amount = params.get('amount')
  // The spec allows a plain decimal with no exponent; anything else isn't a payable amount.
  if (amount != null && !/^\d+(\.\d+)?$/.test(amount)) return { kind: 'unsupported' }
  const splToken = params.get('spl-token')
  if (splToken != null && !isBase58Address(splToken)) return { kind: 'unsupported' }
  const references = params.getAll('reference')
  if (!references.every(isBase58Address)) return { kind: 'unsupported' }
  if (amount == null && splToken == null && references.length === 0 && !params.has('label')) {
    return { kind: 'key', address: recipient }
  }
  return {
    kind: 'transfer',
    recipient,
    amount,
    splToken,
    references,
    label: params.get('label'),
    message: params.get('message'),
    memo: params.get('memo'),
  }
}

/** `https://app.<domain>/r/<id>`, or the API's `/v1/requests/<id>/solana-pay`, on one of our origins. */
function ourRequest(link: string, appOrigins: readonly string[]): Scanned | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if (url.username || url.password || !appOrigins.some((origin) => sameOrigin(origin, url))) return null
  const counter = url.pathname.match(/^\/c\/([^/]+)\/?$/)?.[1]
  if (counter && PublicIdSchema.safeParse(counter).success) return { kind: 'counter', id: counter }
  const match = url.pathname.match(/^\/r\/([^/]+)\/?$/) ?? url.pathname.match(/^\/v1\/requests\/([^/]+)\/solana-pay\/?$/)
  const id = match?.[1]
  return id && PublicIdSchema.safeParse(id).success ? { kind: 'request', id } : null
}

function sameOrigin(origin: string, url: URL) {
  try {
    const allowed = new URL(origin)
    const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return (url.protocol === 'https:' || loopback) && allowed.origin === url.origin
  } catch {
    return false
  }
}
