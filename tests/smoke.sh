#!/bin/bash
# Opens each view of the app on a running emulator and saves screenshots. Fails when the app crashes.
set -euo pipefail
apk=$1; out=$2; app=net.rscl.sunmoonscout
. "$(dirname "$0")/tap.sh"
mkdir -p "$out"
adb shell settings put global hide_error_dialogs 1 # a slow emulator shows "not responding" for its own system screens
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null || true
adb uninstall $app >/dev/null 2>&1 || true
adb install "$apk"
# Google Play services restarts itself shortly after the first boot, and Android then stops every app that uses it.
# Wait for that restart, or for 2.5 minutes when it does not come.
gms() { adb shell pidof com.google.android.gms.persistent || true; }
first=$(gms)
for _ in $(seq 1 30); do
  sleep 5
  now=$(gms)
  [ -z "$first" ] && first=$now
  [ -n "$now" ] && [ "$now" != "$first" ] && break
done
sleep 10
adb logcat -c
adb shell am start -W -n $app/.MainActivity
pid=$(adb shell pidof $app)
sleep 20
adb exec-out screencap -p > "$out/map.png"
adb shell pm grant $app android.permission.CAMERA
adb shell pm grant $app android.permission.POST_NOTIFICATIONS
# Back to the start of the row of pages in Data.
first_pages() { for _ in 1 2 3 4; do adb shell input swipe 200 572 950 572 250; done; sleep 1; }
shot() { sleep "${2:-8}"; adb exec-out screencap -p > "$out/$1.png"; }
tap "Map type"; shot map-types 2
tap "Dark[^\"]*"; shot map-dark
tap "Measure a distance"; sleep 1; tap "Use the pin"
adb shell input tap 700 760; shot map-measure 2
tap Close
tap "Shadow of an object"; shot map-shadow 6
tap "Show or hide the information"; sleep 1; tap "Show or hide the information"; shot map-wide 2
tap Close
tap "Sun or moon behind a building"; sleep 2; adb shell input tap 700 900; shot align-map 5
tap "Find the dates"; shot align 12
tap Map
tap "Map type"; tap "Satellite with names[^\"]*"; shot satellite-names
tap "Map type"; tap "Satellite[^\"]*"; shot satellite
tap Street; shot street
tap "3D buildings"; tap Drone; shot city 10
tap Ground; tap "Face sun"; shot city-street 3
tap Sky; shot sky
tap "Find in the sky"; sleep 2; tap "Jupiter[^\"]*"; shot sky-find 3; tap Close
tap "Look around with my phone"; shot sky-phone 5
tap "Save this date"; tap Save; shot date-saved 2
tap "Saved places and dates"; shot saved 2; tap Close
tap Data; shot data 4
for host in "celestrak.org/NORAD/elements/gp.php?CATNR=48274&FORMAT=TLE" api.wheretheiss.at/v1/satellites/25544/tles services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json; do curl -sm 20 "https://$host" | head -c 300 || true; echo; done
first_pages; tap Ahead; shot ahead 14
tap "Sunset colours"; shot ahead-sunset 3
tap "Space stations"; shot ahead-stations 3
tap "Meteor showers"; shot ahead-meteors 4
tap "Northern lights"; shot ahead-aurora 3
tap Explain; sleep 2
adb shell input swipe 900 $tapped_y 150 $tapped_y 500; sleep 2 # "Photo tools" is further along the row
tap "Photo tools"; shot photo-tools 4
tap "Sharp stars"; shot photo-stars 3
tap "Solar panels"; shot solar 14
tap "Sun at home"; tap "Garden or terrace at the pin"; shot homesun 12
tap "Sun, year"; shot sun-year 6
tap "Saved places and dates"; tap "Share this moment"; shot moment 4; tap Close
tap Charts; shot charts 5
tap Year; shot charts-year 5
tap 3D; shot charts-3d 4
tap "Turn with my phone"; sleep 3
tap Shadow; shot charts-shadow 4
tap World; shot charts-world 4
tap Eclipses
tap "Total sun"; shot eclipses 6
tap "Total solar eclipse[^\"]*"; shot eclipse 8
adb shell input swipe 540 1700 540 500 600; shot eclipse-times 4
tap "How often is it cloudy here\?"; shot eclipse-clouds 10
adb shell input swipe 540 800 540 2000 200
tap "Show on the map"; shot eclipse-map 12
tap Close
tap Live; shot live 10
tap Share; shot share 6
adb shell input keyevent KEYCODE_BACK
sleep 3
tap Settings; shot settings 4
tap "Latest release on GitHub"; shot latest-release 6
adb logcat -d | grep "START.*https://github.com/" || { echo "The release link did not open"; exit 1; }
# Same process as at the start means it never crashed. Only this app's own log counts.
[ "$(adb shell pidof $app)" = "$pid" ] || { echo "The app crashed or restarted"; adb logcat -d -b crash; exit 1; }
adb logcat -d --pid="$pid" > "$out/log.txt"
if grep -E "FATAL EXCEPTION|Renderer process .* crash|Uncaught" "$out/log.txt"; then exit 1; fi
adb shell input keyevent KEYCODE_BACK; sleep 3
adb shell am start -W -n $app/.MainActivity; sleep 3
adb shell "am start -W -n $app/.MainActivity -a android.intent.action.SEND -t text/plain --es android.intent.extra.TEXT 'Paris 48.85837,2.29448 2027-06-21T19:30Z'"; shot text-opened 6
tap Data; sleep 2; first_pages; tap Ahead; tap Notifications; sleep 3
bash "$(dirname "$0")/widget.sh" "$out"
