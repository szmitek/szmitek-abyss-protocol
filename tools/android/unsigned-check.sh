#!/usr/bin/env bash
# Disposable public runner only. fd 3 is reserved for constant progress labels.
set -Eeuo pipefail
trap 'echo "Stopped at test script line $LINENO" >&3' ERR
[[ $GITHUB_ACTIONS == true && $GITHUB_REF == refs/heads/test/android-unsigned-72 ]]
export JAVA_HOME="$JAVA_HOME_17_X64"
export PATH="$JAVA_HOME/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
package=app.abyssprotocol.training
version=24

if [[ $1 == build ]]; then
    export ANDROID_USER_HOME="$RUNNER_TEMP/android-user-$version"
    mkdir -p "$ANDROID_USER_HOME"
    export GRADLE_USER_HOME="$HOME/.gradle"
    export JAVA_TOOL_OPTIONS="-Duser.home=$ANDROID_USER_HOME"
    source_sha=ced2b6f7872b99e521077652ad752de1c41199bd
    git fetch -q --depth=1 https://github.com/szmitek/szmitek-abyss-protocol.git "$source_sha"
    test "$(git rev-parse FETCH_HEAD)" = "$source_sha"
    test "$(git rev-parse "FETCH_HEAD^{tree}")" = "418f1263a1805a1494fcb6d999d1709108308441"
    work=$(mktemp -d "$RUNNER_TEMP/native-$version.XXXXXX")
    git archive "$source_sha" -- App.tsx app.json assets expo-env.d.ts index.ts package.json package-lock.json src tsconfig.json metro.config.mjs modules tools/android/privateBuild.ts | tar -x -C "$work"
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
    echo 'Testing signing removal against the generated project' >&3
    for node_dir in "$RUNNER_TOOL_CACHE"/node/24.*/x64/bin; do
      if [[ -x $node_dir/node ]]; then export PATH="$node_dir:$PATH"; break; fi
    done
    node --experimental-strip-types --input-type=module <<'JS'
import fs from 'node:fs';
import { unsignedGradle } from '../tools/android/privateBuild.ts';
const path = 'app/build.gradle';
fs.writeFileSync(path, unsignedGradle(fs.readFileSync(path, 'utf8')));
if (!/<application\b[^>]*\bandroid:allowBackup="false"/.test(fs.readFileSync('app/src/main/AndroidManifest.xml','utf8'))) throw Error('Unexpected backup setting');
JS
    if grep -Eqi 'signingConfig|storeFile|\.keystore' app/build.gradle; then exit 1; fi
    grep -Eq "^[[:space:]]*versionCode $version[[:space:]]*$" app/build.gradle
    echo 'Compiling arm64-v8a candidate' >&3
    for attempt in 1 2 3; do
      if ./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a -Dorg.gradle.internal.http.connectionTimeout=60000 -Dorg.gradle.internal.http.socketTimeout=90000 --max-workers=2 --no-daemon --no-scan > "$RUNNER_TEMP/gradle.log" 2>&1; then break; fi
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
    apk=app/build/outputs/apk/release/app-release-unsigned.apk
    test -s "$apk"
    bt="$ANDROID_HOME/build-tools/36.0.0"
    echo 'Checking ARM64 manifest, version, backup opt-out and embedded bundle' >&3
    "$bt/aapt" dump badging "$apk" > "$RUNNER_TEMP/badging"
    grep -F "arm64-v8a" "$RUNNER_TEMP/badging"
    "$bt/aapt" dump xmltree "$apk" AndroidManifest.xml | grep -E 'android:allowBackup.*(0x0+|false)$'
    node --experimental-strip-types --input-type=module - "$RUNNER_TEMP/badging" <<'JS'
import fs from 'node:fs';
import { checkManifest } from '../tools/android/privateBuild.ts';
checkManifest(fs.readFileSync(process.argv[2], 'utf8'));
JS
    python3 - "$apk" <<'ZIP'
from zipfile import ZipFile
import sys
with ZipFile(sys.argv[1]) as apk:
    bundle = apk.read('assets/index.android.bundle')
    def present(text):
        return any(text.encode(enc) in bundle for enc in ('utf8', 'utf-16le'))
    for label in ['WORKOUT SAVED ON DEVICE','PLAY MOTION','STOP PREVIEW']:
        assert present(label)
    assert not present('TEST ANALYSIS · FICTIONAL DATA')
ZIP
    echo 'Checking absence of signatures' >&3
    result=0
    "$bt/apksigner" verify "$apk" > "$RUNNER_TEMP/check.out" 2> "$RUNNER_TEMP/check.err" || result=$?
    test "$result" -eq 1
    for reason in 'Missing META-INF/MANIFEST.MF' 'No JAR signatures' 'DOES NOT VERIFY' 'No signatures'; do
      if grep -qF "$reason" "$RUNNER_TEMP/check.err"; then echo "$reason" >&3; fi
    done
    grep -qF 'Missing META-INF/MANIFEST.MF' "$RUNNER_TEMP/check.err"
    echo 'Checking APK alignment' >&3
    "$bt/zipalign" -c -P 16 -v 4 "$apk"
    echo 'PASS unsigned ARM64 assembly, no signing or artifact upload' >&3
fi
