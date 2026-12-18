#!/usr/bin/env bash
# One disposable GitHub-hosted VM. Only fixed diagnostics go to fd 3.
set -Eeuo pipefail
umask 077
trap 'echo "Stopped at test script line $LINENO" >&3' ERR
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-24-25-to-26 ]]
[[ $GITHUB_REPOSITORY == szmitek/szmitek-abyss-protocol && $GITHUB_RUN_ATTEMPT == 1 ]]
[[ $RUNNER_ENVIRONMENT == github-hosted && $EXPO_PUBLIC_ARC_REVIEW_DEMO == 0 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
package=app.abyssprotocol.training

# Reconstruct only app inputs. Validate the paths, modes and Git blob IDs of all three trees.
prepare_sources() {
  local index="$RUNNER_TEMP/app.index"
  local -a inputs=(App.tsx app.json assets expo-env.d.ts index.ts metro.config.mjs package.json package-lock.json modules src tsconfig.json)
  GIT_INDEX_FILE="$index" git read-tree HEAD
  GIT_INDEX_FILE="$index" git apply --cached --unidiff-zero --whitespace=error tools/android/update-25.patch
  candidate=$(GIT_INDEX_FILE="$index" git write-tree)
  # Only the three reviewed sets of app inputs may reach the build.
  test "$(git ls-tree -r HEAD -- "${inputs[@]}" | sha256sum | cut -d' ' -f1)" = 67ebda2a9e64fe406a44ba956d4f663f3c512486873b08fd8acaf486089d517d
  test "$(git ls-tree -r "$candidate" -- "${inputs[@]}" | sha256sum | cut -d' ' -f1)" = 76b324327eadb155356e326577f0e7e316ada2e16488cf75596d5d5dadfea066
  GIT_INDEX_FILE="$index" git apply --cached --unidiff-zero --whitespace=error tools/android/update-26.patch
  final=$(GIT_INDEX_FILE="$index" git write-tree)
  test "$(git ls-tree -r "$final" -- "${inputs[@]}" | sha256sum | cut -d' ' -f1)" = b932c420260702560d37a2033f24b632291dc5762245058f3c02d91d53d88b73
  mkdir "$RUNNER_TEMP/source-26" "$RUNNER_TEMP/source-24" "$RUNNER_TEMP/source-25"
  git archive "$final" -- "${inputs[@]}" | tar -x -C "$RUNNER_TEMP/source-26"
  git archive HEAD -- "${inputs[@]}" | tar -x -C "$RUNNER_TEMP/source-24"
  git archive "$candidate" -- "${inputs[@]}" | tar -x -C "$RUNNER_TEMP/source-25"
}

# This locked RN build targets 17. Use the runner JDK before the first
# Gradle invocation, without fetching an optional JDK resolver plugin.
use_hosted_jdk() {
  local settings=node_modules/@react-native/gradle-plugin/settings.gradle.kts
  "$JAVA_HOME/bin/javac" -version 2>&1 | grep -Eq '^javac 17([.]|$)'
  echo "819ba27b5bc1d5db25b8fcb44f0b5361a8946fbba601cd9ca3a8026723719c1e  $settings" | sha256sum -c -
  sed -i '/^plugins { id("org.gradle.toolchains.foojay-resolver-convention").version("1.0.0") }$/d' "$settings"
  if grep -qi 'foojay' "$settings"; then return 1; fi
  echo 'Installed JDK 17 selected for the verified RN build' >&3
}

if [[ $1 == build ]]; then
  prepare_sources
  echo 'Exact application input trees for 24, 25 and 26 verified' >&3
  export ANDROID_USER_HOME="$RUNNER_TEMP/isolated-android"
  mkdir "$ANDROID_USER_HOME"
  export GRADLE_USER_HOME="$RUNNER_TEMP/isolated-gradle"
  export JAVA_TOOL_OPTIONS="-Duser.home=$ANDROID_USER_HOME"
  for version in 24 25 26; do
    pushd "$RUNNER_TEMP/source-$version"
    if [[ $version == 24 ]]; then name=0.1.1; elif [[ $version == 25 ]]; then name=0.1.2; else name=0.1.3; fi
    node - "$package" "$version" "$name" <<'JS'
const app = require('./app.json').expo;
if (app.android.package !== process.argv[2] || app.android.versionCode !== Number(process.argv[3]) ||
    app.version !== process.argv[4] || app.android.allowBackup !== false) throw Error('Unexpected app inputs');
JS
    echo "Installing locked build dependencies for $version" >&3
    npm ci --include=dev --ignore-scripts --no-audit --no-fund
    use_hosted_jdk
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
    if ! ./gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64 -Dorg.gradle.internal.http.connectionTimeout=60000 -Dorg.gradle.internal.http.socketTimeout=90000 --max-workers=2 --no-daemon --no-scan > "$RUNNER_TEMP/gradle.log" 2>&1; then
      # Never copy raw build output to the public log.
      for cause in 'No space left' 'Could not resolve' 'Java heap space' 'daemon disappeared' 'SDK location' 'license agreements' 'Execution failed for task' 'Could not GET' 'Could not HEAD' 'timed out' 'status code 429' 'too many requests' 'could not download' 'failed to read' 'could not parse' 'unknown host' 'connection reset' 'PKIX' 'SSL' 'repository' 'temporarily unavailable' 'could not find' 'unable to tunnel' 'peer not authenticated' 'not found in any' 'status code 403' 'status code 5' 'Could not find' 'Could not determine' 'Plugin' 'Included build' 'does not exist' 'node_modules' 'Maven' 'Kotlin' 'com.facebook.react.settings' 'settings.gradle' 'toolchain' 'fooJay' 'storeFile'; do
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
    grep -F "package: name='$package' versionCode='$version' versionName='$name'" "$RUNNER_TEMP/badging"
    echo 'Checking standalone bundle' >&3
    python3 - "$apk" "$version" <<'ZIP'
from zipfile import ZipFile
import sys
with ZipFile(sys.argv[1]) as apk:
    assert {p.split('/')[1] for p in apk.namelist() if p.startswith('lib/') and p.endswith('.so')} == {'x86_64'}
    bundle = apk.read('assets/index.android.bundle')
    assert bundle and b'WORKOUT SAVED ON DEVICE' in bundle
    if sys.argv[2] == '26':
        assert b'VIEW TECHNIQUE' in bundle and b'BACK TO PLAN' in bundle
    assert all('TEST ANALYSIS · FICTIONAL DATA'.encode(enc) not in bundle for enc in ('utf8', 'utf-16le'))
ZIP
    echo 'Verifying APK signature' >&3
    "$bt/apksigner" verify --print-certs "$apk" > "$RUNNER_TEMP/certs"
    echo 'Checking unique certificate fingerprint' >&3
    grep -Ei '^Signer #[0-9]+ certificate SHA-256 digest:' "$RUNNER_TEMP/certs" | grep -Eio '[0-9a-f]{64}$' > "$RUNNER_TEMP/$version.digest"
    test "$(wc -l < "$RUNNER_TEMP/$version.digest")" -eq 1
    if grep -iq 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c' "$RUNNER_TEMP/$version.digest"; then exit 1; fi
    sha256sum "$apk" | cut -d' ' -f1 > "$RUNNER_TEMP/$version.sha256"
    popd
    # Discard this job's generated source copy and build intermediates.
    python3 - "$RUNNER_TEMP/source-$version" <<'CLEAN'
import os, shutil, sys
from pathlib import Path
p = Path(sys.argv[1])
assert p.name in ('source-24','source-25','source-26') and p.parent == Path(os.environ['RUNNER_TEMP'])
shutil.rmtree(p)
CLEAN
    unset NODE_ENV
  done
  cmp "$RUNNER_TEMP/24.digest" "$RUNNER_TEMP/25.digest"
  cmp "$RUNNER_TEMP/24.digest" "$RUNNER_TEMP/26.digest"
  echo 'Three versions verified with the same disposable test certificate' >&3
  unset ANDROID_USER_HOME JAVA_TOOL_OPTIONS
  sdkmanager --install 'system-images;android-34;default;x86_64' emulator
  exit 0
fi

[[ $1 == 24 || $1 == 25 ]]
export ANDROID_AVD_HOME="$RUNNER_TEMP/avd-$1"
avd="smoke$1"
echo 'Preparing disposable AOSP emulator' >&3
image='system-images;android-34;default;x86_64'
echo 'Creating temporary AVD' >&3
mkdir "$ANDROID_AVD_HOME"
avdmanager create avd --name "$avd" --package "$image" --device pixel_6 --path "$ANDROID_AVD_HOME/$avd.avd" <<<no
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
config="$ANDROID_AVD_HOME/$avd.avd/config.ini"
sed -i '/^disk.dataPartition.size/d' "$config"
echo 'disk.dataPartition.size=2G' >> "$config"
echo 'Locating the new AVD' >&3
emulator -list-avds | grep -Fx "$avd"
device() { adb -s emulator-5554 "$@"; }
adb start-server
cleanup() {
  trap - ERR
  set +e
  timeout 5 adb -s emulator-5554 emu kill
  if [[ -n ${pid:-} ]]; then
    for _ in {1..20}; do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill "$pid" 2>/dev/null || true
    wait "$pid" || true
  fi
  adb kill-server || true
  if [[ $ANDROID_AVD_HOME == "$RUNNER_TEMP/avd-24" || $ANDROID_AVD_HOME == "$RUNNER_TEMP/avd-25" ]]; then
    avdmanager delete avd --name "$avd" || true
  fi
}
trap cleanup EXIT
boot() {
  echo 'Starting emulator' >&3
  emulator -avd "$avd" -no-metrics -port 5554 -no-snapshot -no-window -noaudio -no-boot-anim \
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
boot swiftshader
python3 -I -B tools/android/update-26.py "$1"
