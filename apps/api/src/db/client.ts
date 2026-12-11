import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'

import * as schema from './schema'

export function createDb(databaseUrl: string) {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 })
  // An idle client can die under us (database restart, failover, network drop). node-postgres
  // then emits 'error' on the pool, and with no listener Node exits. The pool has already
  // discarded that client and opens a fresh one on the next query, so log and carry on;
  // /health reports the database as down until it answers again.
  pool.on('error', (error) => {
    console.error('postgres idle client error', (error as { code?: string }).code ?? '', error.message)
  })
  return { pool, db: drizzle(pool, { schema }) }
}

export type Db = ReturnType<typeof createDb>['db']
