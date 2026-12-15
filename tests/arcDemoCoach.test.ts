import assert from 'node:assert/strict';
import test from 'node:test';
import { createArcDemo } from '../src/data/reviewProvider.ts';
import { offlineArcTransport } from '../src/data/offlineArcTransport.ts';
import { prepareArcDemo } from '../src/domain/arcDemo.ts';
import { proposeDemoChange } from '../src/domain/arcDemoCoach.ts';
import { MockAIProvider } from '../src/domain/mockAIProvider.ts';
import { createProfile, INITIAL_SNAPSHOT } from '../src/domain/profile.ts';

async function reviewed() {
  const demo = createArcDemo();
  assert.equal(demo.coach(), null);
  const consent = demo.confirm();
  assert.equal(demo.coach(), null);
  const outcome = await demo.submit(consent);
  assert.equal(outcome.status, 'completed');
  const suggestion = demo.coach();
  assert(suggestion);
  return { demo, consent, report: outcome.report, suggestion };
}

test('a verified report offers one local change without changing the plan or accepting provider actions', async () => {
  const { demo, report, suggestion } = await reviewed();
  assert.deepEqual(report.proposedChanges, []);
  assert.equal(suggestion.decision, null);
  assert.equal(suggestion.plan, suggestion.original);
  assert.deepEqual(suggestion.plan, { exerciseId: 'wall-pushup', sets: 2, reps: 11 });
  assert.deepEqual(suggestion.proposed, { ...suggestion.plan, reps: 9 });
  const last = demo.preview.input.exerciseExposures.at(-1)!;
  assert.equal(last.recordedSets.at(-1)?.effort, 'too-hard');
  assert(suggestion.reason.includes(last.dateKey));
  assert.match(suggestion.reason, /too hard/);
});

for (const decision of ['accepted', 'rejected'] as const) {
  test(`${decision} is final across duplicate taps, conflicting actions, resubmission and recovery`, async () => {
    const initial = structuredClone(INITIAL_SNAPSHOT);
    const { demo, consent, report, suggestion } = await reviewed();
    const snapshot = structuredClone(demo.preview.input);
    const originalReport = structuredClone(report);
    const result = demo.decide(suggestion.id, decision);
    assert(result);
    assert.equal(result.decision, decision);
    assert.equal(result.plan, decision === 'accepted' ? suggestion.proposed : suggestion.original);
    assert.equal(demo.decide(suggestion.id, decision), result);
    assert.equal(demo.decide(suggestion.id, decision === 'accepted' ? 'rejected' : 'accepted'), result);
    await Promise.all([demo.submit(consent), demo.checkStatus(), demo.checkStatus()]);
    assert.equal(demo.coach(), result);
    assert.equal(suggestion.plan.reps, 11);
    assert.deepEqual(demo.preview.input, snapshot);
    assert.deepEqual(report, originalReport);
    assert.deepEqual(INITIAL_SNAPSHOT, initial);
  });
}

test('stale, foreign and malformed decisions cannot modify the next demo session', async () => {
  const previous = await reviewed();
  previous.demo.decide(previous.suggestion.id, 'accepted');
  const { demo, suggestion } = await reviewed();
  assert.equal(demo.decide(previous.suggestion.id, 'accepted'), null);
  assert.equal(demo.decide(suggestion.id, 'other' as 'accepted'), null);
  assert.equal(demo.coach()?.decision, null);
  assert.equal(demo.coach()?.plan.reps, 11);
  demo.preview.input.exerciseExposures.at(-1)!.recordedSets.at(-1)!.effort = 'perfect';
  assert.equal(demo.decide(suggestion.id, 'accepted'), null);
  assert.equal(demo.coach(), null);
});

test('the coach stays unavailable until a lost reply is recovered, with one analysis only', async () => {
  const local = offlineArcTransport(new MockAIProvider());
  let calls = 0;
  const demo = prepareArcDemo({ ...local, async submit(request) {
    calls++;
    await local.submit(request);
    throw Error('Lost response');
  } });
  assert.equal((await demo.submit(demo.confirm())).status, 'unknown_outcome');
  assert.equal(demo.coach(), null);
  assert.equal((await demo.checkStatus()).status, 'completed');
  const proposal = demo.coach()!;
  demo.decide(proposal.id, 'accepted');
  await demo.checkStatus();
  assert.equal(demo.coach()?.plan.reps, 9);
  assert.equal(calls, 1);
});

