import { createHmac, createPrivateKey, randomBytes, sign, timingSafeEqual } from 'node:crypto'
import type { Config } from '../config'
import { ApiError } from '../lib/errors'

export function moonpayUrl(params: URLSearchParams, secret: string, ip: string) {
  const mac = (raw: string) => createHmac('sha256', secret).update(raw).digest('base64')
  const signed = new URLSearchParams(params)
  signed.set('allowedIpAddress', mac(ip))
  const query = '?' + signed.toString()
  return 'https://buy-sandbox.moonpay.com' + query + '&signature=' + encodeURIComponent(mac(query))
}
export function cdpAuth(config: Config, method: string, host: string, path: string) {
  const id = config.CDP_API_KEY_ID,
    raw = Buffer.from(config.CDP_API_KEY_SECRET ?? '', 'base64')
  if (!id || raw.length !== 64) throw new ApiError(503, 'card-unavailable', 'Coinbase is unavailable. Use Receive or try again later.')
  const key = createPrivateKey({
    key: { kty: 'OKP', crv: 'Ed25519', d: raw.subarray(0, 32).toString('base64url'), x: raw.subarray(32).toString('base64url') },
    format: 'jwk',
  })
  const now = Math.floor(Date.now() / 1000)
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const head = encode({ alg: 'EdDSA', kid: id, typ: 'JWT', nonce: randomBytes(16).toString('hex') })
  const body = encode({ sub: id, iss: 'cdp', uris: [method + ' ' + host + path.split('?')[0]], iat: now, nbf: now, exp: now + 120 })
  const input = head + '.' + body
  return 'Bearer ' + input + '.' + sign(null, Buffer.from(input), key).toString('base64url')
}
export function authentic(provider: 'moonpay' | 'coinbase', secret: string | undefined, headers: Headers, raw: string, now = Date.now()) {
  if (!secret) return false
  const moon = provider === 'moonpay'
  const header = moon ? headers.get('moonpay-signature-v2') : (headers.get('x-webhook-signature') ?? headers.get('x-hook0-signature'))
  if (!header) return false
  const parts = new Map<string, string>()
  for (const item of header.split(',')) {
    const [name, value, ...rest] = item.trim().split('=')
    if (!name || value === undefined || rest.length || parts.has(name)) return false
    parts.set(name, value)
  }
  const t = parts.get('t')
  if (!t || !/^\d{10}$/.test(t) || Math.abs(now - Number(t) * 1000) > 300_000) return false
  const check = (key: string, input: string) => {
    const expected = parts.get(key)
    return (
      !!expected &&
      /^[0-9a-f]{64}$/i.test(expected) &&
      timingSafeEqual(Buffer.from(expected, 'hex'), createHmac('sha256', secret).update(input).digest())
    )
  }
  if (moon || parts.has('v0')) return check(moon ? 's' : 'v0', t + '.' + raw)
  const h = parts.get('h')
  if (!h || !/^[-a-zA-Z0-9]+( [-a-zA-Z0-9]+)*$/.test(h)) return false
  const values = h
    .split(' ')
    .map((k) => headers.get(k) ?? '')
    .join('.')
  return check('v1', [t, h, values, raw].join('.'))
}
