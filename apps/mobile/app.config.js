const { existsSync } = require('node:fs')
const path = require('node:path')

// EAS can supply a file variable. Local development uses the ignored Firebase client configuration.
module.exports = ({ config }) => {
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON || (existsSync(path.join(__dirname, 'google-services.json')) ? './google-services.json' : undefined)
  return { ...config, android: { ...config.android, ...(googleServicesFile ? { googleServicesFile } : {}) } }
}
