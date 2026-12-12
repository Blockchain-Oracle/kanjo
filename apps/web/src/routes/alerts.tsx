import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/alerts')({
  component: () => <Later kind="pushed" title="Price alerts" line="Price alerts arrive in a later build." />,
})
