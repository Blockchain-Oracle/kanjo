/**
 * A wallet's "no", whichever way it says it: Seeker Connect, deeplinks (4001), Privy or the browser.
 * MWA's numeric refusals are read in `platform.android.ts`, so the iOS bundle never names MWA.
 */
export function isRejection(error: unknown): boolean {
  for (let cause: unknown = error; cause; cause = (cause as { cause?: unknown }).cause) {
    const code = (cause as { code?: unknown }).code
    const message = String((cause as { message?: unknown }).message ?? '')
    if (code === 4001 || code === '4001' || code === 'ERROR_AUTHORIZATION_FAILED' || code === 'ERROR_ASSOCIATION_CANCELLED') return true
    if (code === 'authorization-declined' || code === 'request-declined' || code === 'cancelled') return true
    if (/reject|declin|cancel|denied|closed|dismiss/i.test(message)) return true
    if (cause === (cause as { cause?: unknown }).cause) break
  }
  return false
}
