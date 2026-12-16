/* global require, global, process, console, Buffer, __dirname */
/* eslint-disable @typescript-eslint/no-require-imports */
// Run in a dedicated Node 24 process with the renderer described in TRAINING.md.
const { execFileSync } = require('node:child_process');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const assert = require('node:assert/strict'), fs = require('node:fs'), Module = require('node:module'), ts = require('typescript');
const { mock } = require('node:test');
const { create, act } = require('react-test-renderer');
const renderer = Module.createRequire(require.resolve('react-test-renderer'));
const React = renderer('react'), jsx = renderer('react/jsx-runtime');

// Only extract source files from the known APK23 commit. Device state and backups stay in memory.
const baseline = '9e34192a145f57029fa4aa165b13bd82b154ff2e';
const root = resolve(__dirname, '../..');
const archive = execFileSync('git', ['archive', baseline, '--', 'src', 'App.tsx', 'app.json',
  'tools/weekly-review-benchmark/fixtures.ts'], { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const source = fs.mkdtempSync(join(tmpdir(), 'abyss-vault-'));
process.once('exit', () => fs.rmSync(source, { recursive: true, force: true }));
execFileSync('tar', ['-xf', '-'], { cwd: source, input: archive });
const fromOld = Module.createRequire(join(source, 'App.tsx'));
delete process.env.EXPO_PUBLIC_ARC_REVIEW_DEMO;
global.IS_REACT_ACT_ENVIRONMENT = true;
global.fetch = global.WebSocket = global.XMLHttpRequest = () => { throw Error('Network disabled'); };
mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: new Date('2026-09-14T12:00:00Z') });
const old = new Map(), candidate = new Map(), files = new Map();
let disk = old, backup, selected, view;
const storage = { getItem: async (k) => disk.get(k) ?? null, setItem: async (k, v) => disk.set(k, v) };
class File {
  constructor(...args) { this.uri = args.map(v => v.uri ?? v).join('/'); }
  get exists() { return files.has(this.uri); }
  get size() { return Buffer.byteLength(files.get(this.uri) ?? ''); }
  write(text) { files.set(this.uri, text); }
  async text() { return files.get(this.uri); }
  delete() { files.delete(this.uri); }
}
class Directory extends File {
  create() { }
  list() { return []; }
}
const idle = () => ({ remove() { } });
let incoming = null;
const listeners = new Set();
const appState = {
  currentState: 'active',
  addEventListener(event, listener) {
    if (event !== 'change') return idle();
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  },
};
async function share(text) {
  incoming = text;
  await act(async () => { for (const listener of listeners) listener('active'); });
  assert.equal(incoming, null);
}
const native = { Platform: { OS: 'android' }, AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: idle }, AppState: appState, BackHandler: { addEventListener: idle },
  ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: v => v }, Image: 'Image', View: 'View', Pressable: 'Pressable', Text: 'Text', TextInput: 'TextInput', ScrollView: 'ScrollView', Switch: 'Switch',
  Modal: ({ visible, children }) => visible ? children : null, useWindowDimensions: () => ({ width: 360, fontScale: 1 }),
  Animated: { Value: class {}, parallel: () => ({ start() { } }), timing() { }, spring() { }, View: 'View', Text: 'Text' } };
