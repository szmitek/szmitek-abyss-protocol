#!/usr/bin/env bash
# One disposable GitHub-hosted VM. Only fixed diagnostics go to fd 3.
set -Eeuo pipefail
umask 077
trap 'echo "Stopped at test script line $LINENO" >&3' ERR
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-24-to-25 ]]
[[ $GITHUB_REPOSITORY == szmitek/szmitek-abyss-protocol && $GITHUB_RUN_ATTEMPT == 1 ]]
[[ $RUNNER_ENVIRONMENT == github-hosted && $EXPO_PUBLIC_ARC_REVIEW_DEMO == 0 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
package=app.abyssprotocol.training

# Reconstruct only app inputs. Validate the paths, modes and Git blob IDs of both trees.
prepare_sources() {
  local index="$RUNNER_TEMP/app.index"
  local -a inputs=(App.tsx app.json assets expo-env.d.ts index.ts metro.config.mjs package.json package-lock.json modules src tsconfig.json)
  GIT_INDEX_FILE="$index" git read-tree HEAD
  GIT_INDEX_FILE="$index" git apply --cached --unidiff-zero --whitespace=error tools/android/update-25.patch
  candidate=$(GIT_INDEX_FILE="$index" git write-tree)
  # ced2b6f and 243346e respectively. No other local commits are needed.
  test "$(git ls-tree -r HEAD -- "${inputs[@]}" | sha256sum | cut -d' ' -f1)" = 67ebda2a9e64fe406a44ba956d4f663f3c512486873b08fd8acaf486089d517d
  test "$(git ls-tree -r "$candidate" -- "${inputs[@]}" | sha256sum | cut -d' ' -f1)" = 76b324327eadb155356e326577f0e7e316ada2e16488cf75596d5d5dadfea066
  mkdir "$RUNNER_TEMP/source-24" "$RUNNER_TEMP/source-25"
  git archive HEAD -- "${inputs[@]}" | tar -x -C "$RUNNER_TEMP/source-24"
  git archive "$candidate" -- "${inputs[@]}" | tar -x -C "$RUNNER_TEMP/source-25"
}

if [[ $1 == build ]]; then
  prepare_sources
  echo 'Exact application input trees for 24 and 25 verified' >&3
  export ANDROID_USER_HOME="$RUNNER_TEMP/isolated-android"
  mkdir "$ANDROID_USER_HOME"
  export GRADLE_USER_HOME="$RUNNER_TEMP/isolated-gradle"
  export JAVA_TOOL_OPTIONS="-Duser.home=$ANDROID_USER_HOME"
  for version in 24 25; do
    pushd "$RUNNER_TEMP/source-$version"
    if [[ $version == 24 ]]; then name=0.1.1; else name=0.1.2; fi
    node - "$package" "$version" "$name" <<'JS'
const app = require('./app.json').expo;
if (app.android.package !== process.argv[2] || app.android.versionCode !== Number(process.argv[3]) ||
    app.version !== process.argv[4] || app.android.allowBackup !== false) throw Error('Unexpected app inputs');
JS
    echo "Installing locked build dependencies for $version" >&3
    npm ci --include=dev --ignore-scripts --no-audit --no-fund
    export NODE_ENV=production
    EXPO_OFFLINE=1 node_modules/.bin/expo prebuild --platform android --no-install --template ./node_modules/expo/template.tgz
    cd android
    grep -F 'android:allowBackup="false"' app/src/main/AndroidManifest.xml
    # Use AGP's automatic temporary runner debug signing, not the Expo template store.
    sed -i '/^    signingConfigs {$/,/^    }$/d' app/build.gradle
    grep -q 'signingConfig signingConfigs.debug' app/build.gradle
    if grep -q 'storeFile' app/build.gradle; then exit 1; fi
    grep -Eq "^[[:space:]]*versionCode $version[[:space:]]*$" app/build.gradle
    echo 'Compiling x86_64 candidate' >&3
    for attempt in 1 2 3; do
      if ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 -Dorg.gradle.internal.http.connectionTimeout=60000 -Dorg.gradle.internal.http.socketTimeout=90000 --max-workers=2 --no-daemon --no-scan > "$RUNNER_TEMP/gradle.log" 2>&1; then break; fi
      # Never copy raw build output to the public log.
      for cause in 'No space left' 'Could not resolve' 'Java heap space' 'daemon disappeared' 'SDK location' 'license agreements' 'Execution failed for task' 'Could not GET' 'Could not HEAD' 'timed out' 'status code 429' 'too many requests' 'could not download' 'failed to read' 'could not parse' 'unknown host' 'connection reset' 'PKIX' 'SSL' 'repository' 'temporarily unavailable' 'could not find' 'unable to tunnel' 'peer not authenticated' 'not found in any' 'status code 403' 'status code 5' 'Could not find' 'Could not determine' 'Plugin' 'Included build' 'does not exist' 'node_modules' 'Maven' 'Kotlin' 'com.facebook.react.settings' 'settings.gradle' 'toolchain' 'fooJay' 'storeFile'; do
        if grep -qiF "$cause" "$RUNNER_TEMP/gradle.log"; then echo "$cause" >&3; fi
      done
      if [[ $attempt -lt 3 ]] && grep -Eiq 'Could not resolve|timed out|Could not (GET|HEAD)' "$RUNNER_TEMP/gradle.log"; then
        # RN's included Gradle build already targets the installed JDK 17.
        # If its optional toolchain downloader is unavailable, use the hosted JDK.
        settings=../node_modules/@react-native/gradle-plugin/settings.gradle.kts
        if grep -qiF 'foojay-resolver-convention' "$RUNNER_TEMP/gradle.log" && grep -q 'foojay-resolver-convention' "$settings"; then
          "$JAVA_HOME/bin/javac" -version | grep -q '^javac 17'
          sed -i '/^plugins { id("org.gradle.toolchains.foojay-resolver-convention").version("1.0.0") }$/d' "$settings"
          echo 'Using already installed JDK 17 without optional resolver in temporary Gradle build' >&3
        fi
        echo 'Waiting before bounded dependency retry' >&3
        sleep "$((attempt*90))"
        continue
      fi
      exit 1
    done
    echo 'Verifying isolated package, version, embedded bundle and test signature' >&3
    apk="$RUNNER_TEMP/$version.apk"
    cp app/build/outputs/apk/release/app-release.apk "$apk"
    bt="$ANDROID_HOME/build-tools/36.0.0"
    if [[ ! -x $bt/apksigner ]]; then
      bt=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1 | xargs dirname)
    fi
    echo 'Checking application ID and version code' >&3
    "$bt/aapt2" dump badging "$apk" > "$RUNNER_TEMP/badging"
    grep -F "package: name='$package' versionCode='$version' versionName='$name'" "$RUNNER_TEMP/badging"
    echo 'Checking standalone bundle' >&3
    python3 - "$apk" <<'ZIP'
from zipfile import ZipFile
import sys
with ZipFile(sys.argv[1]) as apk:
    assert any(p.startswith('lib/x86_64/') and p.endswith('.so') for p in apk.namelist())
    bundle = apk.read('assets/index.android.bundle')
    assert bundle and b'WORKOUT SAVED ON DEVICE' in bundle
    assert all('TEST ANALYSIS · FICTIONAL DATA'.encode(enc) not in bundle for enc in ('utf8', 'utf-16le'))
ZIP
    echo 'Verifying APK signature' >&3
    "$bt/apksigner" verify --print-certs "$apk" > "$RUNNER_TEMP/certs"
    echo 'Checking unique certificate fingerprint' >&3
    grep -Ei '^Signer #[0-9]+ certificate SHA-256 digest:' "$RUNNER_TEMP/certs" | grep -Eio '[0-9a-f]{64}$' > "$RUNNER_TEMP/$version.digest"
    test "$(wc -l < "$RUNNER_TEMP/$version.digest")" -eq 1
    if grep -iq 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c' "$RUNNER_TEMP/$version.digest"; then exit 1; fi
    popd
    unset NODE_ENV
  done
  cmp "$RUNNER_TEMP/24.digest" "$RUNNER_TEMP/25.digest"
  echo 'Both versions verified with the same disposable test certificate' >&3
  exit 0
fi

[[ $1 == update ]]
echo 'Preparing disposable AOSP emulator' >&3
image='system-images;android-34;default;x86_64'
sdkmanager --install "$image" emulator
echo 'Creating temporary AVD' >&3
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd"
mkdir -p "$ANDROID_AVD_HOME"
avdmanager create avd --name smoke --package "$image" --device pixel_6 --path "$ANDROID_AVD_HOME/smoke.avd" <<<no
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
# Keep the test disk small. This AVD was just created on the empty runner.
echo 'Configuring AVD storage' >&3
config="$ANDROID_AVD_HOME/smoke.avd/config.ini"
sed -i '/^disk.dataPartition.size/d' "$config"
echo 'disk.dataPartition.size=2G' >> "$config"
echo 'Locating the new AVD' >&3
emulator -list-avds | grep -Fx smoke
device() { adb -s emulator-5554 "$@"; }
adb start-server
trap 'device emu kill || true' EXIT
boot() {
  echo 'Starting emulator' >&3
  emulator -avd smoke -port 5554 -no-snapshot -no-window -noaudio -no-boot-anim \
    -gpu "$1" -cores 2 -memory 2048 -partition-size 2048 -camera-back none \
    > "$RUNNER_TEMP/boot.log" 2>&1 &
  pid=$!
  for attempt in {1..120}; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo 'Emulator process exited' >&3
      for cause in 'not enough space' 'insufficient disk' 'unknown option' 'cannot find' 'GPU emulation' 'missing' 'permission denied' 'Vulkan' 'no space left' 'unrecognized' 'KVM' 'PANIC' 'Qt platform'; do
        if grep -qiF "$cause" "$RUNNER_TEMP/boot.log"; then echo "$cause" >&3; fi
      done
      return 1
    fi
    if [[ $(timeout 6 adb -s emulator-5554 shell getprop sys.boot_completed | tr -d '\r') == 1 ]]; then
      echo 'Emulator ready' >&3
      return 0
    fi
    sleep 2
  done
  echo 'Android boot timed out' >&3
  device emu kill || kill "$pid"
  wait "$pid" || true
  return 1
}
boot swiftshader || boot off
device shell wm dismiss-keyguard
device shell wm size 1080x2400
device shell wm density 300
device shell svc power stayon true
device shell settings put system screen_off_timeout 1800000

echo 'Switching the disposable emulator to airplane mode' >&3
device shell cmd connectivity airplane-mode enable
device shell settings get global airplane_mode_on | grep -q '^1'
echo 'Turning off Wi-Fi on the disposable emulator' >&3
device shell svc wifi disable
sleep 3
if device shell ip route | grep -q '^default '; then
  echo 'Unexpected active route' >&3
  exit 1
fi
# Ensure the same calendar day spans completion, migration and both restarts.
device shell settings put global auto_time_zone 0
case "$(date -u +%H)" in
  00|01|02|03|04|05|06|07|08|09|10|11) zone=Asia/Singapore ;;
  *) zone=Pacific/Honolulu ;;
