/**
 * Failures said for a person. Screens show only our own words: the server's message, a WalletProblem
 * the apps wrote, or "Couldn't reach Kanjo"; never a library's or the platform's raw text (Android's
 * fetch failure reads as a Java exception, wallet SDKs answer with codes).
 */
import { WalletProblem, causeOf } from '@kanjo/domain'
import { DetailedError } from 'hono/client'

import { apiProblem } from './queries'

/** fetch() itself failed: offline, DNS, or the server didn't answer. One error on every platform. */
export class Unreachable extends Error {
  constructor(cause: unknown) {
    super("Couldn't reach Kanjo", { cause })
    this.name = 'Unreachable'
  }
}

/** What went wrong in whole sentences, or `fallback` when the error carries no words of ours. */
export function sayProblem(error: unknown, fallback: string): string {
  if (causeOf(error, Unreachable)) return "Couldn't reach Kanjo. Check your connection."
  const problem = causeOf(error, WalletProblem)
  if (problem) return problem.message
  const answer = causeOf(error, DetailedError)
  if (answer) return `${apiProblem(answer).message.replace(/\.+$/, '')}.`
  return fallback
}
