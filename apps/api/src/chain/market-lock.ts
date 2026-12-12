import { and, eq, inArray, sql } from 'drizzle-orm'
import { basketOrders as orders, loanOrders, trades } from '../db/schema'
import { ApiError } from '../lib/errors'
import type { Tx } from './payment'

export async function lockMarket(tx: Tx, wallet: string, checkTrade = true) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${'trade:' + wallet},0))`)
  const [loan] = await tx
    .select({ id: loanOrders.id })
    .from(loanOrders)
    .where(and(eq(loanOrders.wallet, wallet), inArray(loanOrders.status, ['approving', 'sent', 'checking'])))
  if (loan) throw new ApiError(409, 'loan-open', 'Check the unfinished loan action before trading.')
  const [pending] = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.wallet, wallet), inArray(orders.status, ['approving', 'sent', 'checking'])))
  if (pending) throw new ApiError(409, 'basket-open', 'Check your open basket order before trading again.')
  if (!checkTrade) return
  const [trade] = await tx
    .select({ id: trades.id })
    .from(trades)
    .where(and(eq(trades.wallet, wallet), inArray(trades.status, ['approving', 'sent', 'checking'])))
  if (trade) throw new ApiError(409, 'pending-trade', 'This wallet has an unfinished trade. Check it before placing another order.')
}
