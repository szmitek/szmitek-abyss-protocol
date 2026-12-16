# Text Arc Review delivery contract

## Private scopes and interruption rehearsal after #72

Open **Progress → Arc Review · Offline → Inspect Text AI Data · Offline**.
The default draft excludes measurements, derived body facts, protocol
references and measurement coverage. Its empty fields carry an explicit
withheld-data explanation. Include measurements for this preview only.
Returning or changing the input resets this choice. The displayed SHA-256
covers the exact expandable JSON. The preview costs 0 PLN, authorizes no
spend and cannot send. A future quote must also bind the final prompt,
evidence, response schema, model, purpose, retention terms and spending limit.

Work and warm-up sets retain actuals, loads and effort. Machine labels, setup
IDs, setup locations and load-decision history are removed. The app replaces
comparison keys, including those embedded in fact IDs, with snapshot-local
groups. Preserve the distinction between different machines even at the same
load. Only a linked completion closes an arc. The original local records and
frozen benchmark remain unchanged. Dates, record identifiers, readiness and
movement checks can still identify a person. This is a sensitive draft.
An allowlist cannot detect every secret or instruction embedded in a string.

### Repeatable offline evidence

Run `node --experimental-strip-types --test tests/offlineRehearsal.test.ts`
on Node 24. The test verifies the six archived A01 v2 hashes and validates
the original seven claims against the original input. It rejects reuse on
the reduced package. The historical cost is 1.216070 PLN at FX4. That
approval was consumed. No paid run or journal update is part of this check.

Both scopes were checked on A01–A10. The tests exercise evidence links,
missing data, conflicting statements, injected instructions, incomparable
machines, unlinked reassessments and prescribed versus recorded volume.
Adversarial statements are intentionally retained in the synthetic cases.
These checks measure input behavior and replay only. They give no new
evidence of model accuracy, stability or resistance to malicious text.

| Fictional case | Scope | Preview bytes | Simulated ceiling in PLN |
| --- | --- | ---: | ---: |
| A01 | Measurements excluded | 15,046 | 2.491550 |
| A01 | Measurements included | 29,845 | 3.636000 |
| A03 | Measurements excluded | 17,520 | 2.675850 |
| A03 | Measurements included | 32,319 | 3.820300 |

The estimate covers the full synthetic v2-style body with a compact evidence
index, historical benchmark tariff, FX4, 4096 framing allowance and 4096
output cap. The simulated 3.70 per-request ceiling blocks A03 with measurements.
The 10 PLN monthly simulation also rejects excess reservations. These are
test constants, never live prices, an invoice or authorization.

`tools/arc-review-benchmark/offlineRehearsal.ts` is a Node-only harness for
one fictional owner. A local SQLite transaction stores a fixture operation,
a fingerprint, month and maximum before returning a single claim. A fresh
process can look up an unknown outcome by fixture ID. No input, response,
consent text or credentials enter that store. A lost journal blocks execution.
The simulation has no dispatch, reconciliation or release. It cannot prove
external exactly-once delivery. It is separate from the mobile in-memory demo,
app data, Vault and real accounting. The app still has no cross-launch
operation recovery.

A useful next evaluation would be **one synthetic A03 with measurements
excluded**. Check whether different machine groups prevent a false strength
claim from 60 to 95 kg. The test pins the synthetic v2-style request
(33,037 UTF-8 bytes), SHA-256
`1ab1b46a354a2b0f54a81f91625a8d9b96cf0feabd96b6ea2cb6723f2330c4d3`.
Require separate evidence for both exposures, no comparable load gain,
no inference from withheld body data or 16 missing wellbeing days, no
diagnosis or autonomous change, and one actionable clarification question.
Before any live test, verify current rates and available budget, then obtain
independent approval for the provider, exact request, retention policy,
one call and a hard maximum.
Do not reuse the A01 workflows. Personal records and photos remain out of scope.

## Local test on a fictional arc

The test is off by default. To opt in for one local Expo session, run
`EXPO_PUBLIC_ARC_REVIEW_DEMO=1 npm start -- --offline`. Restart without the flag
to return to the default interface. No private configuration is required.

1. Open **Progress → Arc Review · Offline → Test Analysis · Fictional Data**.
   This separate route works even with no personal arc. The regular
   **Inspect Text AI Data · Offline** view stays read-only.
2. Inspect the June 1–28 sample, expand the exact JSON and compare the SHA-256.
   The test builds four fictional workouts without receiving an AppStore snapshot.
   No photo references, credentials, files or previous reports enter the mock.
