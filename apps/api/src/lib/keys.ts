/**
 * Cache keys are canonical and complete (S01 check 20, pre-mortem #8): parts are joined in a fixed
 * order, lists are de-duplicated and sorted, and a key too long to read ends in a hash of the whole
 * key, never a truncation that two different batches could share.
 */
import { createHash } from 'node:crypto'

const MAX_READABLE = 160

export function cacheKey(...parts: (string | number | readonly string[])[]): string {
  const text = parts.map((part) => (Array.isArray(part) ? sortedList(part) : String(part))).join(':')
  if (text.length <= MAX_READABLE) return text
  const hash = createHash('sha256').update(text).digest('hex').slice(0, 32)
  return `${text.slice(0, 96)}…${hash}`
}

/** Unique, sorted, comma-joined. */
export function sortedList(values: readonly string[]): string {
  return [...new Set(values)].sort().join(',')
}
