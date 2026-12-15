import assert from 'node:assert/strict';
import test from 'node:test';
import { EXERCISE_BY_ID } from '../src/data/exercises.ts';
import { watchMotion } from '../src/domain/rig/preview.ts';
import { hasTechnique, TECHNIQUES, techniqueFrame } from '../src/domain/rig/technique.ts';
import { solveFK } from '../src/domain/rig/kinematics.ts';
import { POSES } from '../src/domain/rig/poses.ts';
import { createProfile, INITIAL_SNAPSHOT, recordMovementAssessment } from '../src/domain/profile.ts';
import { updateDailyReadiness } from '../src/domain/questState.ts';

test('the reference beginner plan has inline technique cues and two positions per exercise', () => {
  const now = new Date('2026-09-07T12:00:00');
  const base = createProfile({ goal: 'general-fitness', experienceLevel: 'beginner', workoutDuration: 20,
    workoutsPerWeek: 4, availableEquipment: ['none'] });
  const profile = recordMovementAssessment({ ...base, id: 'local-1788782400000' }, {
    'squat-control': 'clear', 'overhead-reach': 'clear', 'hip-hinge': 'clear',
    'single-leg-balance': 'clear', 'plank-control': 'clear',
  }, 'baseline', [], now);
  const snapshot = updateDailyReadiness({ ...INITIAL_SNAPSHOT, onboardingComplete: true, profile },
    { energy: 'stable', sleep: 'good', soreness: 'none', soreMuscles: [], painOrWarning: false }, '2026-09-07', now);
  const exercises = snapshot.dailyQuest!.plan.exercises;
  assert.equal(exercises.length, 6);
  for (const { exercise } of exercises) assert(hasTechnique(exercise.id), exercise.id);
  for (const id of Object.keys(TECHNIQUES)) {
    assert(hasTechnique(id) && EXERCISE_BY_ID.has(id));
    const [start, end, instructions] = TECHNIQUES[id];
    assert.notEqual(start, end);
    assert(instructions.length > 30);
  }
  assert(!hasTechnique('retired'));
});

test('technique views keep the figure inside the viewport and preserve floor and wall contacts', () => {
  for (const id of Object.keys(TECHNIQUES)) {
    assert(hasTechnique(id));
    if (id === 'bodyweight-squat') {
      const pose = POSES[id]!;
      const [first, last] = pose.keyframes.map(frame => solveFK(frame.angles, pose.rootNode));
      assert.deepEqual(first!.toe, last!.toe);
      assert.deepEqual(first!.ankle, last!.ankle);
      continue;
    }
    const initial = techniqueFrame(id, 0);
    assert.notDeepEqual(initial, techniqueFrame(id, 0.25));
    for (let i = 0; i <= 100; i++) {
      const frame = techniqueFrame(id, i / 100);
      for (const p of [frame.head, ...frame.lines.flatMap(line => [line.from, line.to])]) {
        assert(p.x >= 0 && p.x <= 300 && p.y >= 0 && p.y <= 220, id);
      }
      if (id === 'wall-pushup') assert.deepEqual(frame.lines.at(-1)!.to, initial.lines.at(-1)!.to);
      if (id === 'glute-bridge') {
        assert.deepEqual(frame.shoulder, initial.shoulder);
        assert.deepEqual(frame.lines[1], initial.lines[1]);
      }
      if (id === 'torso-twist') assert.deepEqual(frame.hip, initial.hip);
    }
  }
});

test('reduced motion, background, stale OS reads and unmount all prevent unwanted playback', async () => {
  let resolve!: (value: boolean) => void;
  let allowed = false;
  const motion = watchMotion(() => new Promise(done => { resolve = done; }), value => { allowed = value; });
  motion.foreground(true);
  assert(!allowed);
  motion.preference(true);
  resolve(false);
  await Promise.resolve();
  assert(!allowed);
  motion.preference(false);
  assert(allowed);
  motion.foreground(false);
  assert(!allowed);
  motion.foreground(true);
  resolve(false);
  await Promise.resolve();
  assert(allowed);
  motion.foreground(true);
  motion.dispose();
  resolve(false);
  await Promise.resolve();
  assert(!allowed);
});
