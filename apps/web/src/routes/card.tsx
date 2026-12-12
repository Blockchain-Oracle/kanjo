import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/card')({
  component: () => (
    <Later kind="pushed" title="Card top-up" line="Adding money by card, Apple Pay or Google Pay arrives in a later build." />
  ),
})
