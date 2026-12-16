#!/usr/bin/env bash
# Disposable public runner only. fd 3 is reserved for constant progress labels.
set -Eeuo pipefail
trap 'echo "Stopped at test script line $LINENO" >&3' ERR
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-vault-70 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
old=app.abyssprotocol.vaultfixture23
new=app.abyssprotocol.vaultfixture24

if [[ $1 == build ]]; then
  for version in 23 24; do
    package="app.abyssprotocol.vaultfixture$version"
    export ANDROID_USER_HOME="$RUNNER_TEMP/android-user-$version"
    mkdir -p "$ANDROID_USER_HOME"
    export GRADLE_USER_HOME="$HOME/.gradle"
    export JAVA_TOOL_OPTIONS="-Duser.home=$ANDROID_USER_HOME"
    if [[ $version == 23 ]]; then
      echo 'Building isolated APK23 sources from PR 59' >&3
      source_sha=9e34192a145f57029fa4aa165b13bd82b154ff2e
    else
      echo 'Building isolated integrated training candidate' >&3
      source_sha=9e24a006fcad12f3449b4f4ccc4a7527fdecbe76
    fi
    git fetch -q --depth=1 https://github.com/szmitek/szmitek-abyss-protocol.git "$source_sha"
    test "$(git rev-parse FETCH_HEAD)" = "$source_sha"
    if [[ $version == 24 ]]; then
      test "$(git rev-parse "FETCH_HEAD^{tree}")" = "c84c9c9120eee45fc6381c3fb52904de1c8979bd"
    fi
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
if (app.expo.android.versionCode !== Number(process.argv[3]) || app.expo.android.package !== 'app.abyssprotocol.mobile') throw Error('Unexpected source');
app.expo.android.package = process.argv[2];
app.expo.name = 'Vault Fixture ' + process.argv[3];
app.expo.android.allowBackup = false;
fs.writeFileSync('app.json', JSON.stringify(app));
JS
    EXPO_OFFLINE=1 node_modules/.bin/expo prebuild --platform android --no-install --template ./node_modules/expo/template.tgz
    cd android
    # AOSP may ship no local Save target for ACTION_SEND. Simulate only that
    # receiver, in the second test package. No app storage or extra permissions.
    if [[ $version == 24 ]]; then
      python3 - <<'MANIFEST'
from pathlib import Path
p = Path("app/src/main/AndroidManifest.xml")
s = p.read_text()
assert s.count("</application>") == 1
p.write_text(s.replace("</application>", """
    <activity android:name=".LocalSave" android:label="Local Vault Save"
        android:exported="true" android:taskAffinity="" android:excludeFromRecents="true"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">
      <intent-filter android:label="Local Vault Save">
        <action android:name="android.intent.action.SEND"/>
        <category android:name="android.intent.category.DEFAULT"/>
        <data android:mimeType="application/json"/>
      </intent-filter>
    </activity>
  </application>"""))
MANIFEST
      dir=app/src/main/java/app/abyssprotocol/vaultfixture24
      mkdir -p "$dir"
      cat > "$dir/LocalSave.java" <<'JAVA'
