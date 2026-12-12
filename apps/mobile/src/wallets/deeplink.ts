/**
 * iOS wallets by deeplink (plan D2, §2.8): Phantom, Solflare and Backpack share the `/ul/v1/`
 * protocol (docs.phantom.com/phantom-deeplinks, docs.solflare.com deeplinks, docs.backpack.app
 * deeplinks). Each connect makes a fresh x25519 key pair; the wallet answers on `kanjo://wallet-reply`
 * with its own public key, a nonce and the encrypted data, and later requests are encrypted with
 * the shared secret. The session is kept in the secure store, one per wallet and cluster.
 *
 * Pure JavaScript (Linking, TweetNaCl, the secure store), so nothing here touches a native wallet
 * module.
 */
import { WalletProblem, fromBase58, type ClusterId } from '@kanjo/domain'
import { getBase58Decoder } from '@solana/kit'
import * as SecureStore from 'expo-secure-store'
import { Linking } from 'react-native'
import nacl from 'tweetnacl'

import { APP_ORIGIN } from '@/lib/config'

import type { WalletAppId } from './types'

const toBase58 = (bytes: Uint8Array) => getBase58Decoder().decode(bytes)

/**
 * `store` is the App Store listing, for when the wallet isn't installed: its universal link then
 * opens the wallet's website instead of the app, and no answer comes back (check 20).
 */
export const WALLET_APPS: Record<WalletAppId, { name: string; base: string; clusters: readonly ClusterId[]; store: string }> = {
  phantom: {
    name: 'Phantom',
    base: 'https://phantom.com/ul/v1',
    clusters: ['devnet', 'mainnet'],
    store: 'https://apps.apple.com/app/id1598432977',
  },
  solflare: {
    name: 'Solflare',
    base: 'https://solflare.com/ul/v1',
    clusters: ['devnet', 'mainnet'],
    store: 'https://apps.apple.com/app/id1580902717',
  },
  // Backpack's deeplinks take only mainnet-beta (and Eclipse) as the cluster.
  backpack: {
    name: 'Backpack',
    base: 'https://backpack.app/ul/v1',
    clusters: ['mainnet'],
    store: 'https://apps.apple.com/app/id6445964121',
  },
}

const REPLY = 'kanjo://wallet-reply'
const CLUSTER_PARAM: Record<ClusterId, string> = { devnet: 'devnet', mainnet: 'mainnet-beta' }

/** The wallet said no (`errorCode` 4001 and friends). */
export class WalletReplyError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'WalletReplyError'
  }
}

/** A wallet's answer, waiting for whoever opened the request. */
let waiting: { resolve: (url: string) => void; reject: (error: Error) => void } | null = null

/** Called by `+native-intent` for every `kanjo://wallet-reply…` link: hands it to the waiting request. */
export function receiveWalletReply(url: string) {
  const current = waiting
  waiting = null
  current?.resolve(url)
}

/** Stops waiting (the person tapped Cancel on "Approve the connection"). */
export function cancelWalletRequest() {
  const current = waiting
  waiting = null
  current?.reject(new WalletReplyError('4001', 'Cancelled'))
}

async function open(url: string): Promise<URLSearchParams> {
  cancelWalletRequest()
  const reply = new Promise<string>((resolve, reject) => {
    waiting = { resolve, reject }
  })
  await Linking.openURL(url)
  const answer = await reply
  const query = answer.includes('?') ? answer.slice(answer.indexOf('?') + 1) : ''
  const params = new URLSearchParams(query)
  const code = params.get('errorCode')
  if (code) throw new WalletReplyError(code, params.get('errorMessage') ?? 'The wallet declined')
  return params
}

function decrypt(data: string, nonce: string, secret: Uint8Array): unknown {
  const opened = nacl.box.open.after(fromBase58(data), fromBase58(nonce), secret)
  if (!opened) throw new WalletProblem("The wallet's answer couldn't be read.")
  return JSON.parse(new TextDecoder().decode(opened))
}

function encrypt(payload: unknown, secret: Uint8Array) {
  const nonce = nacl.randomBytes(24)
  const box = nacl.box.after(new TextEncoder().encode(JSON.stringify(payload)), nonce, secret)
  return { nonce: toBase58(nonce), payload: toBase58(box) }
}

interface Session {
  app: WalletAppId
  cluster: ClusterId
  address: string
  session: string
  dappPublicKey: string
  sharedSecret: string
}

const sessionKey = (cluster: ClusterId, address: string) => `kanjo.deeplink.${cluster}.${address}`

