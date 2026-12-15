/**
 * Links the system hands the app (expo-router native intents). A wallet's deeplink answer
 * (`kanjo://wallet-reply/…`) goes to the request waiting for it, and the screen stays where it is;
 * so does Privy's sign-in return. The web's `/request`, which the widgets open too, is the Get paid tab here.
 * Everything else routes as usual (share links, S03).
 */
import { receiveWalletReply } from '@/wallets/deeplink'

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string | null {
  try {
    if (path.includes('wallet-reply')) {
      receiveWalletReply(path)
      return null
    }
    if (path.includes('privy_oauth')) return null
    return /^(?:[a-z]+:\/\/[^/]*)?\/*request\/?(?:\?.*)?$/.test(path) ? '/get-paid?side=friend' : path
  } catch {
    return null
  }
}