package app.abyssprotocol.vaultfixture24;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import java.io.InputStream;
import java.io.OutputStream;
public final class LocalSave extends Activity {
    private Uri source;
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        source = getIntent().getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        if (!Intent.ACTION_SEND.equals(getIntent().getAction()) || source == null ||
            !"content".equals(source.getScheme()) ||
            !"app.abyssprotocol.vaultfixture23.SharingFileProvider".equals(source.getAuthority())) {
            finish();
            return;
        }
        if (state == null) {
            Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                .putExtra(Intent.EXTRA_TITLE, "VaultTransfer.json")
                .putExtra(DocumentsContract.EXTRA_INITIAL_URI,
                    DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Download"));
            startActivityForResult(create, 31);
        }
    }
    @Override protected void onActivityResult(int req, int result, Intent intent) {
        super.onActivityResult(req, result, intent);
        Uri dest = intent == null ? null : intent.getData();
        if (req == 31 && result == RESULT_OK && dest != null && "content".equals(dest.getScheme()) &&
            ("com.android.externalstorage.documents".equals(dest.getAuthority()) ||
             "com.android.providers.downloads.documents".equals(dest.getAuthority()))) {
            try (InputStream in = getContentResolver().openInputStream(source);
                 OutputStream out = getContentResolver().openOutputStream(dest)) {
                byte[] buf = new byte[8192];
                int n, size = 0;
                while ((n = in.read(buf)) != -1 && (size += n) <= 1024 * 1024) {
                    out.write(buf, 0, n);
                }
            } catch (Exception ignored) { /* Missing or invalid output fails subsequent picker and validation checks. */ }
        }
        finish();
    }
}
JAVA
    fi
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
  done
  if cmp -s "$RUNNER_TEMP/23.digest" "$RUNNER_TEMP/24.digest"; then
    echo 'Unexpected shared debug identity' >&3
    exit 1
  fi
  echo 'Two temporary IDs and distinct runner-only test certificates verified' >&3
  exit 0
fi

[[ $1 == transfer ]]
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
        if match('PERFECT') and any(it[0] == 'ENERGY ACQUIRED' for it in items):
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

def document_ui(item):
    return item[2].get('package') in ('com.android.documentsui','com.google.android.documentsui')

def choose_save():
    mark('Checking Android share sheet for the local test receiver')
    for attempt in range(10):
        items = screen(True)
        if any(document_ui(i) for i in items):
            break
        target = next((i for i in items if re.search(r'\b(LOCAL VAULT SAVE|VAULT FIXTURE 24)\b', i[0])
                       and i[2].get('package') in ('android','com.android.intentresolver','com.android.systemui')),None)
        if target:
            touch(target)
            mark('Granted content URI via Android share target')
            time.sleep(1)
        elif attempt in (2,5):
            scroll()
        else:
            time.sleep(0.6)
    else:
        raise RuntimeError('No local target or create dialog')
    mark('Android CREATE_DOCUMENT opened')
    for attempt in range(6):
        items = [i for i in screen(True) if document_ui(i)]
        if any(i[0]=='DOWNLOADS' for i in items):
            mark('Confirmed local Downloads destination')
        save = next((i for i in items if i[0]=='SAVE' and i[2].get('enabled')!='false'),None)
        if save:
            touch(save)
            mark('Saved through the Android document dialog')
            break
        if attempt == 2:
            adb('shell','input','keyevent','KEYCODE_BACK')
        time.sleep(0.5)
    else:
        raise RuntimeError('No Save action')
    time.sleep(2)
    # Only verify the presence/size of the user-selected local file. Never read its contents via adb.
    for attempt in range(5):
        try:
            adb('shell','test','-s','/sdcard/Download/VaultTransfer.json')
            break
        except subprocess.CalledProcessError:
            time.sleep(1)
    else:
        raise RuntimeError('No local file after Android save')
    mark('Nonempty JSON confirmed in emulator Downloads')

def export_file():
    find('WELCOME, PLAYER')
    press('STATUS')
    press('OPEN DATA VAULT',True)
    find('EXPORT PLAYER DATA',True)
    toggle,_ = find('.*INCLUDE PRIVATE POSTURE PHOTOS IN BACKUP.*',True)
    assert toggle[2].get('checked') == 'false'
    mark('APK23 Data Vault opened with photos off')
    press('EXPORT BACKUP',True)
    choose_save()

