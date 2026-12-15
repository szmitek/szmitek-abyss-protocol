import assert from 'node:assert/strict';
import test from 'node:test';

import { buildActivityWeeks, buildExerciseInsights } from '../src/domain/insights.ts';
import type { WorkoutHistoryEntry } from '../src/domain/types.ts';

function historyEntry(id: string, dateKey: string, exerciseId: string, target: number, volume: number, completed = true): WorkoutHistoryEntry {
  return {
    id,
    date: `${dateKey}T18:00:00.000Z`,
    dateKey,
    planId: `plan-${id}`,
    title: 'DAILY PROTOCOL',
    completed,
    durationSeconds: 900,
    difficulty: 1,
    perceivedDifficulty: 'perfect',
    results: [{ exerciseId, completedSets: 3, targetPerSet: target, completedVolume: volume }],
    xpEarned: 100,
    attributeXpEarned: { strength: 12, endurance: 12, agility: 0, vitality: 0, mobility: 0 },
    statGains: { strength: 1, endurance: 1, agility: 0, vitality: 0, mobility: 0 },
  };
}

test('exercise insights calculate chronological target progress and total volume', () => {
  const history = [
    historyEntry('latest', '2026-09-08', 'wall-pushup', 12, 36),
    historyEntry('other', '2026-09-05', 'bodyweight-squat', 10, 30),
    historyEntry('first', '2026-09-01', 'wall-pushup', 8, 24),
    historyEntry('ignored', '2026-09-09', 'wall-pushup', 99, 297, false),
  ];
  const insights = buildExerciseInsights(history);
  const pushup = insights.find((insight) => insight.exerciseId === 'wall-pushup');
  assert.ok(pushup);
  assert.equal(pushup.sessions, 2);
  assert.equal(pushup.firstTarget, 8);
  assert.equal(pushup.latestTarget, 12);
  assert.equal(pushup.bestTarget, 12);
  assert.equal(pushup.totalVolume, 60);
  assert.equal(insights[0]?.exerciseId, 'wall-pushup');
  assert.deepEqual(pushup.samples.map((sample) => sample.workoutId), ['first', 'latest']);
});

test('exercise archive skips zero-set results and preserves retired exercise records without invented units', () => {
  const skipped = historyEntry('skipped', '2026-09-02', 'wall-pushup', 99, 0);
  skipped.results[0]!.completedSets = 0;
  const retired = historyEntry('old', '2026-09-01', 'retired-exercise', 10, 30);
  const insights = buildExerciseInsights([skipped, retired]);
  assert.equal(insights.length, 1);
  assert.equal(insights[0]?.exerciseId, 'retired-exercise');
  assert.equal(insights[0]?.repType, null);
  assert.equal(insights[0]?.totalVolume, 30);
});

test('activity buckets preserve empty weeks and separate reps from seconds across a year boundary', () => {
  const history = [
    historyEntry('before-window', '2026-12-13', 'wall-pushup', 10, 30),
    historyEntry('sunday', '2026-12-27', 'wall-pushup', 10, 30),
    historyEntry('monday', '2026-12-28', 'wall-pushup', 12, 36),
    historyEntry('timed', '2026-12-28', 'cat-cow', 30, 90),
    historyEntry('incomplete', '2027-01-01', 'wall-pushup', 10, 30, false),
    historyEntry('future', '2027-01-04', 'wall-pushup', 10, 30),
  ];
  const original = structuredClone(history);
  const weeks = buildActivityWeeks(history, '2027-01-03', 3);
  assert.deepEqual(weeks.map((week) => week.startDateKey), ['2026-12-14', '2026-12-21', '2026-12-28']);
  assert.equal(weeks[0]?.sessions, 0);
  assert.equal(weeks[1]?.sessions, 1);
  assert.deepEqual(weeks[2], { startDateKey: '2026-12-28', sessions: 2, activeDays: 1, sets: 6, seconds: 1800, repetitions: 36, timedVolume: 90 });
  assert.deepEqual(history, original);
});

test('weekly chart does not shift at daylight-saving transitions and excludes future days in the current week', () => {
  const weeks = buildActivityWeeks([
    historyEntry('sat', '2026-10-24', 'wall-pushup', 10, 30),
    historyEntry('sun', '2026-10-25', 'wall-pushup', 10, 30),
    historyEntry('mon', '2026-10-26', 'wall-pushup', 10, 30),
    historyEntry('tue', '2026-10-27', 'wall-pushup', 10, 30),
  ], '2026-10-26', 2);
  assert.deepEqual(weeks.map((week) => [week.startDateKey, week.sessions]), [['2026-10-19', 2], ['2026-10-26', 1]]);
});

