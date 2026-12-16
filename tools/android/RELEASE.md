# Android release checklist

## Merge safety

The [APK23 job](https://github.com/szmitek/szmitek-abyss-protocol/actions/runs/44146934265/job/134264599346)
on main commit `9e34192a145f57029fa4aa165b13bd82b154ff2e` ran Expo prebuild,
Gradle assembleRelease, an artifact upload and a prerelease update. Its log
records deletion and replacement of the previous asset. The reused
`v0.1.0-preview.4` tag and filename cannot identify a trusted APK23.

**Include this change in the training candidate before any authorized
merge of #68 to main.** Verify the final diff still contains these workflows.
Until then the old main workflow is live. Never replay a historical release
job or dispatch an old ref. After integration, only Quality runs on merge.
It exports JavaScript to the runner's temporary workspace. No workflow in
the release path builds an APK, creates a tag or uploads a file.

## APK23 evidence and delivery decision

The historical GitHub release asset observed with the upload timestamp
2026-11-17 18:31:03 UTC is 80,345,084 bytes. A focused APK v2 check verified
the signed data and the chunked content digest. The manifest reports
`app.abyssprotocol.mobile`, version 0.1.0 (23).

- File SHA-256 `6c73c61effa668dc9d386c54354d26a27f09fc2ecb8f6da94d55f9bbc32bd148`
- Certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`

That certificate matches the [published project debug fingerprint](https://detour.swmansion.com/docs/platform/fundamentals/universal-app-links/).
The locked Expo version was 57.0.16. Its generated Gradle release configuration
selects the debug signer. The binary confirms the match independently of the
template. No private signing material is needed to verify this finding.

## Private clean installation

The Android candidate uses `app.abyssprotocol.training`, 0.1.1 (24), with
Android backup disabled. It has its own sandbox. Leave APK23 installed and
untouched. Onboarding creates a new profile. No transfer is required.
[Data Vault](TRAINING.md#data-vault-transfer) remains available by choice.

1. Review the exact integrated commit and Quality result. If merging is
   approved separately, include the workflow safeguards above. The manual
   **Android release preflight (read only)** on main checks the reviewed
   full SHA, package, backup setting and version with `REVIEW APK24`.
   A preflight grants no signing or distribution permission.
2. Choose the owner of the long-term signing identity. Recommended owner
   is the recipient. After explicit authorization, the owner creates a
   dedicated Android release identity offline, keeps an encrypted independent
   recovery copy and tests recovery. Protect the password separately.
   Record the public certificate SHA-256 directly from the owner's trusted
   tooling. Never send keys or passwords through chat, CI or the repository.
3. On a trusted clean build host without signing material, follow the
   [unsigned build instructions](TRAINING.md#native-build). Record the
   reviewed commit and unsigned file SHA-256. Check that digest after
   transfer to the isolated signing machine. Stop on any discrepancy.
4. Only after signing approval, check alignment with Android Build Tools
   (`zipalign -c -P 16 -v 4` with the APK path). Have the owner sign that
   exact input offline with Android's apksigner to a new file. Never modify
   the file after signing. Verify it from a trusted checkout with the
   independently recorded public fingerprint. Record the resulting signed
   file digest and signer alongside the source revision.

       node tools/android/training-apk.mjs --verify-signed "$signed_apk" "$approved_cert_sha256"

5. Rehearse the exact signed file on an isolated compatible device with a
   synthetic profile. Confirm initial zero history, a guided workout, save,
   one history entry and one XP award after two cold starts. An emulator
   build with a temporary signer cannot establish the release identity.
6. Only after private delivery approval for that digest, transfer directly
   by USB to a local folder on the recipient's device. Keep cloud sync off.
   Read the copy back and compare SHA-256 before installation. Use the
   Android system installer. Stop if offered an update or if Android reports
   a conflict. Use **Open** on the installer to identify the new app
   (version 0.1.1). Revoke any temporary install permission afterwards.
   No public links, CI artifacts, GitHub release, tag or upload are needed.

Before delivery, stop on any failure. Keep APK23 and all data intact.
For subsequent training builds preserve the new ID and signer, increase
the version code and test updates in place. Fix forward with a higher code.
Never clear data, downgrade or uninstall to resolve an error. Revert code
independently of the safeguards against automatic publication.