def select_file():
    mark('Opening system picker through Select Backup File')
    press('SELECT BACKUP FILE',True)
    touched = False
    for attempt in range(18):
        visible = screen(True)
        if touched and any(i[2].get('package') == package for i in visible):
            mark('Android picker returned to candidate after file selection')
            return
        items = [i for i in visible if document_ui(i)]
        if not items:
            if any(i[2].get('package')=='android' for i in visible):
                mark('System dialog present outside DocumentsUI')
            time.sleep(1)
            continue
        if attempt == 0:
            mark('System document picker visible')
        # Some picker layouts require a separate confirmation.
        confirm = next((i for i in items if i[0] in ('OPEN','SELECT','OK','DONE')
                        and i[2].get('enabled') == 'true' and
                        (i[2].get('clickable') == 'true' or 'Button' in i[2].get('class',''))),None)
        if touched and confirm:
            mark('Confirming the selected document in DocumentsUI')
            touch(confirm)
            time.sleep(1)
            continue
        matches = [i for i in items if 'VAULTTRANSFER' in i[0] and i[2].get('enabled') != 'false']
        # Avoid thumbnail toggles. Prefer actual titles to whole-card accessibility labels.
        matches.sort(key=lambda i: ('title' not in i[2].get('resource-id',''), len(i[0])))
        if matches and attempt not in (4,5,11,12):
            target = matches[0]
            x,y,r,b = target[1]
            if attempt in (2,8,14) and target[2].get('focused')=='true':
                mark('Opening focused backup via Enter')
                adb('shell','input','keyevent','KEYCODE_ENTER')
            elif attempt in (3,9,15):
                mark('Activating local file title via double tap')
                tx,ty = str((x+r)//2),str((y+b)//2)
                adb('shell','input','tap',tx,ty,';','input','tap',tx,ty)
            else:
                mark('Tapping local backup title in Android picker')
                touch(target)
            touched = True
            time.sleep(1)
            continue
        if attempt in (1,4,11):
            drawer = next((i for i in items if i[0] in ('SHOW ROOTS','OPEN NAVIGATION DRAWER','SHOW NAVIGATION DRAWER')),None)
            if drawer:
                touch(drawer)
        if attempt in (2,5,12):
            folder = next((i for i in items if i[0]=='DOWNLOADS'),None)
            if folder:
                touch(folder)
        time.sleep(0.6)
    raise RuntimeError('Local picker has not returned a document')

def restore():
    press('RESTORE PLAYER BACKUP')
    mark('Candidate onboarding opened real Data Vault restore')
    select_file()
    find('VALIDATED BACKUP',True)
    find(r'1 WORKOUT RECORDS · \d+ ARCS · 0 PHOTOS', True)
    mark('Preview validated one workout without photos')
    press('REPLACE PLAYER DATA', True)
    find('PLAYER RESTORED.*',True)
    mark('Restore accepted')
    press('RETURN TO SYSTEM',True)
    verify()

try:
    {'train': train, 'verify': verify, 'export': export_file, 'restore': restore}[sys.argv[1]]()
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
echo 'Offline emulator. Checking stock handlers for JSON shares' >&3
device shell cmd package query-activities --brief -a android.intent.action.SEND -t application/json > "$RUNNER_TEMP/stock" || echo 'Stock handler query returned no matches' >&3
if grep -qi 'documentsui' "$RUNNER_TEMP/stock"; then
  echo 'Stock file manager advertises JSON sharing' >&3
else
  echo 'No DocumentsUI share target advertised. Test-only local Save receiver provided' >&3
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
echo 'Installing disposable APK23 package' >&3
device install "$RUNNER_TEMP/23.apk" | grep -F Success
echo 'Installing disposable candidate package' >&3
device install "$RUNNER_TEMP/24.apk" | grep -F Success
installed() {
  device shell dumpsys package "$old" | grep -F 'versionCode=23 '
  device shell dumpsys package "$new" | grep -F 'versionCode=24 '
}
installed
echo 'Two separate packages installed together' >&3
package=$old
launch
check_ui train
echo 'Verifying saved baseline after restart' >&3
launch
check_ui verify
echo 'Opening baseline to export' >&3
launch
check_ui export
package=$new
launch
migration=0
check_ui restore || migration=1
echo 'Checking restored candidate after process restart' >&3
launch
check_ui verify || migration=1
echo 'Checking original installation after migration and process restart' >&3
package=$old
launch
check_ui verify
installed
device shell test -s /sdcard/Download/VaultTransfer.json
test "$migration" = 0
echo 'PASS local vault migration, two cold launches, matching history, sets, XP and selection' >&3
