import type { Vec } from './types.ts';
import { joint, point as p, offset as add, type LineSegment } from './geometry.ts';

export const TRAINING_GUIDES = {
  'machine-leg-press': ['BEND', 'PRESS', 'Set the seat and safety stops. Keep your pelvis and back on the pad, feet flat on the plate. Press with knees tracking the toes. Keep knees soft and return before your hips lift.'],
  'machine-chest-press': ['READY', 'PRESS', 'Adjust the handles to chest height. Plant your feet and keep your back supported. Press forward without locking your elbows. Return slowly, stopping before elbows pass behind your torso.'],
  'cable-standing-row': ['REACH', 'ROW', 'Face the pulley at lower chest height. Soften your knees and brace. Draw the handle to your ribs with elbows close. Reach forward slowly without rocking.'],
  'dumbbell-goblet-squat': ['STAND', 'SQUAT', 'Cup one dumbbell at your chest with both hands. Sit down and back with heels planted and knees following your toes. Press through both feet to stand.'],
  'dumbbell-floor-press': ['LOWER', 'PRESS', 'Lie back with knees bent and feet flat. Keep wrists above elbows. Press both weights above your chest. Lower until your upper arms gently touch the floor.'],
  'dumbbell-bench-press': ['LOWER', 'PRESS', 'Plant your feet. Keep head, shoulders and hips on the flat bench. Press both weights over your chest. Lower slowly to a comfortable depth with wrists over elbows.'],
  'dumbbell-seated-press': ['READY', 'PRESS', 'Sit tall on a stable bench with feet planted. Start with weights by your shoulders and wrists over elbows. Press up without arching your back. Lower slowly.'],
  'dumbbell-curl': ['LOWER', 'CURL', 'Stand tall with palms forward. Keep elbows at your sides as you curl both weights toward your shoulders. Lower slowly without swinging.'],
  'dumbbell-rdl': ['STAND', 'HINGE', 'Soften your knees. Push your hips back, letting both weights travel close to your legs. Stop at a hamstring stretch before your back rounds. Drive your hips forward to stand.'],
  'calf-raise': ['FLAT', 'RISE', 'Stand tall. Use light wall support for balance if needed. Raise both heels together, keeping the balls of your feet down. Pause and lower slowly.'],
  'lateral-lunge': ['STAND', 'LUNGE', 'Step wide to one side. Plant the foot, then sit back into that hip, knee tracking toes. Keep the other leg long. Push back to center and switch sides.'],
  'prone-y-raise': ['REST', 'LIFT', 'Lie face down, arms in a wide Y, thumbs up. Keep your chest down and neck relaxed. Lift both arms a little without shrugging. Pause and lower.'],
  'chin-tuck': ['RELAX', 'GLIDE', 'Sit or stand tall, shoulders relaxed. Look straight ahead. Glide your head straight back a little, keeping your gaze level and jaw loose. Pause and release gently.'],
  superman: ['REST', 'HOLD', 'Lie face down with arms overhead. Reach long and lift hands and feet just a little. Look down, keep your pelvis grounded and breathe during the hold. Lower gently.'],
  'close-grip-pushup': ['PLANK', 'BEND', 'Set hands just inside shoulder width. Keep your body straight and elbows near your ribs. Lower your chest between your hands, then press up as one unit.'],
  'bicycle-crunch': ['CENTER', 'TURN', 'Lie back with knees over hips. Support your head lightly. Turn one shoulder toward the opposite knee while extending the other leg. Keep your low back down. Return and switch sides.'],
  inchworm: ['FOLD', 'PLANK', 'Bend at the hips with soft knees and place hands on the floor. Walk your hands out to a straight plank. Walk them back toward your feet, then stand.'],
  'squat-thrust': ['CROUCH', 'PLANK', 'Squat and plant hands under shoulders. Step back one foot at a time to a straight plank. Step both feet back toward your hands in turn and stand.'],
} as const;

type TrainingId = keyof typeof TRAINING_GUIDES;

export function isTrainingGuide(id: string): id is TrainingId {
  return Object.hasOwn(TRAINING_GUIDES, id);
}

export function trainingView(id: TrainingId) {
  switch (id) {
    case 'dumbbell-seated-press':
    case 'lateral-lunge': return 'FRONT';
    case 'prone-y-raise': return 'SIDE + TOP';
    default: return 'SIDE';
  }
}

const along = (a: Vec, b: Vec, t: number) => add(a, (b.x - a.x) * t, (b.y - a.y) * t);
const clamp = (v: number) => Math.max(0, Math.min(1, v));

