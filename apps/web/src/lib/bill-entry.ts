import { useBillEntry } from '@kanjo/api-client'
import type { BillKind } from '@kanjo/domain'

import { api, queries } from './api'
import { billStore } from './bills'
import { useActiveWallet, usePrefs } from './prefs'
import { isSignedIn, useSession } from './session'
import { useNow, useOnline } from './view'

/** The Get paid draft for this browser: amount, currency, note, and whether the wallet can receive. */
export function useEntry(kind: BillKind) {
  const { cluster } = usePrefs(),
    address = useActiveWallet()?.address
  const session = useSession()
  const now = useNow(5000)
  const verified = isSignedIn(address, session) && Date.parse(session?.expiresAt ?? '') > now
  const b = useBillEntry({
    api,
    queries,
    store: billStore(cluster, kind),
    cluster,
    kind,
    address,
    verified,
    online: useOnline(),
    now,
  })
  return { ...b, cluster, address }
}
