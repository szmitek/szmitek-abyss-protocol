import assert from 'node:assert/strict';
import test from 'node:test';
import { EXERCISES } from '../src/data/exercises.ts';
import { isCalibrationCompatible } from '../src/domain/calibration.ts';
import { toDateKey } from '../src/domain/date.ts';
import { isEquipmentCompatible, isNoMatch, replaceExerciseInPlan } from '../src/domain/generator.ts';
import { isHealthCompatible } from '../src/domain/health.ts';
import { createProfile, INITIAL_SNAPSHOT, recordMovementAssessment } from '../src/domain/profile.ts';
import { applyCompletedWorkout } from '../src/domain/progression.ts';
import { beginDailyWorkout, updateDailyReadiness } from '../src/domain/questState.ts';
import { hasMovementGuide } from '../src/domain/rig/guideAvailability.ts';
import type { OnboardingAnswers, WorkoutHistoryEntry } from '../src/domain/types.ts';

const starter: OnboardingAnswers = { goal: 'general-fitness', experienceLevel: 'beginner', workoutDuration: 20,
  workoutsPerWeek: 4, availableEquipment: ['none'] };
const day = '2026-09-07';
const allIds = EXERCISES.map(exercise => exercise.id);

function scenario(answers: OnboardingAnswers, date: string, seed: number, previous = false, excluded: string[] = [], limited = false) {
  const now = new Date(date + 'T12:00:00');
  const earlier = new Date(now);
  earlier.setDate(now.getDate() - 2);
  const stats = { strength: 0, endurance: 0, agility: 0, vitality: 0, mobility: 0 };
  const history: WorkoutHistoryEntry[] = previous ? [{
    id: 'earlier', date: earlier.toISOString(), dateKey: toDateKey(earlier), planId: 'daily-earlier',
    title: 'Synthetic', completed: true, durationSeconds: 600, difficulty: 1, perceivedDifficulty: 'perfect',
    results: [{ exerciseId: 'wall-pushup', targetPerSet: 8, completedSets: 1, completedVolume: 8 }],
    xpEarned: 15, attributeXpEarned: stats, statGains: stats,
  }] : [];
  let profile = recordMovementAssessment({ ...createProfile(answers), id: 'local-' + (1788782400000 + seed),
    excludedExercises: [...excluded] }, {
    'squat-control': limited ? 'limited' : 'clear', 'overhead-reach': 'clear', 'hip-hinge': 'clear',
    'single-leg-balance': 'clear', 'plank-control': limited ? 'limited' : 'clear',
  }, 'baseline', [], now);
  if (history[0]) profile = applyCompletedWorkout(profile, history[0]);
  const snapshot = updateDailyReadiness({ ...INITIAL_SNAPSHOT, onboardingComplete: true, profile, history },
    { energy: 'stable', sleep: 'good', soreness: 'none', soreMuscles: [], painOrWarning: false }, date, now);
  const plan = snapshot.dailyQuest!.plan;
  assert.deepEqual(snapshot.profile!.excludedExercises, excluded);
  for (const candidate of [plan, ...snapshot.weeklyProtocol!.sessions.map(session => session.plan)]) {
    for (const { exercise } of candidate.exercises) {
      assert(!excluded.includes(exercise.id), exercise.id);
      assert(isEquipmentCompatible(exercise, profile.availableEquipment));
      assert(isHealthCompatible(exercise, profile));
      assert(isCalibrationCompatible(exercise, profile));
    }
  }
  return { plan, snapshot, now };
}

test('reference first day across 200 player IDs has motion for every selected exercise', () => {
  const selected = new Set<string>();
  for (let seed = 0; seed < 200; seed++) {
    const { plan } = scenario(starter, day, seed);
    assert.equal(plan.kind, 'training');
    assert.equal(plan.exercises.length, 6);
    for (const { exercise } of plan.exercises) {
      selected.add(exercise.id);
      assert(hasMovementGuide(exercise.id), exercise.id);
    }
  }
  assert(selected.size > 10);
});

