import { pingPongEase } from './kinematics.ts';
import type { Vec } from './types.ts';

// Original, schematic side and front views. All coordinates use a 300 × 220 viewport.
export const TECHNIQUES = {
  'arm-circles': ['REACH', 'CIRCLE', 'Stand tall with arms out at shoulder height. Draw small circles with both hands, keeping your shoulders down. Reverse direction.'],
  'skater-step': ['STANCE', 'STEP', 'Start in a wide stance. Shift onto one foot and bend that knee slightly. Tap the other toes diagonally behind you. Step back to center and switch sides without jumping.'],
  'bird-dog': ['START', 'REACH', 'Start on hands and knees. Reach one arm forward and the opposite leg back. Keep your hips level. Return slowly and switch sides.'],
  'fire-hydrant': ['START', 'LIFT', 'Start on hands and knees. Keep one knee bent and lift it out to the side. Keep your pelvis level. Lower slowly and switch sides.'],
  'dead-bug': ['START', 'EXTEND', 'Lie on your back with arms up and knees bent over your hips. Lower one arm overhead and extend the opposite leg. Keep your lower back down. Return and switch sides.'],
  'leg-raise-bent': ['START', 'LIFT', 'Lie on your back with knees bent and feet down. Bring both knees over your hips. Lower slowly, keeping your back from arching.'],
  'supine-pelvic-tilt': ['NEUTRAL', 'TUCK', 'Lie on your back with knees bent and feet flat. Exhale and gently tip your pelvis to flatten the small gap under your lower back. Keep your hips down, then relax.'],
  'side-plank-knees': ['START', 'HOLD', 'Lie on your side with knees bent and elbow under your shoulder. Press through the forearm and lower knee. Lift your hips in line with shoulder and knee. Breathe, lower, then switch sides.'],
  'scapular-pushup': ['SINK', 'PRESS', 'Start in a high plank. Keep elbows straight. Let your chest sink slightly between your shoulders, then push the floor away to spread the shoulder blades. Keep hips in line.'],
  'mountain-climber-slow': ['PLANK', 'DRIVE', 'Start in a high plank with hands under shoulders. Bring one knee toward your chest, keeping hips steady. Step back into plank and switch legs.'],
  'torso-twist': ['CENTER', 'TURN', 'Stand with soft knees and arms folded. Gently turn your chest left, return to center, then turn right.'],
  'reverse-lunge': ['STAND', 'LUNGE', 'Step back onto the ball of one foot. Keep the front foot flat as you lower the back knee toward the floor. Push through the front foot to stand, then switch sides.'],
  'hollow-tuck': ['START', 'HOLD', 'Lie on your back with bent knees raised. Curl your shoulders up, reach forward and hold while breathing. Keep your lower back down.'],
  'donkey-kick': ['START', 'LIFT', 'Start on hands and knees. Keep one knee bent as you lift the heel behind you, then lower with control. Repeat on the other side.'],
  'hip-circles': ['CENTER', 'CIRCLE', 'Stand with soft knees and hands on hips. Trace a small circle with your hips, then reverse direction.'],
  'bodyweight-squat': ['STANCE', 'DEPTH', 'Stand with feet about shoulder width apart. Sit down and back, then press through both feet to stand.'],
  'wall-pushup': ['START', 'BEND', 'Plant your palms on the wall at chest height, fingers up. Keep your body straight and elbows close as you bend, then press away.'],
  crunch: ['START', 'CURL', 'Lie on your back with knees bent and feet down. Exhale and curl your shoulders up, then lower slowly.'],
  'glute-bridge': ['START', 'LIFT', 'Lie on your back with knees bent. Lift your hips until shoulders, hips and knees line up. Lower without arching your back.'],
  'wall-slide': ['START', 'REACH', 'Stand with your back against a wall and elbows bent. Slide your arms up along the wall, then lower slowly.'],
} as const;

export type TechniqueId = keyof typeof TECHNIQUES;

export function hasTechnique(id: string): id is TechniqueId {
  return Object.hasOwn(TECHNIQUES, id);
}

export type LineSegment = { from: Vec; to: Vec; width: number; tone: 'base' | 'primary' | 'secondary' | 'surface' };
const point = (x: number, y: number) => ({ x, y });
const offset = (base: Vec, x: number, y: number) => point(base.x + x, base.y + y);

