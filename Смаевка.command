#!/bin/bash
set -e
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
adb="$sdk/platform-tools/adb"
export ANDROID_SERIAL=emulator-5570
if ! "$adb" devices | grep -q "^$ANDROID_SERIAL[[:space:]]"; then
  echo 'Запускаю «Смаевку»…'
  nohup "$sdk/emulator/emulator" -avd Kachalka -port 5570 -gpu host -memory 4096 -no-boot-anim -no-audio </dev/null >private/emulator.log 2>&1 &
  disown
fi
echo 'Жду загрузки Android…'
for ((i=0;i<120;i++)); do
  if [[ "$("$adb" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then break; fi
  sleep 1
done
if [[ $i == 120 ]] || ! "$adb" emu avd name | tr -d '\r' | grep -qx Kachalka; then
  echo 'Эмулятор Kachalka не запустился или порт 5570 занят.'
  exit 1
fi
installed=$("$adb" shell dumpsys package app.kachalka.log | sed -n 's/.*versionCode=\([0-9]*\).*/\1/p' | head -1)
if [[ -z "$installed" || "$installed" -lt 4 ]]; then
  "$adb" install --no-incremental -r private/Smaevka.apk
  if [[ -z "$installed" && -f private/history.json ]]; then
    "$adb" push private/history.json /sdcard/Download/history.json
  fi
fi
"$adb" shell input keyevent KEYCODE_WAKEUP
"$adb" shell wm dismiss-keyguard
"$adb" shell am start -W -n app.kachalka.log/.MainActivity
