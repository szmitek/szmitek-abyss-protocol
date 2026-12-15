import assert from 'node:assert/strict';
import test from 'node:test';
import type { AIProvider, WeeklyReviewInput } from '../src/domain/aiContracts.ts';
import { offlineArcTransport } from '../src/data/offlineArcTransport.ts';
import { prepareArcDemo } from '../src/domain/arcDemo.ts';
import { MockAIProvider } from '../src/domain/mockAIProvider.ts';
import { OfflineDeliveryLedger, confirmDelivery } from '../src/domain/textDelivery.ts';
import { prepareTextArcPayload } from '../tools/arc-review-benchmark/textPayload.ts';

const start = Date.parse('2026-06-29T12:00:00Z');

function setup() {
  const provider = new MockAIProvider();
  const analyze = provider.analyzeProgress.bind(provider);
  const calls: WeeklyReviewInput[] = [];
  const network: boolean[] = [];
  provider.analyzeProgress = async (input, policy) => {
    calls.push(input);
    network.push(policy.allowNetwork);
    return analyze(input, policy);
  };
  let now = start;
  return { demo: prepareArcDemo(offlineArcTransport(provider, () => now), () => now), calls, network, provider, setTime: (t: number) => { now = t; } };
}

test('four synthetic weeks use the exact preview bytes, zero price and no network', async () => {
  const fetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => { requests++; throw Error('Network blocked'); };
  try {
    const { demo, calls, network } = setup();
    const { preview, quote } = demo;
    assert.equal(preview.input.dataCoverage.calendarDays, 28);
    assert.equal(preview.input.training.length, 4);
    assert.deepEqual(preview.input.photos.manifest, []);
    assert.equal(quote.maximumMicroPln, 0);
    assert.equal(quote.binding.inputDigest, prepareTextArcPayload(preview.input).sha256);
    const consent = demo.confirm();
    assert.equal(calls.length, 0);
    const result = await demo.submit(consent);
    assert.equal(result.status, 'completed');
    assert.equal(result.report.requestId, preview.input.requestId);
    assert.match(result.report.summary, /DEVELOPMENT MOCK/);
    assert.deepEqual(result.report.proposedChanges, []);
    assert.deepEqual(result.report.claims.map(c => c.text), [
      'Completed training sessions: 4 sessions.', 'wall-pushup recorded volume change: 6 reps.',
    ]);
    assert.deepEqual(network, [false]);
    assert.equal(requests, 0);
    assert.notEqual(calls[0], preview.input);
    assert.equal(prepareTextArcPayload(calls[0]!).canonicalJson, preview.canonicalJson);
  } finally { globalThis.fetch = fetch; }
});

test('missing, withdrawn, altered and previous-screen consent cannot authorize a request', async () => {
  const { demo, calls } = setup();
  const other = setup().demo;
  assert.notEqual(other.preview.input.requestId, demo.preview.input.requestId);
  assert.equal((await demo.submit(null)).status, 'blocked');
  const first = demo.confirm();
  demo.withdraw();
  assert.equal((await demo.submit(first)).status, 'blocked');
  const current = demo.confirm();
  for (const consent of [first, other.confirm(), { ...current, maximumMicroPln: 1 }]) {
    assert.equal((await demo.submit(consent)).status, 'blocked');
  }
  assert.equal(calls.length, 0);
  assert.equal((await demo.submit(current)).status, 'completed');
});

test('changed snapshot, expired quote and month rollover are blocked before dispatch', async () => {
  const { demo, calls, setTime } = setup();
  const consent = demo.confirm();
  demo.preview.input.training[0]!.durationSeconds++;
  assert.equal((await demo.submit(consent)).status, 'blocked');
  demo.preview.input.training[0]!.durationSeconds--;
  setTime(demo.quote.expiresAt);
  assert.throws(() => demo.confirm());
  assert.equal((await demo.submit(consent)).status, 'blocked');
  assert.equal(calls.length, 0);
  const boundary = prepareArcDemo(offlineArcTransport(new MockAIProvider()), () => Date.parse('2026-06-30T23:59:00Z'));
  assert.equal(boundary.quote.expiresAt, Date.parse('2026-07-01T00:00:00Z'));
});

test('free mock and positive accounting ledgers reject each other’s quotes', () => {
  const { quote } = setup().demo;
  const free = new OfflineDeliveryLedger(0, 0);
  const simulated = new OfflineDeliveryLedger(1, 1);
  assert.throws(() => simulated.registerQuote(quote));
  assert.throws(() => confirmDelivery({ ...quote, maximumMicroPln: 1 }, start));
  const priced = { ...quote, maximumMicroPln: 1 };
  delete priced.freeMock;
  assert.throws(() => free.registerQuote(priced));
  assert.throws(() => confirmDelivery({ ...priced, maximumMicroPln: 0 }, start));
  simulated.registerQuote(priced);
  free.registerQuote(quote);
  const consent = confirmDelivery(quote, start);
  assert.throws(() => free.reserve('demo', quote.binding, { ...consent, maximumMicroPln: 1 }, start));
});

test('twelve submissions and a late duplicate converge on a single test result', async () => {
  const { demo, calls, setTime } = setup();
  const consent = demo.confirm();
  const pending = Array.from({ length: 12 }, () => demo.submit(consent));
  assert(pending.every(p => p === pending[0]));
  const results = await Promise.all(pending);
  assert(results.every(r => r.status === 'completed'));
  setTime(demo.quote.expiresAt + 1);
  assert.equal(await demo.submit(consent), results[0]);
  assert.throws(() => demo.confirm());
  assert.equal(calls.length, 1);
});

test('cloud capability cannot pass the demo gate', async () => {
  const { provider, calls } = setup();
  const cloud: AIProvider = { ...provider, capabilities: () => ({ ...provider.capabilities(), mode: 'cloud' }),
    analyzeProgress: provider.analyzeProgress, suggestExerciseReplacement: provider.suggestExerciseReplacement };
  const demo = prepareArcDemo(offlineArcTransport(cloud));
  assert.equal((await demo.submit(demo.confirm())).status, 'blocked');
  assert.equal(calls.length, 0);
});

test('wrong request, unknown evidence and thrown errors never render a report or retry', async () => {
  for (const fault of ['request', 'evidence', 'throw']) {
    const { demo, calls, provider } = setup();
    const analyze = provider.analyzeProgress;
    provider.analyzeProgress = async (input, policy) => {
      const result = await analyze(input, policy);
      if (fault === 'throw') throw Error('Do not display provider details');
      assert(result.ok);
      if (fault === 'request') result.data.requestId = 'another-request';
      else result.data.claims[0]!.evidenceIds = ['missing'];
      return result;
    };
    const consent = demo.confirm();
    const first = await demo.submit(consent);
    assert.deepEqual(first, { status: fault === 'throw' ? 'unknown_outcome' : 'rejected_output' });
    assert.equal(await demo.submit(consent), first);
    assert.equal(calls.length, 1);
  }
});
