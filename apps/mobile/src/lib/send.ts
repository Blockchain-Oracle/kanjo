import { blankSend, parseSendDraft, parseContacts, type ClusterId, type SendDraft, type Contacts } from '@kanjo/domain'
import { useEffect, useMemo } from 'react'
import { stored } from './stored'

/** Keep an unfinished transfer scoped to one sending wallet. Only a return from wallet setup can
 * move the guest's draft, and the return URL carries the random draft ID, never the amount or address. */
export function useSendStores(cluster: ClusterId, address: string | undefined, resume?: string) {
  const guest = useMemo(() => stored<SendDraft>('kanjo.send.v1.' + cluster + '.guest', blankSend, parseSendDraft), [cluster])
  const draft = useMemo(
    () => (address ? stored<SendDraft>('kanjo.send.v1.' + cluster + '.' + address, blankSend, parseSendDraft) : guest),
    [cluster, address, guest],
  )
  const contacts = useMemo(
    () => stored<Contacts>('kanjo.recipients.v1.' + cluster + '.' + (address ?? 'guest'), () => [], parseContacts),
    [cluster, address],
  )
  useEffect(() => {
    if (!address || !resume) return
    const from = guest.get()
    if (resume !== from.key || from.last) return
    draft.set(from)
    guest.set(blankSend())
  }, [guest, address, resume, draft])
  return { draft, contacts }
}
