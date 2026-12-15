/**
 * A test wallet made in this browser, so anyone can try Kanjo without a wallet extension or a
 * sign-in. It joins the Wallet Standard registry like any browser wallet, so connecting, signing in
 * and every payment use the paths they already use. Devnet only: it lists no other chain, and its
 * key never signs on Mainnet. One per browser: trying again opens the same wallet and its test money.
 */
import { CLUSTERS, fromBase64, TEST_WALLET_NAME, toBase64, WalletProblem } from '@kanjo/domain'
import {
  SolanaSignMessage,
  SolanaSignTransaction,
  type SolanaSignMessageFeature,
  type SolanaSignTransactionFeature,
} from '@solana/wallet-standard-features'
import {
  createKeyPairFromPrivateKeyBytes,
  getAddressFromPublicKey,
  getTransactionDecoder,
  getTransactionEncoder,
  signBytes,
  type Address,
} from '@solana/kit'
import { getWallets } from '@wallet-standard/app'
import type { Wallet, WalletAccount } from '@wallet-standard/base'
import {
  StandardConnect,
  StandardDisconnect,
  StandardEvents,
  type StandardConnectFeature,
  type StandardDisconnectFeature,
  type StandardEventsFeature,
  type StandardEventsListeners,
} from '@wallet-standard/features'

const KEY = 'kanjo.test-wallet'
const CHAIN = CLUSTERS.devnet.chain
const ICON =
  'data:image/svg+xml;base64,' +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#f4ebd8"/><path d="M16 7c-3.6 4.6-6 8-6 11a6 6 0 0 0 12 0c0-3-2.4-6.4-6-11z" fill="#7a4a08"/></svg>',
  )

interface Stored {
  seed: string
  address: string
  publicKey: string
}

function read(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}

/** The browser's test key, made on first use. */
async function keys() {
  let stored = read()
  if (!stored) {
    const seed = crypto.getRandomValues(new Uint8Array(32))
    const pair = await createKeyPairFromPrivateKeyBytes(seed, true)
    const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    stored = {
      seed: toBase64(seed),
      address: await getAddressFromPublicKey(pair.publicKey),
      publicKey: toBase64(publicKey),
    }
    localStorage.setItem(KEY, JSON.stringify(stored))
  }
  return { stored, pair: await createKeyPairFromPrivateKeyBytes(fromBase64(stored.seed)) }
}

const accountOf = (stored: Stored): WalletAccount => ({
  address: stored.address,
  publicKey: fromBase64(stored.publicKey),
  chains: [CHAIN],
  features: [SolanaSignMessage, SolanaSignTransaction],
})

class TestWallet implements Wallet {
  readonly version = '1.0.0' as const
  readonly name = TEST_WALLET_NAME
  readonly icon = ICON as Wallet['icon']
  readonly chains = [CHAIN] as const
  #listeners = new Set<StandardEventsListeners['change']>()
  #connected = read() != null

  get accounts() {
    const stored = this.#connected ? read() : null
    return stored ? [accountOf(stored)] : []
  }

  get features(): StandardConnectFeature &
    StandardDisconnectFeature &
    StandardEventsFeature &
    SolanaSignMessageFeature &
    SolanaSignTransactionFeature {
    return {
      [StandardConnect]: { version: '1.0.0', connect: this.#connect },
      [StandardDisconnect]: { version: '1.0.0', disconnect: this.#disconnect },
      [StandardEvents]: { version: '1.0.0', on: this.#on },
      [SolanaSignMessage]: { version: '1.1.0', signMessage: this.#signMessage },
      [SolanaSignTransaction]: {
        version: '1.0.0',
        supportedTransactionVersions: ['legacy', 0],
        signTransaction: this.#signTransaction,
      },
    }
  }

  #emit() {
    for (const listener of this.#listeners) listener({ accounts: this.accounts })
  }

  #connect: StandardConnectFeature[typeof StandardConnect]['connect'] = async () => {
    await keys()
    this.#connected = true
    this.#emit()
    return { accounts: this.accounts }
  }

  // The key stays in this browser, so trying the test wallet again returns to the same address.
  #disconnect: StandardDisconnectFeature[typeof StandardDisconnect]['disconnect'] = async () => {
    this.#connected = false
    this.#emit()
  }

  #on: StandardEventsFeature[typeof StandardEvents]['on'] = (event, listener) => {
    if (event !== 'change') return () => undefined
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  #own = async (account: WalletAccount) => {
    const { stored, pair } = await keys()
    if (account.address !== stored.address) throw new WalletProblem('This browser no longer has that test wallet.')
    return pair
  }

  #signMessage: SolanaSignMessageFeature[typeof SolanaSignMessage]['signMessage'] = async (...inputs) =>
    Promise.all(
      inputs.map(async ({ account, message }) => {
        const pair = await this.#own(account)
        return { signedMessage: message, signature: await signBytes(pair.privateKey, message) }
      }),
    )

  // Signs in place: a fee payer's signature already on the transaction stays.
  #signTransaction: SolanaSignTransactionFeature[typeof SolanaSignTransaction]['signTransaction'] = async (...inputs) =>
    Promise.all(
      inputs.map(async ({ account, transaction, chain }) => {
        if (chain && chain !== CHAIN) throw new WalletProblem('Test wallets work on Devnet only.')
        const pair = await this.#own(account)
        const decoded = getTransactionDecoder().decode(transaction)
        const address = account.address as Address
        if (!(address in decoded.signatures)) throw new WalletProblem('The test wallet is not a signer here.')
        const signature = await signBytes(pair.privateKey, decoded.messageBytes)
        const signed = getTransactionEncoder().encode({
          ...decoded,
          signatures: { ...decoded.signatures, [address]: signature },
        })
        return { signedTransaction: Uint8Array.from(signed) }
      }),
    )
}

let registered = false
/** Adds the test wallet to the browser's wallet list, once. */
export function registerTestWallet() {
  if (registered) return
  registered = true
  getWallets().register(new TestWallet())
}
