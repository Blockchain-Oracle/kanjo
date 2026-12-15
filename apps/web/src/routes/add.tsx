import { createFileRoute } from '@tanstack/react-router'

import { openOverPage } from '@/lib/sheet'

/** Add money is a drawer (ui/add-sheet.tsx); its address opens it over the current page. */
export const Route = createFileRoute('/add')({
  beforeLoad: () => {
    throw openOverPage('add')
  },
})
