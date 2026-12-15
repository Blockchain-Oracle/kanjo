import {
  blankDraft,
  parseBillDraft,
  parseSplits,
  type BillKind,
  type ClusterId,
  type BillDraft,
  type Split,
} from '@kanjo/domain'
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

/** Bills shared between people, newest first. Names stay on this device. */
export const splits = stored<Split[]>('kanjo.splits.v1', () => [], parseSplits)
export const useSplits = splits.use
