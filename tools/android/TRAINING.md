# Local training candidate for Android

This adapts the local-only build helper from commit `432ff9d` to the training
branch. Use a full checkout of the reviewed commit. Only committed sources
from HEAD enter an isolated temporary copy. The helper disables the Arc
Review demo and changes versionCode from 23 to 24 in that copy only. It
does not change the app ID, signing configuration, CI or releases. It refuses
CI execution. Do not use the public Android Preview upload workflow.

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
