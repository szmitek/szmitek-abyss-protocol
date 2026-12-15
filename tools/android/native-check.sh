#!/usr/bin/env bash
# Disposable public runner only. fd 3 is reserved for constant progress labels.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-native-65 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
package=app.abyssprotocol.smoketest

if [[ $1 == build ]]; then
  echo 'Installing locked dependencies' >&3
  npm ci --ignore-scripts --no-audit --no-fund
  export NODE_ENV=production
  echo 'Preparing standalone Android project' >&3
  node - "$package" <<'JS'
const fs = require('node:fs');
const app = JSON.parse(fs.readFileSync('app.json'));
app.expo.android.package = process.argv[2];
app.expo.android.allowBackup = false;
fs.writeFileSync('app.json', JSON.stringify(app));
JS
  EXPO_OFFLINE=1 node_modules/.bin/expo prebuild --platform android --no-install --template ./node_modules/expo/template.tgz
  cd android
  grep -q 'signingConfig signingConfigs.debug' app/build.gradle
  for version in 23 24; do
    if [[ $version == 24 ]]; then
      sed -i -E 's/^([[:space:]]*versionCode )23[[:space:]]*$/\124/' app/build.gradle
    fi
    grep -Eq "^[[:space:]]*versionCode $version[[:space:]]*$" app/build.gradle
    echo 'Compiling x86_64 candidate' >&3
    if ! ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 --max-workers=2 --no-daemon --no-scan > "$RUNNER_TEMP/gradle.log" 2>&1; then
      # Never copy raw build output to the public log.
      for cause in 'No space left' 'Could not resolve' 'Java heap space' 'daemon disappeared' 'SDK location' 'license agreements' 'Execution failed for task'; do
        if grep -qiF "$cause" "$RUNNER_TEMP/gradle.log"; then echo "$cause" >&3; fi
      done
      exit 1
    fi
    echo 'Verifying isolated package, version, embedded bundle and test signature' >&3
    apk="$RUNNER_TEMP/$version.apk"
    cp app/build/outputs/apk/release/app-release.apk "$apk"
    bt="$ANDROID_HOME/build-tools/36.0.0"
    if [[ ! -x $bt/apksigner ]]; then
      bt=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1 | xargs dirname)
    fi
    echo 'Checking application ID and version code' >&3
    "$bt/aapt2" dump badging "$apk" > "$RUNNER_TEMP/badging"
    grep -F "name='$package'" "$RUNNER_TEMP/badging" | grep -F "versionCode='$version'"
    echo 'Checking standalone bundle' >&3
    python3 - "$apk" <<'ZIP'
from zipfile import ZipFile
import sys
with ZipFile(sys.argv[1]) as apk:
    assert apk.read('assets/index.android.bundle')
ZIP
    echo 'Verifying APK signature' >&3
    "$bt/apksigner" verify --print-certs "$apk" > "$RUNNER_TEMP/certs"
    echo 'Checking unique certificate fingerprint' >&3
    grep -i 'certificate SHA-256 digest:' "$RUNNER_TEMP/certs" | grep -Eio '[0-9a-f]{64}$' | sort -u > "$RUNNER_TEMP/$version.digest"
    test "$(wc -l < "$RUNNER_TEMP/$version.digest")" -eq 1
  done
  cmp "$RUNNER_TEMP/23.digest" "$RUNNER_TEMP/24.digest"
  echo 'Two builds verified with matching test certificates' >&3
  exit 0
fi

[[ $1 == update ]]
echo 'Preparing disposable AOSP emulator' >&3
image='system-images;android-34;default;x86_64'
sdkmanager --install "$image" emulator
echo 'Creating temporary AVD' >&3
avdmanager create avd --name smoke --package "$image" --device pixel_6 <<<no
# Allow only the hosted runner user to use its own VM's accelerator.
if [[ -c /dev/kvm && ! -w /dev/kvm ]]; then
  if command -v setfacl; then
    sudo -n setfacl -m "u:$(id -un):rw" /dev/kvm
  else
    sudo -n chown "$(id -un)" /dev/kvm
  fi
