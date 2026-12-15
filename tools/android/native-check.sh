#!/usr/bin/env bash
# Disposable public runner only. fd 3 is reserved for constant progress labels.
set -euo pipefail
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-native-67 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
package=app.abyssprotocol.smoketest

if [[ $1 == build ]]; then
  version=24
  source_sha=95d735d1de403bc799b815b9a163f730d5b98347
  echo 'Checking out only the verified guide sources' >&3
  git fetch -q --depth=1 https://github.com/szmitek/szmitek-abyss-protocol.git "$source_sha"
  test "$(git rev-parse FETCH_HEAD)" = "$source_sha"
  test "$(git rev-parse "FETCH_HEAD^{tree}")" = "b541c325b3c7df1462f5037726971eb53945692c"
  work=$(mktemp -d "$RUNNER_TEMP/native-$version.XXXXXX")
    git archive "$source_sha" -- App.tsx app.json assets expo-env.d.ts index.ts package.json package-lock.json src tsconfig.json | tar -x -C "$work"
    if git cat-file -e "$source_sha:metro.config.mjs" 2>/dev/null; then
      git show "$source_sha:metro.config.mjs" > "$work/metro.config.mjs"
    fi
    pushd "$work"
    echo 'Installing locked dependencies' >&3
    npm ci --include=dev --ignore-scripts --no-audit --no-fund
    export NODE_ENV=production
    echo 'Preparing standalone Android project' >&3
    node - "$package" "$version" <<'JS'
