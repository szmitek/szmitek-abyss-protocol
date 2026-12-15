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

test('reverse lunge plants a rigid rear foot before lowering and keeps the front foot flat', () => {
  const standing = techniqueFrame('reverse-lunge', 0);
  const planted = techniqueFrame('reverse-lunge', 0.25);
  const bottom = techniqueFrame('reverse-lunge', 0.5);
  assert(planted.lines[3]!.to.x < standing.lines[3]!.to.x);
  assert(techniqueFrame('reverse-lunge', 0.15).lines[3]!.to.y < planted.lines[3]!.to.y);
  assert(bottom.hip.y > planted.hip.y + 25);
  assert(bottom.lines[1]!.to.y + 6 < bottom.lines[0]!.from.y);
  for (let i = 0; i <= 200; i++) {
    const { lines } = techniqueFrame('reverse-lunge', i / 200);
    const rear = lines[3]!;
    const front = lines[6]!;
    assert.deepEqual(front, standing.lines[6]);
    assert.equal(front.from.y, front.to.y);
    assert.equal(front.from.y + front.width / 2, lines[0]!.from.y);
    assert(rear.to.x + rear.width / 2 < front.from.x - front.width / 2);
    assert(rear.to.y + rear.width / 2 <= lines[0]!.from.y);
    if (i >= 50 && i <= 150) {
      assert.deepEqual(rear.to, planted.lines[3]!.to);
      assert.equal(rear.to.y + rear.width / 2, lines[0]!.from.y);
      assert(rear.from.y < rear.to.y);
    }
    for (const index of [1, 2, 3, 4, 5]) {
      const { from, to } = lines[index]!;
      assert(Math.abs(Math.hypot(to.x - from.x, to.y - from.y) - (index === 3 ? 21 : 49)) < 1e-6);
    }
  }
});

test('wall press keeps the entire palm on the wall while the elbows bend', () => {
  const start = techniqueFrame('wall-pushup', 0);
  for (let i = 0; i <= 100; i++) {
    const { lines } = techniqueFrame('wall-pushup', i / 100);
    const wall = lines[1]!;
    const palm = lines.at(-3)!;
    assert.deepEqual(palm, start.lines.at(-3));
    assert.deepEqual(lines.at(-1)!.to, palm.from);
    assert(palm.to.y < palm.from.y);
    for (const p of [palm.from, palm.to]) assert.equal(p.x + palm.width / 2, wall.from.x - wall.width / 2);
  }
});

test('new guides preserve their supports through intermediate frames and show distinct stills', () => {
  const contacts = {
    'arm-circles': [3, 6],
    'skater-step': [],
    'bird-dog': [1, 2, 3, 4],
    'fire-hydrant': [3, 4, 5, 6, 11, 12],
    'dead-bug': [1, 2, 3, 4, 5],
    'leg-raise-bent': [1, 2],
    'supine-pelvic-tilt': [1, 6, 7, 8],
    'side-plank-knees': [1, 2, 3],
    'scapular-pushup': [1, 2, 4],
    'mountain-climber-slow': [1, 2, 3, 4],
  } as const;
  for (const id of Object.keys(contacts) as (keyof typeof contacts)[]) {
    const start = techniqueFrame(id, 0);
    const peak = techniqueFrame(id, id === 'arm-circles' || id === 'skater-step' ? 0.25 : 0.5);
    assert.notDeepEqual(start, peak, id);
    const floor = Math.max(...start.lines.filter(l => l.tone === 'surface').map(l => l.from.y));
    for (let i = 0; i <= 200; i++) {
      const { lines } = techniqueFrame(id, i / 200);
      for (const index of contacts[id]) {
        assert(start.lines[index], id);
        assert.deepEqual(lines[index], start.lines[index], id);
      }
      for (const segment of lines) {
        if (segment.tone === 'surface') continue;
        // The ground stroke is three units thick.
        assert(Math.max(segment.from.y, segment.to.y) + segment.width / 2 <= floor + 1.5, id);
      }
      if (id === 'skater-step') {
        const planted = lines[6]!;
        assert.deepEqual(planted, start.lines[planted.from.x < 150 ? 6 : 3]);
        assert.equal(planted.to.y + planted.width / 2, floor);
      }
    }
    if (id === 'side-plank-knees') {
      const knee = peak.lines[3]!.from;
      assert.equal(peak.hip.x, (peak.shoulder.x + knee.x) / 2);
      assert.equal(peak.hip.y, (peak.shoulder.y + knee.y) / 2);
    }
  }
});
