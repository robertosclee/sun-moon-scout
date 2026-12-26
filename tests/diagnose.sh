#!/bin/bash
set -uo pipefail
apk=$1; out=$2; app=net.rscl.sunmoonscout; mkdir -p "$out"
. "$(dirname "$0")/tap.sh"
adb shell settings put global hide_error_dialogs 1
adb logcat -G 16M
adb shell dumpsys webviewupdate | head -12
for round in 1 2 3 4 5 6; do
  adb uninstall $app >/dev/null 2>&1; adb install "$apk" >/dev/null
  s=$(date +%s)
  adb shell am start -W -n $app/.MainActivity > "$out/start$round.txt" & w=$!
  for i in $(seq 1 25); do kill -0 $w 2>/dev/null || break; sleep 1; done
  if kill -0 $w 2>/dev/null; then
    p=$(adb shell pidof $app | tr -d '\r'); echo "round $round: still starting after 25 s, pid '$p'"
    [ -n "$p" ] && adb shell "su 0 debuggerd -b $p" | sed -n '1,45p'
    adb shell uptime; adb shell top -b -n1 -m 8 | tail -9
    timeout 60 tail --pid=$w -f /dev/null; kill $w 2>/dev/null
  fi
  echo "round $round: $(grep TotalTime "$out/start$round.txt") wall $(( $(date +%s) - s )) s"
  pid=$(adb shell pidof $app)
  for tab in "Street View" Sky Satellite Map "Street View" Sky; do
    tap "$tab" 24 >/dev/null || echo "round $round: no $tab"
    sleep 2
    [ "$(adb shell pidof $app)" = "$pid" ] || { echo "round $round: process gone after $tab"; break; }
  done
done
echo "=== process events"; adb logcat -d -b events | grep -E "am_(crash|kill|anr)|am_proc_died" | grep -iE "sunmoon|webview" | tail -30
echo "=== reasons"; adb logcat -d | grep -E "Killing .*(sunmoon|webview)|Force stopping|WebViewUpdate|START u0.*HOME|crash detected" | tail -40
echo "=== crash"; adb logcat -d -b crash | tail -40
