import { jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

/**
 * The last good answer for each market-data key, so a restart serves warm (plan §2.5).
 * The first table; the payment tables arrive in S01.
 */
export const marketSnapshots = pgTable('market_snapshots', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  source: text('source').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull(),
})