function measured(id: string, exerciseId: string, day: string, actual: number, loadKg: number | null = null) {
  const entry = historyEntry(id, day, exerciseId, 10, actual);
  const result = entry.results[0]!;
  result.completedSets = 1;
  result.recordedSets = [{ actual, loadKg, effort: 'perfect' }];
  return entry;
}

test('empty, incomplete, target-only and unmeasured sessions never create a best set', () => {
  assert.deepEqual(buildExerciseInsights([]), []);
  const unfinished = measured('unfinished', 'wall-pushup', '2026-09-02', 50);
  unfinished.completed = false;
  assert.deepEqual(buildExerciseInsights([unfinished]), []);
  const trial = measured('trial', 'wall-pushup', '2026-09-03', 40);
  trial.planId = 'rank-trial-1';
  const returning = measured('return', 'wall-pushup', '2026-09-04', 20);
  returning.returnBlockId = 'return-1';
  const insights = buildExerciseInsights([unfinished, trial, returning,
    historyEntry('legacy', '2026-09-01', 'wall-pushup', 90, 270),
    measured('zero', 'wall-pushup', '2026-09-05', 0),
    measured('invalid', 'wall-pushup', '2026-09-06', 501),
    measured('warmup', 'arm-circles', '2026-09-07', 30),
    measured('unknown', 'retired', '2026-09-08', 40)]);
  assert(insights.every(item => item.bestSets.length === 0));
});

test('best actual work set is stable across re-entry, exact ties, nullable sets and repeated logs', () => {
  const first = measured('first', 'wall-pushup', '2026-09-01', 14);
  const result = first.results[0]!;
  result.completedSets = 2;
  result.recordedSets!.unshift(null);
  const history = [measured('later', 'wall-pushup', '2026-09-03', 14),
    measured('timed', 'cat-cow', '2026-09-04', 35), first];
  const original = structuredClone(history);
  const insights = buildExerciseInsights(history);
  const best = insights.find(item => item.exerciseId === 'wall-pushup')!.bestSets;
  assert.deepEqual(best, [{ dateKey: first.dateKey, setNumber: 2, set: result.recordedSets![1] }]);
  assert.equal(insights.find(item => item.repType === 'seconds')!.bestSets[0]!.set.actual, 35);
  assert.deepEqual(buildExerciseInsights(history), insights);
  assert.deepEqual(buildExerciseInsights([...history, first])[0]!.bestSets, best);
  assert.deepEqual(history, original);
});

test('heaviest completed work set wins, then reps at that load, ignoring preparation and failed attempts', () => {
  const heavier = measured('heavy', 'dumbbell-curl', '2026-09-02', 5, 12.5);
  heavier.results[0]!.warmupSets = [{ actual: 12, loadKg: 20, effort: 'perfect' }];
  const history = [heavier, measured('lighter', 'dumbbell-curl', '2026-09-01', 18, 10),
    measured('more', 'dumbbell-curl', '2026-09-03', 7, 12.5),
    measured('failed', 'dumbbell-curl', '2026-09-04', 0, 30)];
  const [insight] = buildExerciseInsights(history);
  assert.deepEqual(insight!.bestSets.map(r => [r.dateKey, r.set.loadKg, r.set.actual]), [['2026-09-03', 12.5, 7]]);
});

test('each identified machine has a separate best set, with no fallback to unknown equipment', () => {
  const exerciseId = 'machine-leg-press';
  const unknown = measured('unknown', exerciseId, '2026-09-01', 20, 120);
  const machine = (id: string, label: string, kg: number) => {
    const entry = measured(id, exerciseId, '2026-09-02', 8, kg);
    entry.results[0]!.recordedSets![0]!.machineSetup = { id: label, label, exerciseId, location: 'gym' };
    return entry;
  };
  const history = [unknown, machine('a1', 'A', 40), machine('b1', 'B', 70), machine('a2', 'A', 50)];
  const original = structuredClone(history);
  const records = buildExerciseInsights(history)[0]!.bestSets;
  assert.deepEqual(records.map(r => [r.set.machineSetup?.label, r.set.loadKg]), [['A', 50], ['B', 70]]);
  assert.deepEqual(buildExerciseInsights([unknown])[0]!.bestSets, []);
  assert.deepEqual(history, original);
});
