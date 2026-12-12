import {
  AddressSchema,
  alertPoint,
  alertSide,
  alertProduct,
  crossed,
  type AlertRule,
  type AlertSample,
  type AlertTarget,
  type Crossing,
  CG_ONCHAIN_PRICE_MAX_MINTS,
  SOL_MINT,
  shortAddress,
} from '@kanjo/domain'
import { and, asc, eq, isNotNull, isNull, lt, or, sql } from 'drizzle-orm'
import { loanPositions } from '../chain/loan'
import { alertDeliveries, alertEvents, alerts, pushTokens } from '../db/schema'
import { ApiError, badRequest } from '../lib/errors'
import type { Services } from '../services'

const unavailable = () => new ApiError(503, 'alert-source', 'A current reading is unavailable. The rule needs a fresh observation.')
const hasMint = (v: string) => AddressSchema.safeParse(v).success
const checkedAt = (v: string | number | null, maxMs: number) => {
  const n = new Date(v ?? 0).getTime()
  if (!Number.isFinite(n) || n > Date.now() + 15000 || n < Date.now() - maxMs) throw unavailable()
  return new Date(n).toISOString()
}
export type RuleRow = typeof alerts.$inferSelect
type Prices = Awaited<ReturnType<Services['market']['marketPrices']>>
export async function observe(
  s: Services,
  wallet: string,
  t: AlertTarget,
  prices?: Prices,
  previous?: AlertSample | null,
): Promise<AlertSample> {
  const { subject, kind, currency, vaultId, positionId } = t
  if (kind === 'loan-health') {
    if (!positionId || !vaultId || currency !== 'USD') throw badRequest('Choose a stock loan.')
    const loans = await loanPositions(s, wallet)
    const l = loans.items.find((v) => v.vaultId === vaultId && v.id === positionId && v.vault.mint === subject)
    if (!l || !l.health.liquidationPrice) {
      if (loans.incomplete) throw unavailable()
      throw new ApiError(409, 'loan-closed', 'This wallet has no active debt on that position.')
    }
    if (l.vault.stale) throw unavailable()
    return {
      value: l.vault.price,
      source: 'Jupiter Lend',
      at: checkedAt(l.vault.at, 120000),
      mint: subject,
      coinId: null,
      image: l.vault.image,
      symbol: l.vault.symbol,
      liquidation: l.health.liquidationPrice,
    }
  }
  if (vaultId || positionId) throw badRequest('Choose a market without a loan position.')
  const fx = currency === 'USD' || kind === 'top10' ? null : await s.market.fx()
  const factor = fx ? fx.value[currency] : 1
  if (!factor || factor <= 0 || fx?.stale) throw unavailable()
  const convert = (n: number | null | undefined) => {
    if (n == null || !Number.isFinite(n) || n < 0 || (kind === 'price' && n === 0)) throw unavailable()
    return { value: alertProduct(n, factor), ...(fx ? { fxAt: fx.fetchedAt } : {}) }
  }
  if (!hasMint(subject)) {
    if (kind !== 'price') throw badRequest('Choose a Solana token for this measure.')
    const info = previous ?? (await s.market.coin(subject, () => {})).value
    const p = await s.market.coinPrices([subject])
    const item = p.value[subject]
    if (!item || p.stale) throw unavailable()
    return {
      ...convert(item.usd),
      at: checkedAt(item.at, 300000),
      source: 'CoinGecko',
      mint: info.mint,
      symbol: info.symbol,
      image: info.image,
      coinId: subject,
    }
  }
  if (kind === 'price') {
    const result = prices ?? (await s.market.marketPrices([subject]))
    const item = result.value[subject]
    if (result.stale || !item) throw unavailable()
    const meta = previous ?? (await s.market.tokenMeta([subject])).get(subject)
    return {
      ...convert(item.usd),
      at: checkedAt(item.updatedAt ?? result.fetchedAt, 300000),
      source: item.source === 'coin' ? 'CoinGecko' : 'GeckoTerminal',
      symbol: subject === SOL_MINT ? 'SOL' : meta?.symbol || shortAddress(subject),
      image: meta?.image ?? null,
      mint: subject,
      coinId: item.id,
    }
  }
  if (subject === SOL_MINT) throw badRequest('Choose an issued token to watch holders or liquidity.')
  const result = await s.market.token(subject)
  const item = result.value
  if (!item.found || result.stale) throw unavailable()
  return {
    ...convert(kind === 'top10' ? item.top10 : item.liquidity),
    at: checkedAt(kind === 'top10' ? (item.holdersUpdatedAt ?? result.fetchedAt) : result.fetchedAt, kind === 'top10' ? 86400000 : 3600000),
    source: 'GeckoTerminal',
    symbol: item.symbol || shortAddress(subject),
    image: item.image ?? null,
    mint: subject,
    coinId: item.coingeckoId ?? null,
  }
}

