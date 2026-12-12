/**
 * Resolves once this page is on screen. In Chrome on Android a wallet app opens over the browser, and
 * Android 15 and later cut a background app's network a few seconds later; the wallet's answer arrives
 * before Chrome is back in front. Await this after a wallet approval and before the next request.
 */
export function whenVisible(): Promise<void> {
  if (document.visibilityState === 'visible') return Promise.resolve()
  return new Promise((resolve) => {
    const onChange = () => {
      if (document.visibilityState !== 'visible') return
      document.removeEventListener('visibilitychange', onChange)
      resolve()
    }
    document.addEventListener('visibilitychange', onChange)
  })
}
