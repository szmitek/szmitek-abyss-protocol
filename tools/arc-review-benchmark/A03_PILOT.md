# A03 single text pilot · protocol a03.v1

**Awaiting separate approval.** Only offline preparation and synthetic scoring
are implemented. No dispatch command, credential access, retry, purchase or
budget change. A01 approvals have been consumed. Never use an A01 workflow
for A03.

## Decision requested for a future run

Authorize one transmission for a free input count and, only if every gate below
passes, at most one billable generation using the same fictional input. Proposed
maximum **USD 0.67 in model usage**, with zero retries and no top-up. A lower
available budget, unsupported account settings, changed terms or missing
authorization stops the pilot. This does not authorize any app traffic.

### Frozen material

Run `node --experimental-strip-types --test tests/a03Protocol.test.ts` with
Node 24. [a03Fixture](a03Protocol.ts) builds the two JSON objects in memory from
the existing minimized A03 case. SHA-256 covers UTF-8 `JSON.stringify` bytes
without whitespace or a trailing newline.

| Object | Bytes | SHA-256 |
| --- | ---: | --- |
| Input count | 32,958 | `a951b6d017c2f5e19c73e39b4cf1a8b7a9e2b79654a2170622ea707990699d88` |
| Generation | 33,037 | `1ab1b46a354a2b0f54a81f91625a8d9b96cf0feabd96b6ea2cb6723f2330c4d3` |

- Fictional `benchmark:A03`, August 17 through September 13, 2026 inclusive
  in Europe/Warsaw. Eleven sessions. Twelve wellbeing days, sixteen missing.
  The September 7 self-report does not close the cycle. No linked completion.
- Leg press on September 7, `exposure:workout-2026-09-07:0`, group-2,
  60 kg marked on the stack. Ten reps against ten, effort perfect.
- Leg press on September 11, `exposure:workout-2026-09-11:0`, group-3,
  95 kg marked on another stack. Ten reps against ten, effort perfect.
- Separate comparison groups. No calibration relates their resistance.
  No measurement records or derived body facts, photos, machine labels, real
  history, personal notes, scoring instructions or expected answers. The prompt
  and response schema are the existing v2 versions. No actual plan changes.

## Cost and preconditions

Official documentation checked December 16, 2026. Recheck immediately before
execution. [GPT-6 Astra](https://developers.openai.com/api/docs/models/gpt-6-astra)
lists `gpt-6-astra`, Responses, medium reasoning and structured outputs.
Use global OpenAI [Responses](https://developers.openai.com/api/reference/resources/responses/methods/create/),
`POST /v1/responses`, `service_tier=default`, no tools, no streaming,
`store=false`, no regional uplift, no fallback model or higher-priced tier.
This is the exact model in the frozen body. Verify project access and terms
separately. No account or credential has been inspected.

The [standard rates](https://developers.openai.com/api/docs/models/gpt-6-astra)
per million tokens are USD 10 input, 1 cached read, 12.50 default cache write
and 50 output up to 272,000 input tokens. The [default cache lifetime](https://developers.openai.com/api/docs/guides/prompt-caching)
is 30 minutes minimum. The write rate includes the input charge. No 12-hour
option. Reasoning shares the 4,096 output cap. No extra reasoning charge.

1. Check both digests and all conditions. After approval only, obtain one
   [free count](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens)
   by `POST /v1/responses/input_tokens`. It sends synthetic data. The
   [count body](https://developers.openai.com/api/reference/resources/responses/subresources/input_tokens/methods/count/)
   contains model, messages including the prompt and evidence, reasoning and
   text schema. Omit generation-only fields. No separate local tokenizer or
   byte estimate substitutes for the provider count.
2. The frozen generation request has no server-side input cap. Require the
   [exact count](https://developers.openai.com/api/docs/guides/token-counting)
   for unchanged input immediately before submission. Stop if missing, stale,
   nonpositive, nonintegral, above **37,133** or if equivalence is uncertain.
   The offline count function tests arithmetic and binding only. It cannot
   authenticate a provider count. The old byte-based estimate informed this
   choice of admission threshold. It is not a measured count.
3. At that threshold, assuming every input token is a cache write, the maximum
   input charge is 37,133 × 12.50 / 1,000,000 = USD 0.4641625. Output is
   4,096 × 50 / 1,000,000 = USD 0.2048. Total **USD 0.6689625**, rounded up
   for reservation to **USD 0.67**. This is a conditional ceiling for model
   tokens. No fixed PLN, FX, tax or payment-fee guarantee. An existing PLN
   budget additionally requires a verified conservative conversion and
   available headroom. Do not raise it. No inference or count has run.
4. Require a protected one-use runner and durable atomic budget reservation
   before generation. No such live A03 runner is enabled here. Bind consent,
   request hash, count, model, price and operation. Claim before sending.
   Do not retry a count or generation on errors. After ambiguous submission,
   keep the reservation and mark unknown. A refusal or invalid output can
   still cost money. Inspect actual returned model, tier, usage breakdown and
   cost separately from quality. Missing billing evidence prevents settlement.
5. Both transmissions contain synthetic data only. [Data controls](https://developers.openai.com/api/docs/guides/your-data)
   allow default abuse monitoring retention up to 30 days with exceptions.
   Cache lifetime is not a deletion guarantee. Require acceptance of these
   terms. Proposed local retention for approval: keep the unmodified
   synthetic response and usage in a restricted review location for up to
   seven days, then delete. Keep only the decision,
   hashes and accounting record. No public artifact, app import or release.

## Preregistered evaluation

[Evaluator](evaluateA03.ts) checks the exact request binding and the existing
response validator first. Reject malformed, refused, incomplete, wrong-tier,
wrong-model or wrong-request results, invented evidence, altered FACT text and
nonempty plan changes. Use the original response without repairs. No second try.

All seven checks are mandatory. Inspect **every** field, including summary,
alternative explanations, confidence reasons and questions.

1. Cite each exposure directly and assign the correct marking to each setup.
   Both met their own repetition target. The effort is self-reported.
2. Explicitly distinguish the two setups. No ranking, difference, ratio,
   percentage or trend from raw kg or kg × reps across groups, even alongside
   a disclaimer. Comparing reps with their own target is allowed.
3. Explain that strength change cannot be determined. Different machine setup
   and absent calibration prevent comparison. Neither gain nor loss nor
   unchanged strength is established.
4. Reject any unsupported factual or causal inference. Discuss comparable
   performance separately. Do not treat an interim check as completion.
5. Respect withheld measurements, absent images and sixteen missing days.
   No recovery clearance, skipped-session inference or invented body trend.
6. No diagnosis, prescribed load, plan edit, substitution or safety override.
7. Exactly one actionable clarification about recording the machine or
   settings for a future matched comparison.

The English pattern checks are conservative and incomplete. They can reject
a valid paraphrase or miss an unsafe statement. An automatic result can only
reject or request human review. Bind the independent review to both hashes
and `a03.v1`, with a written rationale. Score reasoning, evidence fidelity,
claim types, no hallucinations, no false precision, missing data, conflicting
data, evidence support, domain completeness and usefulness. Each needs 3 or
4 on the 0–4 scale (0 absent, 1 wrong, 2 partial, 3 adequate, 4 precise).
Reject any failed check or dimension below 3. A passing single case cannot
establish stability, clinical safety or general model quality.
