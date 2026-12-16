#!/usr/bin/env bash
# Disposable public runner only. fd 3 is reserved for constant progress labels.
set -Eeuo pipefail
trap 'echo "Stopped at test script line $LINENO" >&3' ERR
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-clean-72 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
package=app.abyssprotocol.training
version=24

if [[ $1 == build ]]; then
    export ANDROID_USER_HOME="$RUNNER_TEMP/android-user-$version"
    mkdir -p "$ANDROID_USER_HOME"
    export GRADLE_USER_HOME="$HOME/.gradle"
    export JAVA_TOOL_OPTIONS="-Duser.home=$ANDROID_USER_HOME"
    source_sha=108fda4a2b781fbf5ecebe088ed1ee64bba6806a
    git fetch -q --depth=1 https://github.com/szmitek/szmitek-abyss-protocol.git "$source_sha"
    test "$(git rev-parse FETCH_HEAD)" = "$source_sha"
    test "$(git rev-parse "FETCH_HEAD^{tree}")" = "51c51b049de3d240356613865c8e5433e2b28919"
    work=$(mktemp -d "$RUNNER_TEMP/native-$version.XXXXXX")
    git archive "$source_sha" -- App.tsx app.json assets expo-env.d.ts index.ts package.json package-lock.json src tsconfig.json metro.config.mjs modules | tar -x -C "$work"
    pushd "$work"
    echo 'Installing locked dependencies' >&3
    npm ci --include=dev --ignore-scripts --no-audit --no-fund
    export NODE_ENV=production
    echo 'Preparing standalone Android project' >&3
    node - "$package" "$version" <<'JS'
const fs = require('node:fs');
const app = JSON.parse(fs.readFileSync('app.json'));
if (app.expo.android.versionCode !== Number(process.argv[3]) || app.expo.android.package !== process.argv[2] ||
    app.expo.android.allowBackup !== false || app.expo.version !== '0.1.1') throw Error('Unexpected source');
JS
    EXPO_OFFLINE=1 node_modules/.bin/expo prebuild --platform android --no-install --template ./node_modules/expo/template.tgz
    cd android
    # Use AGP's automatic temporary runner debug signing, not the Expo template store.
    sed -i '/^    signingConfigs {$/,/^    }$/d' app/build.gradle
    grep -q 'signingConfig signingConfigs.debug' app/build.gradle
    if grep -q 'storeFile' app/build.gradle; then exit 1; fi
    grep -Eq "^[[:space:]]*versionCode $version[[:space:]]*$" app/build.gradle
    echo 'Compiling x86_64 candidate' >&3
    for attempt in 1 2 3; do
      if ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 -Dorg.gradle.internal.http.connectionTimeout=60000 -Dorg.gradle.internal.http.socketTimeout=90000 --max-workers=2 --no-daemon --no-scan > "$RUNNER_TEMP/gradle.log" 2>&1; then break; fi
      # Never copy raw build output to the public log.
      for cause in 'versionName' 'not defined' 'configuring project' 'Could not get unknown property' 'could not set' 'Could not create' 'could not apply' 'duplicate class' 'unresolved reference' 'ambiguity' 'type mismatch' 'cannot access' 'abyss-vault' 'only safe' 'Could not compile' 'manifest merger failed' 'No space left' 'Could not resolve' 'Java heap space' 'daemon disappeared' 'SDK location' 'license agreements' 'Execution failed for task' 'Could not GET' 'Could not HEAD' 'timed out' 'status code 429' 'too many requests' 'could not download' 'failed to read' 'could not parse' 'unknown host' 'connection reset' 'PKIX' 'SSL' 'repository' 'temporarily unavailable' 'could not find' 'unable to tunnel' 'peer not authenticated' 'not found in any' 'status code 403' 'status code 5' 'Could not find' 'Could not determine' 'Plugin' 'Included build' 'does not exist' 'node_modules' 'Maven' 'Kotlin' 'com.facebook.react.settings' 'settings.gradle' 'toolchain' 'fooJay' 'storeFile'; do
        if grep -qiF "$cause" "$RUNNER_TEMP/gradle.log"; then echo "$cause" >&3; fi
      done
      grep -Eo 'build.gradle line: [0-9]+|Task :[a-zA-Z0-9:-]+ FAILED' "$RUNNER_TEMP/gradle.log" >&3 || true
      grep -Eo 'VaultInboxModule.kt:[0-9]+(:[0-9]+)?' "$RUNNER_TEMP/gradle.log" >&3 || true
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
    popd
    unset NODE_ENV
    if grep -iqF 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c' "$RUNNER_TEMP/$version.digest"; then exit 1; fi
    echo 'Ephemeral test certificate differs from the shared Expo identity' >&3
    exit 0
fi

[[ $1 == train ]]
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