const load = Module._load;
Module._load = function (name, ...args) {
  if (name === 'react') return React;
  if (name === 'react/jsx-runtime') return jsx;
  if (name === 'react-native')
    return native;
  if (name === 'expo') return {
    requireOptionalNativeModule(moduleName) {
      assert.equal(moduleName, 'AbyssVaultInbox');
      return { take() { const text = incoming; incoming = null; return text; } };
    },
  };
  if (name === 'expo-status-bar')
    return { StatusBar: () => null };
  if (name === 'expo-haptics')
    return { impactAsync: async () => { }, notificationAsync: async () => { }, NotificationFeedbackType: {}, ImpactFeedbackStyle: {} };
  if (name === 'react-native-safe-area-context')
    return { SafeAreaView: 'SafeAreaView', SafeAreaProvider: 'SafeAreaProvider', useSafeAreaInsets: () => ({ bottom: 0 }) };
  if (name === '@react-native-async-storage/async-storage')
    return storage;
  if (name === 'expo-file-system')
    return { File, Directory, Paths: { cache: { uri: 'mem://cache' }, document: { uri: 'mem://data' } } };
  if (name === 'expo-sharing') return {
    isAvailableAsync: async () => true,
    shareAsync: async (uri, opts) => {
      assert.equal(disk, old);
      assert.equal(opts.mimeType, 'application/json');
      backup = files.get(uri);
    },
  };
  if (name === 'expo-document-picker') return {
    getDocumentAsync: async () => {
      assert.equal(disk, candidate);
      if (!selected) return { canceled: true };
      const uri = 'mem://cache/selected.json';
      files.set(uri, selected);
      return { canceled: false, assets: [{ uri, size: Buffer.byteLength(selected) }] };
    },
  };
  if (/\.(png|jpg)$/.test(name))
    return 1;
  if (name.startsWith('./src/ui/') && name.endsWith('.tsx') && !/useVaultShare|DashboardScreen|StatusScreen|DataVaultScreen|BottomNav|StorageNotice|OnboardingScreen|GlowButton|ProgressScreen/.test(name)) {
    const key = name.split('/').pop().split('.')[0];
    return { [key]: key === 'SystemBackground' ? React.Fragment : () => null };
  }
  return load.call(this, name, ...args);
};
require.extensions['.tsx'] = require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const { STORAGE_KEY, RECOVERY_KEY } = fromOld('./src/domain/persistence.ts');
const { syntheticSnapshot } = fromOld('./tools/weekly-review-benchmark/fixtures.ts');
const { applyCompletedWorkout } = fromOld('./src/domain/progression.ts');
const seed = syntheticSnapshot();
seed.profile.loadouts = { home: ['none', 'bands'], gym: ['none', 'dumbbells'], active: 'home' };
seed.profile.availableEquipment = ['none', 'bands'];
seed.profile.excludedExercises = ['step-jack'];
for (const w of seed.history) {
  w.xpEarned = 50;
  w.attributeXpEarned.strength = 12;
  seed.profile = applyCompletedWorkout(seed.profile, w);
}
old.set(STORAGE_KEY, JSON.stringify(seed));
const labels = () => view.root.findAllByType('Text').map(t => t.children.join(''));
const button = label => view.root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === label || n.findAllByType('Text').some(t => t.children.join('') === label));
async function tap(label) {
  const n = button(label);
  assert(n && !n.props.disabled, 'Missing ' + label + ' ' + labels().slice(-7));
  await act(async () => n.props.onPress());
}

async function mount(name) {
  if (view)
    await act(async () => view.unmount());
  disk = name === 'old' ? old : candidate;
  const App = (name === 'old' ? fromOld('./App.tsx') : require('../../App.tsx')).default;
  await act(async () => { view = create(React.createElement(App)); });
}

function same(store) {
  const record = JSON.parse(store.get(STORAGE_KEY));
  assert.deepEqual(record.history, seed.history);
  assert.deepEqual(record.profile, seed.profile);
  assert.equal(record.profile.xp, 850);
  assert.equal(record.profile.totalWorkouts, 17);
  assert.equal(record.history.flatMap(w => w.results.flatMap(r => r.recordedSets)).length, 34);
}

