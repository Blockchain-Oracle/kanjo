import { isInternalPath } from '@kanjo/domain'
import { Outlet, createRootRoute } from '@tanstack/react-router'
import { lazy, Suspense, useState, type ReactNode } from 'react'
import { z } from 'zod'

import { useSheet } from '@/lib/sheet'
import { CurrencySheet, NetworkSheet } from '@/ui/preferences'
import { Screen } from '@/ui/screen'
import { WalletsSheet } from '@/ui/wallets-sheet'

// Opened now and then, so their code stays out of the first paint.
const ConnectSheet = lazy(() => import('@/ui/connect-sheet').then((module) => ({ default: module.ConnectSheet })))
const AddSheet = lazy(() => import('@/ui/add-sheet').then((module) => ({ default: module.AddSheet })))
const FaucetSheet = lazy(() => import('@/ui/faucet-sheet').then((module) => ({ default: module.FaucetSheet })))
const ReceiveSheet = lazy(() => import('@/ui/receive-sheet').then((module) => ({ default: module.ReceiveSheet })))

export const Route = createRootRoute({
  // `sheet` is shared by every route: these drawers open over any screen. `next` is where connecting goes on to.
  validateSearch: z.object({
    sheet: z.string().optional(),
    next: z.string().refine(isInternalPath).optional().catch(undefined),
  }),
  component: Root,
  notFoundComponent: NotFound,
})

function Root() {
  const { sheet, close } = useSheet()
  const { next } = Route.useSearch()
  return (
    <>
      <a className="skip-link sr-only" href="#main">
        Skip to content
      </a>
      <Outlet />
      <WalletsSheet open={sheet === 'wallets'} onClose={close} />
      <NetworkSheet open={sheet === 'network'} onClose={close} />
      <CurrencySheet open={sheet === 'currency'} onClose={close} />
      <FromFirstUse open={sheet === 'connect'}>
        <ConnectSheet open={sheet === 'connect'} next={next} onClose={close} />
      </FromFirstUse>
      <FromFirstUse open={sheet === 'add'}>
        <AddSheet open={sheet === 'add'} onClose={close} />
      </FromFirstUse>
      <FromFirstUse open={sheet === 'faucet'}>
        <FaucetSheet open={sheet === 'faucet'} next={next} onClose={close} />
      </FromFirstUse>
      <FromFirstUse open={sheet === 'receive'}>
        <ReceiveSheet open={sheet === 'receive'} onClose={close} />
      </FromFirstUse>
    </>
  )
}

/** Mounts a drawer the first time it opens and keeps it, so closing can slide out. */
function FromFirstUse({ open, children }: { open: boolean; children: ReactNode }) {
  const [used, setUsed] = useState(open)
  if (open && !used) setUsed(true)
  return used ? <Suspense fallback={null}>{children}</Suspense> : null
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