launch() {
  device shell am force-stop "$package"
  device shell am start -W -n "$package/.MainActivity"
}
# Drive only the real app UI. Keep UI text, history and reward amounts off stdout.
check_ui() {
  python3 - "$1" "$package" <<'PY'
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET
from pathlib import Path

expected = Path(os.environ['RUNNER_TEMP']) / 'synthetic-check'
package = sys.argv[2]

def mark(message):
    os.write(3, (message + '\n').encode())

def adb(*args):
    return subprocess.check_output(['adb', '-s', 'emulator-5554', *args], timeout=25)

def screen(system=False):
    for _ in range(6):
        try:
            adb('shell', 'uiautomator', 'dump', '/sdcard/window.xml')
            root = ET.fromstring(adb('exec-out', 'cat', '/sdcard/window.xml'))
            items = []
            for node in root.iter('node'):
                a = node.attrib
                if not system and a.get('package') != package:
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
    initial = None
    for attempt in range(12):
        items = screen()
        initial = next((i for i in items if re.fullmatch(r'0 / \d+ SETS', i[0])),None)
        if initial:
            break
        accept = next((i for i in items if i[0]=='ACCEPT DIRECTIVE' and
                       i[2].get('enabled')!='false' and i[1][3]-i[1][1]>35),None)
        if accept and 80 < (accept[1][1]+accept[1][3])/2 < 2170:
            mark('Tapping fully visible briefing action')
            touch(accept)
            time.sleep(1.5)
        else:
            scroll()
    assert initial is not None
    count = int(initial[0].split()[2])
    assert 0 < count < 32
    before = initial
    # A newly opened guide always starts on a still.
    show,items = find('SHOW .+', True)
    assert not any(it[0]=='PLAY MOTION' for it in items)
    touch(show)
    changed,_ = find('SHOW .+')
    assert changed[0].removesuffix(' POSITION') != show[0].removesuffix(' POSITION')
    touch(changed)
    mark('Two static phases accessible with OS motion reduced')
    adb('shell','settings','put','global','transition_animation_scale','1')
    play,_ = find('PLAY MOTION')
    # Animated SVG updates can prevent UIAutomator from reaching idle.
    # Only compare the guide region in RAM. No images or hashes leave the runner.
    def figure():
        import struct, hashlib
        data = adb('exec-out','screencap')
        width,height = struct.unpack_from('<II',data)
        assert width == 1080 and height == 2400
        end_y = play[1][1] - 42
        assert 370 < end_y < height
        # Ignore the clock, visible controls, dynamic caption and Android navigation.
        pitch = width * 4
        assert len(data) >= height * pitch
        pixels = memoryview(data)[-height*pitch:]
        return hashlib.sha256(pixels[(end_y-310)*pitch:end_y*pitch]).digest()
    def changed_pixels():
        still = figure()
        for delay in (.28, .45, .63):
            time.sleep(delay)
            if figure() != still:
                return True
        return False
    assert not changed_pixels()
    mark('Static guide remains still')
    touch(play)
    if not changed_pixels():
        # Retry only if the stopped UI still exposes Play.
        play,_ = find('PLAY MOTION')
        touch(play)
        assert changed_pixels()
    mark('Moving guide frames confirmed on the emulator')
    # Stop expands into the combined area of the two still-state buttons.
    # Reuse the last measured tap point without querying the moving SVG tree.
    touch(play)
    assert not changed_pixels()
    find('PLAY MOTION')
    find(re.escape(before[0]))
    mark('Preview toggled without changing the workout counter')
    mark('Completing prescribed sets using workout controls')
    for _ in range(80):
        items = screen()
        def match(pattern):
            return next((it for it in items if re.fullmatch(pattern, it[0]) and
                         it[2].get('enabled') != 'false' and it[1][3]-it[1][1] >= 28 and
                         60 < (it[1][1]+it[1][3])/2 < 2350), None)
        # A tap can miss a partly visible control. Only completion feedback
        # ends the workout. Compare actual recorded sets with the initial plan.
        if match('PERFECT') and any(it[0] == 'REWARD AFTER FEEDBACK' for it in items):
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
    mark('Workout save confirmed by the app')
    find('RETURN TO SYSTEM', True)
    report,_ = find(r'\+\d+ XP')
    assert reward[0] == report[0]
    total = int(report[0][1:].split()[0])
    assert 0 < total < 200
    press('RETURN TO SYSTEM')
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
    {'train': train, 'verify': verify}[sys.argv[1]]()
except Exception as error:
    trace = error.__traceback__
    while trace:
        if trace.tb_frame.f_code.co_filename == '<stdin>':
            mark('Failure at UI script line %d' % trace.tb_lineno)
        trace = trace.tb_next
    raise
PY
}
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
# Ensure the same calendar day spans completion and both restarts.
device shell settings put global auto_time_zone 0
case "$(date -u +%H)" in
  09|10|11) zone=Asia/Singapore ;;
  *) zone=Pacific/Honolulu ;;
esac
device shell cmd alarm set-timezone "$zone"
device shell getprop persist.sys.timezone | grep -F "$zone"
echo 'Same-day rehearsal scheduled away from midnight' >&3
device shell settings put global transition_animation_scale 0
if device shell pm path "$package" | grep -q '^package:'; then exit 1; fi
echo 'Clean installation on empty offline emulator' >&3
device install "$RUNNER_TEMP/24.apk" | grep -F Success
device shell dumpsys package "$package" | grep -F 'versionCode=24 '
launch
check_ui train
for pass in 1 2; do
  echo 'Checking progress and history after cold launch' >&3
  launch
  check_ui verify
done
echo 'PASS empty profile, first workout, guide, save, two restarts and one XP grant' >&3
