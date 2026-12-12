import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/export')({
  component: () => (
    <Later kind="pushed" title="Export activity" line="A CSV of your receipts arrives in a later build." />
  ),
})
