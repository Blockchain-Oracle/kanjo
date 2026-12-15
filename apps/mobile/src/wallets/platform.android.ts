/**
 * Android's wallets (S02 check 22): Mobile Wallet Adapter for "Wallet on this phone" (Phantom,
 * Solflare, Fake Wallet on the emulator) and Seeker Connect for "Seed Vault". Both ask for the
 * connection and the Sign In With Solana message in one approval when the wallet supports it, and
 * fall back to a signed message in the same session when it doesn't.
 *
 * Only this file and other `.android` files import the wallet libraries: their native modules exist
 * only on Android (AGENTS.md).
 */
import {
  CLUSTERS,
  WalletProblem,
  fromBase64,
  signInOutput,
  toBase64,
  type ClusterId,
  type SignInOutput,
} from '@kanjo/domain'
import { SeekerConnect, SeekerConnectError } from '@solana-mobile/seeker-connect-react-native'
import {
  SolanaMobileWalletAdapterProtocolError,
  SolanaMobileWalletAdapterProtocolErrorCode as MwaCode,
  SolanaSignInWithSolana,
  transact,
} from '@solana-mobile/mobile-wallet-adapter-protocol'
import { getAddressDecoder } from '@solana/kit'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import * as SecureStore from 'expo-secure-store'

import { IDENTITY } from '@/lib/config'
import { whenForeground } from '@/lib/foreground'
import { addWallet } from '@/lib/prefs'

import { completeSignIn, issueSignIn } from './auth'
import { isRejection } from './errors'
import { Declined, type Connected, type Method, type MethodId, type PlatformWallets } from './types'

const SIGNATURE_BYTES = 64

/** MWA says "no" as a protocol error with a number: authorization declined, not signed, not sent. */
const MWA_REFUSALS: readonly number[] = [
  MwaCode.ERROR_AUTHORIZATION_FAILED,
  MwaCode.ERROR_NOT_SIGNED,
  MwaCode.ERROR_NOT_SUBMITTED,
]
const declined = (error: unknown) =>
  (error instanceof SolanaMobileWalletAdapterProtocolError && MWA_REFUSALS.includes(error.code)) || isRejection(error)
const base58 = (bytes: Uint8Array) => getAddressDecoder().decode(bytes) as string

/** Where this phone keeps a wallet's MWA authorization, so later payments reuse it (S03). */
const authKey = (cluster: ClusterId, address: string) => `kanjo.mwa.${cluster}.${address}`

const METHODS: readonly Method[] = [
  { id: 'phone', glyph: 'device-mobile', title: 'Choose a wallet app', sub: 'Installed on this phone' },
  {
    id: 'seed-vault',
    glyph: 'fingerprint',
    title: 'Seed Vault',
    sub: "Seeker's built-in wallet, approved with the phone's secure key",
    chip: 'Seeker',
  },
  {
    id: 'google',
    glyph: 'google-logo',
    title: 'Continue with Google',
    sub: 'Create or recover a wallet',
  },
]

/**
 * Seed Vault is offered only where `walletAvailability()` says a connection would reach the Seeker's
 * certified wallet (check 19); a Pixel with Fake Wallet or Phantom answers 'other'. It launches
 * nothing, and the answer holds for the launch.
 */
let reachable: Promise<readonly Method[]> | null = null
function available() {
  reachable ??= (async () => {
    try {
      await SeekerConnect.configure({ identity: IDENTITY, chain: CLUSTERS.devnet.chain })
      if ((await SeekerConnect.walletAvailability()) === 'certified') return METHODS
    } catch {
      // No answer: offer the generic wallet path, which works on every phone.
    }
    return METHODS.filter((method) => method.id !== 'seed-vault')
  })()
  return reachable
}

/** Signs in when the wallet returned an output; a declined sign-in still connects (check 24b). */
async function finish(
  cluster: ClusterId,
  issued: Awaited<ReturnType<typeof issueSignIn>>,
  address: string,
  output: SignInOutput | null,
  via: 'mwa' | 'seeker-connect',
  name: string | null,
): Promise<Connected> {
  // The wallet is still in front when its session ends, and Android blocks a background app's network.
  await whenForeground()
  let signedIn = false
  if (output) {
    await completeSignIn(issued, output)
    signedIn = true
  }
  addWallet({ address, via, name, cluster })
  return { address, signedIn }
}

