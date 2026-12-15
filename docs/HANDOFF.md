# Integrated Android training candidate

This branch brings together #60–67 for review against the APK23 source
commit `9e34192`. It includes the offline briefing, workout checkpoints,
save confirmation and retry, exercise records and existing technique
guides. See [the repeatable flow check](../tools/android/TRAINING.md)
and [catalog scope](EQUIPMENT_GUIDES.md).

An initial walk-through found that some older guides, including Good
Morning and Step Jack, had only one visible frame with motion reduced.
All three renderers now start still, allow both positions to be viewed
manually and offer playback only when permitted. Quests cannot offer an
empty briefing. Arc Review keeps local facts and text inspection. The
development mock and fictional coach require an explicit demo build.

## Synthetic checks

| Beginner preset | Completed | Sets | Guide checks in sessions | XP | Scheduled rest days observed |
| --- | ---: | ---: | ---: | ---: | ---: |
| General fitness, 20 minutes, four per week, no equipment | 5 | 54 | 30 | 860 | 3 |
| Strength, 10 minutes, daily, dumbbells | 5 | 30 | 20 | 740 | 0 |

The exercise counts refer to occurrences in sessions. The simulated clock
is accelerated. Each workout was restarted after two sets and checked again
in Progress after saving. Session two in each preset included a write failure
and a double retry. Earlier history and recorded loads were checked. The
test also covers a null profile, a missing quest, an empty briefing, and all
exercises excluded after five completed workouts. It never resets exclusions.

## Distribution remains separate

Do not merge as a release step. The existing main push workflow can publish
an Android preview under the previous release tag. This candidate leaves
that workflow and the production app configuration untouched. A future
in-place build must use the existing application ID, a higher version code
and a certificate verified against APK23 before distribution. The isolated
emulator package cannot establish that compatibility. No physical phone
or personal data is part of these checks.

# Draft checkpoint — equipment and full-week previews after #66

See [equipment guides](EQUIPMENT_GUIDES.md) for the paired audit,
technique references and all 35 remaining text-only movements.
The 18 additional guides are available inside active sessions. The
generator, saved data, restrictions and reward calculations are unchanged.
The synthetic audit covers six presets. Native checks use a separate
disposable test branch. No release or production update was prepared.

# Draft checkpoint — everyday training after #65

