import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { RouterProvider, createRouter } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { persistOptions, queryClient } from '@/lib/api'
import { applyTheme, prefs, watchTheme } from '@/lib/prefs'
import { rememberPage } from '@/lib/sheet'

import { RecoverScreen } from '@/ui/recover-screen'
import { registerTestWallet } from '@/wallets/test-wallet'
import { routeTree } from './routeTree.gen'

import './global.css'

// The Devnet test wallet joins at once, so a saved one can sign again straight after a reload.
registerTestWallet()

// Mobile Wallet Adapter and Seeker Connect join the Wallet Standard registry right after the first
// paint (the connect list reads the registry live, so they appear as they register). Seeker Connect
// is bound to one chain, so it follows the cluster.
void import('@/wallets/registry').then(({ registerMobileWallets, registerSeekerFor }) => {
  registerMobileWallets()
  registerSeekerFor(prefs.get().cluster)
  prefs.subscribe(() => registerSeekerFor(prefs.get().cluster))
})

// index.html set the theme before paint; this keeps it in step with the preference and the system.
applyTheme()
watchTheme()

const router = createRouter({
  defaultErrorComponent: RecoverScreen,
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
  defaultPendingMinMs: 0,
})

// Drawers with an address open over the last page shown.
router.subscribe('onResolved', ({ toLocation }) => rememberPage(toLocation))

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <RouterProvider router={router} />
    </PersistQueryClientProvider>
  </StrictMode>,
)
