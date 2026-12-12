#!/bin/zsh
# Install only the USB preview. Never uninstall an app, clear storage, or touch a production wallet.
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}/platform-tools:$PATH"
here=${0:A:h}
apk="$here/../../apps/mobile/android/app/build/outputs/apk/preview/app-preview.apk"
fail() {
  print -u2 -- "$1"
  exit 1
}
[[ -f "$apk" ]] || fail "Build the preview APK first with $here/build.command."
tools="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}/build-tools/36.0.0"
export JAVA_HOME=${JAVA_HOME:-/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home}
package=xyz.kanjo.app.preview
[[ "$("$tools/aapt" dump badging "$apk" | sed -n "s/^package: name='\([^']*\)'.*/\1/p")" == "$package" ]] || fail "Expected the separate Kanjo Preview package."
signature=$("$tools/apksigner" verify --print-certs "$apk") || fail "APK verification failed."
[[ "$signature" == *"certificate SHA-256 digest: 14e2b73373ef66db8b11176f553b3f20d9efde5c2232abaf52d0d98b87d49785"* ]] || fail "This build was not signed with Kanjo's release certificate."
command -v adb >/dev/null || fail "Android Platform Tools are required."
target=-d
# Only the explicit smoke test targets an emulator. Normal installs require a USB phone.
if [[ ${1:-} == --emulator ]]; then target=-e; fi
[[ "$(adb "$target" get-state 2>/dev/null || true)" == device ]] || fail "Connect one Android phone by USB, unlock it and allow USB debugging."
adb "$target" shell getprop ro.product.cpu.abilist | grep -q arm64-v8a || fail "This APK needs an arm64 Android phone."
curl --fail --silent --show-error --max-time 10 'http://127.0.0.1:8787/v1/stocks' >/dev/null || fail "Start the Kanjo API on port 8787."
for port in 8787 49317 49421; do
  mapping=$(adb "$target" reverse --list | awk -v key="tcp:$port" '$2 == key {print $3}')
  [[ -z "$mapping" || "$mapping" == "tcp:$port" ]] || fail "USB port $port is already used by another service."
done
adb "$target" install -r "$apk"
for port in 8787 49317 49421; do
  adb "$target" reverse "tcp:$port" "tcp:$port" >/dev/null
done
adb "$target" shell pm path "$package" | grep -q '^package:' || fail "Could not confirm the preview installation."
url='kanjo-preview:///trade?mint=So11111111111111111111111111111111111111112&counter=XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB&side=sell'
launch=$(adb "$target" shell "am start -W -S -a android.intent.action.VIEW -p $package -d '$url'")
[[ "$launch" == *"Status: ok"* ]] || fail "Kanjo Preview installed. Open it from the launcher."
print "Kanjo Preview installed. Keep USB connected to use the Mac's local API."
