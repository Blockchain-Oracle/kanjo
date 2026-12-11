/**
 * iOS wallet adapter.
 *
 * Mobile Wallet Adapter doesn't exist on iOS, and importing it crashes the app at launch,
 * so this file exports the same names without touching it. iOS connects to Phantom,
 * Solflare and Backpack through their deeplinks, built in S02 (plan §2.8). Until then
 * no wallet is connected here, and connecting says why.
 */
import type { MobileWalletProviderProps, useMobileWallet as useAndroidMobileWallet } from '@wallet-ui/react-native-kit'

type MobileWallet = ReturnType<typeof useAndroidMobileWallet>

const NOT_YET = 'Connecting a wallet on iOS opens Phantom, Solflare or Backpack; that arrives in the next build.'

function unavailable(): Promise<never> {
  return Promise.reject(new Error(NOT_YET))
}

export function MobileWalletProvider({ children }: MobileWalletProviderProps) {
  return <>{children}</>
}

export function useMobileWallet(): MobileWallet {
  return {
    account: undefined,
    accounts: null,
    connect: unavailable,
    connectAnd: unavailable,
    deauthorizeSession: unavailable,
    disconnect: () => Promise.resolve(),
    getTransactionSigner: () => {
      throw new Error(NOT_YET)
    },
    sendTransaction: unavailable,
    sendTransactions: unavailable,
    signAndSendTransaction: unavailable,
    signAndSendTransactions: unavailable,
    signIn: unavailable,
    signMessage: unavailable,
    signMessages: unavailable,
    signTransaction: unavailable,
    signTransactions: unavailable,
    // Only the Android adapter has an authorization store and session client.
    client: undefined as never,
    store: undefined as never,
    chain: 'solana:devnet',
    identity: { name: 'Kanjo', uri: 'https://app.kanjo.84.46.247.92.sslip.io' },
  }
}
