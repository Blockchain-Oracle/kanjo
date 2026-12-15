import { createFileRoute } from '@tanstack/react-router'

import { openOverPage } from '@/lib/sheet'

/** Receive is a drawer (ui/receive-sheet.tsx); its address opens it over the current page. */
export const Route = createFileRoute('/receive')({
  beforeLoad: () => {
    throw openOverPage('receive')
  },
})
