# Local training candidate for Android

This adapts the local-only build helper from commit `432ff9d` to the training
branch. Use a full checkout of the reviewed commit. Only committed sources
from HEAD enter an isolated temporary copy. The helper disables the Arc
Review demo and requires the committed Android version 0.1.1 (24).
It refuses CI execution. This helper uses development signing for local
experiments only. It cannot certify a release. See the
[separate release checklist](RELEASE.md).

## Multi-session simulation

Use Node 24 after installing the project dependencies. The renderer is a
test-only dependency, kept outside the project and the app lockfile. Run
the following from the repository root with a local npm cache or access
to the public npm registry. An existing directory containing these exact
versions can also be used for `NODE_PATH`.

    renderer_dir=$(mktemp -d)
    npm install --prefix "$renderer_dir" --ignore-scripts --no-audit --no-fund react@19.2.3 react-test-renderer@19.2.3
    NODE_PATH="$renderer_dir/node_modules" node tools/android/training-flow.cjs

The script runs in its own process with in-memory synthetic snapshots,
mock native views, timers and animation frames. It mounts App and the real
store, opens Quests, submits readiness, inspects the last three sessions,
starts the workout, checks stills and playback, remounts after two sets,
finishes and opens Progress. It checks two schedules, save failure and retry,
rest days, empty states, every guide renderer and demo visibility. Network
calls fail the test. No device or saved profile is accessed. The renderer
deprecation warning is expected. This checks UI behavior and stored values.
It cannot measure physical screen layout, touch accuracy or Android storage.

## Data Vault transfer

With the same renderer and a checkout containing the full APK23 commit,
run this from the repository root in a separate Node 24 process.

    NODE_PATH="$renderer_dir/node_modules" node tools/android/vault-flow.cjs

The check mounts the APK23 and candidate apps from source, uses separate
in-memory stores, and transfers the JSON through the actual Vault code.
Only synthetic records are used. The APK23 entry is **Status → Open Data
Vault → Export Backup** after finishing a workout, with photos off. On a
fresh candidate use **Restore Player Backup → Select Backup File**, review
the counts, then **Replace Player Data**. This replaces the destination.
The test checks cancellation, corruption, stale selections, recovery,
two remounts and repeat import. It verifies the original record byte for
byte. Native storage, sharing and picking are simulated. The test does
not establish Android package coexistence or native file-provider support.

## Local checks

Use Linux or macOS, Git, tar, Node 24 and npm. A local package cache or
access to public dependency repositories may be necessary.

    node tools/android/training-apk.mjs --prepare-only

This generates the Android project and a Hermes bundle, checks application ID,
version code, the technique and save controls and the absence of the demo
entry. It stops before Gradle. No APK is produced in this mode.

## Native build

Use a private local Android build host with JDK 17, unzip, SDK platform 36,
Build Tools 36.0.0, NDK 27.1.12297006, CMake and Gradle 9.3.1 available.
Set ANDROID_HOME or ANDROID_SDK_ROOT. Supply a verified APK23 as the
reference file. No phone or signing key argument is needed.

    node tools/android/training-apk.mjs --compare /absolute/path/to/verified-APK23.apk

The helper runs assembleRelease and checks the APK package
`app.abyssprotocol.mobile`, version code, manifest, embedded controls, and
signing certificate using aapt and apksigner. The generated Expo template
uses development signing. A mismatch blocks a positive comparison. Omitting
the reference leaves upgrade compatibility unknown. There is no installation,
upload, key export, release or deployment step. Never clear data, uninstall,
or change signing material to force an update. Verify a matching candidate
with an in-place update over APK23 on a synthetic Android profile first.
