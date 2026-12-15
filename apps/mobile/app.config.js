const { existsSync } = require('node:fs')
const path = require('node:path')

// EAS can supply a file variable. Local development uses the ignored Firebase client configuration.
module.exports = ({ config }) => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ||
    (existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined)
  // A phone only installs a build over one with a lower number. CI counts up (.github/workflows/mobile-release.yml).
  const build = Number(process.env.KANJO_BUILD_NUMBER) || config.android.versionCode
  return {
    ...config,
    android: { ...config.android, versionCode: build, ...(googleServicesFile ? { googleServicesFile } : {}) },
    ios: { ...config.ios, buildNumber: String(build) },
  }
}