export function initial(rule: AlertRule, sample: AlertSample) {
  const point = alertPoint(rule, sample)
  return {
    rule,
    kind: rule.kind,
    subject: rule.subject,
    cluster: rule.kind === 'loan-health' ? ('mainnet' as const) : null,
    threshold: rule.threshold,
    comparator: rule.comparator,
    lastSample: sample,
    series: [point],
    lastEvaluatedAt: new Date(),
    side: alertSide(rule, point),
    lastError: null,
  }
}
export async function evaluate(s: Services, r: RuleRow, sample: AlertSample) {
  const rule = r.rule
  if (!rule || !r.active || r.removedAt) return
  const next = alertPoint(rule, sample)
  const old = r.series.at(-1)
  if (old && Date.parse(next.at) < Date.parse(old.at)) return
  const stamp = new Date()
  const current = and(eq(alerts.id, r.id), eq(alerts.version, r.version), eq(alerts.active, true), isNull(alerts.removedAt))
  if (old && old.at === next.at) {
    await s.db.update(alerts).set({ lastEvaluatedAt: stamp, lastError: null }).where(current)
    return
  }
  const series = [...r.series.slice(-119), next],
    hit = old && crossed(rule, old, next)
  await s.db.transaction(async (tx) => {
    const [saved] = await tx
      .update(alerts)
      .set({
        lastSample: sample,
        side: alertSide(rule, next),
        series,
        lastEvaluatedAt: stamp,
        lastError: null,
        active: !hit || rule.frequency === 'repeat',
      })
      .where(and(current, r.lastEvaluatedAt ? eq(alerts.lastEvaluatedAt, r.lastEvaluatedAt) : isNull(alerts.lastEvaluatedAt)))
      .returning({ id: alerts.id })
    if (!saved || !hit || !old) return
    const snapshot: Crossing = { rule, from: old, to: next, sample, series }
    const [event] = await tx
      .insert(alertEvents)
      .values({ alertId: r.id, crossingKey: r.version + '-' + next.at, sample: snapshot })
      .onConflictDoNothing()
      .returning()
    if (!event) return
    const devices = await tx
      .select({ token: pushTokens.token })
      .from(pushTokens)
      .where(and(eq(pushTokens.wallet, r.ownerWallet), eq(pushTokens.markets, true)))
    if (devices.length)
      await tx
        .insert(alertDeliveries)
        .values(devices.map((d) => ({ device: d.token, eventId: event.id })))
        .onConflictDoNothing()
  })
}

export function alertSweep(s: Services) {
  let working = false
  return async () => {
    if (working) return
    working = true
    try {
      const rows = await s.db
        .select()
        .from(alerts)
        .where(
          and(
            eq(alerts.active, true),
            isNotNull(alerts.rule),
            isNull(alerts.removedAt),
            or(
              isNull(alerts.lastEvaluatedAt),
              lt(
                alerts.lastEvaluatedAt,
                sql`now() - case when ${alerts.kind} in ('top10','liquidity') then interval '5 minutes' else interval '24 seconds' end`,
              ),
            ),
          ),
        )
        .orderBy(asc(alerts.lastEvaluatedAt))
        .limit(CG_ONCHAIN_PRICE_MAX_MINTS)
      const subjects = [...new Set(rows.filter((r) => r.kind === 'price' && hasMint(r.subject)).map((r) => r.subject))]
      const prices = subjects.length ? await s.market.marketPrices(subjects).catch(() => null) : null
      for (const r of rows) {
        if (!r.rule) continue
        try {
          if (!prices && r.kind === 'price' && hasMint(r.subject)) throw unavailable()
          await evaluate(s, r, await observe(s, r.ownerWallet, r.rule, prices ?? undefined, r.lastSample))
        } catch (e) {
          const closed = e instanceof ApiError && e.code === 'loan-closed'
          await s.db
            .update(alerts)
            .set({
              lastError: closed ? 'Loan closed or no longer held.' : 'No fresh data. Checking again.',
              lastEvaluatedAt: new Date(),
              ...(closed ? { active: false } : {}),
            })
            .where(and(eq(alerts.id, r.id), eq(alerts.version, r.version), eq(alerts.active, true)))
        }
      }
    } finally {
      working = false
    }
  }
}
