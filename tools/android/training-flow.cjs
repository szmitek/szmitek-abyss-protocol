/* global require, global, process, console */
/* eslint-disable @typescript-eslint/no-require-imports */
// Run in a dedicated Node 24 process. See TRAINING.md. No device or filesystem storage.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const Module = require('node:module');
const { mock } = require('node:test');
const ts = require('typescript');
const renderer = Module.createRequire(require.resolve('react-test-renderer'));
const { create, act } = require('react-test-renderer');
const React = renderer('react');
const jsx = renderer('react/jsx-runtime');
const { createSnapshotRepository, decodeSnapshot, STORAGE_KEY } = require('../../src/domain/persistence.ts');
const { createProfile, recordMovementAssessment, INITIAL_SNAPSHOT } = require('../../src/domain/profile.ts');
const { beginDailyWorkout } = require('../../src/domain/questState.ts');
const { EXERCISES } = require('../../src/data/exercises.ts');
const { hasMovementGuide } = require('../../src/domain/rig/guideAvailability.ts');
const { isEquipmentCompatible, NO_MATCH_MESSAGE } = require('../../src/domain/generator.ts');
const { TECHNIQUES } = require('../../src/domain/rig/technique.ts');
const { POSES } = require('../../src/domain/rig/poses.ts');

delete process.env.EXPO_PUBLIC_ARC_REVIEW_DEMO;
global.IS_REACT_ACT_ENVIRONMENT = true;
global.fetch = global.WebSocket = global.XMLHttpRequest = () => { throw Error('Network disabled'); };
mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: new Date(2026, 8, 7, 12) });
let raw = null;
let failNextSave = false;
const storage = {
  async getItem(key) { assert.equal(key, STORAGE_KEY); return raw; },
  async setItem(key, value) {
    assert.equal(key, STORAGE_KEY);
    if (failNextSave && JSON.parse(value).lastCompletion) {
      failNextSave = false;
      throw Error('Synthetic storage failure');
    }
    raw = value;
  },
};
const snapshot = () => decodeSnapshot(raw);
let repo = createSnapshotRepository(storage);

const listeners = new Set();
let reduced = true;
let frameId = 0;
const frames = new Map();
global.requestAnimationFrame = fn => { frames.set(++frameId, fn); return frameId; };
global.cancelAnimationFrame = id => frames.delete(id);
const advanceFrame = async time => act(async () => {
  const tasks = [...frames.values()];
  frames.clear();
  tasks.forEach(fn => fn(time));
});
const setReduced = async next => act(async () => {
  reduced = next;
  listeners.forEach(fn => fn(next));
});
const idle = () => ({ remove() {} });
const native = {
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => reduced,
    addEventListener(key, fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
  },
  AppState: { currentState: 'active', addEventListener: idle },
  BackHandler: { addEventListener: idle },
  ActivityIndicator: 'ActivityIndicator', Image: 'Image', StyleSheet: { create: x => x },
  Text: 'Text', TextInput: 'TextInput', View: 'View', ScrollView: 'ScrollView', Pressable: 'Pressable',
  Modal: ({ visible, children }) => visible ? children : null,
  useWindowDimensions: () => ({ width: 360, fontScale: 1 }),
  Animated: { Value: class {}, parallel: () => ({ start() {} }), timing() {}, spring() {}, View: 'View', Text: 'Text' },
};

// Mount the real App, store, navigation, readiness, workout, briefing, history and review screens.
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === 'react-native') return native;
  if (name === 'expo-status-bar') return { StatusBar: () => null };
  if (name === 'expo-keep-awake') return { useKeepAwake: () => {} };
  if (name === 'expo-haptics') return {
    impactAsync: async () => {}, notificationAsync: async () => {}, NotificationFeedbackType: {}, ImpactFeedbackStyle: {},
  };
  if (name === 'react-native-safe-area-context') return {
    SafeAreaView: 'SafeAreaView', SafeAreaProvider: 'SafeAreaProvider', useSafeAreaInsets: () => ({ bottom: 0 }),
  };
  if (name.endsWith('.png') || name.endsWith('.jpg')) return 1;
  if (name.endsWith('/storage.ts')) return { get snapshotRepository() { return repo; } };
  if (name.endsWith('/vaultFiles.ts')) return {};
  if (name === 'react-native-svg') return {
    __esModule: true, default: 'Svg', Ellipse: 'Ellipse', Path: 'Path', Line: 'Line', Circle: 'Circle',
  };
  if (name.startsWith('./src/ui/') && name.endsWith('.tsx') &&
    !/useVaultShare|DashboardScreen|ProgressScreen|BottomNav|QuestBriefing|StorageNotice|QuestsScreen|WorkoutScreen|WorkoutResumeScreen|ReadinessScreen|CompletionReportScreen|OnboardingScreen|GlowButton/.test(name)) {
    const key = name.split('/').pop().split('.')[0];
    return { [key]: key === 'SystemBackground' ? React.Fragment : () => null };
  }
  if (name === 'react') return React;
  if (name === 'react/jsx-runtime') return jsx;
  return load.call(this, name, ...args);
};
require.extensions['.tsx'] = (module, file) => module._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText, file);

