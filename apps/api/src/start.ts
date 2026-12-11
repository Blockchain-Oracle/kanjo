/** Container entry: migrate, then serve. Node runs as PID 1 (no shell in between). */
import { loadConfig } from './config'
import { runMigrations } from './migrate'
import { startServer } from './server'

const config = loadConfig()

try {
  await runMigrations(config.DATABASE_URL)
  console.log('migrations applied')
} catch (error) {
  console.error('migration failed; not starting', error)
  process.exit(1)
}

startServer(config)
