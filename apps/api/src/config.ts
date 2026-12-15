/**
 * Server-only settings, read once from the environment. Every provider key lives here and never
 * leaves the API (R5): not in a response, a log line or a client bundle.
 */
import { z } from 'zod'

const Env = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  KORA_DEVNET_URL: z.string().url().optional(),
  KORA_DEVNET_PAYER: z.string().min(32).max(44).optional(),
  KORA_DEVNET_API_KEY: z.string().min(10).optional(),
  KORA_DEVNET_HMAC_SECRET: z.string().min(10).optional(),
  KORA_DEVNET_DAILY_LAMPORTS: z
    .string()
    .regex(/^[0-9]{1,18}$/)
    .optional(),
  KORA_MAINNET_URL: z.string().url().optional(),
  KORA_MAINNET_PAYER: z.string().min(32).max(44).optional(),
  KORA_MAINNET_API_KEY: z.string().min(10).optional(),
  KORA_MAINNET_HMAC_SECRET: z.string().min(10).optional(),
  KORA_MAINNET_DAILY_LAMPORTS: z
    .string()
    .regex(/^[0-9]{1,18}$/)
    .optional(),
  MOONPAY_TEST_PUBLISHABLE_KEY: z.string().startsWith('pk_test_').optional(),
  MOONPAY_TEST_SECRET_KEY: z.string().startsWith('sk_test_').optional(),
  MOONPAY_WEBHOOK_SECRET: z.string().min(10).optional(),
  CDP_API_KEY_ID: z.string().min(8).optional(),
  CDP_API_KEY_SECRET: z.string().min(32).optional(),
  /** Devnet only: the test desk's key as `solana-keygen` writes it, a JSON array of 64 bytes (chain/desk.ts). */
  DEVNET_DESK_KEY: z
    .string()
    .regex(/^\[(\d{1,3},){63}\d{1,3}\]$/)
    .optional(),
  CDP_WEBHOOK_SECRET: z.string().min(10).optional(),
  APNS_KEY_ID: z
    .string()
    .regex(/^[A-Z0-9]{10}$/)
    .optional(),
  APNS_PRIVATE_KEY: z.string().min(64).optional(),
  APNS_ENVIRONMENT: z.enum(['sandbox', 'production']).default('sandbox'),
  CARD_RETURN_ENABLED: z.enum(['1', '0']).default('0'),
  CARD_PROXY_IP: z.string().optional(),
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.string().url(),
  /** Public origin of the web app, the one host for share links and the SIWS domain. */
  APP_ORIGIN: z.string().url(),
  REQUEST_SIGNING_SECRET: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .optional(),
  /** CoinGecko Pro (Analyst) key: REST, on-chain and the WebSocket stream. */
  COINGECKO_PRO_API_KEY: z.string().min(10),
  /** Jupiter's free plan: 1 request a second for the whole organisation. */
  JUPITER_API_KEY: z.string().min(10),
  /** Devnet's RPC in a local test, such as a fork of it on this machine. */
  DEVNET_RPC_URL: z.string().url().optional(),
  /** Helius free plan for both clusters; without it the public RPCs answer alone. */
  HELIUS_API_KEY: z.string().min(10).optional(),
  /** Privy's public app ID: which sign-ins its dashboard has on (`/v1/auth/methods`). */
  PRIVY_APP_ID: z.string().min(10).optional(),
  /** Bearer token for `/internal/status`. */
  INTERNAL_STATUS_TOKEN: z.string().min(32),
})

export type Config = z.infer<typeof Env>

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env)
  if (!parsed.success) {
    // Names only: a value could be a secret.
    const missing = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')
    throw new Error(`API configuration is invalid or missing: ${missing}`)
  }
  return parsed.data
}

/** Only `DATABASE_URL` is needed to migrate, so `migrate.ts` doesn't demand the provider keys. */
export function loadDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return z.string().url().parse(env.DATABASE_URL)
}