const App = require('../../App.tsx').default;
let view;
const labels = () => view.root.findAllByType('Text').map(t => t.children.join(''));
const button = label => view.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === label
  || n.findAllByType('Text').some(t => t.children.join('') === label));
async function tap(label, count = 1) {
  const control = button(label);
  assert(control && !control.props.disabled, 'Missing or disabled ' + label);
  await act(async () => { for (let i = 0; i < count; i++) control.props.onPress(); });
}
async function restart(element = React.createElement(App)) {
  if (view) await act(async () => view.unmount());
  repo = createSnapshotRepository(storage);
  await act(async () => { view = create(element); });
}
const tick = ms => act(async () => mock.timers.tick(ms));
const clock = index => mock.timers.setTime(new Date(2026, 8, 7 + index, 12).getTime());

async function preview(exercise) {
  const before = raw;
  const id = exercise.id;
  const steps = TECHNIQUES[id] ?? POSES[id]?.phases ?? {
    'step-jack': ['CENTER', 'STEP + REACH'], 'cat-cow': ['EXTEND', 'ROUND'],
  }[id];
  assert(steps, id);
  if (steps[2]) assert(labels().includes(steps[2]));
  const picture = () => JSON.stringify(view.root.findAll(n => ['Line', 'Path', 'Circle', 'Image'].includes(n.type)).map(n => n.props));
  const first = picture();
  assert(!button('PLAY MOTION'));
  await tap('SHOW ' + steps[1]);
  assert.notEqual(picture(), first, id);
  await tap('SHOW ' + steps[0]);
  assert.equal(picture(), first);
  await setReduced(false);
  await tap('PLAY MOTION');
  await advanceFrame(0);
  await advanceFrame(840);
  await tick(245);
  assert.notEqual(picture(), first, id);
  await setReduced(true);
  assert(!button('PLAY MOTION'));
  assert.equal(frames.size, 0);
  assert.equal(picture(), first);
  assert.equal(raw, before);
}

async function workout(plan) {
  let sets = 0;
  const seen = new Set();
  while (snapshot().activeWorkout?.exerciseIndex < plan.exercises.length) {
    if (button('SKIP RECOVERY')) await tap('SKIP RECOVERY');
    const row = plan.exercises[snapshot().activeWorkout.exerciseIndex];
    const exercise = row.exercise;
    assert(isEquipmentCompatible(exercise, snapshot().profile.availableEquipment));
    assert(hasMovementGuide(exercise.id));
    assert(labels().includes(exercise.description));
    if (!seen.has(exercise.id)) {
      await preview(exercise);
      seen.add(exercise.id);
    }
    if (exercise.repType === 'seconds') {
      await tap('START ' + row.target + ' SEC TIMER');
      for (let i = 0; i < 3; i++) await tick(1000);
      await tick(row.target * 1000 + 250);
    } else {
      await tick(25000);
      if (exercise.loading) {
        const input = view.root.findAllByType('TextInput').find(v => v.props.accessibilityLabel === 'Weight in kilograms');
        await act(async () => input.props.onChangeText('2'));
        await tap('PERFECT');
      }
    }
    await tap(button('SET COMPLETE') ? 'SET COMPLETE' : 'COMPLETE QUEST');
    assert(++sets < 60);
    if (sets === 2) {
      const state = snapshot().activeWorkout;
      await restart();
      await tap('RESUME SESSION');
      assert.deepEqual(snapshot().activeWorkout, state);
    }
  }
  assert(labels().includes('ALL SETS LOGGED'));
  assert.equal(sets, plan.exercises.reduce((n, row) => n + row.sets, 0));
  return sets;
}

