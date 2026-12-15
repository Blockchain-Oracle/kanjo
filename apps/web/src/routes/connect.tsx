/**
 * Connect is a drawer over the current page (ui/connect-sheet.tsx), and this address opens it. The one
 * step that stays here is a sign-in with Google: Google sends the person back to this address with its
 * reply, and Privy reads that reply from it.
 */
import { isInternalPath, isTestWallet } from '@kanjo/domain'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { lazy, Suspense, useCallback, useState } from 'react'
import { z } from 'zod'

import { prefs, useActiveWallet, usePrefs } from '@/lib/prefs'
import { openOverPage } from '@/lib/sheet'
import { Screen } from '@/ui/screen'
import { Sheet } from '@/ui/sheet'
import { Connected, Opening } from '@/ui/connect-sheet'

const PrivyCreate = lazy(() => import('@/wallets/privy'))

/** An internal path to return to, never another origin (check 26). */
const internalPath = z.string().refine(isInternalPath).optional().catch(undefined)

export const Route = createFileRoute('/connect')({
  // Loose, so Privy's OAuth reply parameters survive until its provider reads them.
  validateSearch: z.looseObject({ then: internalPath, step: z.enum(['create']).optional().catch(undefined) }),
  beforeLoad: ({ search }) => {
    if (search.step !== 'create') throw openOverPage('connect', search.then)
  },
  component: GoogleStep,
})

function GoogleStep() {
  const { then } = Route.useSearch()
  const navigate = useNavigate()
  const prefsNow = usePrefs()
  const cluster = isTestWallet(useActiveWallet()) ? 'mainnet' : prefsNow.cluster
  const [before] = useState(() => prefs.get().wallets)
  const [unsigned, setUnsigned] = useState<string | null>(null)
  const back = useCallback(
    (problem: string | null) =>
      void navigate({
        to: '/',
        search: { sheet: 'connect', next: then },
        state: { problem: problem ?? undefined },
        replace: true,
      }),
    [navigate, then],
  )
  return (
    <Screen kind="pushed" title="Connect wallet" narrow>
      <Sheet open locked onClose={() => back(null)} label="Connect with Google">
        {unsigned ? (
          <Connected
            address={unsigned}
            signedIn={false}
            before={before}
            next={then}
            onDone={(target) => void navigate({ href: target ?? '/', replace: true })}
          />
        ) : (
          <Suspense
            fallback={
              <Opening title="Opening Google">Sign in with Google to create or recover your Kanjo wallet.</Opening>
            }
          >
            <PrivyCreate
              cluster={cluster}
              onConfirmed={(address, signedIn) => {
                if (signedIn) void navigate({ href: then ?? '/', replace: true })
                else setUnsigned(address)
              }}
              onCancel={back}
            />
          </Suspense>
        )}
      </Sheet>
    </Screen>
  )
}
