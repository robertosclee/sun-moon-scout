# Sourced by the emulator tests. tap "Text" [seconds] waits for something with that text on the screen and taps it.
tap() {
  local bounds= x1 y1 x2 y2
  for _ in $(seq 1 $((${2:-24} / 4))); do
    # The first dumps can miss the web page, because it only reports its buttons once something asks for them.
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null || true
    adb exec-out cat /sdcard/ui.xml > "$out/ui.xml" || true
    bounds=$(grep -oE "(text|content-desc)=\"($1)\"[^>]*bounds=\"[^\"]*\"" "$out/ui.xml" | head -1 | grep -oE '[0-9]+' | tail -4 | tr '\n' ' ' || true)
    [ -n "$bounds" ] && break
    sleep 3
  done
  [ -n "$bounds" ] || { echo "\"$1\" is not on the screen"; adb exec-out screencap -p > "$out/failed.png"; echo "--- crash log"; adb logcat -d -b crash | tail -40; echo "--- why apps stopped"; adb logcat -d -b events | grep -E "am_(crash|kill|proc_died|finish_activity|anr)|wm_(finish|destroy|pause)_activity" | tail -25; return 1; }
  read -r x1 y1 x2 y2 <<< "$bounds"
  tapped_y=$(((y1 + y2) / 2))
  adb shell input tap $(((x1 + x2) / 2)) $tapped_y
}