const fs = require('node:fs');
const app = JSON.parse(fs.readFileSync('app.json'));
if (app.expo.android.versionCode !== 23 || app.expo.android.package !== 'app.abyssprotocol.mobile') throw Error('Unexpected source');
app.expo.android.package = process.argv[2];
app.expo.android.versionCode = Number(process.argv[3]);
app.expo.android.allowBackup = false;
fs.writeFileSync('app.json', JSON.stringify(app));
JS
    EXPO_OFFLINE=1 node_modules/.bin/expo prebuild --platform android --no-install --template ./node_modules/expo/template.tgz
    cd android
    # Use AGP's automatic temporary runner debug signing, not the Expo template store.
    sed -i '/^    signingConfigs {$/,/^    }$/d' app/build.gradle
    grep -q 'signingConfig signingConfigs.debug' app/build.gradle
    if grep -q 'storeFile' app/build.gradle; then exit 1; fi
    grep -Eq "^[[:space:]]*versionCode $version[[:space:]]*$" app/build.gradle
    echo 'Compiling x86_64 candidate' >&3
    for attempt in 1 2; do
      if ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 --max-workers=2 --no-daemon --no-scan > "$RUNNER_TEMP/gradle.log" 2>&1; then break; fi
      # Never copy raw build output to the public log.
      for cause in 'No space left' 'Could not resolve' 'Java heap space' 'daemon disappeared' 'SDK location' 'license agreements' 'Execution failed for task' 'Could not GET' 'Could not HEAD' 'timed out' 'status code 429' 'status code 403' 'status code 5' 'Could not find' 'Could not determine' 'Plugin' 'Included build' 'does not exist' 'node_modules' 'Maven' 'Kotlin' 'com.facebook.react.settings' 'settings.gradle' 'toolchain' 'fooJay' 'storeFile'; do
        if grep -qiF "$cause" "$RUNNER_TEMP/gradle.log"; then echo "$cause" >&3; fi
      done
      if [[ $attempt == 1 ]] && grep -Eiq 'Could not resolve|timed out|Could not (GET|HEAD)' "$RUNNER_TEMP/gradle.log"; then
        echo 'Waiting before single dependency retry' >&3
        sleep 30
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
  echo "Single emulator build verified" >&3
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
package = 'app.abyssprotocol.smoketest'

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
    press('DUMBBELLS.*', True)
    selected, _ = find('DUMBBELLS.*')
    assert selected[2].get('checked') == 'true' or 'ACTIVE' in selected[2].get('content-desc','')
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
    guided = set()
    checked_load = False
    effort_tapped = False
    def top():
        for _ in range(2):
            adb('shell','input','swipe','510','430','510','2070','230')
        time.sleep(1)
    def preview(title, first, second):
        # Assert both stills, playback, and a system motion preference change.
        mark('Checking a weighted exercise through the active workout')
        top()
        before,_ = find(r'\d+ / \d+ SETS')
        press('SHOW ' + second + '( POSITION)?', True)
        mark('Selected second static position')
        find('SHOW ' + first + '( POSITION)?')
        press('SHOW ' + first + '( POSITION)?')
        press('PLAY MOTION')
        find('STOP PREVIEW')
        mark('Animated preview opened')
        press('STOP PREVIEW')
        find('PLAY MOTION')
        adb('shell','settings','put','global','transition_animation_scale','0')
        time.sleep(2)
        _,still = find('SHOW ' + second + '( POSITION)?')
        assert not any(it[0]=='PLAY MOTION' for it in still)
        press('SHOW ' + second + '( POSITION)?')
        find('SHOW ' + first + '( POSITION)?')
        adb('shell','settings','put','global','transition_animation_scale','1')
        find('PLAY MOTION')
        top()
        find(re.escape(before[0]))
        guided.add(title)
        mark('Both stills, play, stop, reduced motion and unchanged set count passed')
    for turn in range(110):
        if turn in (30,65,90): mark("Checking active workout controls")
        items = screen()
        def match(pattern):
            return next((it for it in items if re.fullmatch(pattern, it[0]) and
                         it[2].get('enabled') != 'false' and it[1][3]-it[1][1] >= 28 and
                         60 < (it[1][1]+it[1][3])/2 < 2350), None)
        # A tap can miss a partly visible control. Only completion feedback
        # ends the workout. Compare actual recorded sets with the initial plan.
        if any(it[0] == 'ALL SETS LOGGED' for it in items):
            break
        # Small status text is not a touch target. Never impose button height on it.
        header = any(re.fullmatch(r'\d+ / \d+ SETS', it[0]) for it in items)
        skip = match('SKIP RECOVERY')
        timer = match(r'START \d+ SEC TIMER')
        complete = match('SET COMPLETE|COMPLETE QUEST')
        # Exercise names also appear in the next-exercise area. Use only
        # the title directly below the set counter, then verify the still.
        def guide_on_screen(name, phase):
            return (any(it[0] == name for it in items) and
                    any(re.fullmatch('SHOW ' + phase + '( POSITION)?', it[0]) for it in items))
        goblet = guide_on_screen('DUMBBELL GOBLET SQUAT','SQUAT')
        floor = guide_on_screen('DUMBBELL FLOOR PRESS','PRESS')
        weight = next((it for it in items if it[2].get('class')=='android.widget.EditText' and
                       'WEIGHT IN KILOGRAMS' in it[2].get('content-desc','').upper() and it[1][3]-it[1][1] >= 32), None)
        if not weight:
            # Some API levels expose the hint instead of the accessibility label.
            weight = next((it for it in items if it[2].get('class')=='android.widget.EditText' and
                           it[0]=='CHOOSE YOUR LOAD' and it[1][3]-it[1][1] >= 32),None)
        effort = match('PERFECT')
        if turn in (25,55,85):
            for hit,label in [(header,'At workout header'),(weight,'Load field visible'),(effort,'Effort choice visible'),(complete,'Complete action visible'),(skip,'Recovery action visible'),(timer,'Timer visible'),(match('STOP PREVIEW'),'Preview active')]:
                if hit: mark(label)
        if header and not (goblet or floor) and turn < 30:
            if any(it[0].startswith('SHOW ') for it in items): mark('Static control at title')
        if skip:
            checked_load = False
            effort_tapped = False
            touch(skip)
            top()
        elif goblet and 'squat' not in guided:
            preview('squat','STAND','SQUAT')
        elif floor and 'floor' not in guided:
            preview('floor','LOWER','PRESS')
        elif weight and not header and len(guided) < 2 and not effort_tapped and not checked_load:
            # Re-enter the title area if the keyboard or a short rest scrolled it off screen.
            top()
            checked_load = True
        elif weight and weight[2].get('enabled')!='false' and not re.fullmatch(r'\d+(\.\d+)?',weight[2].get('text','')):
            touch(weight)
            adb('shell','input','text','2')
            time.sleep(.6)
            if b'mInputShown=true' in adb('shell','dumpsys','input_method'):
                adb('shell','input','keyevent','4')
            time.sleep(.6)
        elif effort and not effort_tapped:
            touch(effort)
            effort_tapped = True
            time.sleep(.4)
        elif timer:
            touch(timer)
            time.sleep(int(timer[0].split()[1])+4)
        elif complete:
            checked_load = False
            touch(complete)
            effort_tapped = False
            if complete[0] == 'SET COMPLETE':
                # Stay near the recovery button. Go to the title after skipping.
                time.sleep(.8)
                if not any(it[0]=='SKIP RECOVERY' for it in screen()):
                    top()
            if complete[0] == 'COMPLETE QUEST':
                mark('Final set action requested')
        else:
            scroll()
    else:
        raise RuntimeError('No feedback screen')
    mark('All sets reached the feedback screen')
    mark('Submitting feedback and checking completion reward')
    reward,_ = find(r'\+\d+ XP')
    press('PERFECT')
    find('WORKOUT SAVED ON DEVICE')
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
    # Keep persistence verification independent of guide assertions.
    (expected.parent / 'preview-count').write_text(str(len(guided)))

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
    assert (expected.parent / 'preview-count').read_text() == '2'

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
echo 'Installing isolated emulator app' >&3
device install "$RUNNER_TEMP/24.apk" | grep -F Success
device shell dumpsys package "$package" | grep -F 'versionCode=24 '
device shell settings put global transition_animation_scale 1
launch
check_ui train
echo 'Checking persisted session after cold start' >&3
launch
check_ui verify
echo 'Synthetic guided workout and single XP award retained' >&3
