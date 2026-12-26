#!/bin/bash
# Installs an old version, offers it a newer one from a local server, taps through the update and checks the new version is on the phone.
# Both APKs must be built with -PtestUpdateUrl=http://10.0.2.2:8123/latest.json (10.0.2.2 is this computer, seen from the emulator).
set -euo pipefail
old=$1; new=$2; out=$3; app=net.rscl.sunmoonscout
. "$(dirname "$0")/tap.sh"
mkdir -p "$out"
site=$(mktemp -d); cp "$new" "$site/new.apk"
release() { # checksum
  printf '{"tag_name":"v99.0","assets":[{"name":"new.apk","size":%s,"digest":"sha256:%s","browser_download_url":"http://10.0.2.2:8123/new.apk"}]}' \
    "$(stat -c %s "$site/new.apk")" "$1" > "$site/latest.json"
}
(cd "$site" && exec python3 -m http.server 8123 >/dev/null 2>&1) & server=$!
trap 'kill $server' EXIT
version() { adb shell dumpsys package $app | grep -m1 versionName | tr -d '\r' | sed 's/.*=//'; }

adb uninstall $app >/dev/null 2>&1 || true
adb install "$old"
echo "Before: $(version)"
adb shell appops set $app REQUEST_INSTALL_PACKAGES allow
release "$(printf '0%.0s' $(seq 64))"
adb shell am start -W -n $app/.MainActivity
tap Update 60
tap "The download was damaged. Try again." 60 # a wrong checksum must stop the update
[ "$(version)" != 99.0 ]
release "$(sha256sum "$site/new.apk" | cut -d' ' -f1)"
adb shell am force-stop $app
adb shell am start -W -n $app/.MainActivity
sleep 5
adb exec-out screencap -p > "$out/update-offer.png"
tap Update 60
sleep 6
adb exec-out screencap -p > "$out/update-confirm.png"
# The app's own button has the same label as Android's, so look only at the dialog on top.
tap "(Update|UPDATE)" 60
for _ in $(seq 1 20); do [ "$(version)" = 99.0 ] && break; sleep 3; done
echo "After: $(version)"
[ "$(version)" = 99.0 ]
