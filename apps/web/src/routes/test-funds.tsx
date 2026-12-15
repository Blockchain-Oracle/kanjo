/** The Devnet faucet is a drawer over the current page (ui/faucet-sheet.tsx), and this address opens it. */
import { isInternalPath } from '@kanjo/domain'
import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { openOverPage } from '@/lib/sheet'

export const Route = createFileRoute('/test-funds')({
  validateSearch: z.object({ then: z.string().refine(isInternalPath).optional().catch(undefined) }),
  beforeLoad: ({ search }) => {
    throw openOverPage('faucet', search.then)
  },
})
