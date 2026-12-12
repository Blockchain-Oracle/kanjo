const { AndroidConfig, withAndroidManifest, withProjectBuildGradle } = require('expo/config-plugins')

// Pre-Android 16 sends NDEF_DISCOVERED instead of opening the normal App Link.
// The activity handles this intent directly through React Native's Linking module.
const action = 'android.nfc.action.NDEF_DISCOVERED'
module.exports = (config) => {
  const host = new URL(config.extra.appOrigin).hostname
  config = withAndroidManifest(config, (mod) => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(mod.modResults)
    const existing = activity['intent-filter'] || []
    activity['intent-filter'] = [
      ...existing.filter((filter) => !filter.action?.some((a) => a.$['android:name'] === action)),
      {
        action: [{ $: { 'android:name': action } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: ['/r/', '/c/'].map((prefix) => ({
          $: { 'android:scheme': 'https', 'android:host': host, 'android:pathPrefix': prefix },
        })),
      },
    ]
    return mod
  })
  // NFC Manager 4.3.1 looks for compileSdk instead of Expo's compileSdkVersion and otherwise
  // requests SDK 34. Inherit the app's build settings for this library on clean builds too.
  return withProjectBuildGradle(config, (mod) => {
    if (!mod.modResults.contents.includes('// kanjo-nfc-sdk')) {
      mod.modResults.contents += `
// kanjo-nfc-sdk
subprojects { sub ->
    if (sub.name == 'react-native-nfc-manager') {
        sub.pluginManager.withPlugin('com.android.library') {
            sub.androidComponents.finalizeDsl { dsl ->
                dsl.compileSdk = rootProject.ext.compileSdkVersion
            }
        }
    }
}
`
    }
    return mod
  })
}
