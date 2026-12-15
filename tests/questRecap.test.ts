import assert from 'node:assert/strict';
import test from 'node:test';
import { EXERCISE_BY_ID } from '../src/data/exercises.ts';
import { createProfile } from '../src/domain/profile.ts';
import { buildQuestRecap } from '../src/domain/questRecap.ts';
import type { ExerciseResult, WorkoutHistoryEntry, WorkoutPlan } from '../src/domain/types.ts';

const profile = createProfile({ goal: 'general-fitness', experienceLevel: 'beginner', workoutDuration: 20,
  workoutsPerWeek: 4, availableEquipment: ['none'] });
const plan: WorkoutPlan = {
  id: 'today', kind: 'training', dateKey: '2026-09-29', title: 'Test', focus: 'Control',
  estimatedMinutes: 20, difficulty: 1, rewardXp: 100, readinessBand: 'normal',
  exercises: ['wall-pushup', 'forearm-plank', 'dumbbell-curl', 'arm-circles'].map(id =>
    ({ exercise: EXERCISE_BY_ID.get(id)!, sets: 2, target: 10, restSeconds: 30 })),
};
const stats = { strength: 0, endurance: 0, agility: 0, vitality: 0, mobility: 0 };
function measured(exerciseId: string, ...actuals: number[]): ExerciseResult {
  return { exerciseId, completedSets: actuals.length, completedVolume: actuals.reduce((a, b) => a + b, 0),
    targetPerSet: 10, recordedSets: actuals.map(actual => ({ actual, loadKg: null, effort: null })) };
}
function session(day: string, results = [measured('wall-pushup', 8, 6)]): WorkoutHistoryEntry {
  return { id: day, dateKey: day, date: day + 'T12:00:00.000Z', planId: 'daily-' + day, title: 'Synthetic',
    completed: true, durationSeconds: 600, difficulty: 1, perceivedDifficulty: 'perfect', results,
    xpEarned: 100, attributeXpEarned: stats, statGains: stats };
}

test('empty and non-training history cannot produce previous results or a fatigue cue', () => {
  const last = session('2026-09-28');
  const ignored = [
    { ...last, completed: false }, { ...last, planId: 'rank-trial-1' }, { ...last, returnBlockId: 'r' },
    session('2026-09-29'), session('2026-09-30'), session('2026-08-31'),
    session('2026-09-27', [measured('arm-circles', 30)]), session('2026-09-26', [measured('wall-pushup')]),
  ];
  const empty = buildQuestRecap(plan, profile, [])!;
  assert.match(empty.summary, /No recent/);
  assert.equal(empty.previous.size, 0);
  assert.deepEqual(buildQuestRecap(plan, profile, ignored), empty);
});

test('the three newest distinct sessions supply a read-only cue and results per exercise', () => {
  const latest = session('2026-09-28', [measured('wall-pushup', 7, 0)]);
  latest.perceivedDifficulty = 'too-hard';
  const second = session('2026-09-24', [measured('forearm-plank', 27, 21)]);
  second.perceivedDifficulty = 'too-hard';
  const history = [session('2026-09-01'), second, latest, latest, session('2026-09-12')];
  const before = structuredClone({ profile, plan, history });
  const recap = buildQuestRecap(plan, profile, history)!;
  assert.match(recap.summary, /3 regular sessions · 30 min total · Latest 2026-09-28/);
  assert.match(recap.cue, /2 of the last 3 sessions too hard/);
  assert.equal(recap.previous.get('wall-pushup'), '2026-09-28 · 7, 0 reps');
  assert.equal(recap.previous.get('forearm-plank'), '2026-09-24 · 27, 21 sec');
  assert.deepEqual(buildQuestRecap(plan, profile, history), recap);
  assert.deepEqual({ profile, plan, history }, before);
});

test('28 days is inclusive and one difficult session does not imply a trend', () => {
  const entry = session('2026-09-01');
  entry.perceivedDifficulty = 'too-hard';
  const recap = buildQuestRecap(plan, profile, [entry])!;
  assert.match(recap.summary, /1 regular session · 10 min/);
  assert.match(recap.cue, /last session felt too hard/);
});

test('a legacy, partial or invalid record never becomes a measured set or falls back to older work', () => {
  const legacy = measured('wall-pushup', 10, 10);
  delete legacy.recordedSets;
  const partial = measured('wall-pushup', 10, 10);
  partial.recordedSets![1] = null;
  const loaded = measured('dumbbell-curl', 12);
  loaded.recordedSets = [{ actual: 12, loadKg: 8, effort: 'perfect' }];
  loaded.warmupSets = [{ actual: 20, loadKg: 4, effort: 'perfect' }];
  for (const result of [legacy, partial, measured('wall-pushup', -1)]) {
    const history = [session('2026-09-28', [result, loaded, measured('arm-circles', 12)]), session('2026-09-26')];
    assert.equal(buildQuestRecap(plan, profile, history)!.previous.size, 0);
  }
});

test('protected days and return boundaries take priority over prior results', () => {
  const history = [session('2026-09-24')];
  for (const kind of ['recovery', 'safety-hold', 'rank-trial', 'reassessment', 'directive-review'] as const) {
    assert.equal(buildQuestRecap({ ...plan, kind }, profile, history), null);
  }
  assert.equal(buildQuestRecap(plan, { ...profile, healthProfile: { ...profile.healthProfile, safetySignals: ['acute-injury'] } }, history), null);
  for (const readinessBand of ['hold', 'recovery'] as const) {
    assert.equal(buildQuestRecap({ ...plan, readinessBand }, profile, history), null);
  }
  const reduced = buildQuestRecap({ ...plan, readinessBand: 'reduced' }, profile, history)!;
  assert.equal(reduced.previous.size, 0);
  assert.match(reduced.cue, /lighter targets/);
  const returning = buildQuestRecap({ ...plan, returnBlockId: 'block' }, profile, history)!;
  assert.equal(returning.previous.size, 0);
  assert.match(returning.summary, /Return plan/);
  const afterReturn = { ...profile, returnPlan: { id: 'block', startDateKey: '2026-09-25', startedAt: '2026-09-25T10:00:00Z',
    endDateKey: '2026-09-28', endedAt: '2026-09-28T10:00:00Z', exitReason: 'completed' as const } };
  assert.equal(buildQuestRecap(plan, afterReturn, history)!.previous.size, 0);
});
