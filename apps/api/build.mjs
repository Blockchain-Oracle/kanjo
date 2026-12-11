// Bundles the API with its workspace packages into dist/, leaving npm dependencies external.
import { build } from 'esbuild'

const shared = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  sourcemap: true,
  // Workspace packages ship TypeScript source, so they are bundled rather than left external.
  alias: {
    '@kanjo/domain': '../../packages/domain/src/index.ts',
    '@kanjo/solana': '../../packages/solana/src/index.ts',
  },
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
}

await build({ ...shared, entryPoints: ['src/start.ts'], outfile: 'dist/start.js' })
await build({ ...shared, entryPoints: ['src/migrate.ts'], outfile: 'dist/migrate.js' })
console.log('api built: dist/start.js, dist/migrate.js')
