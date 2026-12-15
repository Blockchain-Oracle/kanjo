// Signs Android release builds with Kanjo's own release keystore instead of the template's debug key.
//
// `expo prebuild --clean` regenerates android/, so the signing setup lives here rather than in a
// hand-edited build.gradle. Nothing secret is written: Gradle reads the keystore path and passwords
// from the environment when it builds (see apps/mobile/README.md). A release build without them stops
// with a clear error instead of quietly falling back to the debug key, which would change the APK's
// signature and break App Links and updates.
const { withAppBuildGradle } = require('expo/config-plugins')

const MARKER = '// kanjo-release-signing'

const RELEASE_SIGNING_CONFIG = `
        release { ${MARKER}
            def kanjoStoreFile = System.getenv('KANJO_RELEASE_STORE_FILE')
            if (kanjoStoreFile) {
                storeFile file(kanjoStoreFile)
                storePassword System.getenv('KANJO_RELEASE_STORE_PASSWORD')
                keyAlias System.getenv('KANJO_RELEASE_KEY_ALIAS')
                keyPassword System.getenv('KANJO_RELEASE_KEY_PASSWORD')
            }
        }`

const RELEASE_GUARD = `
${MARKER}: refuse to package a release without the release keystore.
tasks.configureEach { task ->
    if (task.name == 'packageRelease' || task.name == 'bundleRelease') {
        task.doFirst {
            if (!System.getenv('KANJO_RELEASE_STORE_FILE')) {
                throw new GradleException('Release builds need KANJO_RELEASE_STORE_FILE, KANJO_RELEASE_STORE_PASSWORD, KANJO_RELEASE_KEY_ALIAS and KANJO_RELEASE_KEY_PASSWORD (see apps/mobile/README.md).')
            }
        }
    }
}
`

function applyReleaseSigning(gradle) {
  if (gradle.includes(MARKER)) return gradle

  const debugConfig = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/
  if (!debugConfig.test(gradle)) {
    throw new Error('with-release-signing: signingConfigs.debug not found in android/app/build.gradle')
  }
  let next = gradle.replace(debugConfig, `$1${RELEASE_SIGNING_CONFIG}`)

  const releaseUsesDebug = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/
  if (!releaseUsesDebug.test(next)) {
    throw new Error('with-release-signing: the release build type no longer uses signingConfigs.debug; update this plugin')
  }
  next = next.replace(releaseUsesDebug, '$1signingConfig signingConfigs.release')

  return `${next}\n${RELEASE_GUARD}`
}

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language !== 'groovy') {
      throw new Error('with-release-signing: expected a Groovy build.gradle')
    }
    mod.modResults.contents = applyReleaseSigning(mod.modResults.contents)
    return mod
  })
}
