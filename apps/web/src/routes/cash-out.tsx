import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/cash-out')({
  component: () => (
    <Later kind="pushed" title="Cash out" line="Cashing out to an exchange or provider arrives in a later build." />
  ),
})