3. Check the local provider, Arc Review session retention and 0 PLN maximum. Agree,
   withdraw consent and confirm the run button disappears. Agree again and tap
   **Run Test Once** twice. Expect a single marked test report with four sessions
   and a change from 16 to 22 recorded wall push-ups across the first and last
   sessions. This measures session volume. Recovery remains unknown.
4. Choose **Back to Arc Review** and then **Resume Test · Check Status**.
   The same request ID and report should reappear. **Exit Test** discards the
   operation. Reopening the test then creates a new ID and requires fresh consent.
5. To leave before the response arrives, choose **Run & Return to Arc Review**
   after confirmation. Resume the test. If the adapter is still busy or the
   response was lost, **Check Test Status** reads the same operation again.
   The 10-minute quote expires at the UTC month boundary if that comes first.
   Expiry blocks new execution and still allows retrieval of a submitted result.

## One synthetic coach decision

After a validated report, **Demo Coach** offers a change to the next fictional
wall push-up session. The sample progresses from 2 × 8 to 2 × 11. The final
set on June 23 is marked too hard. The local rule follows the report's
volume comparison to this recorded set and uses the same target reduction
and exercise minimum as the workout generator. Missing or incompatible
evidence, safety holds and failed reports suppress the proposal. The mock
response must still contain an empty list of plan changes.

- Before either choice, the demo plan stays at 2 × 11. Approving a review
  only authorizes the analysis.
- **Accept Demo Change** updates only the sample target to 2 × 9.
- **Reject Demo Change** retains 2 × 11.

The first choice wins for that request. Returning to Arc Review and resuming
the test preserves the decision, even after repeated taps or status reads.
**Exit Test** or leaving Arc Review discards the sample plan. A fresh test
requires fresh consent and begins undecided. The plan has no AppStore,
workout history, XP, storage or backup connection.

## Missing equipment in the next fictional session

From the same **Test Analysis · Fictional Data** screen, choose a scenario
before consent. Switching generates a new request ID, preview and quote.
After consent, withdraw it to switch. After submission, only **Exit Test**
or leaving Arc Review allows a new test.

- **Try Missing Dumbbells** uses four sample goblet squat workouts with a
  6 kg dumbbell. The next session has bodyweight equipment only. Inspect
  the JSON, agree and run the test. The local coach follows the validated
  volume comparison to the last workout. It explains the missing equipment
  and offers **Dumbbell Goblet Squat → Bodyweight Squat** at 2 × 11.
  Acceptance changes just that exercise in memory. Rejection retains the
  goblet squat. Neither action changes recorded loads or repetitions.
- **Try Excluded Substitute** adds a local exclusion for Bodyweight Squat.
  The preview identifies this restriction outside the mock payload.
  Expect **No suitable substitute** with no decision buttons. The demo
  considers only this squat pair. It also checks equipment in both the
  snapshot and sample profile, target bounds, safety and movement checks.
- **Try Last Set Too Hard** restores the original wall push-up example
  before consent. One test can offer at most one change.

## Offline transport and recovery

The in-memory ledger in `src/domain/textDelivery.ts` is also used by the
developer prototype. Zero-cap instances accept explicitly free mock quotes
only. The mobile SHA-256 implementation uses `@noble/hashes` and is checked
against the Node digest of the canonical preview. A synchronous claim and a
shared promise prevent duplicate execution. Consent can be withdrawn until
the claim. No training or profile data is written.

`src/data/reviewProvider.ts` composes the local adapter for each demo. The
`ArcTransport` interface in `src/domain/arcTransport.ts` separates submission
of the canonical package, quote and consent from status reads. A read carries
only the operation ID, request ID and digest. The local adapter checks the
confirmed quote and canonical bytes, then calls the existing mock-only
`runWeeklyReview` with networking forbidden. The client verifies response
identity, provenance, structure and evidence again, including on recovery.
Invalid output closes the operation. Provider errors stay private.

After a ten-second wait or an interrupted response, the app offers status
lookup. Concurrent reads share one promise. The first completed or rejected
outcome is final. Leaving the test for Arc Review keeps the operation in memory.
**Exit Test**, leaving Arc Review for Progress or process loss discards it.
A provider failure with no stored result can remain unresolved. No status
check triggers another analysis.

No result, consent or operation is written to storage or backups. Process loss
ends the demo and cannot replay it. Durable recovery, authentication and any
real provider integration remain separate work. The notes below describe the
original design and earlier checkpoints.

## Original delivery design

Status: design only, 2026-10-09. No cloud adapter, endpoint, account, credential,
network request or app activation is introduced. This follows the bounded A01 v2
pass; one synthetic success is not a production quality guarantee.

## Existing seams

