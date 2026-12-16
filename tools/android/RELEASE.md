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

**Do not release the current same-ID candidate as a trusted update.**
A separate application ID and an independently controlled release signer
would allow both apps to coexist. This requires a decision first. Keep APK23
installed and test the [Vault transfer](TRAINING.md#data-vault-transfer) on
a synthetic device before delivery. A data-only export excludes photos.
The JSON includes unencrypted health data. Choose the verified local
**Abyss · Review backup** target directly. If it is unavailable, use the
manual picker with a trusted local file or stop. Check profile, history,
settings and XP after restarting both apps. Never erase the original to
resolve a conflict.

## Separate decisions

The checks below describe the original same-ID candidate. Its signer
requirement fails for APK23. A side-by-side release must first revise the
ID check and replace the in-place rehearsal with a two-installation test.


1. After an authorized merge, check Quality on the exact main SHA. With
   separate permission to start review, run **Android release preflight
   (read only)** on main with its full SHA and `REVIEW APK24`. An existing
   `v0.1.1`, a stale checkout or a rerun blocks this check. Success grants
   no approval. A person with write access must separately inspect drafts
   and check again for tag collisions and main changes before releasing.
2. Establish signer custody **before authorizing any signing**. The historical
   [workflow](https://github.com/szmitek/szmitek-abyss-protocol/blob/9e34192a145f57029fa4aa165b13bd82b154ff2e/.github/workflows/android-preview.yml)
   did not configure a private release signer. The Expo 57.0.16 template
   selects development signing for release. Treat that identity as shared.
   Matching a shared certificate can permit installation but cannot establish
   exclusive publisher control. Never distribute a template-signed build as a
   secure production update. A fresh key alone cannot update an existing
   install. If trusted continuity cannot be established, stop and decide on
   a separately signed, side-by-side migration with tested local transfer
   before touching the original install.
3. On a trusted offline host, use an independently authenticated APK23
   reference and, only after signing approval, the exact proposed file.
   Run each command on **both** files. Record the source SHA, file SHA-256
   and single verified signer SHA-256 separately. Require identical trusted
   signer fingerprints, package `app.abyssprotocol.mobile`, codes 23 and 24,
   candidate version `0.1.1` and no debuggable flag. Stop on any uncertainty.

       sha256sum "$file"
       apksigner verify --verbose --print-certs "$file"
       aapt dump badging "$file"

4. On a disposable Android device with a synthetic profile, record history,
   sets and XP on the verified baseline. Save a local Vault backup and check
   recovery separately. Update in place without uninstalling or wiping.
   Cold-start twice, verify unchanged profile, history and XP, then resume
   and complete one workout. Require one new entry and one XP grant.
   The [isolated rehearsal](https://github.com/szmitek/szmitek-abyss-protocol/actions/runs/49620971314)
   used another package and certificate. Repeat with the exact files.
5. Obtain explicit distribution approval for that SHA, signer, file digest
   and channel. Only then may a maintainer manually create a **new** release
   in GitHub Releases if public distribution was approved. Target the reviewed
   commit, use `v0.1.1` once and verify the delivered APK hash against the
   independently recorded digest. Never replace a previous asset. The manual
   UI relies on maintainer discipline. No repository access rules are changed.

Before publication, stop and retain the current installation on any failure.
After publication, halt distribution and use a compatible higher-code fix.
Do not downgrade, uninstall or clear storage. Revert application changes
separately, retaining the workflow safeguards. Restoring the old workflow
can immediately republish on push.
