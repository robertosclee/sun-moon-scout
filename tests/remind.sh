#!/bin/bash
# Checks that a notification for a saved date comes on time after an update of the app, which sets the alarms the same way as a restart.
# Needs a debug build that has been opened before.
set -euo pipefail
apk=$1; out=$2; app=net.rscl.sunmoonscout
now=$(adb shell date +%s | tr -d '\r'); at=$(((now + 75) * 1000)); until=$(((now + 3600) * 1000))
adb shell pm grant $app android.permission.POST_NOTIFICATIONS
item="{&quot;at&quot;:$at,&quot;until&quot;:$until,&quot;key&quot;:&quot;test&quot;,&quot;title&quot;:&quot;Reminder test&quot;,&quot;text&quot;:&quot;In 1 hour&quot;}"
adb shell am start -W -n $app/.MainActivity
sleep 15
adb shell input keyevent KEYCODE_HOME
sleep 2
printf '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<map><string name="list">[%s]</string></map>\n' "$item" | adb shell "run-as $app sh -c 'mkdir -p shared_prefs; cat > shared_prefs/reminders.xml'"
adb install -r "$apk" # stops the app, so it reads the new list
sleep 10
adb shell dumpsys alarm | grep -A3 "$app" | head -8 || true
shown() { adb shell dumpsys notification --noredact | grep -c "Reminder test" || true; }
[ "$(shown)" = 0 ] || { echo "The notification came too early"; exit 1; }
for _ in $(seq 1 40); do [ "$(shown)" != 0 ] && break; sleep 3; done
late=$(($(adb shell date +%s | tr -d '\r') - at / 1000))
[ "$(shown)" != 0 ] || { echo "No notification"; adb logcat -d | grep -i "$app" | tail -30; exit 1; }
echo "The notification came, seen $late seconds after its time"
[ $late -lt 30 ]
adb shell cmd statusbar expand-notifications; sleep 3
adb exec-out screencap -p > "$out/reminder.png"
adb shell cmd statusbar collapse
