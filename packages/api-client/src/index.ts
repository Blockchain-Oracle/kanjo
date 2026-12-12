/**
 * The typed client for Kanjo's API (Hono RPC). Routes, inputs and answers come from the API's own
 * types, compiled ahead into `dist/` by `npm run build -w @kanjo/api-client`, so the web and mobile
 * apps type-check against declarations and never against the server's sources.
 */
import { hc } from 'hono/client'

import type { AppType } from '../../../apps/api/src/app'

// Assigned once so the compiler works the client's type out at build time.
const client = hc<AppType>('')
export type ApiClient = typeof client

export const hcWithType = (...args: Parameters<typeof hc>): ApiClient => hc<AppType>(...args)

export interface ApiClientOptions {
  /** The session's bearer token, read before each call; null when signed out. */
  token?: () => string | null | undefined | Promise<string | null | undefined>
  fetch?: typeof fetch
}

/** A client for `baseUrl` that sends the session token when there is one. */
export function createApiClient(baseUrl: string, options: ApiClientOptions = {}): ApiClient {
  return hcWithType(baseUrl, {
    ...(options.fetch ? { fetch: options.fetch } : {}),
    headers: async (): Promise<Record<string, string>> => {
      const token = await options.token?.()
      return token ? { Authorization: `Bearer ${token}` } : {}
    },
  })
}

export { DetailedError, parseResponse } from 'hono/client'
export type { InferRequestType, InferResponseType } from 'hono/client'

export { apiProblem, createQueries, QUERY_ROOTS, shouldRetry, type ApiProblem, type Queries } from './queries'
