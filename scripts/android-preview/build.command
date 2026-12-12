#!/bin/zsh
# Build a side-by-side arm64 APK with the current JS embedded. USB connects only the API, web links and help.
set -eu
here=${0:A:h}
cd "$here/../../apps/mobile/android"
export ANDROID_HOME=${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}
export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}
export KANJO_RELEASE_STORE_FILE=${KANJO_RELEASE_STORE_FILE:-$HOME/.secrets/kanjo/kanjo-release.keystore}
if [[ -z "${KANJO_RELEASE_STORE_PASSWORD:-}" ]]; then
  set -a
  source "$HOME/.secrets/kanjo/release-keystore.env"
  set +a
fi
export NODE_ENV=production
export EXPO_PUBLIC_API_URL=http://127.0.0.1:8787
export EXPO_PUBLIC_SHARE_ORIGIN=http://127.0.0.1:49317
export EXPO_PUBLIC_KANJO_SITE_URL=http://127.0.0.1:49421
./gradlew -I "$here/preview.gradle" :app:assemblePreview -PreactNativeArchitectures=arm64-v8a --max-workers=2