async function readSession(cluster: ClusterId, address: string): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(sessionKey(cluster, address))
  return raw ? (JSON.parse(raw) as Session) : null
}

export async function forgetSession(cluster: ClusterId, address: string) {
  await SecureStore.deleteItemAsync(sessionKey(cluster, address))
}

/** Opens the wallet's connect screen; resolves with the connected address once it answers. */
export async function connectApp(app: WalletAppId, cluster: ClusterId): Promise<Session> {
  const wallet = WALLET_APPS[app]
  const keys = nacl.box.keyPair()
  const query = new URLSearchParams({
    app_url: APP_ORIGIN,
    dapp_encryption_public_key: toBase58(keys.publicKey),
    redirect_link: `${REPLY}/connect`,
    cluster: CLUSTER_PARAM[cluster],
  })
  const params = await open(`${wallet.base}/connect?${query.toString()}`)
  // Phantom says phantom_encryption_public_key, Solflare solflare_…; Backpack documents only "wallet_xxx".
  let walletKey: string | null = null
  for (const [key, value] of params.entries()) {
    if (key.endsWith('_encryption_public_key') && key !== 'dapp_encryption_public_key') walletKey = value
  }
  const nonce = params.get('nonce')
  const data = params.get('data')
  if (!walletKey || !nonce || !data) throw new WalletProblem(`${wallet.name} answered without a connection.`)
  const secret = nacl.box.before(fromBase58(walletKey), keys.secretKey)
  const { public_key, session } = decrypt(data, nonce, secret) as { public_key: string; session: string }
  const saved: Session = {
    app,
    cluster,
    address: public_key,
    session,
    dappPublicKey: toBase58(keys.publicKey),
    sharedSecret: toBase58(secret),
  }
  await SecureStore.setItemAsync(sessionKey(cluster, public_key), JSON.stringify(saved))
  return saved
}

/** Asks the connected wallet to sign a message; returns the 64-byte signature. */
export async function signMessageWith(cluster: ClusterId, address: string, message: Uint8Array): Promise<Uint8Array> {
  const saved = await readSession(cluster, address)
  if (!saved) throw new WalletProblem('This wallet is no longer connected on this phone.')
  const secret = fromBase58(saved.sharedSecret)
  const { nonce, payload } = encrypt({ message: toBase58(message), session: saved.session, display: 'utf8' }, secret)
  const query = new URLSearchParams({
    dapp_encryption_public_key: saved.dappPublicKey,
    nonce,
    redirect_link: `${REPLY}/sign-message`,
    payload,
  })
  const params = await open(`${WALLET_APPS[saved.app].base}/signMessage?${query.toString()}`)
  const replyNonce = params.get('nonce')
  const data = params.get('data')
  if (!replyNonce || !data) throw new WalletProblem(`${WALLET_APPS[saved.app].name} answered without a signature.`)
  const { signature } = decrypt(data, replyNonce, secret) as { signature: string }
  return fromBase58(signature)
}

export async function signTransactionsWith(cluster: ClusterId, address: string, transactions: Uint8Array[]): Promise<Uint8Array[]> {
  const saved = await readSession(cluster, address)
  if (!saved) throw new WalletProblem('This wallet is no longer connected on this phone.')
  const secret = fromBase58(saved.sharedSecret)
  const many = transactions.length > 1
  const method = many ? 'signAllTransactions' : 'signTransaction'
  const content = many ? { transactions: transactions.map(toBase58) } : { transaction: toBase58(transactions[0]!) }
  const { nonce, payload } = encrypt({ ...content, session: saved.session }, secret)
  const query = new URLSearchParams({
    dapp_encryption_public_key: saved.dappPublicKey,
    nonce,
    redirect_link: `${REPLY}/sign-transaction`,
    payload,
  })
  const params = await open(`${WALLET_APPS[saved.app].base}/${method}?${query.toString()}`)
  const replyNonce = params.get('nonce')
  const data = params.get('data')
  if (!replyNonce || !data) throw new WalletProblem(`${WALLET_APPS[saved.app].name} answered without a signed transaction.`)
  const response = decrypt(data, replyNonce, secret) as { transaction?: string; transactions?: string[] }
  const signed = many ? response.transactions : [response.transaction]
  if (!Array.isArray(signed) || signed.length !== transactions.length || signed.some((t) => !t || typeof t !== 'string'))
    throw new WalletProblem('The wallet did not sign the entire order.')
  return signed.map((t) => fromBase58(t!))
}
