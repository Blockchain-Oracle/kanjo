const { getDefaultConfig } = require('expo/metro-config')
const { withUniwindConfig } = require('uniwind/metro') // make sure this import exists
const path = require('path')

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// Apply uniwind modifications before exporting
const uniwindConfig = withUniwindConfig(config, {
  // relative path to your global.css file
  cssEntryFile: './src/global.css',
  // optional: path to typings
  dtsFile: './src/uniwind-types.d.ts',
})

// Privy's installation guide: `isows` (through viem) and `zustand` break with package exports on,
// and `jose` needs its browser build. Everything else goes through Uniwind's resolver.
const uniwindResolve = uniwindConfig.resolver.resolveRequest
uniwindConfig.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'isows' || moduleName.startsWith('zustand')) {
    const ctx = { ...context, unstable_enablePackageExports: false }
    return ctx.resolveRequest(ctx, moduleName, platform)
  }
  if (moduleName === 'jose') {
    const ctx = { ...context, unstable_conditionNames: ['browser'] }
    return ctx.resolveRequest(ctx, moduleName, platform)
  }
  return uniwindResolve ? uniwindResolve(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform)
}

// Cache transforms per project; the machine-wide Metro cache can serve stale transforms from other projects.
uniwindConfig.cacheStores = ({ FileStore }) => [
  new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') }),
]

module.exports = uniwindConfig
