import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { authentic, moonpayUrl } from '../src/funding/signing'
const key = 'public-test-vector'
const time = 1700000000000,
  seconds = time / 1000
const body = '{"data": {"id": "order-1"}}'
const mac = (text: string) => createHmac('sha256', key).update(text).digest('hex')

test('MoonPay signs the final escaped query, including the signed IP and leading question mark', () => {
  const params = new URLSearchParams({ walletAddress: 'wallet', externalTransactionId: 'case +1' })
  const url = new URL(moonpayUrl(params, key, '192.0.2.1'))
  assert.equal(url.origin, 'https://buy-sandbox.moonpay.com')
  assert.equal(url.searchParams.get('allowedIpAddress'), createHmac('sha256', key).update('192.0.2.1').digest('base64'))
  const raw = url.search.split('&signature=')[0]!
  assert.equal(raw.indexOf('?walletAddress=wallet&externalTransactionId=case+%2B1&allowedIpAddress='), 0)
  assert.equal(url.searchParams.get('signature'), createHmac('sha256', key).update(raw).digest('base64'))
  assert(!params.has('signature'))
})
for (const provider of ['moonpay', 'coinbase'] as const) {
  test(provider + ' authenticates exact bytes, rejects tampering, stale, future, missing and repeated signature fields', () => {
    const name = provider === 'moonpay' ? 'Moonpay-Signature-V2' : 'X-Webhook-Signature'
    const field = provider === 'moonpay' ? 's' : 'v0'
    const value = 't=' + seconds + ',' + field + '=' + mac(seconds + '.' + body)
    const headers = new Headers({ [name]: value })
    assert(authentic(provider, key, headers, body, time))
    assert(!authentic(provider, key, headers, body.trim() + ' ', time))
    assert(!authentic(provider, key, headers, body, time + 301000))
    assert(!authentic(provider, key, headers, body, time - 301000))
    assert(!authentic(provider, undefined, headers, body, time))
    assert(!authentic(provider, key, new Headers(), body, time))
    headers.append(name, value)
    assert(!authentic(provider, key, headers, body, time))
  })
}
test('Coinbase v1 binds signed headers in the order supplied', () => {
  const names = 'content-type x-event-id'
  const digest = mac([seconds, names, 'application/json', '9', body].join('.'))
  const headers = new Headers({
    'X-Hook0-Signature': 't=' + seconds + ',h=' + names + ',v1=' + digest,
    'content-type': 'application/json',
    'x-event-id': '9',
  })
  assert(authentic('coinbase', key, headers, body, time))
  headers.set('x-event-id', '8')
  assert(!authentic('coinbase', key, headers, body, time))
})
