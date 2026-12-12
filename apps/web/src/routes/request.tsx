import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/request')({
  component: () => (
    <Later kind="pushed" title="Request" line="Asking for money in your currency arrives in a later build." />
  ),
})