Based on `b7f681f` (the foot and hand contact fixes on #65). No release or
storage change. **Quests → Begin Quest** shows the latest three eligible
sessions from the preceding 28 calendar days. The briefing uses recorded
work sets for matching unweighted movements, separates seconds and reps,
and never estimates legacy performance from a target. Load and machine
context stay in the existing set form. Reduced and return plans keep their
own limits. Opening or closing the briefing does not change the prescription.

**Accept Directive** opens the normal workout. Ten additional movements
have two stills, a cue and optional playback. The guide registry now covers
41 of 94 exercises, counting existing poses and sprites. A missing guide
is marked in the briefing and workout. The generator never trades an
exclusion for a guide. An empty eligible pool or empty prescription list
now produces a non-executable zero-XP status instead of throwing or making
an empty training plan. No restrictions are reset.

## Synthetic verification

Run `npm test` or `node --experimental-strip-types --test tests/guideCoverage.test.ts`.
The original 20-minute beginner first day on 2026-09-07 across 200 IDs
selected 23 different movements. All 200 plans now had a guide for every
movement (15 before this change). A separate matrix combines six dates,
five IDs, with/without history and clear vs limited calibration with four
exclusions per preset. The table counts generated daily plans with a guide
for every exercise. Weekly sessions were also checked for compatibility.

| Preset | Fully guided plans | Guided exercise slots |
| --- | ---: | ---: |
| General fitness, no equipment | 120/120 | 720/720 |
| Strength, no equipment | 120/120 | 480/480 |
| Conditioning, bands and mat | 110/120 | 830/840 |
| Muscle, dumbbells and bench | 60/120 | 566/720 |
| Strength, cable and machines | 3/120 | 741/1080 |
| Mobility, mat | 120/120 | 720/720 |
| Total | 533/720 | 4057/4560 |

This is a deterministic sample, not an estimate of user prevalence. The
test prints missing exercise IDs for each preset. Machine and dumbbell
guidance remains incomplete. No eligibility rules were relaxed.

337 tests, lint, typecheck and offline Android export passed locally. A
temporary renderer exercised the actual app entry, store and screens with
mock native controls and synthetic storage. It checked all ten new guides
with reduced motion initially enabled and toggled during playback, both
fallback states, briefing re-entry, resume, write retry and one XP award.
The two reference plans each logged ten sets. Inspecting 201 sampled
frames per new movement checks support geometry, not clinical correctness.

[Native baseline](https://github.com/szmitek/szmitek-abyss-protocol/actions/runs/49557663141)
tested an in-place update from isolated APK23 sources to b7f681f. This
draft still needs native layout, controls and persistence verification on
Android. No signed candidate or public artifact was created for it.

---

# Draft checkpoint — training, technique and confirmed saves

Stacked on #64 at `996a4a7`. The updated user priority brings technique
guidance into everyday training alongside reliable local completion.

From **Quests → Begin Quest → Accept Directive** open the active exercise.
**Play Motion** loops a schematic guide in place. **Stop Preview** and
**Show …** switch to still poses. With reduced motion or an unknown setting
the two positions and written instructions remain available. No guide
control writes sets, pauses the workout, awards XP or starts a workout timer.
The new diagrams are original SVG geometry, plus the existing squat rig.
There are no new assets, packages or network calls.

The generator uses Player ID, date and training history. For the reference
beginner (general fitness, 20 minutes, four days/week, no equipment, clear
baseline, normal readiness, local-1788782400000 on 2026-09-07), all six
exercises have the controls. They are hip circles, bodyweight squat, wall
push-up, crunch, glute bridge and wall slide. With a previous workout the
second fixture uses torso twist, reverse lunge, hollow tuck, donkey kick,
wall push-up and wall slide. Ten distinct exercises have interactive
instructions. Across all 94 exercises, 31 have some motion guide. Other
plans can still contain exercises with written cues only.

The last set now asks for feedback before confirmation. The reward screen
waits for a validated snapshot to be written and read back before reporting
a device save. A lost acknowledgement succeeds only on exact byte equality.
Retry reuses the current snapshot and is guarded against rapid taps. Returning
to the foreground retries an unconfirmed completion. Keep the app open until
confirmation. A persistent storage failure requires resolving the write error
before leaving the report. Process death before a successful write can restore
only the previous checkpoint. No saved data format or storage key changes.

Local verification passed 325 tests, typecheck and lint. A temporary React
renderer ran the App, store, workout UI and repository with synthetic data,
simulated native controls, clock and in-memory storage. It resumed after one
set and reopened after completion and dismissal. Each ten-set run added one
172 XP entry. Both double-tap retry and foreground recovery retained the
earlier workout. The two reference plans passed inline playback, still pose,
reduced-motion and unchanged-session checks. Physical Android, layout,
performance, signing and in-place update are unverified. See the
[local Android candidate instructions](../tools/android/TRAINING.md).

---

# Draft checkpoint — best recorded work set

Stacked on #63 at `fdc5339`. Roadmap milestone 7 starts with a read-only
statistic in **Progress → Exercise development**. Search for an exercise
and open its history to see the record date and set number. Prescribed
targets remain separate. The statistic is available without the demo flag.

- Regular completed workouts contribute valid positive reps or seconds.
  Loaded sets rank by kg first, then reps. Exact ties retain the first set.
  Machine records require matching setup identity, location and label.
- Warm-ups, return sessions, Rank Trials, legacy targets and unidentified
  machines stay in history but cannot set a record. Opening Progress adds
  no XP or AP and writes nothing to storage. No format change is needed.

Local verification passed 320 tests, typecheck, lint and Android Expo export.
A temporary React renderer with a synthetic store and simulated native views
drove App → bottom navigation → Progress → search → exercise history → back
and reopened the tab. Empty history showed zero XP. The populated fixture
kept 35 XP, identical records and an unchanged snapshot. Two machines
remained separate. The #63 demo decision checks also passed. Native layout
and Android lifecycle have not been verified on an emulator or phone.

---

# Draft checkpoint — missing equipment in the demo coach

Stacked on #62 at `82eebc0`. The [equipment scenarios](TEXT_REVIEW_DELIVERY.md#missing-equipment-in-the-next-fictional-session)
offer one local squat substitution or explain why none is available.
The default demo scenario still offers a wall push-up target reduction.
The demo entry remains disabled unless `EXPO_PUBLIC_ARC_REVIEW_DEMO=1`.
No model, device data, storage, build workflow or APK changes.

Local verification passed all 316 tests, typecheck, lint and both Android
Expo exports. A temporary React renderer with simulated native controls
exercised Progress → Arc Review → Test Analysis → preview → consent →
report → decision → resume. A repeated submission made one mock call.
Conflicting taps preserved the first choice. Exclusion hid both actions.
The synthetic store stayed unchanged. Without the flag the entry was hidden.
Native Android layout, process lifecycle and in-place upgrade remain untested.
The separate APK24 build helper still pins #62 and excludes this draft.

---

# Draft checkpoint — one synthetic coach decision

Stacked on #61 at `fa1abc1`. The validated demo report can offer one
[local coach decision](TEXT_REVIEW_DELIVERY.md#one-synthetic-coach-decision)
for the next fictional session. The final sample set is marked too hard.
The app uses the generator's existing reduction rule and checks the sample
equipment, movement and health constraints. Acceptance changes the in-memory
sample plan only. No model proposals, live training changes, persisted
decisions, migration, publication or paid calls are enabled.

The combined review of #60–62 also found that an array containing "FACT"
could bypass comparison with the recorded value. The shared response validator
now requires literal strings for claim type, confidence level, status and
error code. Regression tests reject the malformed report on initial submission
and recovery before a coach decision becomes available.

Local checks passed with 311 tests, typecheck, lint and Android Expo exports
with the flag enabled and unset. A temporary React renderer exercised both
choices from Progress, repeated taps, recovery and an unchanged synthetic
store. Physical Android layout and lifecycle remain unverified.

---

# Draft checkpoint — offline Arc Review status recovery

Stacked on PR #60 at `8be317c`. The opt-in synthetic demo can now return to
Arc Review and resume a submitted operation. The separate status read carries
only a reference. Dropped replies, timeout and repeated status checks do not
start another analysis. The operation remains in memory within Arc Review.
[Transport and recovery](TEXT_REVIEW_DELIVERY.md#offline-transport-and-recovery)
describes the boundary. No external model, credential, deployment, release,
profile write or migration is involved.

Verification included 301 tests, typecheck, lint and an Android Expo export.
A temporary React renderer exercised Progress → Arc Review → test consent →
run and return → pending → check status → report with simulated native controls.
It also checked validation failure, duplicate taps and exit with an unchanged
synthetic store. Native device interaction, Android process lifecycle and
in-place upgrade with existing data remain unverified.

---

# Draft checkpoint — synthetic Arc Review test

Based on APK23 source at `9e34192`. The opt-in demo runs the existing offline
mock on a synthetic four-week arc after a preview and explicit zero-cost
confirmation. The personal preview remains read-only. See
[the test walkthrough](TEXT_REVIEW_DELIVERY.md#local-test-on-a-fictional-arc).
The build flag defaults to off. No paid benchmark, remote provider, training
change, persistence migration, version bump or release is part of this draft.

Local verification used Node 24, TypeScript, ESLint, 294 tests and Expo Android
exports with and without the opt-in flag. A temporary React renderer with
simulated native controls and an empty synthetic store exercised Progress,
Arc Review, JSON inspection, withdrawal, double tap, validation failure, expiry
and exit. Physical Android layout, in-place upgrade and preserved device history
remain unverified. Keep the installed profile and history intact.

---

# Current checkpoint — strict text Arc Review schema, APK23 source

This package adds the mobile-safe `arcTextSchema.ts` validator, invoked before generating the proposed Arc Review text payload. Unknown nested keys and incomplete fields in records, tests, measurements, statistics, set logs and arc context are rejected rather than silently included in the preview. Synthetic tests cover populated records and negative cases. Android versionCode is advanced to 23 for this client validation change.

No AI provider, hosting, authentication, consent, spending, image upload, plan mutation or persistent operation was added. The validator is a client preflight only: a future authenticated backend must independently validate ownership, input, quotas, the exact canonical bytes and output semantics. Exact CI and APK delivery verification are recorded by GitHub; physical-device verification remains outstanding.

---

# Current checkpoint — offline mobile AI data preview, Android v22

PR #57 merged on 2026-11-16 at `7e9a438b08bb0a2e7832d1cce9e76c7da0b0ac5a`.
The existing Arc Review now opens an offline-only text AI data preview showing
its period, included categories, excluded photo manifest, canonical candidate
JSON and UTF-8 byte size. The preview does not collect consent, contact AI,
choose a provider, archive a report, modify a plan or create a paid charge.

`src/domain/textArcPreview.ts` is React Native-safe and shared with the
Node-only SHA-256 preflight adapter. It rejects obvious media/file URI leaks,
unknown root/photo fields, unsupported values and payloads over 256 KiB.
This is not full backend input validation. Local tests were added. PR #57
Quality passed including Android export; main Quality and native APK verification
must be checked separately. APK22 increments Android versionCode for the new UI.

Next: verify the exact main native APK, signing and upgrade over APK21; perform
physical-phone walkthrough including preview privacy and Data Vault persistence.
A production backend, authentication, retention policy, explicit paid consent,
quote, durable operation recovery, full content validation and provider routing
remain intentionally absent. No new paid AI calls are authorized.

---

# Current checkpoint — offline text delivery lifecycle

PR54 is merged at `f918fd7a165369bbe9cd1094f817876a824a92dd`.
The next source package adds a developer-only in-memory delivery lifecycle in
`tools/arc-review-benchmark/textDelivery.ts`, with ten tests for consent binding,
one submission, budgets, expiry, uncertainty and stale result identity. Full
local suite274 passes. See TEXT_REVIEW_DELIVERY.md for scope and limitations.

This package performs no model requests and changes no application runtime,
storage, credentials, budget journal or provider activation. The ledger is not
durable and caller identity/input validation are assumed; never use it as a
production backend. Client UI, storage migration and real transport remain future
work. A01 v2 authorization remains consumed. APK21 is still the current app.

---

# Current checkpoint — A01 v2 reviewed, 2026-10-09

PR53 was merged at `908690e024111a74cabbfdce12b88997c7610760`.
The authorized single A01 v2 ran on 2026-10-05 as `37290136573`, attempt1,
Astra medium, measured cost **1.216070 PLN** at FX4. The one-request consent is
consumed; do not dispatch again. Result recovered and reviewed on 2026-10-09.

Artifact digest and frozen request match; offline production-validator replay
passed. Assistant semantic review passes the bounded A01 gate: logged targets
are compared and interim reassessment is correctly distinguished from linked
completion. One synthetic result does not establish stability or production
readiness. See `benchmarks/A01-v2-2026-10-05/REVIEW.md` and unchanged raw evidence.

New model cost this session: **0 PLN**. Durable October journal retains3.70 PLN;
no reconciliation or cap change. App remains APK21/local summaries/mock Arc Review.
Next: offline text-review delivery contract and failure/consent/budget design;
no automatic paid campaign, personal upload, photo test or provider activation.
Historical entries below are superseded where they describe v2 as not run.

---

# Post-A01 offline v2 — 2026-09-29

PR51 was merged at 7935348e4a8ee1d2010761096a2ffa53bd1cb7c1. One explicitly authorized
A01 ran as 36540298590, attempt1, Astra medium, cost1.112020 PLN at FX4. No retries.
See docs/benchmarks/A01-2026-09-29/ for preserved raw evidence and quality review.
Structural validation passed; completeness gate did not: recorded targets were
omitted, and our boundary explanation was ambiguous. No critical violation found.

This package prepares offline-only v2: linked-completion boundary semantics and
explicit comparison against recorded exposure targets. Only benchmark input
rendering/prompt changes; production app and frozen v1 remain untouched. All10
dry-run cases and263 tests/TypeScript/lint passed. No APK required.
See tools/arc-review-benchmark/README.md. New model cost0. No budget reconciliation.
The previous one-request consent is consumed. No live v2 runner exists; prepare,
price and obtain a new explicit approval before any further paid experiment.

---

# Prepared next step — single text Arc Review A01 (historical)

Prepared 2026-09-28 on feat/arc-a01-pilot from the PR50 main tree.
See tools/arc-review-benchmark/A01_PILOT.md for frozen payload, quality criteria,
costs, budget audit and exact future launch steps. The new manual workflow defaults
NO; it has not been dispatched. Only synthetic A01/Astra medium/one request is
eligible after separate approval. No app/domain/storage/APK change.
259 local tests and TypeScript passed; ten-case offline preparation and exact A01
dry-run passed. Lint passed after a regex-format correction.
No OpenAI request, new cost, journal change, secret access or cap increase.
September journal reserves 8.341528 PLN, leaving 1.658472 under the unchanged 10 PLN
cap. Proposed 3.60 PLN A01 session cannot run yet. Reconciliation of the two v2
reserves requires separate permission and source-usage verification; no silent refund.
Next: review/merge preparation, resolve budget, obtain explicit paid A01 approval.
Do not dispatch any old weekly campaign, high, image or other-model test.

---

# Verified delivery — PR #50 / APK21

Verified 2026-09-28. PR #50 merged as d763e13fc22de014307d359fc890c74a76097930.
Reviewed head a03dcd2e3c10dd28bc893b24d55c951dd61e47b7; tree a0c7db93ea141d7aabf9d9b2f5d52439c716baa8 matches local implementation bfdcc6c.
PR Quality 36182623919, main Quality 36182752035 and Android Preview 36182752045 succeeded.
Local validation: 254 tests, TypeScript, lint, Android export and ten arc dry-run cases passed. No new model API calls, image transfers or AI costs.

Artifact 10885726025 belongs to Android run 36182752045 and the exact merged SHA.
Downloaded ZIP SHA256: b9b52dcf968cb5aa8d0dcbe94318bfa8bbdf1fb02fcf505d0f4ffd2bf5f56789 (matches GitHub artifact digest).
Extracted APK SHA256: c5a89d3e89c727d86a8a29c49a0e9807a85cbc904f63a53288eabb75ee328941, 80332456 bytes (matches release asset 589149555 digest and size).
Release target: d763e13fc22de014307d359fc890c74a76097930.
Binary manifest: versionCode 21, package app.abyssprotocol.mobile.
APK v2 RSA/SHA256 signature and chunked content digest verified locally.
Certificate SHA256: fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c, matches the recorded certificate of prior releases.
Old local APK copies were incomplete after workspace maintenance, so no fresh direct binary comparison against those old copies is claimed.
This focused signature verification is not a physical-device installation test.

Download: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk
The URL is reused: identify this delivery by the exact SHA/digest above.

Delivered: provider-free Weekly Summary, local Arc Review with real cycle data and mock/evidence/validation, optional arc-review-context.v1, unchanged v17 storage. No plan changes.
Reports remain ephemeral. Phone upgrade, large-font navigation and backup walkthrough remain unperformed.
Next: review/price and separately authorize one text Arc Review pilot; optional photos need separate consent and a vision contract. Do not run old weekly campaigns, high, retries or additional models automatically.
Carry this delivery checkpoint into the next development branch; do not duplicate PR50.

---

# Current checkpoint — local summaries and Arc Review

Resumed 2026-09-25 from main 556fc95b92925ddcf599287f9a0b3fad0ddef6cb (PR49).
Branch feat/local-arc-review. See LOCAL_ARC_REVIEW.md and tools/arc-review-benchmark/README.md.
Weekly Summary is provider-free; Arc Review is mock-only and ephemeral, with
versioned optional arc context and shared production validator/evidence.
No storage schema change, budget journal change, API calls or image transfer.
Local checks passed: 254 tests, TypeScript, ESLint, offline Android export; all 10 arc dry-run cases validated, no API calls.
Target APK21; native artifact/signature and phone checks pending publication.
Next: separately approved, priced text Arc Review test; vision remains separate.

---

# Current checkpoint — local Weekly Review

User authorized Stage 5 package 2: real local data, deterministic mock, evidence, coverage and response validation. Feature branch `feat/local-weekly-review` starts from the verified PR44 code tree and carries `docs/stage5-foundation-delivery` documentation.

Implemented: Weekly Review screen for completed weeks with separate four-week context; evidence navigation; strict response validation and canonical FACT text; mock-only injected provider execution; cancellation/stale-result handling. Reports remain ephemeral, no storage migration (v17 unchanged), APK target 20. No real AI/API, credentials, paid benchmark, proxy, photo analysis, Coach or plan changes. See `LOCAL_WEEKLY_REVIEW.md`.

Local verification passed: 222 tests, TypeScript, lint and offline Android export. Do not claim APK20 published until exact-head CI, artifact/release digest and signing checks finish. Physical-device checks remain pending.

Next proposed package is provider selection/benchmark against v2 fixtures after agreeing permitted data and budget; not started. Real calls require explicit authorization.

---

# Current checkpoint — Stage 5 data foundation delivered

PR #44 merged as `3582e9ed90ced6175efb4ab1d6bc15bf42a60a0a`. Reviewed head `9212a06e7e7c41866259ae5393265516fe1bec18`; local/source/merged tree `604b566e3ec21a99b2116bda77a9637fa3f4a599`. Local implementation commit `84eb46bc9688591a654c9c6c5d09b68220d7dfa7` has the same tree; publishing used the connected GitHub tools.

Implementation: English Body Measurements screen/history, optional kg/cm records with nulls, v17 local/Vault compatibility, deterministic measurement/review facts, application-owned AI contracts and an explicitly labelled offline mock. See `AI_DATA_FOUNDATION.md`. No real provider, SDK, network AI request, API secret, backend, photo/video analysis, pain coaching or automatic plan mutation.

## Verified delivery

- 207 tests, TypeScript, lint and telemetry-disabled offline Android export passed locally.
- PR Quality `35235649270` passed for the exact reviewed head before merge.
- Main Quality `35235810884` and native Android Preview `35235810863` succeeded for exact merged main SHA. Each phase used one bounded watcher; no manual workflow-status polling loop.
- Artifact `10503199720` belongs to native run `35235810863` and merged main. ZIP SHA-256: `4c458553db78fbdcd4bea42f372e7f8e26591c324fe0dd76cd51227a152de624`.
- Extracted APK SHA-256: `0c850307e733265fcf19eab11ec09f0665c0eb4e44d8ce00bd3a8b7260ea675e`, 80,287,380 bytes; matches GitHub release asset `570477414` digest and size. Release target is the exact merged commit.
- Binary manifest: versionCode **19**, package `app.abyssprotocol.mobile`.
- APK v2 RSA signature and chunked content digest verified. Signing certificate SHA-256 `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, independently compared with the preserved APK18 file; identical.
- Download: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk
- Physical-device update/form walkthrough remains unperformed. Use an update over APK18 without uninstalling; `ANDROID_VERIFICATION.md` contains the new checklist.

This documentation-only checkpoint is published on `docs/stage5-foundation-delivery`; carry it into the next authorized feature branch. Do not trigger another APK for documentation alone or mistake the reused release URL for immutable provenance.

## Scope boundary / next package

The user authorized only this bounded package after Research & Architecture v2; it is complete. Next proposed package: offline Weekly Review UI/evidence navigation/coverage and runtime response validation using the mock. It is not started. Provider choice, cloud consent/key handling, paid benchmark and budget require a separate agreed task. Real AI remains explicitly out of scope.

---

# Batch checkpoint

## Milestone 4 delivered — verified APK 18 / PR #43 (2026-09-16)

PR https://github.com/szmitek/szmitek-abyss-protocol/pull/43 is merged at `d53b7dabfb1b164ffc51824ef5176f4ad79a9b40`. Reviewed head `d55452ce7048fe5320ed73bd664a01e3e1ad9912`; local/published/merged tree `e168d5e2fd6ccac0860c52e818731e2ab4f62318` is identical. Android versionCode 18, storage schema unchanged at 16.

Milestone 4 implementation is complete: PR #42 standardized capture; PR #43 adds the read-only longitudinal view of actual test pairs, linked photos, training/return/trial/warm-up context, readiness coverage and original archived targets. See `LONGITUDINAL_EVIDENCE.md` for full behavior and outstanding device checks.

187 tests, TypeScript, lint and telemetry-disabled offline Android export pass. Eight new longitudinal tests also pass under Europe/Warsaw. PR Quality `35147736676` passed before merge. Main Quality `35147859175` and Android Preview `35147859308` completed successfully for the exact merged head. Each CI phase used a single watcher rather than repeated model-driven status polling.

Verified APK delivery:

- Artifact `10468510779` belongs to native run `35147859308` and main SHA `d53b7dabfb1b164ffc51824ef5176f4ad79a9b40`.
- ZIP SHA256 matches its artifact digest: `0aeb8e7fbc350870941f741e82286f6b512e9465e82f898283060211f791bc8c`.
- Extracted APK matches published release asset `568770882`: SHA256 `9e09d954178cddb313df302294de6fdd6d0487572aa2d05418e0e2b6617f4e07`, size 80,275,528 bytes.
- Binary manifest: versionCode 18, package `app.abyssprotocol.mobile`.
- Certificate SHA256 remains `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, matching APK 17. The focused verifier passed the v2 RSA signature and chunked content digest checks.
- The initial download stopped at 32 MiB; fetching the remaining byte range completed the archive. Only the final matching digest was accepted.
- Download: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk

Milestone 4 implementation and release are complete. Do not duplicate PR #43. The preview tag/URL is reused; retain exact head/run/asset/digests. Physical installation, large-font layout, navigation and real photo rendering remain unverified on a device; code/CI checks do not replace that walkthrough. The final checkpoint is persisted on `docs/stage4-delivery`.

USER PAUSE: stop after completing this delivery. Do not begin milestone 5 AI research, implementation or provider selection. The user wants to discuss that approach separately. This supersedes earlier general roadmap continuation. Code/PR/merge/APK authorization remains in effect for this package.

The previous upload attempt failed because automatic approval review hit a usage limit; the later same-operation retry succeeded. No alternate endpoint or approval bypass was used.

## Delivered source and verified APK — PR #42 (2026-09-16)

PR https://github.com/szmitek/szmitek-abyss-protocol/pull/42 merged at `e2bfcc866639f5c7cee86edcc34548321d7a1cc2`. Reviewed head `c79dac5aac966118c0bd83446d96c23e395dfa5a`; local/published/merged tree `e1a61fff032d2a0dc9eab48704c3c73b2018dfac` is identical. Android versionCode 17, schema 16. See `docs/STANDARDIZED_EVIDENCE.md` for behavior and phone checks.

179 tests, TypeScript, ESLint and telemetry-disabled offline Android export pass; seven evidence tests pass under Europe/Warsaw. PR Quality `35093692447` passed before merge. Main Quality run `35093830147` and native Android run `35093830233` both succeeded for the exact merged head.

APK verification completed:

- Artifact `10445114722` belongs to native run `35093830233` and merged SHA `e2bfcc866639f5c7cee86edcc34548321d7a1cc2`.
- Downloaded ZIP SHA256 matches its artifact digest: `da2f67b5403858af01f67eac5eb1edb76fa1b7fe418f6a8e251fead49656fa9f`.
- Extracted APK SHA256 matches release asset `567904564`: `19b6ee44207c72c81b7ee053fb523e95aa4482bda5dc62954638d32e0ddb7247` (80,258,176 bytes).
- Binary manifest reports versionCode 17 and package `app.abyssprotocol.mobile`.
- Certificate SHA256 remains `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, matching APK 16. The focused verifier passed the v2 RSA signature and chunked content digest checks.
- Published APK: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk

This batch is delivered. Physical-device installation, capture, cancellation, large fonts and restore remain unperformed. The reused release tag/URL is not source evidence; retain the exact head/run/asset/digests above. Do not duplicate PR #42. This final checkpoint is persisted on `docs/evidence-delivery`; carry it into the next feature branch.

Next implementation is specified in `docs/LONGITUDINAL_EVIDENCE.md`: linked movement/photos, archived adherence targets, actual readiness coverage and missing-data context. AI analysis/coach remain later; animations LAST.

## Delivered source and verified APK — PR #41 (2026-09-16)

The user explicitly confirmed public publication of code/documentation to `szmitek/szmitek-abyss-protocol`, PR creation, merge after green CI and APK publication, including subsequent roadmap batches. The automatic review block is resolved.

PR https://github.com/szmitek/szmitek-abyss-protocol/pull/41 is merged at `1fd69cd35304c24731662c4a824f97b6a7fe9009`. Reviewed head `b7c58863dd8d0e4d60ab80fdebb55b2fc1f101ce`; local/published/merged tree `5766cd1b0448a35d3ec07f7da8aa9f5e2f3e8508` is identical. Android versionCode 16, storage schema 15. Explicit return-plan activation, capped work, tagged history and an enduring progression boundary are described in `docs/RETURN_AFTER_BREAK.md`.

172 local tests pass, including eleven new return tests and a Europe/Warsaw run. TypeScript, lint and offline Android export pass. Local export disabled Expo telemetry/network requests; both CI workflows disable telemetry. PR Quality `35074854516` passed before merge; main Quality `35075014427` and native Android run `35075014501` succeeded.

APK verification:

- Artifact `10438496070` belongs to native run `35075014501` and exact merged head `1fd69cd35304c24731662c4a824f97b6a7fe9009`.
- Downloaded ZIP SHA256 matches the artifact digest: `5cb941c485edef99fac9aa22ab2070e52893fa2161084827b37d0f5858640de4`.
- Extracted APK SHA256 matches published release asset `567566370`: `80812992ded5c2caea177179050134cdc3aed0c8c812e353d9d8510b9eba7387` (80,249,392 bytes).
- Binary manifest: versionCode 16; package `app.abyssprotocol.mobile`.
- Certificate SHA256 remains `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`, matching verified APK 15. The focused local verifier passed the v2 RSA signature and chunked content digest checks.
- Published APK: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk

Delivery is complete. Do not duplicate PR #41. Physical-device upgrade, return-plan walkthrough, resume, large fonts and Vault restore remain unperformed; artifact verification is not an installation test. The release URL/tag is reused, so retain exact run, head, asset and digest evidence.

Next: milestone 4 standardized evidence. `docs/STANDARDIZED_EVIDENCE.md` records the source audit and next bounded implementation: preserve legacy unspecified-side photos, introduce a versioned four-view protocol, explicit setup review and actual movement-assessment links with compatible Vault iteration. This is a plan, not shipped capture functionality. AI analysis/coach remain later; animations LAST.

This delivery checkpoint and audit are persisted on `docs/return-delivery`. Read it and inspect live git/GitHub before continuing, carrying these documents into the next feature branch.

## Delivered source and verified APK — PR #40

PR https://github.com/szmitek/szmitek-abyss-protocol/pull/40 is merged. Reviewed head `3cce2d7c31c39b76b404b90f5032778b1bdd72a4`; merged main `04763f619dfda9685b8b00acc86d66d583d5b037`; reviewed/published/merged tree `ee8e346fe57dca7625ce22aeadb70ac33f216628` (identical). Android versionCode 15; storage schema remains 14. Changes share the planner's arc-anchored dates with next-session displays and distinguish missed, protected, completed, other-protocol and open sessions. No catch-up volume, reward changes or new stored fields. See `docs/WEEKLY_SESSION_STATUS.md`.

PR Quality run `35019022508` passed before merge: 161 tests, TypeScript, ESLint and Android export. Local checks also passed, including the nine new date/status tests under Europe/Warsaw. Main Android APK run `35019155229` and Quality run `35019155278` both completed successfully.

APK publication verified on 2026-09-15:

- Artifact `10417436300` belongs to run `35019155229` and exact merged SHA `04763f619dfda9685b8b00acc86d66d583d5b037`.
- Downloaded ZIP SHA256 matches its artifact digest: `5e388c9cc114ba985678d4152b781168d750cad76527555d05784c2b6d46b3b0`.
- Extracted APK SHA256 matches published release asset `566457814`: `dfe53aa8fbdb6875b577983d3b7ed1aa605fef7e3e6551bcfa0e25bede9d6e17` (80,239,628 bytes).
- Binary manifest: versionCode 15 and package `app.abyssprotocol.mobile`. Prior verified version is 14; storage schema stays 14.
- Certificate SHA256 remains `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. The local focused check verified the v2 RSA signature and chunked content digest, as it did for the prior APK. Physical installation is not verified.
- Published APK: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk

This delivery is complete. Do not duplicate PR #40. Phone upgrade, large-font layout and the flows in `docs/WEEKLY_SESSION_STATUS.md` remain unperformed. The preview URL is reused; retain the exact commit, run, asset ID and digest when verifying future deliveries.

Next after this package: the user-controlled return-after-interruption policy in `docs/RETURN_AFTER_BREAK.md` and its interactions with evidence, active sessions, arc transitions and backup compatibility. The older audit below records the original date mismatch; PR #40 fixes it. AI analysis/coach remain later in the roadmap, animations LAST.

## Delivered source and verified APK — PR #39

PR https://github.com/szmitek/szmitek-abyss-protocol/pull/39 is merged. Reviewed head `f474bf697367bbe96ebe514d1c85c42c0e68b4b6`; merged main `7d821bd9c66662582c2c46fb7176d30a743a413b`; local, published and merged tree `2a5c6d5fbc06badab951c27402b821ad931f17d5` match. PR Quality run `34988236396` passed before merge: 152 tests, TypeScript, ESLint and Android export. See `docs/WARMUP_PROGRESSION.md` for behavior and unperformed phone checks. Schema/versionCode 14. No new dependencies, paid services, photo uploads or AI providers.

Main Quality run `34988388144` and Android APK run `34988388325` both completed successfully for the merged SHA above. APK publication was verified on 2026-09-15:

- Artifact `10404539359` belongs to run `34988388325` and exact main SHA `7d821bd9c66662582c2c46fb7176d30a743a413b`.
- Downloaded artifact ZIP SHA256 matches GitHub's digest: `7ad10907b56fd338c68bb7161e6b95792f97afabd4ec77636c060395da36c413`.
- Extracted APK SHA256 matches published release asset `565978930`: `b17346e496faaa0905acc803b32950d214a65aa3e4fb64b662cd05c792409e5c` (80,237,524 bytes).
- Binary manifest: versionCode 14, package `app.abyssprotocol.mobile`; previous verified APK has versionCode 13 and the same package.
- Signing certificate remains `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. A focused local check verified the v2 RSA signature over signed-data and the SHA256 chunked content digest in both the old and new APK, following the Android v2 format: https://source.android.com/docs/security/features/apksigning/v2 . This is not Android installation validation or a physical-device test.
- Published APK: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk

This package is complete; do not duplicate PR #39 or republish an older APK. The preview URL is reused, so retain the commit, workflow, asset ID and digest above when checking future deliveries. Phone upgrade/resume/keyboard and the flows in `docs/WARMUP_PROGRESSION.md` remain unperformed.

After this package, continue milestone 3 (long-term programming). The code audit in `docs/LONG_TERM_PROGRAMMING.md` identifies existing A/B/C, reduced-volume and arc-transition behavior plus gaps in missed-session handling, next-session dates and return after interruption. Standardized evidence and AI analysis remain in the full roadmap; animations stay LAST.

The date mismatch was reproduced with the real domain functions: for a Tuesday-start arc, the week beginning 2026-09-08 contains A on September 8, B on September 10 and C on September 12. On September 9 the display helper predicts September 11 while the next locked session is September 10. With no completed sessions, September 10 still selects B. These are next-package findings, not fixes included in version 14.

## Delivered source — PR #38

- Repository: `szmitek/szmitek-abyss-protocol`.
- Merged main: `94ca61bab4c949854449bd7927ced9cfbd4a94b2`.
- PR: https://github.com/szmitek/szmitek-abyss-protocol/pull/38
- Reviewed feature head: `fb9aae70807a139036093710616e71b3558cc932`.
- Reviewed/published/merged tree: `c9a0bb4ecebd641c83423e2f62f1b798078b9f2d` (identical).
- PR Quality run `34955919212` passed before merge: 141 tests, TypeScript, ESLint and Android export. Local checks also passed.
- Main Android APK run: `34956087120`; main Quality run: `34956087085`.

Package: independent HOME/GYM equipment lists, explicit machine/configuration identity, same-machine historical kg context and v13 storage/Vault compatibility. See `docs/LOADOUTS.md` for behavior and physical-device checks. No automatically increased machine targets or kilograms.

## Verified APK publication — 2026-09-15

- Main Quality and native Android build both completed successfully for the merged commit above.
- Artifact `10391887001` belongs to Android run `34956087120` and that exact main commit. Downloaded ZIP SHA256 matches GitHub's artifact digest: `ece8615cd6d8982b253f259ccd1db9cf4ac9bed336cc697250f8d858c1d6c31b`.
- Extracted APK SHA256 matches published release asset `565451235`: `d516b9c0e13e70960eca9bca1b219dbf5d652c2b9cee0563d46e8049f8de78c8` (80,226,604 bytes).
- Binary Android manifest reports versionCode 13 (previous verified APK: 12).
- Signing certificate SHA256 is unchanged: `fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`. The APK v2 RSA signature over signed-data was verified with the certificate's key. This is not a physical-device installation test.
- Release asset: https://github.com/szmitek/szmitek-abyss-protocol/releases/download/v0.1.0-preview.4/Abyss-Protocol-preview.apk
- The preview release URL is reused by subsequent deliveries. For future verification use the recorded commit, workflow, asset ID and digests; do not rely solely on the tag name.

Physical-device verification remains outstanding, including upgrade installation, keyboard/large-font layout, HOME/GYM switching, machine set selection, background/kill/resume and backup restore. Android export is not a native device test.

## Continuing constraints

Keep warm-ups separate from work sets, mastery and RPG rewards. Preserve equipment/readiness/movement restrictions, user control over kilograms, legacy records and Data Vault compatibility.

Continue the accepted full product roadmap in `docs/ROADMAP.md`, including long-term programming, standardized photo/test evidence and AI analysis/coach. English only. Animations are required and LAST. Base training remains usable offline without AI. No paid subscription or photo upload is authorized by the roadmap alone.

## Publication and recovery

The user explicitly renewed consent in the current chat on 2026-09-15 for push to this repository, PR creation, merge after green CI, and APK publication, including subsequent roadmap packages. The earlier automatic approval-review block was resolved. Shell git lacks GitHub credentials; connected GitHub tools successfully published the exact reviewed tree and merged PR #38.

The prior APK verification was also published on `docs/loadouts-delivery`; this feature branch carries that documentation forward. Inspect live git/GitHub state before resuming; do not duplicate PR #38 or publish an older APK as new. Keep reviewed checkpoints in git and publish a recoverable branch before waiting on CI.
