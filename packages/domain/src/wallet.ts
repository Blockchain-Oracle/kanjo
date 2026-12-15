/**
 * The one wallet interface every platform's wallet kinds sit behind (S02 check 24a): MWA and Seeker
 * Connect on Android, the wallet deeplinks on iOS, Wallet Standard on the web, and Privy everywhere.
 * Screens and the payment flow (S03 on) talk only to this; each platform adapts its wallets to it.
 */
import type { ClusterId } from './clusters'
import type { SignInInput, SignInOutput } from './schemas'

/** How a wallet reached this device; shown in the wallets sheet and used to reconnect it. */
/** `test`: a Devnet key made on the phone, for trying Kanjo with no wallet app or sign-in. */
export type WalletVia = 'mwa' | 'seeker-connect' | 'deeplink' | 'wallet-standard' | 'privy' | 'test'

export type SignInProvider = 'apple' | 'google'
export const SIGN_IN_NAMES = { apple: 'Apple', google: 'Google' } as const

/** A missing configuration is different from a disabled provider. Never offer an unchecked method. */
export function providerOption(provider: SignInProvider, available: boolean | null | undefined, pending: boolean) {
  const title = `Continue with ${SIGN_IN_NAMES[provider]}`
  if (available === true)
    return {
      title,
      disabled: false,
      sub: 'Create or recover your Kanjo wallet',
    }
  if (available === false) return { title, disabled: true, sub: 'Not available in Kanjo yet' }
  return {
    title,
    disabled: true,
    sub: pending ? 'Checking availability…' : 'Couldn’t check availability',
  }
}

export interface WalletCapabilities {
  /** One approval connects and signs the SIWS message (MWA `sign_in`, `solana:signIn`, Privy). */
  signIn: boolean
  signMessage: boolean
  /** Signs a server-built transaction and hands it back unsent (Kora submits). */
  signTransaction: boolean
  signAndSend: boolean
}

export interface KanjoWallet {
  address: string
  /** The cluster this wallet was authorized on; it never signs for the other one (check 24). */
  cluster: ClusterId
  via: WalletVia
  /** The wallet app's own name ("Phantom"), or null when it isn't known. */
  name: string | null
  capabilities: WalletCapabilities
  signMessage(message: Uint8Array): Promise<Uint8Array>
  /**
   * Signs a serialized v0 transaction and returns the serialized signed transaction. Signatures
   * already on it (the fee payer's, from Kora) are kept; only this wallet's slot is filled.
   */
  signTransaction(transaction: Uint8Array): Promise<Uint8Array>
}

/**
 * A wallet failure in words written for a person (whole sentences), shown as it is. Anything else a
 * wallet library or the platform throws is never shown raw: it can be a Java exception or an RPC dump.
 */
export class WalletProblem extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'WalletProblem'
  }
}

/** The first error of `type` along `error`'s cause chain, for errors a wallet library wraps. */
export function causeOf<T>(error: unknown, type: abstract new (...args: never[]) => T): T | null {
  const seen = new Set<unknown>()
  for (let cause = error; cause != null && !seen.has(cause); cause = (cause as { cause?: unknown }).cause) {
    if (cause instanceof type) return cause
    seen.add(cause)
  }
  return null
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** Bytes as standard base64, which the API's sign-in schema takes. Written out, so it runs the same on Hermes, browsers and Node. */
export function toBase64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += BASE64[a >> 2]! + BASE64[((a & 3) << 4) | ((b ?? 0) >> 4)]!
    out += b == null ? '=' : BASE64[((b & 15) << 2) | ((c ?? 0) >> 6)]!
    out += c == null ? '=' : BASE64[c & 63]!
  }
  return out
}

/** Standard base64 to bytes; throws on anything else. */
export function fromBase64(text: string): Uint8Array {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text) || text.length % 4 !== 0) throw new Error('Not base64')
  const clean = text.replace(/=+$/, '')
  const bytes = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let bits = 0
  let value = 0
  let at = 0
  for (const char of clean) {
    value = (value << 6) | BASE64.indexOf(char)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes[at++] = (value >> bits) & 0xff
    }
  }
  return bytes
}

const BASE58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

/** Decodes base58 (a Solana address or signature) to bytes. */
export function fromBase58(text: string): Uint8Array {
  let value = 0n
  for (const char of text) {
    const digit = BASE58.indexOf(char)
    if (digit < 0) throw new Error('Not base58')
    value = value * 58n + BigInt(digit)
  }
  const bytes: number[] = []
  while (value > 0n) {
    bytes.unshift(Number(value & 0xffn))
    value >>= 8n
  }
  for (const char of text) {
    if (char !== '1') break
    bytes.unshift(0)
  }
  return Uint8Array.from(bytes)
}

/**
 * A signature as a wallet returned it, normalised to bytes (check 24b): wallets hand back raw bytes,
 * base64 or base58, and an Ed25519 signature is always 64 bytes, which tells the encodings apart.
 */
export function signatureBytes(signature: Uint8Array | string): Uint8Array {
  if (typeof signature !== 'string') return signature
  try {
    const base64 = fromBase64(signature)
    if (base64.length === 64) return base64
  } catch {
    // not base64
  }
  const base58 = fromBase58(signature)
  if (base58.length === 64) return base58
  throw new Error('The wallet returned a signature Kanjo cannot read')
}

/** The API's sign-in body from what a wallet signed, every byte field as base64. */
export function signInOutput(args: {
  address: string
  publicKey: Uint8Array
  signedMessage: Uint8Array
  signature: Uint8Array | string
}): SignInOutput {
  return {
    account: { address: args.address, publicKey: toBase64(args.publicKey) },
    signedMessage: toBase64(args.signedMessage),
    signature: toBase64(signatureBytes(args.signature)),
  }
}

/** The chain id a SIWS input names, as the cluster it belongs to. */
export const signInCluster = (input: SignInInput): ClusterId => (input.chainId === 'solana:mainnet' ? 'mainnet' : 'devnet')

/**
 * What Connect says once a wallet is in (WC #9): a wallet that joins others on this device reads
 * "Wallet added", names itself as the one now in use and points to Wallets for switching; a first
 * wallet, or one already on this device, reads "Wallet connected". `network` is the cluster's name.
 */
export function connectedWords(address: string, before: readonly { address: string }[], network: string) {
  const others = before.filter((wallet) => wallet.address !== address).length
  const added = others > 0 && others === before.length
  return added
    ? {
        title: 'Wallet added',
        body: `Kanjo uses this wallet on ${network} now. ${
          others === 1 ? 'Your other wallet stays' : `Your ${others} other wallets stay`
        } on this device: switch in Wallets. Every payment still asks for your approval in the wallet.`,
      }
    : {
        title: 'Wallet connected',
        body: `Kanjo can read this wallet's balances on ${network}. Every payment still asks for your approval in the wallet.`,
      }
}
