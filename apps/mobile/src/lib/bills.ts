import { blankDraft, parseBillDraft, type BillKind, type ClusterId, type BillDraft } from '@kanjo/domain'
import { prefs } from './prefs'
import { stored, type Stored } from './stored'

// Distinct drafts prevent a shop order or a network change overwriting a personal request.
const drafts = new Map<string, Stored<BillDraft>>()
export function billStore(cluster: ClusterId, kind: BillKind) {
  const key = 'kanjo.draft.v1.' + cluster + '.' + kind
  let store = drafts.get(key)
  if (!store) {
    store = stored(key, () => blankDraft(prefs.get().currency), parseBillDraft)
    drafts.set(key, store)
  }
  return store
}
