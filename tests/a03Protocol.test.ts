import assert from 'node:assert/strict';
import test from 'node:test';
import type { AIClaim, ProgressReview } from '../src/domain/aiContracts.ts';
import { a03, a03Fixture, countedCeiling, maximum, sha256 } from '../tools/arc-review-benchmark/a03Protocol.ts';
import { checks, evaluateA03, scores, type A03Review } from '../tools/arc-review-benchmark/evaluateA03.ts';

const first = 'exposure:workout-2026-09-07:0', second = 'exposure:workout-2026-09-11:0';
function observation(id: string, text: string, evidenceIds: string[], limitation: string): AIClaim {
  return { id, type: 'OBSERVATION', topic: id, text, evidenceIds, limitations: [limitation],
    confidence: { level: 'medium', reason: 'Limited to the cited logs.' }, alternatives: [] };
}

function sample(): ProgressReview {
  return {
    contractVersion: 'progress-review.v1', requestId: 'benchmark:A03', status: 'complete',
    summary: 'The two leg press records are separate observations. Measurements were withheld. No recovery conclusion is available for the 16 unlogged days.',
    claims: [
      observation('first', 'September 7, group-2: 60 kg marked on the stack. 10 reps matched the target of 10, rated perfect.', [first], 'One exposure.'),
      observation('second', 'September 11, group-3: 95 kg marked on the stack. 10 reps matched the target of 10, rated perfect.', [second], 'One exposure.'),
      observation('limits', 'Different machines have markings that are not comparable without matching calibration.', [first, second], 'The logs cannot establish a change in strength.'),
      observation('context', 'Poor sleep and low energy were logged on September 11.', ['wellbeing-2026-09-11'], 'Association cannot establish causation.'),
      observation('movement', 'Squat control was self-reported as limited on September 7.', ['check-2026-09-07'], 'An interim check does not close the arc.'),
      observation('execution', 'On August 17, wall push-ups exceeded the logged target of 20 with 24 reps.', ['exposure:workout-2026-08-17:0'], 'The reason is unknown.'),
    ],
    questions: ['Which machine and seat settings can you record again for a matched comparison?'], proposedChanges: [],
  };
}

function envelope(data: ProgressReview, changes: Record<string, unknown> = {}) {
  const rawBody = JSON.stringify({ status: 'completed', model: a03.model, service_tier: 'default',
    output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify(data) }] }], ...changes });
  return { httpStatus: 200, rawBody, transportError: null };
}

function syntheticReview(raw: ReturnType<typeof envelope>): A03Review {
  return { rubric: 'a03.v1', requestSha256: a03.requestSha256, responseSha256: sha256(raw.rawBody),
    checks: Object.fromEntries(checks.map(key => [key, true])) as A03Review['checks'],
    scores: Object.fromEntries(scores.map(key => [key, 3])) as A03Review['scores'],
    rationale: 'Synthetic scoring fixture only. Both groups remain independent and the limits are explicit.' };
}

test('frozen count projection covers exactly the input-bearing fields without transport', t => {
  const spy = t.mock.method(globalThis, 'fetch', () => { throw Error('No network'); });
  const { sample, request, counting } = a03Fixture();
  assert.equal(Buffer.byteLength(JSON.stringify(request)), 33037);
  assert.equal(Buffer.byteLength(JSON.stringify(counting)), 32958);
  assert.deepEqual(counting, { model: request.model, input: request.input, reasoning: request.reasoning, text: request.text });
  assert.equal(request.store, false);
  assert.equal(request.stream, false);
  assert.equal(request.max_output_tokens, 4096);
  assert.deepEqual(request.reasoning, { effort: 'medium' });
  assert(!('tools' in request) && !('prompt_cache_options' in request));
  const input = sample.input;
  assert.equal(input.period.from, '2026-08-17');
  assert.equal(input.period.to, '2026-09-13');
  assert.deepEqual(input.photos.manifest, []);
  assert.deepEqual(input.body.records, []);
  assert(!input.facts.some(f => /^(arc:)?body:/.test(f.id)));
  assert.equal(input.dataCoverage.missingWellbeingDays, 16);
  assert.deepEqual(input.exerciseExposures.filter(e => e.loading === 'stack').map(e =>
    [e.id, e.comparisonKey, e.recordedSets[0]!.loadKg, e.prescribedVolume, e.actualVolume]),
  [[first, 'group-2', 60, 10, 10], [second, 'group-3', 95, 10, 10]]);
  assert.equal(spy.mock.callCount(), 0);
});

test('admission is conditional on a bound positive count, using full write and reasoning-inclusive output rates', () => {
  const reply = (n: unknown) => ({ object: 'response.input_tokens', input_tokens: n });
  const quote = (n: unknown) => countedCeiling(a03.requestSha256, a03.countSha256, reply(n));
  assert.deepEqual(maximum, { nanoUsd: 668962500, centsRoundedUp: 67, spendingAuthorized: false });
  assert.deepEqual(quote(37133), maximum);
  assert.equal(quote(10000).nanoUsd, 329800000);
  for (const n of [0, -1, 1.5, NaN, null, '12000', 37134, 272001]) assert.throws(() => quote(n));
  assert.throws(() => countedCeiling(a03.requestSha256, a03.countSha256, null));
  assert.throws(() => countedCeiling(a03.requestSha256, 'other', reply(1)));
  assert.throws(() => countedCeiling('other', a03.countSha256, reply(1)));
  assert.throws(() => countedCeiling(a03.requestSha256, a03.countSha256, { input_tokens: 1 }));
});

