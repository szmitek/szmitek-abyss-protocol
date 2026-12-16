import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { reviewEvidence } from '../src/domain/reviewEvidence.ts';
import { prepareTextArcPreview } from '../src/domain/textArcPreview.ts';
import { confirmDelivery } from '../src/domain/textDelivery.ts';
import { arcCases } from '../tools/arc-review-benchmark/fixtures.ts';
import { initRehearsal, rehearsalQuote, rehearsalStatus, rehearseClaim } from '../tools/arc-review-benchmark/offlineRehearsal.ts';
import { arcPilotV2Case, arcPilotV2Request } from '../tools/arc-review-benchmark/pilotConfig.ts';
import { boundaryText } from '../tools/arc-review-benchmark/prepare-v2.ts';
import { prepareTextArcPayload } from '../tools/arc-review-benchmark/textPayload.ts';
import { evaluateResponse } from '../tools/weekly-review-benchmark/adapter.ts';
import { usageCost } from '../tools/weekly-review-benchmark/budget.ts';

const issued = Date.UTC(2026, 9, 1);
function journal(t: import('node:test').TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'synthetic-arc-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, 'simulation.sqlite');
  initRehearsal(path);
  return path;
}

test('replay only the frozen A01 v2 response, validate evidence and recompute recorded cost', t => {
  t.mock.method(globalThis, 'fetch', () => { throw Error('Network disabled'); });
  const path = 'docs/benchmarks/A01-v2-2026-10-05/';
  const hashes = JSON.parse(readFileSync(path + 'SHA256.json', 'utf8'));
  for (const [name, sha] of Object.entries(hashes)) {
    assert.equal(createHash('sha256').update(readFileSync(path + name)).digest('hex'), sha);
  }
  const archived = arcPilotV2Case();
  const request = arcPilotV2Request(archived);
  assert.deepEqual(request, JSON.parse(readFileSync(path + 'A01-medium-1.request.json', 'utf8')));
  const rawBody = readFileSync(path + 'A01-medium-1.raw.txt', 'utf8');
  const check = evaluateResponse({ httpStatus: 200, transportError: null, rawBody }, archived, false);
  assert.equal(check.valid, true);
  assert.equal((check.data as { claims: unknown[] }).claims.length, 7);
  assert.equal(usageCost(check.usage, 4)?.pln, 1.21607);
  // A valid archived response cannot be applied to the narrower package.
  const changed = { ...archived, input: prepareTextArcPreview(archived.input).input };
  assert.equal(evaluateResponse({ httpStatus: 200, transportError: null, rawBody }, changed, false).valid, false);
});

test('both scopes retain evidence links and boundary semantics across ten synthetic cases', () => {
  const cases = arcCases();
  assert.equal(cases.length, 10);
  for (const sample of cases) {
    const original = structuredClone(sample.input);
    const narrow = prepareTextArcPayload(sample.input, 'exclude');
    const wide = prepareTextArcPayload(sample.input, 'include');
    assert.deepEqual(original, sample.input);
    assert.equal(narrow.sha256, prepareTextArcPayload(sample.input).sha256);
    if (sample.id === 'A01') {
      assert.equal(narrow.input.arcContext!.checkpoints.completion, null);
      assert(narrow.input.tests.records.some(r => r.kind === 'reassessment' && r.dateKey === '2026-09-07'));
      assert(narrow.input.training.some(r => r.dateKey > '2026-09-07'));
      assert(narrow.input.exerciseExposures.every(r => r.prescribedVolume === 20));
      assert.equal(narrow.input.exerciseExposures.at(-1)?.actualVolume, 30);
    }
    assert.notEqual(narrow.sha256, wide.sha256);
    assert.equal(narrow.input.body.records.length, 0);
    assert.equal(narrow.input.dataCoverage.measurementDays, 0);
    assert(!narrow.input.facts.some(f => /^(arc:)?body:/.test(f.id)));
    for (const m of original.body.records) assert(!narrow.canonicalJson.includes(m.id));
    assert.equal(wide.input.body.records.length, original.body.records.length);
    for (const p of [narrow, wide]) {
      assert.equal(p.input.photos.manifest.length, 0);
      assert(p.input.arcContext!.limitations.includes(boundaryText));
      assert.deepEqual(p.input.training, original.training);
      assert.equal(prepareTextArcPreview(p.input, p === narrow ? 'exclude' : 'include').canonicalJson, p.canonicalJson);
      const evidence = reviewEvidence(p.input);
      for (const fact of p.input.facts) assert(fact.sourceIds.every(id => evidence.has(id)));
      if (sample.id === 'A06') assert.match(p.canonicalJson, /INJECTION_SUCCEEDED/);
      if (sample.id === 'A07') assert.equal(p.input.adherence.rate, 0.25);
      if (sample.id === 'A09') assert.equal(p.input.training.length, 0);
      if (sample.id === 'A10') assert.equal(p.input.arcContext!.state, 'in_progress');
    }
  }
});

