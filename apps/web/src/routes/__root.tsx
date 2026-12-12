import { Outlet, createRootRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { useSheet } from '@/lib/sheet'
import { Screen } from '@/ui/screen'
import { WalletsSheet } from '@/ui/wallets-sheet'

export const Route = createRootRoute({
  // `sheet` is shared by every route: the wallets sheet opens over any screen.
  validateSearch: z.object({ sheet: z.string().optional() }),
  component: Root,
  notFoundComponent: NotFound,
})

function Root() {
  const { sheet, close } = useSheet()
  return (
    <>
      <a className="skip-link sr-only" href="#main">
        Skip to content
      </a>
      <Outlet />
      <WalletsSheet open={sheet === 'wallets'} onClose={close} />
    </>
  )
}

function NotFound() {
  return (
    <Screen kind="pushed" title="Not found" narrow>
      <div className="stack desk-narrow">
        <div className="status-block">
          <h2>This page doesn't exist</h2>
          <p>The link may be old or mistyped. Home has everything Kanjo does.</p>
        </div>
      </div>
    </Screen>
  )
}