(async () => {
  assert.equal(fromOld('./app.json').expo.android.versionCode, 23);
  assert.equal(require('../../app.json').expo.android.versionCode, 24);
  await mount('old');
  same(old);
  const preserved = old.get(STORAGE_KEY);
  await tap('STATUS');
  await tap('OPEN DATA VAULT');
  assert.equal(view.root.findByType('Switch').props.value, false);
  await tap('EXPORT BACKUP');
  assert(backup, labels().slice(-3).join(' '));
  assert.equal(old.get(STORAGE_KEY), preserved);
  assert.equal(JSON.parse(backup).payload.photos.length, 0);
  console.log('PASS APK23 Status → Data Vault → export with zero photos, intact original');
  incoming = backup;
  await mount('candidate');
  assert.equal(incoming, null);
  assert(button('REPLACE PLAYER DATA'));
  assert(labels().some(t => t.includes('17 workout records')));
  const before = candidate.get(STORAGE_KEY);
  assert(!before || !JSON.parse(before).profile);
  await share(backup.replace('"xp":850', '"xp":999'));
  assert(!button('REPLACE PLAYER DATA'));
  assert(labels().some(t => t.includes('Shared backup rejected')));
  await share(backup);
  await share('');
  assert(!button('REPLACE PLAYER DATA'));
  await share(backup);
  await tap('CANCEL RESTORE');
  await share(null);
  assert(!button('REPLACE PLAYER DATA'));
  assert.equal(candidate.get(STORAGE_KEY), before);
  await tap('RETURN TO SYSTEM');
  await tap('RESTORE PLAYER BACKUP');
  assert(!button('REPLACE PLAYER DATA'));
  console.log('PASS direct cold and warm previews, stale selection rejected, cancellation, no replay');
  await tap('SELECT BACKUP FILE');
  assert(!button('REPLACE PLAYER DATA'));
  selected = backup.replace('"xp":850', '"xp":999');
  assert.notEqual(selected, backup);
  await tap('SELECT BACKUP FILE');
  assert(labels().some(t => t.includes('integrity check failed')));
  assert(!button('REPLACE PLAYER DATA'));
  assert.equal(candidate.get(STORAGE_KEY), before);
  selected = backup;
  await tap('SELECT BACKUP FILE');
  assert(labels().some(t => t.includes('17 workout records')));
  selected = backup.replace('"xp":850', '"xp":999');
  await tap('SELECT BACKUP FILE');
  assert(labels().some(t => t.includes('integrity check failed')));
  assert(!button('REPLACE PLAYER DATA'), 'Old valid backup remains actionable after a damaged second selection');
  selected = backup;
  await tap('SELECT BACKUP FILE');
  assert(button('REPLACE PLAYER DATA'));
  selected = null;
  await tap('SELECT BACKUP FILE');
  assert(!button('REPLACE PLAYER DATA'), 'Old valid backup remains actionable after canceled second selection');
  selected = backup;
  await tap('SELECT BACKUP FILE');
  await tap('REVIEW LOCAL RECOVERY');
  assert(labels().some(t => t.includes('No pre-import recovery save')));
  assert(!button('REPLACE PLAYER DATA'), 'Missing recovery must invalidate the earlier file');
  await tap('SELECT BACKUP FILE');
  await tap('CANCEL RESTORE');
  assert.equal(candidate.get(STORAGE_KEY), before);
  console.log('PASS picker cancel, damaged backup rejection, preview cancel leave destination unchanged');
  await share(backup);
  assert.equal(candidate.get(STORAGE_KEY), before);
  await tap('REPLACE PLAYER DATA');
  assert(labels().some(t => t.includes('Player restored')), labels().slice(-4).join(' '));
  same(candidate);
  await tap('RETURN TO SYSTEM');
  await tap('PROGRESS');
  await tap('STATUS');
  for (let i = 0; i < 2; i++) {
    await mount('candidate');
    same(candidate);
    await tap('STATUS');
    assert(button('OPEN DATA VAULT'));
  }
  console.log('PASS new install + two remounts, complete profile, 17 workouts/34 recorded sets, 850 XP, gear, restrictions, measurements and readiness');
  await tap('OPEN DATA VAULT');
  await tap('SELECT BACKUP FILE');
  await tap('REPLACE PLAYER DATA');
  same(candidate);
  same(new Map([[STORAGE_KEY, candidate.get(RECOVERY_KEY)]]));
  await tap('REVIEW LOCAL RECOVERY');
  assert(button('REPLACE PLAYER DATA'));
  selected = null;
  await tap('SELECT BACKUP FILE');
  assert(!button('REPLACE PLAYER DATA'), 'Cancel must invalidate the earlier recovery');
  same(candidate);
  console.log('PASS repeat import replaces, no duplicate XP or history, recovery copy present');
  await mount('old');
  same(old);
  assert.equal(old.get(STORAGE_KEY), preserved);
  await tap('STATUS');
  assert(button('OPEN DATA VAULT'));
  console.log('PASS APK23 still opens, saved record byte-identical');
  await act(async () => view.unmount());
  mock.timers.reset();
})().catch(e => { console.error(e.stack.slice(0, 1100)); process.exitCode = 1; });
