/**
 * The errors a route can end in, each with the status and the plain code a client shows. Provider
 * errors never carry the provider's URL (a keyed RPC URL holds the key).
 */
export class ApiError extends Error {
  constructor(
    readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 502 | 503,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(message)
  }
}

/** A provider answered badly or not at all. `status` is the provider's HTTP status when it gave one. */
export class ProviderError extends Error {
  constructor(
    readonly provider: string,
    readonly status: number | null,
    message: string,
    /** The provider's own error body, parsed, when it sent JSON (Jupiter's `errorCode`). */
    readonly body?: unknown,
  ) {
    super(message)
  }
}

export const badRequest = (message: string, code = 'bad-request') => new ApiError(400, code, message)
export const notFound = (message: string, code = 'not-found') => new ApiError(404, code, message)
export const unauthorized = (message = 'Sign in first', code = 'unauthenticated') => new ApiError(401, code, message)
export const tooMany = (retryAfterSeconds: number, message = 'Too many new lookups; try again shortly') =>
  new ApiError(429, 'rate-limited', message, retryAfterSeconds)
