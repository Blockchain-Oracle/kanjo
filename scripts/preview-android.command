#!/bin/zsh
# Open an installed Kanjo development client against the local preview.
# Restarts only the local preview so Expo loads the current bundle.
# With no argument, select only a single authorized physical Android phone.
set -eu
export PATH="/opt/homebrew/bin:/usr/local/bin:${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}/platform-tools:$PATH"
die() {
  print -u2 -- "$1"
  exit 1
}
command -v adb >/dev/null || die "Install Android SDK platform tools first."
device=${1:-}
if [[ -z "$device" ]]; then
  device=$(adb devices | awk '$2 == "device" && $1 !~ /^emulator-/ { count++; serial=$1 } END { if (count == 1) print serial }')
  [[ -n "$device" ]] || die "Connect one Android phone by USB and allow debugging for this Mac."
fi
client=xyz.kanjo.app.local
adb -s "$device" shell pm path "$client" | grep -q '^package:' || die "This device needs the Kanjo local development build."
curl -fsS --max-time 4 http://127.0.0.1:8082/status | grep -q 'packager-status:running' || die "Start Kanjo Metro on port 8082 first."
curl -fsS --max-time 10 http://127.0.0.1:8787/v1/rwa/tesla >/dev/null || die "Check the local Kanjo API on port 8787."
for port in 8082 8787 49317 49421; do
  adb -s "$device" reverse "tcp:$port" "tcp:$port" >/dev/null
done
adb -s "$device" shell am start -S -W --user 0 -a android.intent.action.VIEW \
  -d 'kanjo://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8082' -p "$client"
