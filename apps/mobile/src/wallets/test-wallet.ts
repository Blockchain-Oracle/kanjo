/**
 * A test wallet made on this phone, so anyone can try Kanjo without a wallet app or a sign-in.
 * Always on Devnet: the key is generated here, kept in the phone's secure storage and never used on
 * Mainnet, where money is real. One per phone: trying again opens the same wallet, test money and all.
 */
import { fromBase64, signInOutput, TEST_WALLET_NAME, toBase64, WalletProblem } from '@kanjo/domain'
import {
  getAddressDecoder,
  getTransactionDecoder,
  getTransactionEncoder,
  type Address,
  type SignatureBytes,
} from '@solana/kit'
import { createSignInMessageText } from '@solana/wallet-standard-util'
import * as SecureStore from 'expo-secure-store'
import nacl from 'tweetnacl'

import { addWallet } from '@/lib/prefs'

import { completeSignIn, issueSignIn } from './auth'
import type { Connected } from './types'

const KEY = 'kanjo.test-wallet'

async function load(): Promise<nacl.SignKeyPair | null> {
  const stored = await SecureStore.getItemAsync(KEY)
  return stored ? nacl.sign.keyPair.fromSecretKey(fromBase64(stored)) : null
}

const addressOf = (keys: nacl.SignKeyPair) => getAddressDecoder().decode(keys.publicKey)

/** Makes the phone's test wallet (or opens the one it has), signs in with it and makes it the active wallet. */
export async function openTestWallet(): Promise<Connected> {
  const cluster = 'devnet'
  let keys = await load()
  if (!keys) {
    keys = nacl.sign.keyPair()
    await SecureStore.setItemAsync(KEY, toBase64(keys.secretKey))
  }
  const address = addressOf(keys)
  const issued = await issueSignIn(cluster)
  const message = new TextEncoder().encode(createSignInMessageText({ ...issued.input, address }))
  const signature = nacl.sign.detached(message, keys.secretKey)
  await completeSignIn(issued, signInOutput({ address, publicKey: keys.publicKey, signedMessage: message, signature }))
  addWallet({ address, via: 'test', name: TEST_WALLET_NAME, cluster })
  return { address, signedIn: true }
}

/** Signs transactions Kanjo built for the test wallet; a fee payer's signature already on them stays. */
export async function signWithTestWallet(address: string, transactions: Uint8Array[]): Promise<Uint8Array[]> {
  const keys = await load()
  if (!keys || addressOf(keys) !== address) throw new WalletProblem('This phone no longer has that test wallet.')
  const decoder = getTransactionDecoder()
  const encoder = getTransactionEncoder()
  return transactions.map((bytes) => {
    const transaction = decoder.decode(bytes)
    if (!(address in transaction.signatures)) throw new WalletProblem('The test wallet is not a signer here.')
    const signature = nacl.sign.detached(Uint8Array.from(transaction.messageBytes), keys.secretKey) as SignatureBytes
    const signatures = { ...transaction.signatures, [address as Address]: signature }
    return Uint8Array.from(encoder.encode({ ...transaction, signatures }))
  })
}