esac
device shell cmd alarm set-timezone "$zone"
device shell getprop persist.sys.timezone | grep -F "$zone"
echo 'Same-day rehearsal scheduled away from midnight' >&3
launch() {
  device shell am force-stop "$package"
  device shell am start -W -n "$package/.MainActivity"
}
# Drive only the real app UI. Keep UI text, history and reward amounts off stdout.
check_ui() {
  python3 - "$1" <<'PY'
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET
from pathlib import Path

expected = Path(os.environ['RUNNER_TEMP']) / 'synthetic-check'
package = 'app.abyssprotocol.training'

def mark(message):
    os.write(3, (message + '\n').encode())

def adb(*args):
    return subprocess.check_output(['adb', '-s', 'emulator-5554', *args], timeout=25)

def screen():
    for _ in range(6):
        try:
            adb('shell', 'uiautomator', 'dump', '/sdcard/window.xml')
            root = ET.fromstring(adb('exec-out', 'cat', '/sdcard/window.xml'))
            items = []
            for node in root.iter('node'):
                a = node.attrib
                if a.get('package') != package:
                    continue
                bounds = list(map(int, re.findall(r'\d+', a['bounds'])))
                for field in ('text', 'content-desc'):
                    label = ' '.join(a.get(field, '').upper().split())
                    if label:
                        items.append((label, bounds, a))
            if items:
                return items
        except (ET.ParseError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
            pass
        time.sleep(1)
    raise RuntimeError('App UI unavailable')

def touch(item):
    x,y,r,b = item[1]
    assert item[2].get('enabled') != 'false'
    adb('shell', 'input', 'tap', str((x+r)//2), str((y+b)//2))
    time.sleep(0.65)

def scroll():
    adb('shell', 'input', 'swipe', '515', '1670', '515', '1050', '650')
    time.sleep(0.6)

def find(pattern, move=False, tap=False):
    for attempt in range(16 if move else 6):
        items = screen()
        for item in items:
            # Only scrolling targets can be hidden by the bottom navigation.
            # Fixed onboarding actions and tabs are themselves in that region.
            if re.fullmatch(pattern, item[0]) and (not (tap and move) or 70 < (item[1][1]+item[1][3])/2 < 2180):
                if tap:
                    touch(item)
                return item, items
        if move:
            scroll()
        else:
            time.sleep(0.5)
    mark('Missing UI checkpoint at line %d' % sys._getframe(1).f_lineno)
    raise RuntimeError('Expected control missing')

def press(pattern, move=False):
    if pattern in ('QUESTS', 'STATUS', 'PROGRESS'):
        pattern += r'(?:[, ].*)?'
    find(pattern, move, True)

def status_xp():
    press('STATUS')
    item,_ = find(r'\d+ / \d+ XP', True)
    current,required = map(int, re.findall(r'\d+',item[0]))
    assert required == 200 and 0 <= current < required
    return current

def progress(total, sets):
    press('PROGRESS')
    _,items = find(str(total) + ' TOTAL XP')
    labels = [it[0] for it in items]
    mark('Checking workout and set counters')
    assert labels[labels.index('WORKOUTS')-1] == ('1' if total else '0')
    assert labels[labels.index('SETS')-1] == str(sets)
    if total:
        # WORKOUTS above counts persisted records. Android can expose one row
        # through both the accessible parent and individual Text descendants.
        # Compare the same session metadata across versions, not node counts.
        metadata = r'\d+ MIN · \d+ EXERCISES · PERFECT'
        row,_ = find('.*' + metadata + '.*', True)
        return re.search(metadata, row[0])[0]

def train():
    press('BUILD STRENGTH.*')
    press('CONTINUE')
    find('DECLARE CURRENT LEVEL')
    press('CONTINUE')
    press('10 MIN.*')
    press('CONTINUE')
    press('DAILY.*')
    press('CONTINUE')
    press('AWAKEN SYSTEM')
    mark('Checking onboarding and movement baseline')
    find('PAIN DURING MOVEMENT')
    press('SEAL PLAYER PARAMETERS', True)
    find('PLAYER CALIBRATION')
    for _ in range(5):
        press(r'◇\s*CLEAR.*', True)
    press('SEAL MOVEMENT BASELINE', True)
    find('PLAYER PROFILE')
    press('USE GENERAL PROFILE', True)
    find('WELCOME, PLAYER')
    mark('Checking zero starting balance and empty archive')
    assert status_xp() == 0
    progress(0, 0)
    press('QUESTS')
    press('SYNC DAILY READINESS', True)
    press('ENERGY: STABLE.*', True)
    press('SLEEP: GOOD.*', True)
    press('SORENESS: NONE.*', True)
    press('SYNC READINESS', True)
    mark('Starting daily quest through the briefing')
    press('BEGIN QUEST', True)
    press('ACCEPT DIRECTIVE', True)
    initial,_ = find(r'0 / \d+ SETS')
    count = int(initial[0].split()[2])
    assert 0 < count < 32
    mark('Completing prescribed sets using workout controls')
    for _ in range(80):
        items = screen()
        def match(pattern):
            return next((it for it in items if re.fullmatch(pattern, it[0]) and
                         it[2].get('enabled') != 'false' and it[1][3]-it[1][1] >= 28 and
                         60 < (it[1][1]+it[1][3])/2 < 2350), None)
        # A tap can miss a partly visible control. Only completion feedback
        # ends the workout. Compare actual recorded sets with the initial plan.
        if match('PERFECT') and any(it[0] in ('ALL SETS LOGGED', 'REWARD AFTER FEEDBACK') for it in items):
            mark('Feedback available before save')
            break
        skip = match('SKIP RECOVERY')
        timer = match(r'START \d+ SEC TIMER')
        complete = match('SET COMPLETE|COMPLETE QUEST')
        if skip:
            touch(skip)
        elif timer:
            touch(timer)
            time.sleep(int(timer[0].split()[1])+4)
        elif complete:
            touch(complete)
            if complete[0] == 'COMPLETE QUEST':
                mark('Final set action requested')
        else:
            scroll()
    else:
        raise RuntimeError('No feedback screen')
    mark('Submitting feedback and checking completion reward')
    reward,_ = find(r'\+\d+ XP')
    press('PERFECT')
    find('WORKOUT SAVED ON DEVICE')
    mark('Confirmed on-device save')
    report,_ = find(r'\+\d+ XP')
    assert reward[0] == report[0]
    total = int(report[0][1:].split()[0])
    assert 0 < total < 200
    press('RETURN TO SYSTEM', True)
    mark('Comparing reward with the balance on Status')
    assert status_xp() == total
    mark('Verifying one completed history entry and matching set count')
    row = progress(total, count)
    expected.write_text(f'{total}\n{count}\n{row}')
    time.sleep(2)

def verify():
    total,count,row = expected.read_text().splitlines()
    find('WELCOME, PLAYER')
    assert status_xp() == int(total)
    mark('Profile XP matches exactly one reward')
    assert progress(int(total), int(count)) == row
    mark('One matching history entry and unchanged sets')
    press('QUESTS')
    _,items = find('CLEARED(?:[, ].*)?', True)
    assert any(it[0].startswith('CLEARED') and it[2].get('enabled') == 'false' for it in items)
    mark('Completed quest cannot be started again')
    press('STATUS')
    find('CHARACTER DATA')
    press('EDIT PROTOCOL', True)
    selection,_ = find('BUILD STRENGTH.*')
    assert selection[2].get('checked') == 'true' or 'ACTIVE' in selection[2].get('content-desc', '')
    mark('Non-default onboarding selection retained')

try:
    if sys.argv[1] == 'train':
        train()
    else:
        verify()
except Exception as error:
    trace = error.__traceback__
    while trace:
        if trace.tb_frame.f_code.co_filename == '<stdin>':
            mark('Failure at UI script line %d' % trace.tb_lineno)
        trace = trace.tb_next
    raise
PY
}
echo 'Installing isolated baseline' >&3
test "$(device shell getprop ro.build.version.sdk | tr -d '\r')" = 34
device shell getprop | grep -E '\[ro\.(boot|kernel)\.qemu\]: \[1\]'
device install "$RUNNER_TEMP/24.apk" | grep -F Success
device shell dumpsys package "$package" | grep -F 'versionCode=24 '
device shell dumpsys package "$package" | grep -E '^ +(userId|firstInstallTime|appId)=' > "$RUNNER_TEMP/install-time"
launch
check_ui train
echo 'Checking persisted workout after baseline cold start' >&3
launch
check_ui verify
echo 'Updating in place with data retained' >&3
device install -r "$RUNNER_TEMP/25.apk" | grep -F Success
device shell dumpsys package "$package" | grep -F 'versionCode=25 '
device shell dumpsys package "$package" | grep -E '^ +(userId|firstInstallTime|appId)=' > "$RUNNER_TEMP/updated-time"
cmp "$RUNNER_TEMP/install-time" "$RUNNER_TEMP/updated-time"
launch
check_ui verify
echo 'Checking persisted workout after upgraded cold start' >&3
launch
check_ui verify
echo 'Synthetic workout and single XP award retained' >&3
