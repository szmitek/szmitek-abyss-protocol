# Local training candidate for Android

Android 0.1.1 (24) starts independently under `app.abyssprotocol.training`.
On a new installation choose a goal and complete calibration. Skip Restore
to start with zero workouts. Open Quests, sync readiness, review the plan,
accept, use the guide, log every set and submit feedback. Wait for
**Workout saved on device** and check Progress after reopening the app.

The local helper uses only committed app inputs from HEAD in a temporary
copy, disables the Arc Review demo, and refuses CI execution. It has no
signing or delivery command. See the [private checklist](RELEASE.md).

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
Vault → Export Backup** after finishing a workout, with photos off.
Choose **Abyss · Review backup** in Android Share. Verify the export date
and counts, then explicitly choose **Replace Player Data** or **Cancel
Restore**. This replaces the destination only on confirmation. To use a
previously saved local file instead, open **Restore Player Backup → Select
Backup File** on a fresh candidate or use the Vault under Status.
The test checks cancellation, corruption, stale selections, recovery,
two remounts and repeat import. It verifies the original record byte for
byte. Native storage, sharing and picking are simulated. The test does
not establish Android package coexistence or native file-provider support.

### Android direct receiver

The Android-only local Expo module accepts one temporary read grant for
the APK23 FileProvider export path. It checks file length before allocation,
reads at most 24 MiB plus an end check and requires strict UTF-8. A one-shot
in-memory handoff enters the existing Vault checksum and schema checks.
It creates no intermediate file and requests no storage permissions. The
provider name and checksum cannot establish authenticity. Only accept a
backup you just exported yourself. A new delivery invalidates any older
preview, including when the new one fails. Shares during an active workout
or restore are discarded. Finish that operation and export again.

The receiver keeps the original APK23 sender authority. It refuses
self-shares. Never merge test IDs or fault injection into an app build.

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
Set ANDROID_HOME or ANDROID_SDK_ROOT. Use a clean account without
signing credentials, Gradle init scripts or injected signing properties.
Dependencies may require network access on the build host. Use a trusted
checkout and supply the independently reviewed full commit SHA.

    node tools/android/training-apk.mjs --unsigned "$reviewed_sha"

The helper removes the locked Expo template's signing configuration
in a temporary project before Gradle runs. It checks the unsigned release
output with aapt and apksigner, checks the embedded controls and prints
its SHA-256. Never install or distribute this intermediate file. A template
change, unexpected signature or ambiguous tool result requires review.
Only the [private checklist](RELEASE.md#private-clean-installation) covers
later owner-controlled signing and verification. Use 64 hexadecimal
characters without separators for the approved certificate SHA-256.
