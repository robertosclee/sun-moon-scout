#!/bin/bash
# Adds the widget to the home screen, and checks that the background work fills it while the app is closed.
# Needs a debug build that is open on Data > Ahead > Notifications.
set -euo pipefail
out=$1; app=net.rscl.sunmoonscout
. "$(dirname "$0")/tap.sh"
adb shell input swipe 540 1700 540 300 400; sleep 2
tap "Add the widget"; sleep 3; adb exec-out screencap -p > "$out/widget-add.png"
tap "Add to home screen|Add automatically|ADD AUTOMATICALLY|Add"; sleep 3
adb shell input keyevent KEYCODE_HOME; sleep 4
adb exec-out screencap -p > "$out/widget.png"
adb shell dumpsys appwidget | grep -q "$app" || { echo "The widget was not added"; exit 1; }
adb shell am kill $app; sleep 2
[ -z "$(adb shell pidof $app)" ] || { echo "The app is still running"; exit 1; }
adb shell run-as $app rm shared_prefs/widget.xml
adb shell cmd jobscheduler run -f $app 1
for _ in $(seq 1 30); do sleep 3; adb shell run-as $app ls shared_prefs 2>/dev/null | grep -q widget.xml && break; done
adb shell run-as $app cat shared_prefs/widget.xml | grep -q "until" || { echo "The background work did not fill the widget"; adb logcat -d | grep -iE "$app|chromium" | tail -40; exit 1; }
echo "The background work filled the widget"
sleep 5; adb shell dumpsys jobscheduler | grep -A12 "$app/.BackgroundJob" | head -30 || true
