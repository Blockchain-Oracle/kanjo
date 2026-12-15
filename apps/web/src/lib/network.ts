/**
 * Going to Mainnet. Real money needs a person's own wallet, so a test wallet hands over to it, or to
 * connecting one when there is none yet.
 */
import { useNavigate } from '@tanstack/react-router'

import { prefs, setPrefs } from './prefs'

/** True when the page can carry on; false when connecting comes next. `replace`: asked from a drawer, so it goes. */
export function useToMainnet() {
  const navigate = useNavigate()
  return (replace = false) => {
    const before = prefs.get().active
    setPrefs({ cluster: 'mainnet' })
    if (!before || prefs.get().active) return true
    void navigate({ to: '/connect', replace })
    return false
  }
}