test('rejected output cannot offer or apply a demo change', async () => {
  const demo = prepareArcDemo({ ...offlineArcTransport(new MockAIProvider()), submit: async () => ({ status: 'completed' }) });
  assert.equal((await demo.submit(demo.confirm())).status, 'rejected_output');
  assert.equal(demo.coach(), null);
  assert.equal(demo.decide(demo.preview.input.requestId + ':reduce-reps', 'accepted'), null);
});

test('a cited, complete comparison and too-hard feedback are required, and the exercise minimum is respected', async () => {
  const { demo, report } = await reviewed();
  const input = structuredClone(demo.preview.input);
  const profile = createProfile({ goal: 'strength', experienceLevel: 'beginner', workoutDuration: 20,
    workoutsPerWeek: 2, availableEquipment: ['none'] });
  profile.movementAssessments = [input.arcContext!.checkpoints.completion!];
  const last = input.exerciseExposures.at(-1)!;
  const propose = () => proposeDemoChange(input, report, profile);
  assert.equal(propose()?.proposed.reps, 9);
  assert.equal(proposeDemoChange(input, { ...report, claims: [] }, profile), null);
  assert.equal(proposeDemoChange(input, { ...report, status: 'insufficient_evidence' }, profile), null);
  assert.equal(proposeDemoChange(input, { ...report, requestId: 'other' }, profile), null);
  last.prescribedVolume = 18;
  assert.equal(propose()?.proposed.reps, 8);
  last.prescribedVolume = 16;
  assert.equal(propose(), null);
  last.prescribedVolume = 22;
  last.recordedSets[1]!.effort = 'perfect';
  assert.equal(propose(), null);
  last.recordedSets[1] = null;
  assert.equal(propose(), null);
});

test('unavailable equipment, safety holds, wrist pain and painful reassessment suppress the change', async () => {
  const { demo, report } = await reviewed();
  const input = structuredClone(demo.preview.input);
  const profile = createProfile({ goal: 'strength', experienceLevel: 'beginner', workoutDuration: 20,
    workoutsPerWeek: 2, availableEquipment: ['none'] });
  profile.movementAssessments = [input.arcContext!.checkpoints.completion!];
  const propose = () => proposeDemoChange(input, report, profile);
  assert(propose());
  profile.availableEquipment = [];
  assert.equal(propose(), null);
  profile.availableEquipment = ['none'];
  profile.healthProfile.safetySignals = ['acute-injury'];
  assert.equal(propose(), null);
  profile.healthProfile.safetySignals = [];
  profile.healthProfile.painAreas = ['wrists'];
  assert.equal(propose(), null);
  profile.healthProfile.painAreas = [];
  assert(propose());
  input.arcContext!.checkpoints.completion!.results['plank-control'] = 'pain';
  assert.equal(propose(), null);
});

for (const decision of ['accepted', 'rejected'] as const) {
  test(`missing dumbbells: ${decision} changes only the sample slot once, including after status recovery`, async () => {
    const transport = offlineArcTransport(new MockAIProvider());
    let submissions = 0;
    const demo = prepareArcDemo({ ...transport, async submit(request) {
      submissions++;
      await transport.submit(request);
      throw Error('Lost response');
    } }, Date.now, 'equipment');
    const preview = structuredClone(demo.preview.input);
    const consent = demo.confirm();
    assert.equal((await demo.submit(consent)).status, 'unknown_outcome');
    assert.equal(demo.coach(), null);
    const recovered = await demo.checkStatus();
    assert.equal(recovered.status, 'completed');
    const report = structuredClone(recovered.report);
    const swap = demo.coach()!;
    assert.match(swap.reason, /no dumbbells/);
    assert.equal(swap.replacementName, 'Bodyweight Squat');
    assert.deepEqual(swap.original, { exerciseId: 'dumbbell-goblet-squat', sets: 2, reps: 11 });
    assert.deepEqual(swap.proposed, { exerciseId: 'bodyweight-squat', sets: 2, reps: 11 });
    assert.equal(swap.plan, swap.original);
    assert.equal(swap.decision, null);
    const result = demo.decide(swap.id, decision)!;
    assert.equal(result.decision, decision);
    assert.equal(result.plan, decision === 'accepted' ? swap.proposed : swap.original);
    assert.equal(demo.decide(swap.id, 'accepted'), result);
    assert.equal(demo.decide(swap.id, 'rejected'), result);
    await Promise.all([demo.checkStatus(), demo.submit(consent)]);
    assert.equal(demo.coach(), result);
    assert.equal(submissions, 1);
    assert.deepEqual(demo.preview.input, preview);
    assert.deepEqual(recovered.report, report);
  });
}