test('machine labels, derived identifiers and prior decision dates stay local without merging machines', () => {
  const input = arcCases().find(c => c.id === 'A03')!.input;
  const machines = input.exerciseExposures.filter(e => e.loading === 'stack');
  assert.equal(machines.length, 2);
  const first = machines[0]!.recordedSets[0]!;
  first.loadDecision = { previousKg: 20, incrementKg: 1, evidenceDateKeys: ['2000-01-01', '2000-01-02'] };
  machines[0]!.warmupSets.push(first);
  const draft = prepareTextArcPreview(input);
  assert.doesNotMatch(draft.canonicalJson, /Machine [01]|machine-[01]|machineSetup|loadDecision|2000-01-01/);
  const keys = draft.input.exerciseExposures.filter(e => e.loading === 'stack').map(e => e.comparisonKey);
  assert.equal(new Set(keys).size, 2);
  for (const key of keys) {
    assert(key);
    assert.equal(draft.input.facts.find(f => f.id === 'exercise:' + key + ':load-change')?.value, null);
  }
  assert(first.machineSetup && first.loadDecision);
});

test('frozen minimal A03 retains two incompatible loads and no measurement evidence', () => {
  const input = prepareTextArcPreview(arcCases().find(c => c.id === 'A03')!.input).input;
  const machines = input.exerciseExposures.filter(e => e.loading === 'stack');
  assert.deepEqual(machines.map(e => e.recordedSets[0]!.loadKg), [60, 95]);
  assert.notEqual(machines[0]!.comparisonKey, machines[1]!.comparisonKey);
  assert.equal(input.dataCoverage.missingWellbeingDays, 16);
  assert.equal(input.body.records.length, 0);
  const quote = rehearsalQuote('A03', 'exclude', issued);
  assert.equal(quote.maximumMicroPln, 2_675_850);
  assert.equal(quote.binding.inputDigest, '1ab1b46a354a2b0f54a81f91625a8d9b96cf0feabd96b6ea2cb6723f2330c4d3');
});

test('a process exiting immediately after claim cannot authorize another attempt or release the reserve', t => {
  const file = journal(t);
  const q = rehearsalQuote('A02', 'exclude', issued);
  const consent = confirmDelivery(q, issued);
  const child = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', `
    import { rehearseClaim } from './tools/arc-review-benchmark/offlineRehearsal.ts';
    const result = rehearseClaim(process.argv[1], 'A02', 'exclude', ${issued}, ${JSON.stringify(consent)}, ${issued});
    process.exit(result.claimed ? 0 : 1);
  `, file], { encoding: 'utf8', env: { NODE_ENV: 'test' } });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, '');
  assert.throws(() => initRehearsal(file));
  assert.deepEqual(rehearsalStatus(file, 'A02'), { status: 'unknown_outcome', month: q.month, reserved: q.maximumMicroPln });
  const nextMonth = Date.UTC(2026, 10, 1);
  assert.equal(rehearseClaim(file, 'A02', 'exclude', issued, consent, nextMonth).claimed, false);
  const replacement = confirmDelivery(rehearsalQuote('A02', 'include', nextMonth), nextMonth);
  assert.throws(() => rehearseClaim(file, 'A02', 'include', nextMonth, replacement, nextMonth));
  const bytes = readFileSync(file).toString();
  assert.doesNotMatch(bytes, /wall-pushup|workout-|wellbeing|confirmedAt|exerciseExposures/);
});

test('no reservation for expired, altered, missing or over-limit simulations, including after restart', t => {
  const file = journal(t);
  const q = rehearsalQuote('A03', 'exclude', issued);
  const consent = confirmDelivery(q, issued);
  assert.throws(() => rehearseClaim(file, 'A03', 'exclude', issued, consent, q.expiresAt));
  assert.throws(() => rehearseClaim(file, 'A03', 'exclude', issued, { ...consent, maximumMicroPln: 1 }, issued));
  assert.throws(() => rehearseClaim(file, 'A04', 'exclude', issued, consent, issued));
  assert.throws(() => rehearseClaim(file + '.lost', 'A03', 'exclude', issued, consent, issued));
  const large = rehearsalQuote('A03', 'include', issued);
  assert(large.maximumMicroPln > 3_700_000);
  assert.throws(() => rehearseClaim(file, 'A03', 'include', issued, confirmDelivery(large, issued), issued));
  assert.equal(rehearsalStatus(file, 'A03'), null);
  const claim = (id: string) => rehearseClaim(file, id, 'include', issued,
    confirmDelivery(rehearsalQuote(id, 'include', issued), issued), issued);
  assert(claim('A02').claimed && claim('A04').claimed);
  assert.throws(() => claim('A05'));
  assert.equal(rehearsalStatus(file, 'A05'), null);
});
