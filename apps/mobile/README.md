# Kanjo for Android and iOS

Kanjo is a Solana wallet for payments and investing. The Expo and React Native app lets you follow a market in your own currency, request USDC and review a payment before you sign.

The app started from the official [Expo Kit Wallet template](https://github.com/solana-mobile/templates/tree/main/mobile/expo-kit-wallet). The [NOTICE](NOTICE) records the CLI command and template revision. The template's [Apache 2.0 license](LICENSE) is included here.

## Run on Android

Follow the [workspace setup](../../README.md#run-locally) to start the API, web wallet and help site. Verify the local API at [localhost:8787/health](http://localhost:8787/health). The example below assumes Vite on port 5173 and the help site on 3000. Use JDK 17, the Android SDK, and an arm64 device or emulator. The native wallet modules require a development build.

From the repository root, run the following with one device connected.

```sh
cd apps/mobile
adb reverse tcp:8787 tcp:8787
adb reverse tcp:5173 tcp:5173
adb reverse tcp:3000 tcp:3000
EXPO_PUBLIC_API_URL=http://localhost:8787 \
EXPO_PUBLIC_SHARE_ORIGIN=http://localhost:5173 \
EXPO_PUBLIC_KANJO_SITE_URL=http://localhost:3000 \
npx expo run:android
```

These are [public settings](.env.example). Expo includes them in the app. Keep provider keys on the API server. The API's `APP_ORIGIN` must match the wallet identity in [app.json](app.json) under `extra.appOrigin`. The share origin determines where a bill opens. If you scan from a second phone, both phones need to be able to reach the web and API addresses.

## Check the wallet flow on Android

Use a Devnet-compatible wallet app, or Fake Wallet on an emulator. **Mainnet uses real assets.** A fresh installation defaults to Mainnet for an external wallet.

1. Choose **Connect wallet** on the welcome screen. Close the drawer to reach Home. Tap the network in the top bar and select **Devnet**.
2. Choose **Connect wallet → Choose a wallet app**. Select your wallet and review the sign-in. On a certified Seeker you can also choose **Seed Vault**.
3. Choose **Add money → Devnet faucet → Drip test tokens**. Wait for test USDC and SOL. If the faucet is unavailable, the drawer links to the Circle and Solana faucets.
4. In a separate browser, open the [web wallet](../web/README.md), choose **Continue with a test wallet** and create a small USD bill under **Get paid → Friend**. Check that the recipient differs from your Android address. Copy the link.
5. On Android, choose **Pay → Paste link** or scan the QR. Confirm Devnet, the recipient, USDC amount and fees. Review the separate transaction in the wallet app. After approval, compare the receipt in **Activity** on both devices with the transaction in Explorer.

For a quick preview, **Continue with a test wallet** creates or reopens a local Devnet wallet. That option skips the external wallet handoff. Test assets have no cash value and funding depends on the server's test funds.

[Android wallet adapter and Seed Vault](src/wallets/platform.android.ts) · [Scanner](src/app/scan.tsx) · [Widgets](src/widgets) · [Payment records](../../.github/devnet.md)

## Run on iOS

Use the [simulator instructions](../site/content/docs/build/local.mdx#ios) on a Mac with Xcode and CocoaPods. iOS connects through [wallet links](src/wallets/platform.ios.ts). Available wallets depend on the network.

## Release signing

The [signing plugin](plugins/with-release-signing.js) configures Gradle during Expo prebuild. Supply `KANJO_RELEASE_STORE_FILE`, `KANJO_RELEASE_STORE_PASSWORD`, `KANJO_RELEASE_KEY_ALIAS` and `KANJO_RELEASE_KEY_PASSWORD` privately to the build process. Keep the keystore outside this checkout. Remove any local URL overrides before packaging.

From a clean checkout with dependencies installed, run the following from the repository root. Put the Android SDK build tools on your path for the final verification.

```sh
cd apps/mobile
npx expo prebuild --platform android
cd android
./gradlew :app:assembleRelease
apksigner verify --verbose --print-certs app/build/outputs/apk/release/app-release.apk
```

Match the signing certificate to the deployed app links. Check the signed APK on a fresh device without Metro or USB forwarding and repeat the external wallet flow before distribution.