// Two equal rigid links with a fixed endpoint. Pick the elbow or knee side explicitly.
function joint(a: Vec, b: Vec, length: number, side: 1 | -1) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const height = side * Math.sqrt(Math.max(0, length ** 2 - d ** 2 / 4)) / d;
  return point((a.x + b.x) / 2 - dy * height, (a.y + b.y) / 2 + dx * height);
}

export function techniqueFrame(id: Exclude<TechniqueId, 'bodyweight-squat'>, cycle: number) {
  const u = pingPongEase(cycle, 1);
  const lines: LineSegment[] = [];
  const line = (from: Vec, to: Vec, width: number, tone: LineSegment['tone'] = 'base') =>
    lines.push({ from, to, width, tone });
  const floor = (y: number) => line(point(28, y), point(272, y), 3, 'surface');
  const trunk = (hip: Vec, shoulder: Vec, head: Vec) => {
    line(hip, shoulder, 22, id === 'crunch' ? 'primary' : 'secondary');
    line(shoulder, head, 9);
  };
  if (id === 'arm-circles' || id === 'skater-step') {
    floor(204);
    const skate = id === 'skater-step';
    const angle = 2 * Math.PI * cycle;
    const swing = Math.sin(angle);
    const shift = skate ? Math.sign(swing) * swing ** 2 : 0;
    const hip = point(150 + 35 * shift, 110 + 14 * Math.abs(shift));
    const shoulder = offset(hip, 5 * shift, -50);
    const head = offset(shoulder, 0, -23);
    // Draw the tapping foot behind the weight-bearing leg.
    for (const side of (shift > 0 ? [-1, 1] : [1, -1])) {
      const step = Math.max(0, shift * side);
      const tap = Math.max(0, -shift * side);
      // The loaded foot stays planted. Only the trailing foot travels.
      const lift = 11 * Math.sin(Math.PI * tap);
      const ankle = point(150 + side * (skate ? 42 - 60 * tap : 21), 198 - lift - 8 * tap);
      const knee = point(150 + side * (skate ? 28 + 14 * step - 35 * tap : 17), 154 + 7 * tap);
      const tone = tap ? 'secondary' : 'base';
      line(offset(hip, side * 9, 0), knee, 15, step ? 'primary' : tone);
      line(knee, ankle, 11, tone);
      line(ankle, offset(ankle, side * (13 - 4 * tap), 1 + 8 * tap), 10, tone);
    }
    trunk(hip, shoulder, head);
    line(offset(shoulder, -19, 0), offset(shoulder, 19, 0), 13);
    for (const side of [-1, 1]) {
      const arm = offset(shoulder, side * 19, 0);
      if (skate) {
        const elbow = offset(arm, side * 10, 29);
        line(arm, elbow, 10);
        line(elbow, offset(elbow, -side * 22, -12), 9);
      } else {
        // Shallow ellipse projects a circular hand path seen from the front.
        const hand = offset(arm, side * (63 + 5 * Math.cos(angle)), -17 * Math.sin(angle));
        line(arm, hand, 10, 'primary');
        line(hand, hand, 14);
      }
    }
    return { lines, hip, shoulder, head };
  }

  if (id === 'bird-dog') {
    floor(185);
    const shoulder = point(109, 121);
    const hip = point(174, 121);
    const head = offset(shoulder, -23, 3);
    line(shoulder, point(109, 180), 11);
    line(point(109, 180), point(94, 180), 9);
    line(hip, point(174, 178), 13);
    line(point(174, 178), point(228, 178), 10);
    trunk(hip, shoulder, head);
    const angle = u * Math.PI / 2;
    const knee = offset(hip, 52 * Math.sin(angle), 52 * Math.cos(angle));
    line(hip, knee, 13, 'primary');
    line(knee, offset(knee, 52, 0), 10, 'primary');
    line(shoulder, offset(shoulder, -61 * Math.sin(angle), 56 * Math.cos(angle)), 10, 'primary');
    return { lines, hip, shoulder, head };
  }

  if (id === 'fire-hydrant') {
    // Rear three-quarter view. The bent lower leg points towards the viewer.
    // The rear view projects hands and knees onto different depths of the mat.
    line(point(50, 158), point(157, 158), 3, 'surface');
    line(point(111, 175), point(208, 175), 3, 'surface');
    line(point(133, 197), point(222, 197), 3, 'surface');
    const hip = point(157, 114);
    const shoulder = point(111, 82);
    const head = offset(shoulder, -19, -17);
    for (const side of [-1, 1]) {
      const arm = offset(shoulder, side * 21, 0);
      line(arm, offset(arm, -7, 71), 12);
      line(offset(arm, -7, 71), offset(arm, -21, 71), 9);
    }
    line(offset(shoulder, -21, 0), offset(shoulder, 21, 0), 16);
    trunk(hip, shoulder, head);
    line(offset(hip, -16, 0), offset(hip, 16, 0), 18, 'secondary');
    for (const side of [-1, 1]) {
      const angle = side > 0 ? u * 1.18 : 0;
      const leg = offset(hip, side * 16, 0);
      const knee = offset(leg, 54 * Math.sin(angle), 54 * Math.cos(angle));
      const toe = offset(knee, 20, 23);
      line(leg, knee, 15, side > 0 ? 'primary' : 'base');
      line(knee, toe, 11, side > 0 ? 'primary' : 'base');
    }
    return { lines, hip, shoulder, head };
  }

  if (id === 'scapular-pushup' || id === 'mountain-climber-slow') {
    floor(185);
    const push = id === 'scapular-pushup';
    const shoulder = point(72, 103);
    const hip = point(145, 124 + (push ? 4 * (1 - u) : 0));
    const head = offset(shoulder, -22, -3 + (push ? 7 * (1 - u) : 0));
    const ankle = point(244, 159);
    line(shoulder, point(72, 179), 12);
    line(point(72, 179), point(55, 179), 10);
    line(hip, ankle, 13);
    line(ankle, point(240, 180), 9);
    if (push) {
      const chest = offset(shoulder, 18, 16 - 15 * u);
      line(hip, chest, 20, 'secondary');
      line(chest, head, 11);
      line(shoulder, chest, 13, 'primary');
    } else {
      trunk(hip, shoulder, head);
      const angle = 0.34 + 2.32 * u;
      const knee = offset(hip, 52 * Math.cos(angle), 52 * Math.sin(angle));
      const shin = 0.34 - 0.12 * u - 0.83 * Math.sin(Math.PI * u);
      const foot = offset(knee, 52 * Math.cos(shin), 52 * Math.sin(shin));
      line(hip, knee, 14, 'primary');
      line(knee, foot, 10, 'primary');
      line(foot, offset(foot, -4 + 16 * u, 20 - 6 * u), 8, 'primary');
    }
    return { lines, hip, shoulder, head };
  }

  if (id === 'side-plank-knees') {
    floor(185);
    const shoulder = point(85, 120);
    const head = offset(shoulder, -20, -12);
    const knee = point(209, 178);
    const hip = point(135 + 12 * u, 174 - 25 * u);
    line(shoulder, point(85, 179), 12);
    line(point(85, 179), point(47, 179), 10);
    line(knee, point(239, 179), 11);
    line(hip, knee, 16, 'primary');
    trunk(hip, shoulder, head);
    line(shoulder, offset(shoulder, 60, 17), 10);
    return { lines, hip, shoulder, head };
  }

  if (id === 'dead-bug' || id === 'leg-raise-bent' || id === 'supine-pelvic-tilt') {
    floor(191);
    const hip = point(147, 180);
    const shoulder = point(77, 180);
    const head = point(53, 177);
    const tilt = id === 'supine-pelvic-tilt';
    const bug = id === 'dead-bug';
    if (tilt) {
      const waist = point(123, 166 + 14 * u);
      line(head, shoulder, 10);
      line(shoulder, waist, 20, 'secondary');
      line(waist, hip, 20, 'primary');
      line(shoulder, point(105, 149), 9);
      line(point(105, 149), point(137, 159 - 4 * u), 8);
    } else {
      trunk(hip, shoulder, head);
    }
    if (bug) {
      line(shoulder, point(77, 113), 10);
      line(hip, point(147, 127), 14);
      line(point(147, 127), point(200, 127), 11);
      const reach = u * 1.38;
      line(shoulder, offset(shoulder, -64 * Math.sin(reach), -64 * Math.cos(reach)), 10, 'primary');
      const knee = offset(hip, 53 * Math.sin(reach), -53 * Math.cos(reach));
      line(hip, knee, 14, 'primary');
      line(knee, offset(knee, 53, 0), 10, 'primary');
    } else {
      const angle = 0.84 * (tilt ? 1 : 1 - u);
      const knee = offset(hip, 54 * Math.sin(angle), -54 * Math.cos(angle));
      const ankle = offset(knee, 54 * Math.cos(angle), 54 * Math.sin(angle));
      const tone = tilt ? 'base' : 'primary';
      line(hip, knee, 15, tone);
      line(knee, ankle, 11, tone);
      line(ankle, offset(ankle, 18, 1), 9, tone);
      if (!tilt) line(shoulder, point(133, 186), 8);
    }
    return { lines, hip, shoulder, head };
  }

  if (id === 'donkey-kick') {
    floor(187);
    const hip = point(151, 121);
    const shoulder = point(79, 121);
    const head = point(53, 124);
    line(hip, point(151, 180), 13, 'secondary');
    line(point(151, 180), point(213, 180), 11, 'secondary');
    line(shoulder, point(79, 182), 12);
    line(point(79, 182), point(62, 182), 9);
    trunk(hip, shoulder, head);
    const turn = 1.48 * u;
    const knee = offset(hip, 58 * Math.sin(turn), 58 * Math.cos(turn));
    const heel = offset(knee, 55 * Math.cos(turn), -55 * Math.sin(turn));
    line(hip, knee, 15, 'primary');
    line(knee, heel, 11);
    line(heel, offset(heel, 17 * Math.cos(2 * turn), -17 * Math.sin(2 * turn)), 9);
    return { lines, head, shoulder, hip };
  }

  if (id === 'reverse-lunge') {
    floor(204);
    // Step back, plant the ball of the foot, then lower. Reverse the phases on return.
    const smooth = (t: number) => t * t * (3 - 2 * t);
    const step = smooth(Math.min(1, 2 * u));
    const depth = smooth(Math.max(0, 2 * u - 1));
    const hip = point(174 - 17 * step - 16 * depth, 105 + 10 * step + 34 * depth);
    const shoulder = offset(hip, 4 + 6 * depth, -48);
    const head = offset(shoulder, 2, -23);
    const front = point(190, 199);
    const toe = point(175 - 75 * step, 200 - 8 * Math.sin(Math.PI * step));
    const tilt = 1.11 * step + 0.21 * depth;
    const rear = offset(toe, -21 * Math.cos(tilt), -21 * Math.sin(tilt));
    const frontKnee = joint(hip, front, 49, -1);
    const backKnee = joint(hip, rear, 49, -1);
    line(hip, backKnee, 12, 'secondary');
    line(backKnee, rear, 10, 'secondary');
    line(rear, toe, 8, 'secondary');
    line(hip, frontKnee, 16, 'primary');
    line(frontKnee, front, 12);
    line(front, offset(front, 20, 0), 10);
    trunk(hip, shoulder, head);
    const elbow = offset(shoulder, 7 + 20 * u, 30 - 13 * u);
    line(shoulder, elbow, 10);
    line(elbow, offset(elbow, 21, -18), 9);
    return { lines, head, shoulder, hip };
  }

  if (id === 'hip-circles' || id === 'wall-slide' || id === 'torso-twist') {
    const slide = id === 'wall-slide';
    const angle = cycle * 2 * Math.PI;
    const hip = point(150 + (id === 'hip-circles' ? 14 * Math.sin(angle) : 0), 123 + (id === 'hip-circles' ? 5 * (1 - Math.cos(angle)) : 0));
    const shoulder = point(150, 76);
    const head = point(150, 53);
    floor(209);
    for (const side of [-1, 1]) {
      const thigh = offset(hip, side * 9, 0);
      const foot = point(150 + side * 24, 203);
      const knee = point((thigh.x + foot.x) / 2, 163);
      line(foot, offset(foot, side * 12, 0), 9);
      line(foot, knee, 11);
      line(knee, thigh, 15);
    }
    trunk(hip, shoulder, head);
    line(offset(hip, -10, 0), offset(hip, 10, 0), 17, slide ? 'base' : 'primary');
    if (id === 'torso-twist') {
      const turn = 0.78 * Math.sin(angle);
      const project = (x: number, z: number, y: number) => offset(shoulder,
        x * Math.cos(turn) + z * Math.sin(turn), y + 0.25 * x * Math.sin(turn));
      line(project(-24, 0, 0), project(24, 0, 0), 14, 'primary');
      for (const side of [-1, 1]) {
        const elbow = project(22 * side, 17, 23);
        line(project(24 * side, 0, 0), elbow, 10);
        line(elbow, project(-13 * side, 23, 7), 9, side === 1 ? 'primary' : 'base');
      }
      return { lines, head: offset(head, 9 * Math.sin(turn), 0), hip, shoulder };
    }
    line(offset(shoulder, -18, 0), offset(shoulder, 18, 0), 14, slide ? 'primary' : 'base');
    for (const side of [-1, 1]) {
      const arm = offset(shoulder, side * 18, 0);
      const turn = 1.05 * u;
      const elbow = slide ? offset(arm, side * 32 * Math.cos(turn), -32 * Math.sin(turn))
        : joint(arm, offset(hip, side * 15, -6), 28, side === 1 ? -1 : 1);
      const hand = slide ? offset(elbow, 0, -31) : offset(hip, side * 15, -6);
      line(arm, elbow, 10, slide ? 'primary' : 'base');
      line(elbow, hand, 8);
    }
    return { lines, head, hip, shoulder };
  }

  if (id === 'wall-pushup') {
    floor(201);
    line(point(226, 16), point(226, 201), 4, 'surface');
    const ankle = point(120, 193);
    const angle = 0.26 + 0.26 * u;
    const along = (distance: number) => offset(ankle, distance * Math.sin(angle), -distance * Math.cos(angle));
    const hip = along(82);
    const shoulder = along(135);
    const head = along(158);
    const hand = point(220, 71);
    const elbow = joint(shoulder, hand, 33, 1);
    line(ankle, point(142, 196), 9);
    line(ankle, hip, 14);
    trunk(hip, shoulder, head);
    line(hand, offset(hand, 0, -15), 8);
    line(shoulder, elbow, 13, 'primary');
    line(elbow, hand, 10);
    return { lines, head, hip, shoulder };
  }

  floor(178);
  const bridge = id === 'glute-bridge';
  // At the top the shoulder, hip and knee align while the shin stays the same length.
  const lift = 0.39;
  const tuck = id === 'hollow-tuck';
  const curl = tuck ? Math.min(1, u * 5) : u;
  const angle = (bridge ? lift : 0.41) * curl;
  const shoulder = bridge ? point(65, 164) : point(140 - 75 * Math.cos(angle), 164 - 75 * Math.sin(angle));
  const hip = bridge ? offset(shoulder, 75 * Math.cos(angle), -75 * Math.sin(angle)) : point(140, 164);
  const head = bridge ? point(38, 163) : offset(shoulder, -26 * Math.cos(angle), -26 * Math.sin(angle));
  if (tuck) {
    const knee = offset(hip, 10 - 18 * curl, -58);
    const foot = offset(knee, 58, 8);
    line(hip, knee, 15);
    line(knee, foot, 12);
    line(foot, offset(foot, 10, -15), 9);
    trunk(hip, shoulder, head);
    line(shoulder, offset(shoulder, 68, -6), 10, 'primary');
    return { lines, head, shoulder, hip };
  }
  const ankle = point(65 + 136 * Math.cos(lift) + Math.sqrt(61 ** 2 - (7 + 136 * Math.sin(lift)) ** 2), 171);
  const knee = joint(hip, ankle, 61, -1);
  line(ankle, offset(ankle, 20, 0), 10);
  line(knee, ankle, 13);
  line(hip, knee, 17, bridge ? 'primary' : 'base');
  trunk(hip, shoulder, head);
  const hand = bridge ? point(137, 171) : offset(shoulder, 70, -18);
  line(shoulder, hand, 9);
  return { lines, head, hip, shoulder };
}
