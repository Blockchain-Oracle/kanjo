import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/counters')({
  component: () => (
    <Later kind="pushed" title="Counter tags" line="Reusable QR and NFC tags for a counter arrive in a later build." />
  ),
})
