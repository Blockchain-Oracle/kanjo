/**
 * The one migration runner. `start.ts` calls it before the server listens; if a migration
 * fails the process exits non-zero and never serves. `node dist/migrate.js` runs it alone.
 */
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { loadConfig } from './config'
import { createDb } from './db/client'

const here = path.dirname(fileURLToPath(import.meta.url))
const migrationsFolder = path.resolve(here, '../drizzle')

export async function runMigrations(databaseUrl: string) {
  const { db, pool } = createDb(databaseUrl)
  try {
    await migrate(db, { migrationsFolder })
  } finally {
    await pool.end()
  }
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  try {
    await runMigrations(loadConfig().DATABASE_URL)
    console.log('migrations applied')
  } catch (error) {
    console.error('migration failed', error)
    process.exitCode = 1
  }
}