test('a locally excluded squat offers no fallback or decision, including with a foreign consent or proposal', async () => {
  const effort = await reviewed();
  const demo = createArcDemo('excluded');
  assert.equal((await demo.submit(effort.consent)).status, 'blocked');
  assert.equal((await demo.submit(demo.confirm())).status, 'completed');
  assert.equal(demo.coach(), null);
  assert.equal(demo.decide(effort.suggestion.id, 'accepted'), null);
  assert.equal(demo.decide(demo.preview.input.requestId + ':swap-squat', 'accepted'), null);
  assert.equal((await demo.checkStatus()).status, 'completed');
  assert.equal(demo.coach(), null);
});

test('a swap requires missing dumbbells, compatible equipment, clear checks and a cited comparison', async () => {
  const demo = createArcDemo('equipment');
  const result = await demo.submit(demo.confirm());
  assert.equal(result.status, 'completed');
  const input = structuredClone(demo.preview.input);
  const profile = createProfile({ goal: 'strength', experienceLevel: 'beginner', workoutDuration: 20,
    workoutsPerWeek: 2, availableEquipment: ['none'] });
  const arc = input.arcContext!;
  profile.movementAssessments = [arc.checkpoints.completion!];
  const propose = () => proposeDemoChange(input, result.report, profile);
  assert(propose());
  assert.equal(proposeDemoChange(input, { ...result.report, claims: [] }, profile), null);
  arc.profileContext.availableEquipment = ['none', 'dumbbells'];
  assert.equal(propose(), null);
  profile.availableEquipment = ['none', 'dumbbells'];
  assert.equal(propose(), null);
  arc.profileContext.availableEquipment = ['none'];
  assert.equal(propose(), null);
  profile.availableEquipment = [];
  assert.equal(propose(), null);
  profile.availableEquipment = ['none'];
  profile.excludedExercises = ['bodyweight-squat'];
  assert.equal(propose(), null);
  profile.excludedExercises = [];
  profile.healthProfile.painAreas = ['knees'];
  assert.equal(propose(), null);
  profile.healthProfile.painAreas = [];
  profile.healthProfile.safetySignals = ['acute-injury'];
  assert.equal(propose(), null);
  profile.healthProfile.safetySignals = [];
  arc.checkpoints.completion!.results['squat-control'] = 'limited';
  assert.equal(propose(), null);
  arc.checkpoints.completion!.results['squat-control'] = 'clear';
  assert(propose());
  input.exerciseExposures.at(-1)!.prescribedVolume = 18;
  assert.equal(propose(), null);
});

test('the swap cannot replace a previous decision or survive a changed package', async () => {
  const previous = await reviewed();
  const rejection = previous.demo.decide(previous.suggestion.id, 'rejected');
  const demo = createArcDemo('equipment');
  assert.equal((await demo.submit(demo.confirm())).status, 'completed');
  const swap = demo.coach()!;
  assert.equal(previous.demo.decide(swap.id, 'accepted'), null);
  assert.equal(previous.demo.coach(), rejection);
  assert.equal(demo.decide(previous.suggestion.id, 'accepted'), null);
  assert.equal(demo.coach()?.decision, null);
  demo.preview.input.arcContext!.profileContext.availableEquipment.push('dumbbells');
  assert.equal(demo.decide(swap.id, 'accepted'), null);
  assert.equal(demo.coach(), null);
});