async function series(gear) {
  clock(0);
  const bodyweight = gear === 'none';
  const starter = {
    goal: bodyweight ? 'general-fitness' : 'strength', experienceLevel: 'beginner',
    workoutDuration: bodyweight ? 20 : 10, workoutsPerWeek: bodyweight ? 4 : 7, availableEquipment: [gear],
  };
  const profile = recordMovementAssessment({ ...createProfile(starter), id: 'local-1788782400000' }, {
    'squat-control': 'clear', 'overhead-reach': 'clear', 'hip-hinge': 'clear',
    'single-leg-balance': 'clear', 'plank-control': 'clear',
  }, 'baseline', [], new Date());
  raw = JSON.stringify({ ...INITIAL_SNAPSHOT, profile, onboardingComplete: true });

  const { QuestBriefing } = require('../../src/ui/components/QuestBriefing.tsx');
  await restart(React.createElement(QuestBriefing, { visible: true, plan: null, profile, history: [] }));
  assert(!button('ACCEPT DIRECTIVE'));

  const { QuestsScreen } = require('../../src/ui/screens/QuestsScreen.tsx');
  await restart(React.createElement(QuestsScreen, { snapshot: snapshot() }));
  assert(!button('BEGIN QUEST'));
  assert(button('SCANNING…').props.disabled);

  let history = [], xp = 0, sets = 0, previews = 0, rest = 0;
  for (let day = 0; day < 10 && history.length < 5; day++) {
    clock(day);
    await restart();
    await tap('QUESTS');
    if (button('RECOVERY ACTIVE')) {
      assert(button('RECOVERY ACTIVE').props.disabled);
      rest++;
      continue;
    }
    await tap('SYNC DAILY READINESS');
    for (const label of ['STABLE', 'GOOD', 'NONE', 'SYNC READINESS']) await tap(label);
    assert.deepEqual(snapshot().history, history);
    await tap('BEGIN QUEST');
    const recent = history.slice(0, 3);
    const minutes = Math.round(recent.reduce((n, session) => n + session.durationSeconds, 0) / 60);
    const summary = recent.length
      ? `Last ${recent.length} regular session${recent.length === 1 ? '' : 's'} · ${minutes} min total · Latest ${recent[0].dateKey}`
      : 'No recent regular sessions to compare yet.';
    assert(labels().includes(summary));
    assert(!labels().includes('Text only · no motion guide'));
    const plan = snapshot().dailyQuest.plan;
    const original = raw;
    await tap('RETURN TO SYSTEM');
    await tap('BEGIN QUEST');
    assert.equal(raw, original);
    await tap('ACCEPT DIRECTIVE');
    assert.deepEqual(snapshot().activeWorkout.plan, plan);
    sets += await workout(plan);
    previews += plan.exercises.length;
    const retry = history.length === 1;
    failNextSave = retry;
    await tap('PERFECT', 2);
    if (retry) {
      assert(labels().includes('SAVE NOT CONFIRMED'));
      assert.deepEqual(snapshot().history, history);
      await tap('RETRY SAVE', 2);
    }
    assert(labels().includes('WORKOUT SAVED ON DEVICE'));
    const after = snapshot();
    assert.equal(after.history.length, history.length + 1);
    assert.deepEqual(after.history.slice(1), history);
    assert.equal(after.history[0].xpEarned, plan.rewardXp);
    for (const { exercise } of plan.exercises.filter(item => item.exercise.loading)) {
      const result = after.history[0].results.find(r => r.exerciseId === exercise.id);
      assert(result.recordedSets.length && result.recordedSets.every(s => s.loadKg === 2 && s.effort === 'perfect'));
    }
    xp += plan.rewardXp;
    history = after.history;
    await tap('RETURN TO SYSTEM');
    await restart();
    await tap('PROGRESS');
    assert(labels().includes(xp + ' TOTAL XP'));
    assert.equal(Number(labels()[labels().indexOf('SETS') - 1]), sets);
    await tap('ARC REVIEW · OFFLINE');
    assert(!button('RUN DEVELOPMENT MOCK'));
    assert(!button('TEST ANALYSIS · FICTIONAL DATA'));
    await tap('INSPECT TEXT AI DATA · OFFLINE');
    assert(labels().some(l => l.includes('AI analysis remains disabled.')));
    assert(labels().includes('Submission unavailable'));
    assert(!button('I AGREE TO THIS TEST · 0 PLN'));
    const digest = () => labels().find(l => l.startsWith('SHA-256 · '));
    const narrow = digest();
    await tap('SHOW COMPLETE JSON');
    const json = labels().find(l => l.startsWith('{"contractVersion":"text-arc-payload.'));
    assert(json && JSON.parse(json).input.body.records.length === 0);
    assert.equal(narrow, 'SHA-256 · ' + createHash('sha256').update(json).digest('hex'));
    await tap('INCLUDE BODY MEASUREMENTS');
    assert.notEqual(digest(), narrow);
    assert(button('SHOW COMPLETE JSON'));
    await tap('EXCLUDE BODY MEASUREMENTS');
    assert.equal(digest(), narrow);
    await tap('INCLUDE BODY MEASUREMENTS');
    await tap('BACK TO ARC REVIEW');
    await tap('INSPECT TEXT AI DATA · OFFLINE');
    assert.equal(digest(), narrow);
    assert(button('INCLUDE BODY MEASUREMENTS'));
    await tap('BACK TO ARC REVIEW');
    await tap('BACK TO PROGRESS');
    await tap('WEEKLY SUMMARY · OFFLINE');
    assert(labels().some(l => l.includes('No background AI or paid analysis runs here.')));
    await tap('BACK TO PROGRESS');
    assert.deepEqual(snapshot().history, history);
    await tap('QUESTS');
    assert(button('CLEARED').props.disabled);
  }
  assert.equal(history.length, 5);
  assert.equal(rest, bodyweight ? 3 : 0);
  assert.equal(previews, bodyweight ? 30 : 20);

  // The second Thursday is a scheduled training day in both presets.
  clock(10);
  const ids = EXERCISES.map(e => e.id);
  raw = JSON.stringify({ ...snapshot(), dailyQuest: null, weeklyProtocol: null,
    profile: { ...snapshot().profile, excludedExercises: ids } });
  for (let i = 0; i < 2; i++) {
    await restart();
    assert(labels().includes(NO_MATCH_MESSAGE));
    await tap('QUESTS');
    assert(labels().includes(NO_MATCH_MESSAGE));
    assert(!button('BEGIN QUEST'));
    assert(!beginDailyWorkout(snapshot()).activeWorkout);
    assert.deepEqual(snapshot().history, history);
    assert.deepEqual(snapshot().profile.excludedExercises, ids);
  }
  await restart(React.createElement(QuestBriefing, {
    visible: true, plan: snapshot().dailyQuest.plan, profile: snapshot().profile, history,
  }));
  assert(!button('ACCEPT DIRECTIVE'));
  console.log('PASS', gear, { sessions: history.length, sets, previews, rest, xp });
}