fi
echo 'Checking VM acceleration' >&3
emulator -accel-check
echo 'Starting emulator' >&3
emulator -avd smoke -port 5554 -no-snapshot -no-window -no-audio -no-boot-anim -no-metrics \
  -gpu swiftshader_indirect -cores 2 -memory 3072 -camera-back none -camera-front none &
device() { adb -s emulator-5554 "$@"; }
trap 'device emu kill || true' EXIT
timeout 180 adb -s emulator-5554 wait-for-device
for attempt in {1..90}; do
  if [[ $(device shell getprop sys.boot_completed | tr -d '\r') == 1 ]]; then break; fi
  sleep 2
done
[[ $(device shell getprop sys.boot_completed | tr -d '\r') == 1 ]]
device shell wm dismiss-keyguard
device shell wm size 1080x2400
device shell wm density 340

launch() {
  device shell am force-stop "$package"
  device shell am start -W -n "$package/.MainActivity"
}
check_ui() {
  python3 - "$1" <<'PY'
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET

def adb(*args):
    return subprocess.check_output(['adb', '-s', 'emulator-5554', *args], timeout=20)

def find(label, tap=False, scroll=False):
    for _ in range(12):
        try:
            adb('shell', 'uiautomator', 'dump', '/sdcard/window.xml')
            root = ET.fromstring(adb('exec-out', 'cat', '/sdcard/window.xml'))
        except (ET.ParseError, subprocess.CalledProcessError):
            time.sleep(1)
            continue
        for node in root.iter('node'):
            info = node.attrib
            if info.get('package') != 'app.abyssprotocol.smoketest':
                continue
            fields = [info.get(k, '').upper() for k in ('text', 'content-desc')]
            if not any(label == s or s.startswith(label + ',') for s in fields):
                continue
            x, y, r, b = map(int, re.findall(r'\d+', info['bounds']))
            if scroll and (y < 90 or b > 2110):
                continue
            if tap:
                adb('shell', 'input', 'tap', str((x+r)//2), str((y+b)//2))
                time.sleep(0.6)
            return info
        if scroll:
            adb('shell', 'input', 'swipe', '520', '1770', '520', '700', '480')
        time.sleep(0.7)
    os.write(3, ('UI checkpoint failed at script line %d\n' % sys._getframe(1).f_lineno).encode())
    raise RuntimeError('Expected UI state unavailable')

if sys.argv[1] == 'create':
    find('BUILD STRENGTH', tap=True)
    for heading in ['CHOOSE YOUR OBJECTIVE', 'DECLARE CURRENT LEVEL', 'SET MISSION DURATION', 'SET WEEKLY RHYTHM']:
        find(heading)
        find('CONTINUE', tap=True)
    find('AWAKEN SYSTEM', tap=True)
    find('PAIN DURING MOVEMENT')
    time.sleep(2)
else:
    find('WELCOME, PLAYER')
    find('STATUS', tap=True)
    find('CHARACTER DATA')
    find('EDIT PROTOCOL', tap=True, scroll=True)
    selection = find('BUILD STRENGTH')
    if selection.get('checked') != 'true' and 'ACTIVE' not in selection.get('content-desc', ''):
        raise RuntimeError('Non-default selection missing')
PY
}
echo 'Installing first build and creating synthetic profile through onboarding' >&3
device install "$RUNNER_TEMP/23.apk" | grep -F Success
launch
check_ui create
echo 'Checking non-default selection after first cold start' >&3
launch
check_ui verify
echo 'Updating in place with data retained' >&3
device install -r "$RUNNER_TEMP/24.apk" | grep -F Success
device shell dumpsys package "$package" | grep -F 'versionCode=24 '
launch
check_ui verify
echo 'Checking selection after another cold start' >&3
launch
check_ui verify
echo 'Synthetic profile retained across update and restart' >&3
