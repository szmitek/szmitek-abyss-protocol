import assert from 'node:assert/strict';
import test from 'node:test';
import { techniqueFrame } from '../src/domain/rig/technique.ts';
import { TRAINING_GUIDES } from '../src/domain/rig/trainingGuides.ts';

type Id = keyof typeof TRAINING_GUIDES;

// Indices address the actual SVG strokes, including equipment and the stationary contacts.
const fixed: Record<Id, number[]> = {
  'machine-leg-press': [0, 1, 7],
  'machine-chest-press': [1, 2, 6, 9],
  'cable-standing-row': [5, 7, 8],
  'dumbbell-goblet-squat': [1],
  'dumbbell-floor-press': [3, 4, 5],
  'dumbbell-bench-press': [1, 6, 7, 8],
  'dumbbell-seated-press': [1, 3, 8, 16],
  'dumbbell-curl': [1, 4, 6],
  'dumbbell-rdl': [1],
  'calf-raise': [],
  'lateral-lunge': [3],
  'prone-y-raise': [1, 2, 3],
  'chin-tuck': [0, 1, 7, 8],
  superman: [],
  'close-grip-pushup': [4, 7],
  'bicycle-crunch': [],
  inchworm: [5, 10],
  'squat-thrust': [7, 12],
};

test('training guides preserve support, equipment contact and ground clearance across the loop', () => {
  for (const id of Object.keys(TRAINING_GUIDES) as Id[]) {
    const start = techniqueFrame(id, 0);
    const end = techniqueFrame(id, .5);
    assert.notDeepEqual(start, end, id);
    assert.deepEqual(start, techniqueFrame(id, 1), id);
    for (let i = 0; i <= 200; i++) {
      const { lines, hip, head } = techniqueFrame(id, i / 200);
      for (const index of fixed[id]) assert.deepEqual(lines[index], start.lines[index], id);
      const floor = id === 'machine-leg-press' || id === 'chin-tuck' ? 220 : lines[0]!.from.y;
      assert(head.y - 12 >= 0 && head.y + 12 <= floor, id);
      for (const { tone, from, to, width } of lines) {
        if (tone === 'surface') continue;
        for (const { x, y } of [from, to]) {
          assert(x >= width / 2 && x <= 300 - width / 2 && y >= width / 2 && y + width / 2 <= floor + 1, id);
        }
      }
      if (id === 'superman' || id === 'bicycle-crunch') assert.deepEqual(hip, start.hip);
      if (id === 'chin-tuck') {
        assert.equal(head.y, start.head.y);
        assert.equal(lines[6]!.from.y, lines[0]!.from.y);
        assert(end.head.x < start.head.x && head.x >= end.head.x && head.x <= start.head.x);
      }
      if (id === 'calf-raise') assert.deepEqual(lines[1]!.to, start.lines[1]!.to);
      if (id === 'lateral-lunge' && hip.y > 115) assert.deepEqual(lines[6], end.lines[6]);
      if (id === 'machine-leg-press') {
        const plate = lines[3]!, foot = lines[6]!;
        assert.equal(foot.from.x, foot.to.x);
        assert.equal(foot.from.x + foot.width / 2, plate.from.x - plate.width / 2);
        // The ankle is higher than the hip. Test knee flexion relative to
        // the thigh and shin instead of comparing screen heights.
        const knee = lines[4]!.to;
        const thigh = Math.hypot(knee.x - hip.x, knee.y - hip.y);
        const shin = Math.hypot(knee.x - foot.from.x, knee.y - foot.from.y);
        const dot = (knee.x - hip.x) * (knee.x - foot.from.x) + (knee.y - hip.y) * (knee.y - foot.from.y);
        const degrees = Math.acos(dot / (thigh * shin)) * 180 / Math.PI;
        assert(degrees >= 90 && degrees <= 155);
      }
      if (id === 'cable-standing-row') assert.deepEqual(lines[6]!.from, lines[11]!.to);
      if (id === 'machine-chest-press') assert.deepEqual(lines[8]!.to, lines[12]!.to);
      if (id === 'inchworm') assert([7, 12].some(index => lines[index]!.from.y === 191));
      if (id === 'squat-thrust') assert([5, 10].some(index => lines[index]!.to.y === 191));
    }
  }
});

test('presses stack wrists over elbows, rows pull toward ribs and hinges move the hips back', () => {
  for (const [id, index] of [['dumbbell-bench-press', 10], ['dumbbell-floor-press', 7],
    ['dumbbell-seated-press', 10], ['dumbbell-seated-press', 18]] as const) {
    const start = techniqueFrame(id, 0).lines[index]!;
    for (let i = 0; i <= 100; i++) {
      const forearm = techniqueFrame(id, i / 200).lines[index]!;
      assert.equal(forearm.from.x, forearm.to.x);
      assert(forearm.to.y < forearm.from.y && forearm.to.y <= start.to.y);
    }
  }
  for (const id of ['dumbbell-rdl', 'dumbbell-goblet-squat'] as const) {
    const top = techniqueFrame(id, 0), bottom = techniqueFrame(id, .5);
    assert(bottom.hip.x < top.hip.x && bottom.hip.y > top.hip.y);
  }
  assert(techniqueFrame('cable-standing-row', .5).lines[6]!.from.x < techniqueFrame('cable-standing-row', 0).lines[6]!.from.x);
  assert(techniqueFrame('machine-chest-press', .5).lines[8]!.to.x > techniqueFrame('machine-chest-press', 0).lines[8]!.to.x);
});