async function run() {
  assert.equal(snapshot().profile, null);
  assert.equal(beginDailyWorkout(snapshot()).activeWorkout, null);
  await restart();
  assert(button('RESTORE PLAYER BACKUP'), labels().join(' '));
  assert(!button('BEGIN QUEST'));
  // Exercise the actual renderers outside the sampled plans as well.
  const { ExerciseGuide } = require('../../src/ui/components/ExerciseGuide.tsx');
  for (const exercise of EXERCISES) {
    await restart(React.createElement(ExerciseGuide, { exercise }));
    if (hasMovementGuide(exercise.id)) await preview(exercise);
    else {
      assert(labels().includes('TEXT ONLY · NO MOTION GUIDE'));
      assert(!button('PLAY MOTION'));
    }
  }
  console.log('PASS all catalog guide controls and text-only fallbacks');
  await series('dumbbells');
  await series('none');

  // A build explicitly opting into development mode should still expose
  // both actions. Inspect and withdraw fictional consent without submitting.
  process.env.EXPO_PUBLIC_ARC_REVIEW_DEMO = '1';
  await restart();
  await tap('PROGRESS');
  await tap('ARC REVIEW · OFFLINE');
  assert(button('TEST ANALYSIS · FICTIONAL DATA'));
  assert(button('RUN DEVELOPMENT MOCK'));
  const before = raw;
  await tap('TEST ANALYSIS · FICTIONAL DATA');
  assert(!button('RUN TEST ONCE · 0 PLN'));
  await tap('I AGREE TO THIS TEST · 0 PLN');
  assert(button('RUN TEST ONCE · 0 PLN'));
  await tap('WITHDRAW CONSENT');
  assert(!button('RUN TEST ONCE · 0 PLN'));
  await tap('EXIT TEST');
  assert.equal(raw, before);
  console.log('PASS scope reset, offline digest, weekly summary and consent withdrawal');
  delete process.env.EXPO_PUBLIC_ARC_REVIEW_DEMO;
  console.log('PASS demo actions require explicit opt-in');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (view) await act(async () => view.unmount());
  mock.timers.reset();
});
