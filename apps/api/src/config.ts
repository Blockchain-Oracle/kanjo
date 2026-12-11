/**
 * Server-only settings, read once from the environment. Secrets (RPC URLs with keys,
 * provider keys, Kora credentials) are added here stage by stage and never leave the API.
 */
import { z } from 'zod'

const Env = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(8787),
  DATABASE_URL: z.string().url(),
  /** Public origin of the web app, the one host for share links. */
  APP_ORIGIN: z.string().url(),
})

export type Config = z.infer<typeof Env>

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env)
  if (!parsed.success) {
    const missing = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ')
    throw new Error(`API configuration is invalid or missing: ${missing}`)
  }
  return parsed.data
}
