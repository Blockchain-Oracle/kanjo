// RN 0.88 prebuilt binaries survive pod install, while their configuration markers can disappear.
// Missing markers are interpreted as Debug by all three RN copy scripts. After a Release build
// that leaves React, RNDeps or Hermes on Release in a Debug app. An unknown configuration makes
// the installed RN scripts extract the proper archive the next time Xcode builds either flavor.
const { withPodfile } = require('expo/config-plugins')
const marker = '# kanjo-prebuilt-config'
module.exports = (config) =>
  withPodfile(config, (mod) => {
    if (!mod.modResults.contents.includes(marker)) {
      mod.modResults.contents += `
${marker}
post_integrate do |installer|
  root = installer.sandbox.root
  %w[React-Core-prebuilt ReactNativeDependencies hermes-engine].each do |pod|
    dir = root.join(pod)
    config = dir.join('.last_build_configuration')
    File.write(config, 'Unknown') if dir.directory? && !config.exist?
  end
end
`
    }
    return mod
  })
