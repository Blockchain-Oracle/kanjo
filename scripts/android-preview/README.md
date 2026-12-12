# Kanjo Preview for USB testing

Kanjo Preview runs the current swap flow on an arm64 Android phone using the local API. The separate package `xyz.kanjo.app.preview` keeps the existing Kanjo wallet and the Expo development client intact. It has its own storage. No Metro server is needed.

1. Start the project’s local API on port 8787 with its normal development configuration. The web and help servers use ports 49317 and 49421.
2. Run `scripts/android-preview/build.command` from this checkout. It uses the generated Android project, the local Kanjo signing configuration and the Android SDK. The opt-in Gradle task writes `apps/mobile/android/app/build/outputs/apk/preview/app-preview.apk`.
3. Connect one unlocked phone over USB and authorize debugging on the phone. Run `scripts/android-preview/install.command`. It checks the package and signing certificate, installs the APK without clearing data, forwards local ports and opens SOL to TSLAx. Re-run this command after reconnecting the cable to restore the forwards.
4. Choose Mainnet in the preview to view a quote. You can change the pair or enter an amount on either side as a guest. No login or transaction is needed. The preview only has local API access while the cable and server are active.

This is a local testing package. Android wallet callbacks, public app links, NFC and launcher widgets remain with the regular app. The preview ID has no Firebase registration. Use the regular release for release-specific verification. No preview build or signing material belongs in source control.
