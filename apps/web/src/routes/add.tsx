import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/add')({
  component: () => (
    <Later kind="pushed" title="Add money" line="Adding money by card or from an exchange arrives in a later build." />
  ),
})
