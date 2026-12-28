# Sourced by the emulator tests. tap "Text" [seconds] waits for something with that text on the screen and taps it.
tap() {
  local bounds= try x x1 y1 x2 y2
  for try in $(seq 1 $((${2:-48} / 4))); do
    # The first dumps can miss the web page, because it only reports its buttons once something asks for them.
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null || true
    adb exec-out cat /sdcard/ui.xml > "$out/ui.xml" || true
    bounds=$(grep -oE "(text|content-desc)=\"($1)\"[^>]*bounds=\"[^\"]*\"" "$out/ui.xml" | head -1 | grep -oE '\-?[0-9]+' | tail -4 | tr '\n' ' ' || true)
    if [ -n "$bounds" ]; then
      read -r x1 y1 x2 y2 <<< "$bounds"
      x=$(((x1 + x2) / 2)) tapped_y=$(((y1 + y2) / 2))
      # What is off the screen has no size. Then it is further along the row of pages in Data: look toward the end, and after that toward the start.
      if [ $x2 -gt $x1 ] && [ $x -ge 30 ] && [ $x -le 1050 ]; then break; fi
      if [ $try -le 5 ]; then adb shell input swipe 900 572 250 572 400; else adb shell input swipe 200 572 950 572 200; adb shell input swipe 200 572 950 572 200; fi
      bounds=
    fi
    sleep 3
  done
  [ -n "$bounds" ] || { echo "\"$1\" is not on the screen"; adb exec-out screencap -p > "$out/failed.png"; echo "--- crash log"; adb logcat -d -b crash | tail -40; echo "--- why apps stopped"; adb logcat -d -b events | grep -E "am_(crash|kill|proc_died|finish_activity|anr)|wm_(finish|destroy|pause)_activity" | tail -25; return 1; }
  adb shell input tap $x $tapped_y
}
