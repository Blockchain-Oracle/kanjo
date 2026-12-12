import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/explore')({
  component: () => (
    <Later kind="root" tab="explore" title="Explore" line="Markets, token checks and stocks arrive in a later build." />
  ),
})
