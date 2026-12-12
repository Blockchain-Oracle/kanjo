import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/receive')({
  component: () => <Later kind="pushed" title="Receive" line="Your address with its QR arrives in a later build." />,
})
