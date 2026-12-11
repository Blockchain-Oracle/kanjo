// Bundles the web server and its dependencies into one file, so the runtime image needs no node_modules.
import { build } from 'esbuild'

await build({
  entryPoints: ['server/index.ts'],
  outfile: 'dist-server/index.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  sourcemap: true,
})
console.log('web server built: dist-server/index.js')
