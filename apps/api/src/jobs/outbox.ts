/**
 * Jobs and the outbox (PLAN §2.7, S01 check 4, pre-mortem #6). pg-boss runs inside the API process,
 * because the hub lives here and there is one replica; a separate worker waits until S03 shows a need.
 *
 * A change that clients must hear about is written with an outbox job in the same Drizzle transaction
 * (`fromDrizzle(tx, sql)`), so a rolled-back change sends nothing and a committed one is never lost.
 * The `outbox` worker relays each job to the hub as a versioned event.
 */
import type { Channel } from '@kanjo/domain'
import { sql } from 'drizzle-orm'
import { PgBoss, fromDrizzle } from 'pg-boss'
import { randomUUID } from 'node:crypto'

import type { Db } from '../db/client'
import type { Hub } from '../realtime/hub'

export const OUTBOX = 'outbox'

export interface OutboxEvent {
  channel: Channel
  /** Unique per event, so a client can drop a repeat. */
  id: string
  /** Only grows per subject (the row's `version`). */
  version: number
  at: string
  data: unknown
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

export class Jobs {
  readonly boss: PgBoss
  readonly stats = { relayed: 0, failed: 0, lastRelayAt: null as string | null }

  constructor(databaseUrl: string) {
    this.boss = new PgBoss({ connectionString: databaseUrl, max: 4, application_name: 'kanjo-api' })
    this.boss.on('error', (error) => console.error('pg-boss error', error.message))
  }

  /** Starts pg-boss (it installs and migrates its own `pgboss` schema), then the outbox worker. */
  async start(hub: Hub) {
    await this.boss.start()
    await this.boss.createQueue(OUTBOX, { retryLimit: 3, retryDelay: 1, expireInSeconds: 60, deleteAfterSeconds: 24 * 3600 })
    await this.boss.work<OutboxEvent>(OUTBOX, { batchSize: 50, pollingIntervalSeconds: 0.5 }, async (jobs) => {
      for (const job of jobs) {
        const { channel, ...event } = job.data
        hub.publish(channel, event)
        this.stats.relayed += 1
      }
      this.stats.lastRelayAt = new Date().toISOString()
    })
  }

  /** Queues an event inside the caller's transaction: it goes out only if the transaction commits. */
  async send(tx: Tx, event: Omit<OutboxEvent, 'id' | 'at'> & { id?: string; at?: string }) {
    const full: OutboxEvent = { id: event.id ?? randomUUID(), at: event.at ?? new Date().toISOString(), ...event } as OutboxEvent
    await this.boss.send(OUTBOX, full, { db: fromDrizzle(tx, sql) })
    return full
  }

  /** Stops taking jobs and waits for the running batch (ordered shutdown, step 1). */
  async stop() {
    await this.boss.stop({ graceful: true, timeout: 10_000 })
  }
}
