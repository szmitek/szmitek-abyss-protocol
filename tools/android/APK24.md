# APK24 local demo candidate

This branch supplies a local build command for the audited #62 source
`82eebc0b8e971336449308e4f99af01e92f7f2c5`. It leaves the checked-out
application, GitHub workflows, signing configuration and releases alone.
Only a fresh temporary copy uses version code 24 and
`EXPO_PUBLIC_ARC_REVIEW_DEMO=1`. No phone, profile, model or service account
is involved. The script refuses CI execution. Do not trigger the public
repository's upload or release jobs for this private test.

## Prepare the Android project and check the embedded demo

Use a local Linux or macOS checkout containing the pinned commit, Git, tar,
Node 24 and npm. Use a private, writable temporary directory with enough
space for dependencies. The script prints its location. npm and Gradle may
need access to public dependency repositories or existing local caches.

```sh
node tools/android/apk24.mjs --prepare-only
```

This generates a fresh Expo Android project and a Hermes bundle. It checks
the generated app ID, version code and demo entry and decision labels. It
stops before Gradle and produces no APK.

## Build and verify locally

Use JDK 17, unzip and a configured Android SDK with platform 36, Build Tools
36.0.0, NDK 27.1.12297006 and CMake. Set ANDROID_HOME or ANDROID_SDK_ROOT.
The existing wrapper needs Gradle 9.3.1. No signing key argument is used.

```sh
node tools/android/apk24.mjs --compare /absolute/path/to/verified-APK23.apk
```

Use a previously verified APK23 as the reference. The command runs
`assembleRelease` in the separate project. It checks the actual APK using
aapt and apksigner, requires package `app.abyssprotocol.mobile`, version
code 24 and a non-debuggable manifest, checks the packaged demo labels,
compares signing certificate fingerprints and prints the local file path
and SHA-256. The file remains under the printed temporary directory.
There is no upload or installation step.

Without a reference, `node tools/android/apk24.mjs` checks the candidate
alone and leaves upgrade compatibility unknown. The generated release
variant uses Expo's development signing configuration. A certificate
mismatch blocks a successful comparison. Never uninstall APK23, clear
data or replace signing material to force an upgrade. Even a matching
certificate still needs an in-place upgrade test on a synthetic device.
