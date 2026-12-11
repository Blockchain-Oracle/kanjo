/**
 * Shapes shared by the API and every client, as zod schemas. The API validates every input with
 * these; the apps use the same types for what they send and receive.
 */
import { z } from 'zod'

import { CLUSTER_IDS } from './clusters'
import { WS_MAX_CHANNELS_PER_SOCKET } from './constants'
import { FIAT_CURRENCIES } from './currencies'

export const ClusterSchema = z.enum(CLUSTER_IDS)

/** A base58 Solana address or mint (32 bytes encodes to 32–44 characters). */
export const AddressSchema = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'Not a Solana address')

/** A CoinGecko coin or RWA id (`usd-coin`, `jupiter-exchange-solana`, `nvidia`). */
export const CoinIdSchema = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/, 'Not a CoinGecko id')

export const FiatCurrencySchema = z.enum(FIAT_CURRENCIES)

/** Our own row ids in links and channels (request, order). */
export const PublicIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/, 'Not an id')

/** A positive integer amount in base units, as a string so u64 survives JSON. */
export const BaseUnitsSchema = z.string().regex(/^[1-9]\d{0,19}$/, 'Not an amount in base units')

// ---------- Market answers ----------

/**
 * Every market and chain answer carries where it came from and how old it is (AGENTS.md: screens
 * show age, never invented values).
 */
export interface Fresh<T> {
  value: T
  /** The source's own time for the data (CoinGecko's `last_updated_at`, a slot's time), when it gives one. */
  sourceAt: string | null
  /** When our server fetched it. */
  fetchedAt: string
  /** Who it came from: `coingecko`, `coingecko-onchain`, `helius`, `solana-public-rpc`, `jupiter`. */
  source: string
  /** True when the copy is past its freshness window: a refresh is running or the source is down. */
  stale: boolean
}

// ---------- Sign In With Solana ----------

/** What the server issues for the wallet to sign (Wallet Standard `SolanaSignInInput`, our fields). */
export interface SignInInput {
  domain: string
  statement: string
  uri: string
  version: '1'
  chainId: `solana:${(typeof CLUSTER_IDS)[number]}`
  nonce: string
  issuedAt: string
  expirationTime: string
}

const Base64Schema = z.string().regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Not base64').max(4_096)

/** What the wallet returned, bytes as base64 (MWA's `sign_in_result` and Wallet Standard's output map to this). */
export const SignInOutputSchema = z.object({
  account: z.object({
    address: AddressSchema,
    publicKey: Base64Schema,
  }),
  signedMessage: Base64Schema,
  signature: Base64Schema,
})
export type SignInOutput = z.infer<typeof SignInOutputSchema>

export const SignInRequestSchema = z.object({
  cluster: ClusterSchema,
})

export const SignInSubmitSchema = z.object({
  /** The nonce of the input the server issued; the server verifies against its stored copy. */
  nonce: z.string().regex(/^[A-Za-z0-9]{16,64}$/),
  output: SignInOutputSchema,
})

// ---------- Realtime ----------

/**
 * Channels on our WebSocket (PLAN §2.7):
 * - `price:<coinId>`: live coin price (public);
 * - `request:<id>`: a payment's public status, seen by both screens (public, public fields only);
 * - `order:<id>`: a card order's status (only the session whose wallet owns it).
 */
export const ChannelSchema = z
  .string()
  .regex(/^(price:[a-z0-9][a-z0-9._-]{0,79}|request:[A-Za-z0-9_-]{8,64}|order:[A-Za-z0-9_-]{8,64})$/, 'Unknown channel')
export type Channel = z.infer<typeof ChannelSchema>

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('subscribe'), channel: ChannelSchema }),
  z.object({ type: z.literal('unsubscribe'), channel: ChannelSchema }),
  /** Browsers can't set headers on a WebSocket, so a session token comes as the first message. */
  z.object({ type: z.literal('auth'), token: z.string().min(16).max(128) }),
  z.object({ type: z.literal('ping') }),
])
export type ClientMessage = z.infer<typeof ClientMessageSchema>

export interface LivePrice {
  id: string
  usd: number
  change24h: number | null
  /** The price's own time from CoinGecko. */
  at: string
  /** `coingecko-socket` when streamed, `coingecko` when it is the 30 s REST price. */
  source: 'coingecko-socket' | 'coingecko'
}

export type ServerMessage =
  | { type: 'ready'; maxChannels: typeof WS_MAX_CHANNELS_PER_SOCKET }
  | { type: 'subscribed'; channel: Channel }
  | { type: 'unsubscribed'; channel: Channel }
  | { type: 'authed'; wallets: string[] }
  /**
   * A change on a channel. Events are hints: `version` only grows, and a client that missed any
   * (it reconnected) refetches the REST snapshot before applying more.
   */
  | { type: 'event'; channel: Channel; id: string; version: number; at: string; data: unknown }
  /** Whether a price channel streams live; `capped` when the 10 live slots are taken. */
  | { type: 'status'; channel: Channel; live: boolean; capped?: boolean; reason?: string }
  | { type: 'error'; code: WsErrorCode; message: string; channel?: Channel }
  | { type: 'pong' }

export type WsErrorCode = 'bad-message' | 'too-many-channels' | 'forbidden' | 'unauthenticated' | 'rate-limited'