test('measure varied daily plans and check restrictions across every weekly session', t => {
  const profiles: OnboardingAnswers[] = [
    starter,
    { ...starter, goal: 'strength', workoutDuration: 10, workoutsPerWeek: 7 },
    { ...starter, goal: 'conditioning', workoutDuration: 30, availableEquipment: ['bands', 'mat'] },
    { ...starter, goal: 'muscle', experienceLevel: 'intermediate', availableEquipment: ['dumbbells', 'bench'] },
    { ...starter, goal: 'strength', experienceLevel: 'advanced', workoutDuration: 45, availableEquipment: ['cable-station', 'leg-press-machine', 'chest-press-machine'] },
    { ...starter, goal: 'mobility', availableEquipment: ['mat'] },
  ];
  const dates = ['2026-09-07', '2026-11-18', '2026-12-31', '2027-01-02', '2027-03-28', '2027-05-09'];
  for (const answers of profiles) {
    let full = 0, total = 0, guided = 0, slots = 0, weekly = 0;
    const missing = new Set<string>();
    for (const date of dates) for (const previous of [false, true]) for (const limited of [false, true]) {
      for (let seed = 0; seed < 5; seed++) {
        const excluded = limited ? ['bodyweight-squat', 'wall-pushup', 'crunch', 'arm-circles'] : [];
        const { plan, snapshot } = scenario(answers, date, seed, previous, excluded, limited);
        for (const session of snapshot.weeklyProtocol!.sessions) {
          assert(session.plan.exercises.length > 0);
          for (const { exercise } of session.plan.exercises) assert(hasMovementGuide(exercise.id), exercise.id);
          weekly++;
        }
        assert.equal(plan.kind, 'training');
        assert(plan.exercises.length > 0);
        total++;
        let complete = true;
        for (const { exercise } of plan.exercises) {
          slots++;
          if (hasMovementGuide(exercise.id)) guided++;
          else { complete = false; missing.add(exercise.id); }
        }
        if (complete) full++;
      }
    }
    assert.equal(weekly, total * answers.workoutsPerWeek);
    assert.equal(full, total, [...missing].join(', '));
    assert.equal(guided, slots);
    t.diagnostic(`${answers.goal} · ${answers.availableEquipment.join(',')} · ${full}/${total} full plans · ${guided}/${slots} guided slots · ${weekly} guided weekly sessions · missing ${[...missing].sort().join(',') || 'none'}`);
  }
});

test('excluding every guided movement never authorizes one, including on replacement', () => {
  const excluded = allIds.filter(hasMovementGuide);
  const { plan, snapshot, now } = scenario(starter, day, 0, false, excluded);
  assert.equal(plan.kind, 'training');
  assert(plan.exercises.length > 0);
  assert(plan.exercises.every(item => !hasMovementGuide(item.exercise.id)));
  const started = beginDailyWorkout(snapshot, now);
  assert.deepEqual(started.activeWorkout?.plan, plan);
  for (const [index] of plan.exercises.entries()) {
    const replacement = replaceExerciseInPlan(plan, index, snapshot.profile!);
    assert(!replacement || replacement.exercises.every(item => !hasMovementGuide(item.exercise.id)));
  }
});

test('no eligible exercises prevents starting without losing the existing history or exclusions', () => {
  const { plan, snapshot, now } = scenario(starter, day, 0, true, allIds);
  assert(isNoMatch(plan));
  assert.equal(plan.rewardXp, 0);
  assert.deepEqual(plan.exercises, []);
  const after = beginDailyWorkout(snapshot, now);
  assert.equal(after.activeWorkout, null);
  assert.deepEqual(after.profile, snapshot.profile);
  assert.deepEqual(after.history, snapshot.history);
  assert.equal(after.history.length, 1);
});

test('short starter strength sessions with dumbbells are guided across dates and player IDs', () => {
  const answers: OnboardingAnswers = { ...starter, goal: 'strength', workoutDuration: 10, workoutsPerWeek: 7,
    availableEquipment: ['dumbbells'] };
  const selected = new Set<string>();
  for (let dayIndex = 1; dayIndex <= 31; dayIndex++) {
    for (let seed = 0; seed < 10; seed++) {
      const { plan } = scenario(answers, '2026-10-' + String(dayIndex).padStart(2, '0'), seed);
      assert.equal(plan.kind, 'training');
      assert.equal(plan.exercises.length, 4);
      for (const { exercise } of plan.exercises) {
        selected.add(exercise.id);
        assert(hasMovementGuide(exercise.id), exercise.id);
      }
    }
  }
  assert(selected.has('dumbbell-goblet-squat'));
  assert(selected.has('dumbbell-floor-press'));
});