// Side views show one of each paired limb. The cyan chain is the moving part.
export function trainingFrame(id: TrainingId, u: number) {
  const lines: LineSegment[] = [];
  const draw = (from: Vec, to: Vec, width = 10, tone: LineSegment['tone'] = 'base') =>
    lines.push({ from, to, width, tone });
  const support = (a: Vec, b: Vec, width = 7) => draw(a, b, width, 'surface');
  const ground = (y = 204) => support(p(23, y), p(277, y), 3);
  const body = (hip: Vec, shoulder: Vec, head: Vec) => {
    draw(hip, shoulder, 20, 'secondary');
    draw(shoulder, head, 9);
    return { lines, head, hip, shoulder };
  };
  const weight = (hand: Vec, vertical = false) => {
    const dx = vertical ? 0 : 10, dy = vertical ? 10 : 0;
    draw(add(hand, -dx, -dy), add(hand, dx, dy), 5);
    for (const s of [-1, 1]) {
      const end = add(hand, s * dx, s * dy);
      draw(add(end, -dy * .65, -dx * .65), add(end, dy * .65, dx * .65), 7, 'secondary');
    }
  };
  const leg = (hip: Vec, knee: Vec, foot: Vec) => {
    draw(hip, knee, 14);
    draw(knee, foot, 11);
    draw(foot, add(foot, 19, 0), 10);
  };
  const arm = (shoulder: Vec, elbow: Vec, wrist: Vec) => {
    draw(shoulder, elbow, 11, 'primary');
    draw(elbow, wrist, 9, 'primary');
  };

  if (id === 'machine-leg-press') {
    // Horizontal sled. The heel and forefoot travel with the plate.
    const hip = p(108, 149), shoulder = p(77, 90);
    const ankle = p(180 + 31 * u, 119);
    const knee = joint(hip, ankle, 55, -1);
    support(p(53, 68), p(100, 163), 12);
    support(p(100, 163), p(144, 163), 12);
    support(p(140, 175), p(271, 175));
    support(add(ankle, 10, -51), add(ankle, 10, 52), 10);
    draw(hip, knee, 16, 'primary');
    draw(knee, ankle, 12, 'primary');
    draw(ankle, add(ankle, 0, -24));
    const frame = body(hip, shoulder, p(68, 68));
    draw(shoulder, p(82, 125));
    draw(p(82, 125), p(116, 145));
    return frame;
  }

  if (id === 'machine-chest-press' || id === 'cable-standing-row') {
    const row = id === 'cable-standing-row';
    const hip = p(118, row ? 114 : 146), shoulder = add(hip, 0, -56);
    ground();
    if (row) {
      support(p(250, 38), p(250, 201), 11);
      support(p(222, 200), p(270, 200));
    } else {
      support(p(104, 64), p(104, 156), 10);
      support(p(104, 157), p(157, 157), 9);
      support(p(125, 159), p(125, 201));
    }
    leg(hip, row ? p(130, 156) : p(170, 146), p(row ? 116 : 171, 199));
    const hand = add(shoulder, row ? 64 - 46 * u : 33 + 35 * u, row ? 26 : 11);
    if (row) {
      support(hand, p(250, hand.y), 3);
      draw(p(250, hand.y), p(250, hand.y), 12, 'secondary');
    } else {
      support(p(248, 200), p(248, 60));
      support(p(248, hand.y), hand, 5);
    }
    const frame = body(hip, shoulder, add(shoulder, 0, -24));
    // Press elbows stay in front of the pad. The row travels behind the ribs.
    const elbow = row ? joint(shoulder, hand, 35, 1)
      : add(shoulder, 1 + 32 * u, 11 + 15 * Math.sqrt(1 - u));
    arm(shoulder, elbow, hand);
    draw(add(hand, 0, -9), add(hand, 0, 9), 6);
    return frame;
  }

  if (id === 'dumbbell-bench-press' || id === 'dumbbell-floor-press') {
    const bench = id === 'dumbbell-bench-press';
    const y = bench ? 143 : 194;
    const hip = p(158, y), shoulder = p(94, y);
    ground();
    if (bench) {
      support(p(46, 159), p(178, 159), 12);
      for (const x of [60, 166]) support(p(x, 163), p(x, 201));
    }
    leg(hip, bench ? p(211, 145) : p(188, 151), p(bench ? 217 : 222, 199));
    const frame = body(hip, shoulder, p(68, y - 2));
    // In projection the upper arm comes out of the screen at the bottom.
    const elbow = add(shoulder, 23 * (1 - u), (bench ? 9 : 4) * (1 - u) - 35 * u);
    const hand = add(elbow, 0, -35);
    arm(shoulder, elbow, hand);
    weight(hand);
    return frame;
  }

  if (id === 'dumbbell-seated-press') {
    const hip = p(150, 151), shoulder = p(150, 97);
    ground();
    support(p(113, 166), p(187, 166), 12);
    support(p(150, 170), p(150, 200));
    const frame = body(hip, shoulder, p(150, 74));
    draw(p(131, 97), p(169, 97), 13);
    for (const side of [-1, 1]) {
      const knee = add(hip, side * 29, 8), foot = add(knee, side * 3, 40);
      draw(hip, knee, 14);
      draw(knee, foot, 11);
      draw(foot, add(foot, side * 12, 0));
      const start = add(shoulder, side * 19, 0);
      const angle = -.32 + 1.76 * u;
      const elbow = add(start, side * 33 * Math.cos(angle), -33 * Math.sin(angle));
      const hand = add(elbow, 0, -32);
      arm(start, elbow, hand);
      weight(hand);
    }
    return frame;
  }

  if (id === 'dumbbell-goblet-squat' || id === 'dumbbell-rdl' || id === 'dumbbell-curl' || id === 'calf-raise') {
    const squat = id === 'dumbbell-goblet-squat', hinge = id === 'dumbbell-rdl';
    const rise = id === 'calf-raise' ? .66 * u : 0;
    const toe = p(170, 199), ankle = add(toe, -22 * Math.cos(rise), -22 * Math.sin(rise));
    const shin = .09 + (squat ? .31 : hinge ? .05 : 0) * u;
    const thigh = .11 + (squat ? 1.39 : hinge ? .87 : 0) * u;
    const knee = add(ankle, 45 * Math.sin(shin), -45 * Math.cos(shin));
    const hip = add(knee, -45 * Math.sin(thigh), -45 * Math.cos(thigh));
    const tilt = (squat ? .47 : hinge ? 1.12 : 0) * u;
    const shoulder = add(hip, 54 * Math.sin(tilt), -54 * Math.cos(tilt));
    ground();
    draw(ankle, toe, 10, id === 'calf-raise' ? 'primary' : 'base');
    draw(ankle, knee, 11);
    draw(knee, hip, 14);
    const frame = body(hip, shoulder, add(shoulder, 23 * Math.sin(tilt), -23 * Math.cos(tilt)));
    if (squat) {
      const hand = add(shoulder, 21, 3);
      arm(shoulder, add(shoulder, 5, 30), hand);
      weight(add(hand, 0, 6), true);
    } else if (id === 'calf-raise') {
      draw(shoulder, add(shoulder, 6, 56));
    } else if (hinge) {
      const hand = add(shoulder, 11 - 9 * u, 61);
      draw(shoulder, hand, 10, 'primary');
      weight(hand);
    } else {
      const elbow = add(shoulder, 0, 31), angle = .12 + 2.52 * u;
      const hand = add(elbow, 32 * Math.sin(angle), 32 * Math.cos(angle));
      arm(shoulder, elbow, hand);
      weight(hand);
    }
    return frame;
  }

  if (id === 'lateral-lunge') {
    const step = clamp(3 * u), sit = clamp((3 * u - 1) / 2);
    const hip = p(150 + 49 * sit, 111 + 32 * sit + 4 * step * (1 - sit));
    const shoulder = add(hip, 7 * sit, -51 + 7 * sit);
    ground();
    for (const side of [-1, 1]) {
      const foot = p(side < 0 ? 128 : 172 + 50 * step, 199 - (side < 0 ? 0 : 11 * Math.sin(Math.PI * step)));
      const socket = add(hip, 9 * side, 0);
      const knee = side < 0 ? along(socket, foot, .5) : p(166 + 40 * step + 14 * sit, 155 - 13 * Math.sin(Math.PI * step) + 9 * sit);
      draw(socket, knee, 15, side < 0 ? 'base' : 'primary');
      draw(knee, foot, 11);
      draw(foot, add(foot, side * 10, 0));
    }
    const frame = body(hip, shoulder, add(shoulder, 0, -23));
    for (const side of [-1, 1]) {
      draw(shoulder, add(shoulder, side * 22, 25));
      draw(add(shoulder, side * 22, 25), add(shoulder, 0, 11));
    }
    return frame;
  }

  if (id === 'chin-tuck') {
    // Side close-up. A fixed sight line distinguishes retraction from nodding.
    const shoulder = p(144, 125), head = p(164 - 16 * u, 68);
    support(p(202, 63), p(257, 63), 2);
    draw(shoulder, p(151, 101), 15, 'primary');
    draw(p(151, 101), head, 14, 'primary');
    draw(head, head, 46);
    draw(add(head, 11, 16), add(head, 11, 5), 13);
    draw(add(head, 17, -1), add(head, 24, 4), 6);
    draw(add(head, 16, -5), add(head, 16, -5), 5, 'surface');
    draw(shoulder, p(128, 184), 13);
    draw(p(144, 192), shoulder, 26, 'secondary');
    return { lines, hip: p(144, 192), shoulder, head };
  }

  if (id === 'superman' || id === 'prone-y-raise') {
    const hold = id === 'superman';
    ground(177);
    const hip = p(164, 167), shoulder = p(105, 167 - (hold ? 9 * u : 0));
    const frame = body(hip, shoulder, add(shoulder, -23, -2 - (hold ? 4 * u : 0)));
    draw(hip, p(253, 171 - (hold ? 19 * u : 0)), 12, hold ? 'primary' : 'base');
    draw(shoulder, p(34, 172 - 20 * u), 10, 'primary');
    if (!hold) {
      // Overhead inset shows the Y that a side projection cannot show.
      support(p(84, 128), p(216, 128), 2);
      draw(p(150, 111), p(150, 76), 15, 'secondary');
      draw(p(150, 59), p(150, 59), 18);
      for (const s of [-1, 1]) {
        const start = p(150 + 13 * s, 76);
        draw(p(150, 76), start, 9);
        draw(start, add(start, 24 * s, -39), 7, 'primary');
      }
    }
    return frame;
  }

  if (id === 'bicycle-crunch') {
    ground(189);
    const hip = p(150, 179), shoulder = p(93 + 9 * u, 163 - 23 * u);
    const frame = body(hip, shoulder, add(shoulder, -18 + 7 * u, -16));
    const knee = p(150 - 23 * u, 127 + 4 * u);
    const ankle = p(202 + 44 * u, 127 + 25 * u);
    const farKnee = joint(hip, ankle, 52, -1);
    draw(hip, farKnee, 13, 'secondary');
    draw(farKnee, ankle, 10, 'secondary');
    draw(hip, knee, 14, 'primary');
    draw(knee, add(knee, 51, 10 * u), 10, 'primary');
    arm(shoulder, add(shoulder, 4 + 14 * u, -25), add(frame.head, -11, 2));
    return frame;
  }

  ground(196);
  const walk = id === 'inchworm', thrust = id === 'squat-thrust';
  // Advance only one contact at a time. Reverse the same path on return.
  const stride = (i: number, steps: number) => {
    const t = clamp(u * steps - i);
    return t * t * (3 - 2 * t);
  };
  const a = walk ? (stride(0, 4) + stride(2, 4)) / 2 : stride(0, 2);
  const b = walk ? (stride(1, 4) + stride(3, 4)) / 2 : stride(1, 2);
  const progress = (a + b) / 2;
  const plankShoulder = p(209, 125), plankHip = p(150, 145);
  if (walk || thrust) {
    const shoulder = along(walk ? p(113, 128) : p(209, 125), plankShoulder, progress);
    // Intersect the leg and trunk arcs so the walking hands do not
    // compress the knees into a squat halfway through an inchworm.
    const heel = p(60, 175);
    const dx = shoulder.x - heel.x, dy = shoulder.y - heel.y;
    const d = Math.hypot(dx, dy);
    const reach = 91 + 3.86 * progress;
    const axis = (reach ** 2 - 63 ** 2 + d ** 2) / (2 * d);
    const normal = Math.sqrt(Math.max(0, reach ** 2 - axis ** 2));
    const hip = walk ? add(heel, (axis * dx + normal * dy) / d, (axis * dy - normal * dx) / d)
      : along(p(158, 116), plankHip, progress);
    const frame = body(hip, shoulder, add(shoulder, 22, walk ? 12 - 16 * progress : -4));
    for (const [i, t] of [a, b].entries()) {
      const lift = Math.sin(Math.PI * t * (walk ? 2 : 1)) ** 2;
      const toe = p(walk ? 74 : 164 - 90 * t, 191 - (walk ? 0 : 14 * lift));
      const ankle = add(toe, -14, -16);
      const knee = joint(hip, ankle, 47.45, -1);
      const hand = p(walk ? 113 + 96 * t : 209, 191 - (walk ? 10 * lift : 0));
      const tone = i ? 'primary' : 'base';
      draw(hip, knee, 13, thrust ? tone : 'base');
      draw(knee, ankle, 10, thrust ? tone : 'base');
      draw(ankle, toe, 10, thrust ? tone : 'base');
      draw(shoulder, hand, 10, walk ? tone : 'base');
      draw(hand, add(hand, 14, 0), 10, walk ? tone : 'base');
    }
    return frame;
  }

  // Close-grip push-up pivots around the toes. Keep the whole body aligned.
  const toe = p(70, 191), hand = p(210, 191);
  const angle = .35 - .28 * u;
  const ankle = add(toe, 0, -14);
  const shoulder = add(ankle, 149 * Math.cos(angle), -149 * Math.sin(angle));
  const hip = along(ankle, shoulder, .59);
  const frame = body(hip, shoulder, add(shoulder, 24, -5));
  draw(hip, ankle, 13);
  draw(ankle, toe, 10);
  arm(shoulder, joint(shoulder, hand, 33, 1), hand);
  draw(hand, add(hand, 16, 0), 10);
  return frame;
}
