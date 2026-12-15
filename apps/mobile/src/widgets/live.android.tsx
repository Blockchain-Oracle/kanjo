// Both platform implementations return a component or null.
import type { Bill } from '@kanjo/api-client'
import type { ReactNode } from 'react'
import { Icon } from '@/ui/marks'
import { Spread } from '@/ui/parts'
export type TrackProps = { bill: Bill; children: ReactNode }
/** The bill's rate line. iOS adds tracking on the Lock Screen at its end. */
export function TrackRequest({ children }: TrackProps) {
  return (
    <Spread>
      {children}
      <Icon name="clock" size={18} />
    </Spread>
  )
}
export function LiveMonitor() {
  return null
}
