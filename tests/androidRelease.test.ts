import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';
import { checkSource } from '../tools/android/preflight.ts';

const directory = '.github/workflows/';
const workflows = readdirSync(directory).filter(name => /\.ya?ml$/i.test(name));
const workflow = (name: string) => parse(readFileSync(directory + name, 'utf8'));
const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const sha = 'a'.repeat(40);
const request = {
  GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_RUN_ATTEMPT: '1',
  GITHUB_REPOSITORY: 'szmitek/szmitek-abyss-protocol', GITHUB_REF: 'refs/heads/main',
  CONFIRMATION: 'REVIEW APK24', REVIEWED_SHA: sha, GITHUB_SHA: sha,
};
const source = { head: sha, main: sha, tags: ['v0.1.0-preview.4'], expo: app };

test('only Quality runs on merge or PR, with no downstream automatic workflows', () => {
  for (const name of workflows) {
    const events = workflow(name).on;
    if (name === 'quality.yml') {
      assert.deepEqual(events, { pull_request: null, push: { branches: ['main'] } });
    } else {
      assert.deepEqual(Object.keys(events), ['workflow_dispatch'], name);
    }
  }
});

test('Quality and Android review cannot upload, sign, tag or release', () => {
  for (const name of ['quality.yml', 'android-preview.yml']) {
    const config = workflow(name);
    assert.deepEqual(config.permissions, { contents: 'read' });
    const jobs = Object.values(config.jobs);
    assert.equal(jobs.length, 1);
    const job = config.jobs.verify ?? config.jobs.preflight;
    assert.equal(job.permissions, undefined);
    const actions = job.steps.filter((step: { uses?: string }) => step.uses);
    assert.deepEqual(actions.map((step: { uses: string }) => step.uses), ['actions/checkout@v4', 'actions/setup-node@v4']);
    assert.equal(actions[0].with['persist-credentials'], false);
    assert.doesNotMatch(JSON.stringify(config), /secrets\.|upload-artifact|gh release|git (push|tag)|assembleRelease|gradlew|apksigner/i);
  }
  for (const script of ['preinstall', 'install', 'postinstall', 'prepare', 'prebuild:android', 'postbuild:android']) {
    assert.equal(pkg.scripts[script], undefined);
  }
  assert.equal(pkg.scripts['build:android'], 'expo export --platform android --output-dir dist');
});

test('manual Android check is wired to the read-only preflight with required string inputs', () => {
  const config = workflow('android-preview.yml');
  const inputs = config.on.workflow_dispatch.inputs;
  for (const input of [inputs.revision, inputs.confirmation]) {
    assert.equal(input.required, true);
    assert.equal(input.type, 'string');
    assert.equal(input.default, undefined);
  }
  const job = config.jobs.preflight;
  assert.match(job.if, /github.ref == 'refs\/heads\/main'/);
  assert.equal(job.steps.length, 3);
  assert.deepEqual(job.steps[2].env, { REVIEWED_SHA: '${{ inputs.revision }}', CONFIRMATION: '${{ inputs.confirmation }}' });
  assert.equal(job.steps[2].run, 'node tools/android/preflight.ts');
});

test('review accepts the exact candidate and leaves the previous tag alone', () => {
  assert.equal(pkg.version, app.version);
  assert.equal(app.version, '0.1.1');
  assert.equal(app.android.versionCode, 24);
  assert.equal(app.android.package, 'app.abyssprotocol.training');
  checkSource(request, source);
  assert.deepEqual(source.tags, ['v0.1.0-preview.4']);
});

test('automatic events, reruns, wrong repo, ref, confirmation and stale commits fail closed', () => {
  for (const mismatch of [
    { GITHUB_EVENT_NAME: 'push' }, { GITHUB_EVENT_NAME: 'pull_request' }, { GITHUB_RUN_ATTEMPT: '2' },
    { GITHUB_REPOSITORY: 'some/fork' }, { GITHUB_REF: 'refs/heads/feature' },
    { CONFIRMATION: '' }, { CONFIRMATION: 'REVIEW APK23' }, { REVIEWED_SHA: '' },
    { REVIEWED_SHA: sha.slice(0, 7) }, { GITHUB_SHA: 'b'.repeat(40) },
  ]) assert.throws(() => checkSource({ ...request, ...mismatch }, source));
  for (const mismatch of [{ head: 'c'.repeat(40) }, { main: 'b'.repeat(40) }, { tags: ['v0.1.1'] }]) {
    assert.throws(() => checkSource(request, { ...source, ...mismatch }));
  }
});

test('wrong app ID, release name and stale Android version are rejected', () => {
  for (const android of [{ ...app.android, package: 'app.abyssprotocol.mobile' }, { ...app.android, allowBackup: true }, { ...app.android, versionCode: 23 }]) {
    assert.throws(() => checkSource(request, { ...source, expo: { ...app, android } }));
  }
  assert.throws(() => checkSource(request, { ...source, expo: { ...app, version: '0.1.0' } }));
});
