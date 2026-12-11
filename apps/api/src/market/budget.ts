/**
 * Keeps CoinGecko use inside the plan (PLAN §2.5, S01 check 10, pre-mortem #4):
 * - reads `/key` hourly for the month's remaining credits;
 * - the day's allowance is the remaining credits over the days left in the month, capped at
 *   `DAILY_CALL_TARGET`;
 * - the pace is the last hour's credits × 24 (REST calls plus socket messages at 0.1 each);
 * - over the allowance, timers and on-demand TTLs stretch (×1.5 a minute, up to ×8), and relax again
 *   below 60 % of it; the gap between the two stops it see-sawing;
 * - under the reserve share of the month, discretionary work (the live socket, market lists,
 *   long-tail misses) stops, while the rates that price requests keep working.
 */
import { BUDGET_MAX_STRETCH, BUDGET_RESERVE_SHARE, DAILY_CALL_TARGET } from '@kanjo/domain'

import type { Usage } from '../lib/usage'

export interface KeyInfo {
  plan: string | null
  rateLimitPerMinute: number | null
  monthlyCredits: number | null
  usedThisMonth: number | null
  remainingThisMonth: number | null
}

export class Budget {
  stretch = 1
  reserve = false
  key: KeyInfo | null = null
  keyReadAt: number | null = null
  private allowance = DAILY_CALL_TARGET
  private pace = 0

  constructor(private readonly usage: Usage) {}

  noteKey(raw: Record<string, unknown>) {
    const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
    this.key = {
      plan: typeof raw.plan === 'string' ? raw.plan : null,
      rateLimitPerMinute: num(raw.rate_limit_request_per_minute),
      monthlyCredits: num(raw.monthly_call_credit),
      usedThisMonth: num(raw.current_total_monthly_calls),
      remainingThisMonth: num(raw.current_remaining_monthly_calls),
    }
    this.keyReadAt = Date.now()
    this.tick()
  }

  /** Runs every minute. */
  tick() {
    const remaining = this.key?.remainingThisMonth
    const monthly = this.key?.monthlyCredits
    this.allowance = remaining != null ? Math.min(DAILY_CALL_TARGET, Math.max(0, remaining) / daysLeftInMonth()) : DAILY_CALL_TARGET
    this.pace = this.usage.lastHourCredits('coingecko') * 24
    if (this.pace > this.allowance) this.stretch = Math.min(BUDGET_MAX_STRETCH, this.stretch * 1.5)
    else if (this.pace < this.allowance * 0.6) this.stretch = Math.max(1, this.stretch / 1.5)
    this.reserve = remaining != null && monthly != null && monthly > 0 && remaining < monthly * BUDGET_RESERVE_SHARE
  }

  report() {
    return {
      key: this.key,
      keyReadAt: this.keyReadAt ? new Date(this.keyReadAt).toISOString() : null,
      allowancePerDay: Math.round(this.allowance),
      pacePerDay: Math.round(this.pace),
      stretch: Math.round(this.stretch * 100) / 100,
      reserve: this.reserve,
    }
  }
}

/** Days left in the UTC month, today included. CoinGecko's own reset date is not exposed by `/key`. */
function daysLeftInMonth(now = new Date()): number {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
  return Math.max(1, (end - now.getTime()) / 86_400_000)
}
