import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/charge')({
  component: () => <Later kind="pushed" title="Charge at a counter" line="Counter charges arrive in a later build." />,
})
