import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/activity')({
  component: () => (
    <Later kind="root" tab="activity" title="Activity" line="Your payments and receipts arrive in a later build." />
  ),
})