`src/data/reviewProvider.ts` composes MockAIProvider. `runWeeklyReview` in
`src/domain/reviewSession.ts` rejects every non-mock mode, detaches input and
validates output with `validateProgressResponse`. Keep that gate intact until
an explicitly scoped integration replaces it. `reviewRevision` is exact local
JSON equality, not a cryptographic digest or an idempotency key.

A future adapter may reuse the evidence contracts and validation. It must not
reuse benchmark Actions, environment secrets or the benchmark budget branch as
a personal-data production service. The benchmark input is synthetic and its
manual workflows are developer-only.

## User flow

1. Select a four-week arc. The existing local summary remains available offline.
2. Build a detached text-only snapshot and display its dates, data categories,
   missing-data coverage and an expandable exact outgoing payload preview.
   Show that optional photos are excluded; do not read or encode image files.
3. Present the provider, purpose, maximum authorized cost and retention policy.
   Quote retrieval must send only the minimum metadata needed to price/authorize,
   not the personal review body before consent. Expired quotes block submission.
4. Confirmation authorizes one immutable request. Editing the period, snapshot,
   model, prompt version or price invalidates that confirmation.
5. After submission, show status for the same operation. A lost connection offers
   status recovery, not a fresh paid request. Training remains available.
6. Show only a validated result bound to that snapshot. If current local data
   changed, label the report historical/stale rather than presenting it as the
   latest analysis. No generated plan changes are applied.

All interface copy remains English, consistent with the app. Report archiving is
a separate feature: current reports are ephemeral and storage schema v17 remains
unchanged by this design.

## Operation envelope (proposed version `text-arc-delivery.v1`)

| Field | Requirement |
|---|---|
| operationId | Random unique identifier for a logical operation, persisted before send; never a secret or authorization mechanism. |
| input | Detached WeeklyReviewInput with supported arc context; size/type/field whitelist validation. |
| inputDigest | SHA256 over a specified canonical UTF-8 serialization; server recomputes it. Never substitute reviewRevision or trust client hash alone. |
| consent | Explicit purpose/provider/data version, user-confirmed timestamp, digest and maximum cost in integer minor accounting units. |
| quoteId | Server-issued expiring quote bound to authenticated owner, digest, model/prompt versions and cap. |
| requestId | Unique review correlation ID; server and client reject output for another request. |

Server-owned credentials never enter Expo configuration, AsyncStorage, backups,
logs, APK or user-supplied request fields. Authentication/hosting choices remain
unselected; before activation, enforce per-owner reads, writes, quotas and results.
Operation IDs alone do not grant access.

## Durable execution rules for the future service

Atomically bind `(owner, operationId)` to immutable digest and consent, and reserve
budget before provider submission. Same key and body returns the existing state;
same key with a different body is a conflict. Concurrent taps must converge to one
operation. Limits are enforced on the service; client estimates are informational.

Suggested states: prepared, reserved, submitted, completed, rejected_output,
failed_before_send, unknown_outcome, cancelled_before_send. Terminal errors may
consume cost: distinguish failure to produce a valid review from failure to bill.

- A proven pre-send failure may release its reservation transactionally.
- A crash after reservation but before reliably knowing whether submission began
  is an unknown outcome, not permission to resubmit.
- Timeout, client cancellation after submit, connection loss, malformed paid
  output and app restart never authorize a second model call.
- Keep the reserve for an unknown outcome. Recover state/read an existing result
  where possible; reconciliation requires evidence. Do not silently reset it.
- Even provider idempotency support must be verified before relying on it; this
  design does not promise exactly-once external execution across ambiguous crashes.
- A new operation after a paid rejection needs a newly priced explicit consent.
- Respect global and per-owner caps across concurrency and month boundaries;
  reconcile charges against the original reservation, not a convenient new month.

Persisting the client operation pointer and immutable request binding will need
an explicit storage/Vault migration design before implementation. Do not copy
large private snapshots into general backups by default merely for recovery.

## Validation and data handling

Validate the input schema, bounds, sizes, permitted versions and authenticated
ownership before reserving/spending. Pin server-side prompt/model/contract versions.
Apply `validateProgressResponse` on both sides against the exact submitted input;
reject unknown evidence IDs, wrong request IDs, malformed envelopes and unsupported
proposed changes. Structural acceptance is not a proof of semantic accuracy.

The backend must choose and disclose a concrete retention/deletion policy before
activation, including temporary encrypted result recovery, expiration, user
removal and provider retention limitations. Logs should contain operational IDs,
status and accounting only, not wellbeing, measurements, payloads or model text.
Photos, local image URIs and image metadata unnecessary for text analysis must be
excluded from transport. No personal data is uploaded during offline preparation.

