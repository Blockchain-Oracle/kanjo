import { createFileRoute } from '@tanstack/react-router'

import { Later } from '@/ui/screen'

export const Route = createFileRoute('/scan')({
  component: () => (
    <Later
      kind="pushed"
      title="Scan or paste"
      line="Scanning a request QR or pasting an address arrives in a later build."
    />
  ),
})
