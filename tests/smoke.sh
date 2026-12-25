#!/bin/bash
# Installs the APK on a running emulator, opens each view and saves screenshots. Fails when the app crashes or draws nothing.
set -euo pipefail
apk=$1; out=$2; app=net.rscl.sunmoonscout
mkdir -p "$out"
adb install -r "$apk"
adb logcat -c
adb shell am start -W -n $app/.MainActivity
sleep 20
adb exec-out screencap -p > "$out/map.png"
for tab in Satellite "Street View" Sky; do
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null
  bounds=$(adb exec-out cat /sdcard/ui.xml | grep -oE "text=\"$tab\"[^>]*bounds=\"[^\"]*\"" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ')
  [ -n "$bounds" ] || { echo "The $tab button is not on the screen"; adb logcat -d | tail -100; exit 1; }
  read -r x1 y1 x2 y2 <<< "$bounds"
  adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2))
  sleep 8
  adb exec-out screencap -p > "$out/$(echo "$tab" | tr 'A-Z ' 'a-z-').png"
done
adb logcat -d > "$out/log.txt"
if grep -E "FATAL EXCEPTION|Renderer process .* crash|Uncaught" "$out/log.txt"; then exit 1; fi
adb shell pidof $app