async function connectPhone(cluster: ClusterId): Promise<Connected> {
  const issued = await issueSignIn(cluster)
  const chain = CLUSTERS[cluster].chain
  const result = await transact(async (wallet) => {
    // One approval where the wallet signs in itself. Elsewhere the sign-in is a second step after the
    // connection, which the person can decline and stay connected (check 24b). The protocol library
    // signs the message inside `authorize` for a wallet that skips sign-in, and a "no" to that message
    // would undo the approved connection, so only a wallet that lists sign-in gets the payload.
    const capabilities = await wallet.getCapabilities().catch(() => null)
    const oneStep = capabilities?.features?.includes(SolanaSignInWithSolana) === true
    const authorize = (withSignIn: boolean) =>
      wallet.authorize({ identity: IDENTITY, chain, ...(withSignIn ? { sign_in_payload: issued.input } : {}) })
    let authorization
    let skipSignIn = false
    try {
      authorization = await authorize(oneStep)
    } catch (error) {
      // A wallet that lists sign-in yet skips it, then hears "no" to the message: the connection was
      // approved, so ask for it alone and carry on without a session.
      const signInRefused =
        oneStep && error instanceof SolanaMobileWalletAdapterProtocolError && error.code === MwaCode.ERROR_NOT_SIGNED
      if (!signInRefused) {
        if (declined(error)) throw new Declined()
        throw error
      }
      try {
        authorization = await authorize(false)
      } catch (again) {
        if (declined(again)) throw new Declined()
        throw again
      }
      skipSignIn = true
    }
    const account = authorization.accounts[0]
    if (!account) throw new WalletProblem('The wallet returned no account.')
    const publicKey = fromBase64(account.address)
    const address = base58(publicKey)
    let output: SignInOutput | null = null
    const signIn = authorization.sign_in_result
    if (signIn) {
      output = signInOutput({
        address,
        publicKey,
        signedMessage: fromBase64(signIn.signed_message),
        signature: fromBase64(signIn.signature),
      })
    } else if (!skipSignIn) {
      // A wallet without MWA sign-in: the same message, signed in the same session.
      const message = new TextEncoder().encode(createSignInMessageText({ ...issued.input, address }))
      try {
        const { signed_payloads } = await wallet.signMessages({
          addresses: [account.address],
          payloads: [toBase64(message)],
        })
        const signed = signed_payloads[0] ? fromBase64(signed_payloads[0]) : null
        // MWA returns the message with its signature appended.
        if (signed && signed.length >= SIGNATURE_BYTES) {
          output = signInOutput({
            address,
            publicKey,
            signedMessage: message,
            signature: signed.slice(-SIGNATURE_BYTES),
          })
        }
      } catch (error) {
        if (!declined(error)) throw error
      }
    }
    return {
      address,
      output,
      authToken: authorization.auth_token,
      walletUriBase: authorization.wallet_uri_base,
      label: account.label ?? null,
    }
  })
  await SecureStore.setItemAsync(
    authKey(cluster, result.address),
    JSON.stringify({ authToken: result.authToken, walletUriBase: result.walletUriBase }),
  ).catch(() => undefined)
  return finish(cluster, issued, result.address, result.output, 'mwa', result.label)
}

async function connectSeedVault(cluster: ClusterId): Promise<Connected> {
  const issued = await issueSignIn(cluster)
  // Seeker Connect holds one authorization; a fresh connect starts clean on this cluster's chain.
  await SeekerConnect.disconnect().catch(() => undefined)
  await SeekerConnect.configure({ identity: IDENTITY, chain: CLUSTERS[cluster].chain })
  try {
    const signed = await SeekerConnect.signIn({ ...issued.input })
    const output = signInOutput({
      address: signed.address,
      publicKey: signed.publicKey,
      signedMessage: signed.signedMessage,
      signature: signed.signature,
    })
    return await finish(cluster, issued, signed.address, output, 'seeker-connect', 'Seed Vault')
  } catch (error) {
    if (error instanceof SeekerConnectError && error.code === 'no-wallet-found') {
      throw new WalletProblem('No Seed Vault wallet on this phone. Seed Vault comes with a Seeker.', { cause: error })
    }
    if (!declined(error)) throw error
    // Declined the sign-in after connecting: keep the connection without a session (check 24b).
    const held = await SeekerConnect.restore().catch(() => null)
    const account = held?.accounts[0]
    if (!account) throw new Declined()
    return finish(cluster, issued, account.address, null, 'seeker-connect', 'Seed Vault')
  }
}

export const platformWallets: PlatformWallets = {
  methods: METHODS,
  async signTransaction(device, transaction) {
    const [signed] = await platformWallets.signTransactions(device, [transaction])
    if (!signed) throw new WalletProblem('The wallet returned no transaction.')
    return signed
  },
  async signTransactions(device, transactions) {
    const { cluster, address, via } = device
    try {
      if (via === 'seeker-connect') {
        await SeekerConnect.configure({ identity: IDENTITY, chain: CLUSTERS[cluster].chain })
        const signed = await SeekerConnect.signTransactions(transactions)
        if (signed.length !== transactions.length) throw new WalletProblem('The wallet did not sign the entire order.')
        return signed
      }
      if (via !== 'mwa') throw new WalletProblem('Reconnect the paying wallet on this phone.')
      const key = authKey(cluster, address)
      const raw = await SecureStore.getItemAsync(key)
      if (!raw) throw new WalletProblem('Reconnect this wallet before paying.')
      const saved = JSON.parse(raw) as { authToken: string }
      const bytes = await transact(async (wallet) => {
        const auth = await wallet.authorize({
          identity: IDENTITY,
          chain: CLUSTERS[cluster].chain,
          auth_token: saved.authToken,
        })
        if (!auth.accounts.some((a) => base58(fromBase64(a.address)) === address))
          throw new WalletProblem('Choose the wallet shown on the payment screen.')
        await SecureStore.setItemAsync(
          key,
          JSON.stringify({ authToken: auth.auth_token, walletUriBase: auth.wallet_uri_base }),
        )
        const { signed_payloads } = await wallet.signTransactions({ payloads: transactions.map((t) => toBase64(t)) })
        if (signed_payloads.length !== transactions.length)
          throw new WalletProblem('The wallet did not sign the entire order.')
        return signed_payloads.map((t) => fromBase64(t))
      })
      return bytes
    } catch (error) {
      if (declined(error)) throw new WalletProblem('Payment declined. Nothing was submitted.')
      throw error
    } finally {
      await whenForeground()
    }
  },
  available,
  connect(id: MethodId, cluster: ClusterId) {
    if (id === 'phone') return connectPhone(cluster)
    if (id === 'seed-vault') return connectSeedVault(cluster)
    return Promise.reject(new Error(`${id} isn't a wallet on Android`))
  },
  async forget(wallet) {
    if (wallet.via === 'mwa') await SecureStore.deleteItemAsync(authKey(wallet.cluster, wallet.address))
    if (wallet.via === 'seeker-connect') await SeekerConnect.disconnect()
  },
}
