/**
 * Wallet Standard wallets in the browser (S02 checks 22, 24, 24a, 24b): listing them, connecting with
 * Sign In With Solana in one approval where the wallet offers `solana:signIn`, otherwise connecting and
 * then signing the SIWS text, and adapting a connected account to Kanjo's one wallet interface.
 */
import {
  CLUSTERS,
  WalletProblem,
  signInOutput,
  type ClusterId,
  type KanjoWallet,
  type SignInInput,
  type SignInOutput,
} from '@kanjo/domain'
import {
  SolanaSignAndSendTransaction,
  SolanaSignIn,
  SolanaSignMessage,
  SolanaSignTransaction,
  type SolanaSignInFeature,
  type SolanaSignMessageFeature,
  type SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import { getWallets } from '@wallet-standard/app'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import {
  StandardConnect,
  StandardDisconnect,
  type StandardConnectFeature,
  type StandardDisconnectFeature,
} from '@wallet-standard/features'
import { useMemo, useSyncExternalStore } from 'react'

const registry = getWallets()
let snapshot = registry.get()
const subscribe = (listener: () => void) => {
  const update = () => {
    snapshot = registry.get()
    listener()
  }
  const offRegister = registry.on('register', update)
  const offUnregister = registry.on('unregister', update)
  return () => {
    offRegister()
    offUnregister()
  }
}

const hasFeature = (wallet: Wallet, feature: string) => feature in wallet.features

/** A wallet Kanjo can use on this cluster: it connects, signs messages and lists the cluster's chain. */
export const isUsable = (wallet: Wallet, cluster: ClusterId) =>
  wallet.chains.includes(CLUSTERS[cluster].chain) &&
  hasFeature(wallet, StandardConnect) &&
  (hasFeature(wallet, SolanaSignMessage) || hasFeature(wallet, SolanaSignIn))

/** Every Solana wallet in this browser for the cluster, sorted by name so the list never reshuffles. */
export function useStandardWallets(cluster: ClusterId) {
  const all = useSyncExternalStore(subscribe, () => snapshot)
  return useMemo(
    () => all.filter((wallet) => isUsable(wallet, cluster)).sort((a, b) => a.name.localeCompare(b.name)),
    [all, cluster],
  )
}

export const findWallet = (name: string) => registry.get().find((wallet) => wallet.name === name) ?? null

/** True for a person declining in their wallet, across the ways wallets say it. */
export function isRejection(error: unknown): boolean {
  for (let cause: unknown = error; cause; cause = (cause as { cause?: unknown }).cause) {
    const code = (cause as { code?: unknown }).code
    const message = String((cause as { message?: unknown }).message ?? '')
    if (code === 4001 || code === 'ERROR_AUTHORIZATION_FAILED') return true
    if (/reject|declin|cancel|denied|closed/i.test(message)) return true
    if (cause === (cause as { cause?: unknown }).cause) break
  }
  return false
}

// MWA's shim advertises `solana:signIn` for every wallet and throws when one returns no sign-in result.
function isMissingSignInResult(error: unknown): boolean {
  for (let cause: unknown = error; cause instanceof Error; cause = cause.cause) {
    if (cause.message.includes('no sign in result returned by wallet')) return true
  }
  return false
}

export interface Connected {
  account: WalletAccount
  /** The signed SIWS output, or null when the person connected but declined to sign in (check 24b). */
  output: SignInOutput | null
}

/**
 * Connects `wallet` and signs `input` (issued by the server). One approval with `solana:signIn`;
 * otherwise connect, then a second approval for the SIWS text. Declining the connection throws;
 * declining only the sign-in returns the account with `output: null`.
 */
export async function connectAndSignIn(wallet: Wallet, cluster: ClusterId, input: SignInInput): Promise<Connected> {
  const chain = CLUSTERS[cluster].chain
  const signIn = (wallet.features as Partial<SolanaSignInFeature>)[SolanaSignIn]
  if (signIn) {
    try {
      const [result] = await signIn.signIn({ ...input })
      if (result) {
        return {
          account: result.account,
          output: signInOutput({
            address: result.account.address,
            publicKey: Uint8Array.from(result.account.publicKey),
            signedMessage: result.signedMessage,
            signature: result.signature,
          }),
        }
      }
    } catch (error) {
      if (!isMissingSignInResult(error)) throw error
    }
  }

  const connect = (wallet.features as StandardConnectFeature)[StandardConnect]
  const { accounts } = await connect.connect()
  const account = accounts.find((a) => a.chains.includes(chain)) ?? accounts[0]
  if (!account) throw new WalletProblem(`${wallet.name} returned no account.`)

  const signMessage = (wallet.features as Partial<SolanaSignMessageFeature>)[SolanaSignMessage]
  if (!signMessage) return { account, output: null }
  try {
    const message = new TextEncoder().encode(createSignInMessageText({ ...input, address: account.address }))
    const [signed] = await signMessage.signMessage({ account, message })
    if (!signed) return { account, output: null }
    return {
      account,
      output: signInOutput({
        address: account.address,
        publicKey: Uint8Array.from(account.publicKey),
        signedMessage: signed.signedMessage,
        signature: signed.signature,
      }),
    }
  } catch (error) {
    if (isRejection(error)) return { account, output: null }
    throw error
  }
}

/** Signs a SIWS input with an account that is already connected (linking or a renewed session). */
export async function signInWithAccount(
  wallet: Wallet,
  account: WalletAccount,
  input: SignInInput,
): Promise<SignInOutput> {
  const signMessage = (wallet.features as Partial<SolanaSignMessageFeature>)[SolanaSignMessage]
  if (!signMessage) throw new WalletProblem(`${wallet.name} can't sign messages.`)
  const message = new TextEncoder().encode(createSignInMessageText({ ...input, address: account.address }))
  const [signed] = await signMessage.signMessage({ account, message })
  if (!signed) throw new WalletProblem(`${wallet.name} returned no signature.`)
  return signInOutput({
    address: account.address,
    publicKey: Uint8Array.from(account.publicKey),
    signedMessage: signed.signedMessage,
    signature: signed.signature,
  })
}

/** Kanjo's wallet interface over a connected Wallet Standard account (check 24a). */
export function standardWallet(wallet: Wallet, account: WalletAccount, cluster: ClusterId): KanjoWallet {
  const chain = CLUSTERS[cluster].chain
  const features = wallet.features as Partial<
    SolanaSignMessageFeature & SolanaSignTransactionFeature & SolanaSignInFeature
  >
  return {
    address: account.address,
    cluster,
    via: 'wallet-standard',
    name: wallet.name,
    capabilities: {
      signIn: SolanaSignIn in wallet.features,
      signMessage: SolanaSignMessage in wallet.features,
      signTransaction: SolanaSignTransaction in wallet.features,
      signAndSend: SolanaSignAndSendTransaction in wallet.features,
    },
    async signMessage(message) {
      const feature = features[SolanaSignMessage]
      if (!feature) throw new WalletProblem(`${wallet.name} can't sign messages.`)
      const [signed] = await feature.signMessage({ account, message })
      if (!signed) throw new WalletProblem(`${wallet.name} returned no signature.`)
      return signed.signature
    },
    async signTransaction(transaction) {
      const feature = features[SolanaSignTransaction]
      if (!feature) throw new WalletProblem(`${wallet.name} can't sign transactions.`)
      // Wallet Standard signs in place: the fee payer's signature already on the bytes stays.
      const [signed] = await feature.signTransaction({ account, transaction, chain })
      if (!signed) throw new WalletProblem(`${wallet.name} returned no transaction.`)
      return signed.signedTransaction
    },
  }
}

export async function signStandardBatch(
  wallet: Wallet,
  account: WalletAccount,
  cluster: ClusterId,
  transactions: Uint8Array[],
) {
  const feature = (wallet.features as Partial<SolanaSignTransactionFeature>)[SolanaSignTransaction]
  if (!feature) throw new WalletProblem('This wallet cannot sign transactions.')
  const signed = await feature.signTransaction(
    ...transactions.map((transaction) => ({ account, transaction, chain: CLUSTERS[cluster].chain })),
  )
  if (signed.length !== transactions.length) throw new WalletProblem('The wallet did not sign the entire order.')
  return signed.map((t) => t.signedTransaction)
}

/** Ends the wallet's own connection, where it has one to end. */
export async function disconnectStandard(name: string) {
  const wallet = findWallet(name)
  const disconnect = wallet && (wallet.features as Partial<StandardDisconnectFeature>)[StandardDisconnect]
  await disconnect?.disconnect().catch(() => undefined)
}
