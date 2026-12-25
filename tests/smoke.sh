#!/bin/bash
# Installs the APK on a running emulator, opens each view and saves screenshots. Fails when the app crashes or draws nothing.
set -euo pipefail
apk=$1; out=$2; app=net.rscl.sunmoonscout
mkdir -p "$out"
adb shell settings put global hide_error_dialogs 1 # a slow emulator shows "not responding" for its own system screens
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null || true
adb install -r "$apk"
adb logcat -c
adb shell am start -W -n $app/.MainActivity
pid=$(adb shell pidof $app)
sleep 20
adb exec-out screencap -p > "$out/map.png"
for tab in Satellite "Street View" Sky; do
  # The first dumps can miss the web page, because it only reports its buttons once something asks for them.
  bounds=
  for _ in 1 2 3 4 5 6; do
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null || true
    adb exec-out cat /sdcard/ui.xml > "$out/ui.xml" || true
    bounds=$(grep -oE "(text|content-desc)=\"$tab\"[^>]*bounds=\"[^\"]*\"" "$out/ui.xml" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ' || true)
    [ -n "$bounds" ] && break
    sleep 3
  done
  [ -n "$bounds" ] || { echo "The $tab button is not on the screen"; head -c 6000 "$out/ui.xml"; exit 1; }
  read -r x1 y1 x2 y2 <<< "$bounds"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
  sleep 8
  adb exec-out screencap -p > "$out/$(echo "$tab" | tr 'A-Z ' 'a-z-').png"
done
# Same process as at the start means it never crashed. Only this app's own log counts.
[ "$(adb shell pidof $app)" = "$pid" ] || { echo "The app crashed or restarted"; adb logcat -d -b crash; exit 1; }
adb logcat -d --pid="$pid" > "$out/log.txt"
if grep -E "FATAL EXCEPTION|Renderer process .* crash|Uncaught" "$out/log.txt"; then exit 1; fi
