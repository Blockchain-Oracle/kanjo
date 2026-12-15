/**
 * Going to Mainnet. Real money needs a person's own wallet, so a test wallet hands over to it, or to
 * connecting one when there is none yet.
 */
import { router } from 'expo-router'

import { prefs, setPrefs } from './prefs'

/** `leave` closes the sheet that asked. True when the screen can carry on; false when connecting comes next. */
export function toMainnet(leave?: () => void) {
  const before = prefs.get().active
  setPrefs({ cluster: 'mainnet' })
  if (!before || prefs.get().active) return true
  leave?.()
  // iOS drops a page pushed while a sheet is still closing.
  setTimeout(() => router.push('/connect'), leave ? 350 : 0)
  return false
}
