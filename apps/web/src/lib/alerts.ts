import { useActiveWallet } from './prefs'
import { useSession, isSignedIn } from './session'
import { useNow } from './view'

export function useAlertWallet() {
  const wallet = useActiveWallet(),
    session = useSession()
  const now = useNow()
  return wallet && isSignedIn(wallet.address, session) && Date.parse(session?.expiresAt ?? '') > now ? wallet.address : ''
}
