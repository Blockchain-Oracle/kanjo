import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/send')({
  component: () => <Later kind="pushed" title="Send" line="Sending tokens arrives in a later build." />,
})