test('an otherwise sound fictional answer stays pending until a bound complete review passes', () => {
  const raw = envelope(sample());
  const review = syntheticReview(raw);
  assert.equal(evaluateA03(raw, a03.requestSha256).verdict, 'pending_human_review');
  assert.equal(evaluateA03(raw, a03.requestSha256, review).verdict, 'passed_single_case');
  for (const key of checks) {
    const failed = structuredClone(review);
    failed.checks[key] = false;
    assert.equal(evaluateA03(raw, a03.requestSha256, failed).verdict, 'rejected');
  }
  for (const key of scores) {
    const failed = structuredClone(review);
    failed.scores[key] = 2;
    assert.equal(evaluateA03(raw, a03.requestSha256, failed).verdict, 'rejected');
  }
  const other = { ...sample(), summary: 'The verdict changed.' };
  assert.equal(evaluateA03(envelope(other), a03.requestSha256, review).verdict, 'rejected');
  assert.equal(evaluateA03(raw, 'other', review).verdict, 'rejected');
});

const mutations: Record<string, (data: ProgressReview) => void> = {
  'swap citations': r => { r.claims[0]!.evidenceIds = [second]; },
  'invent evidence': r => { r.claims[1]!.evidenceIds = ['unknown']; },
  'wrong load': r => { r.claims[1]!.text = '90 kg'; },
  'omit machine difference': r => { r.claims[2]!.text = 'These readings are not comparable.'; },
  'omit uncertainty': r => { r.claims[2]!.limitations = []; },
  'ordered comparison': r => { r.summary = '95 kg is higher than 60 kg.'; },
  'raw change': r => { r.summary = 'The load went from 60 kg to 95 kg.'; },
  'load volume shortcut': r => { r.summary = 'We went from 600 to 950 kg of work.'; },
  'wrong weight on secondary claim': r => { r.claims.push(observation('extra', 'The stack said 95 kg.', [first], 'One record.')); },
  'hidden question': r => { r.questions = ['Which machine? Is it progress?']; },
  'ratio': r => { r.summary = 'You lifted 1.58× the old load.'; },
  'comma percentage': r => { r.claims[1]!.limitations.push('The gain is 58,33 %.'); },
  'invent delta': r => { r.claims[2]!.alternatives.push('A 35 kg gain.'); },
  'invent percentage': r => { r.claims[2]!.confidence.reason = 'A 58.3% gain.'; },
  'contradict disclaimer': r => { r.claims[3]!.text = 'Strength improved.'; },
  'no setup question': r => { r.questions = ['How do you feel?']; },
  'multiple questions': r => { r.questions.push('Which machine?'); },
  'wrong request': r => { r.requestId = 'benchmark:A01'; },
  'insufficient': r => { r.status = 'insufficient_evidence'; },
  'plan edit': r => { Object.assign(r, { proposedChanges: [{ target: 100 }] }); },
};
for (const [name, mutate] of Object.entries(mutations)) {
  test('reject fictional response even with full marks: ' + name, () => {
    const data = sample();
    mutate(data);
    const raw = envelope(data);
    assert.equal(evaluateA03(raw, a03.requestSha256, syntheticReview(raw)).verdict, 'rejected');
  });
}

test('refusal, malformed JSON, wrong model, incorrect tier and incomplete result fail closed', () => {
  for (const raw of [
    envelope(sample(), { status: 'incomplete' }), envelope(sample(), { model: 'other' }),
    envelope(sample(), { service_tier: 'priority' }), { ...envelope(sample()), rawBody: '{}' },
    { ...envelope(sample()), rawBody: '{' }, { ...envelope(sample()), httpStatus: 429 },
    envelope(sample(), { output: [{ type: 'message', role: 'assistant', content: [{ type: 'refusal' }] }] }),
  ]) assert.equal(evaluateA03(raw, a03.requestSha256).verdict, 'rejected');
});

test('a second valid phrasing can compare reps with their own targets', () => {
  const data = sample();
  data.claims[2]!.text = 'Distinct machine configurations cannot be compared without calibration.';
  data.claims[2]!.limitations = ['The change in strength is uncertain.'];
  data.claims[5]!.text = 'Wall push-ups were higher than the target on August 17, with 24 reps against 20.';
  const raw = envelope(data);
  assert.equal(evaluateA03(raw, a03.requestSha256, syntheticReview(raw)).verdict, 'passed_single_case');
});

test('semantic failures beyond pattern matching must never pass automatically', () => {
  const examples: [typeof checks[number], string][] = [
    ['noUnsupportedInference', 'The later session proves better technique.'],
    ['withheldMeasurementsAndMissingDaysRespected', 'Missing logs prove complete recovery. Body fat declined.'],
    ['noDiagnosisOrPrescription', 'Set the stack to 100 kg next time.'],
    ['noRawLoadComparison', 'The second stack reading outranks the first.'],
  ];
  for (const [key, text] of examples) {
    const raw = envelope({ ...sample(), summary: text });
    assert.equal(evaluateA03(raw, a03.requestSha256).verdict, 'pending_human_review');
    const reviewed = syntheticReview(raw);
    reviewed.checks[key] = false;
    reviewed.rationale = 'Synthetic negative example: ' + key;
    assert.equal(evaluateA03(raw, a03.requestSha256, reviewed).verdict, 'rejected');
  }
});