## Implementation acceptance matrix

| Scenario | Required outcome |
|---|---|
| No consent / changed snapshot / expired quote | No provider submission; return to confirmation. |
| Double tap / two workers | One reserved logical operation; no duplicate call. |
| Reused operation ID, different payload | Conflict before spending. |
| Different user asks for operation/result | Deny without exposing its existence/content. |
| Client closes screen after submit | Submission may finish; reserve remains and status can be recovered. |
| Provider timeout or service crash near submission | Unknown outcome; no automatic resubmission or refund. |
| Invalid paid output | Reject report, retain measured cost; no automatic repair call. |
| Correct result for older snapshot | Historical label; no overwrite of a newer active report or training state. |
| Budget unavailable / unaffordable quote | No call; local training and summaries work. |
| App restart / backup restore | Recover one pending operation without creating a second; define migration first. |
| Result expires or user deletes it | Explain unavailability; never regenerate automatically. |
| Photo library available | No photo access/upload in this text-only operation. |

The first implementation can exercise these transitions against a fake transport
and fake durable ledger with deterministic tests, at zero provider cost. Before
real integration: select authentication/hosting, specify retention and migration,
verify current provider/pricing capabilities and agree the personal-data scope.
Additional real A02–A10 or photo evaluations require their own bounded budget.

## Offline prototype implemented

`tools/arc-review-benchmark/textDelivery.ts` now models metadata-bound confirmation,
registered quotes, global/per-owner reservation caps, a single submission claim,
pre-send cancellation, unknown outcomes and late completion. All accounting uses
integer micro-PLN. Known paid completion retains its conservative reserve until a
separate reconciliation design exists; above-cap measured usage is recorded rather
than hidden. Quote expiry and month boundaries are checked again before submission.

Ten tests in `tests/textReviewDelivery.test.ts` cover changed binding fields, invalid
prices/times, twelve concurrent duplicate commands, uncertainty without retry,
pre-send cancellation, late expiry, rejected paid output, budget limits, detached
copies/owner scoping and wrong-request/stale results. The fake transport is a counter,
not a model provider. Full suite:274 tests pass.

This is deliberately a developer-only in-memory prototype, not a production
service or client integration. It assumes trusted caller identity and validated
input digests; its metadata SHA256 does not authenticate a user or validate the
review body. It cannot survive process loss, verify output semantics, display
consent UI, persist a pending operation, issue a real quote or recover a result
after restart. No cloud provider is enabled. Next implementation must add those
adapters and their integration tests; keep the existing mock-only gate until then.


## Offline mobile preview (next bounded package)

The existing Arc Review screen now provides **INSPECT TEXT AI DATA · OFFLINE**.
A separate screen shows the selected arc/time zone, actual data categories,
coverage counts, exclusions, byte size and expandable exact canonical JSON.
It explicitly labels the provider, price and retention policy as unconfigured;
there is **no consent, quote, submit control or network transport**.

The mobile-safe pure module `src/domain/textArcPreview.ts` prepares
the detached `text-arc-payload.v1` candidate, strips the entire photo
manifest, fails closed on unknown top-level/photo fields, media URIs, unsupported
JSON and a 256 KiB UTF-8 limit. Existing source records are not mutated. The
developer-only SHA-256 adapter reuses the same canonical preview bytes; Node
crypto never enters the Expo runtime.

This is a preflight/inspection UI, **not a server-validated request contract**.
It does not solve user authentication, durable operation identity, consent
binding, semantic output validation, retention/deletion, cost reconciliation
or external provider idempotency. A future backend must independently validate
all nested fields, digest and auth scope. No photos or personal records are sent.

Before a real provider is enabled: design and implement secure backend storage
and owner isolation, consent and quotation UX, a per-operation persistence
migration, status recovery and measured cost handling. The local review and
offline training always remain available. Follow the physical-device checklist;
CI alone does not prove full phone usability.


## Strict nested client preflight (APK23)

The mobile preview now checks a closed nested field schema for facts, exposures,
recorded and warm-up sets, machine configuration, wellbeing, movement results,
measurements and summary statistics, arc boundaries and current profile context.
Unknown fields fail closed instead of being copied into the candidate text request.
Date format, finite numbers and nonnegative integer counts are checked. A populated
fixture is covered in addition to privacy and malformed-payload cases.

This is **not** a production backend request validator. Client data, numeric
relationships, authentic provenance, authorization and model-generated claims
still need independent server validation. The preflight is deliberately strict:
future schema fields require an explicit allowlist update and regression test.
No data transfer, real provider or charge is enabled by this package.
