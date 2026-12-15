import assert from 'node:assert/strict';
import test from 'node:test';
import { offlineArcTransport } from '../src/data/offlineArcTransport.ts';
import { prepareArcDemo } from '../src/domain/arcDemo.ts';
import type { ArcReceipt, ArcReference, ArcTransport } from '../src/domain/arcTransport.ts';
import { MockAIProvider } from '../src/domain/mockAIProvider.ts';

function fixture() {
  const provider = new MockAIProvider();
  const analyze = provider.analyzeProgress.bind(provider);
  const calls = { starts: 0, reads: 0, analyses: 0 };
  provider.analyzeProgress = async (input, policy) => {
    calls.analyses++;
    return analyze(input, policy);
  };
  let now = Date.parse('2026-06-15T12:00:00Z');
  const local = offlineArcTransport(provider, () => now);
  const reads: ArcReference[] = [];
  const transport: ArcTransport = {
    ...local,
    async submit(request) {
      calls.starts++;
      await local.submit(request);
      throw Error('Simulated lost reply');
    },
    async read(ref) {
      calls.reads++;
      reads.push(ref);
      return local.read(ref);
    },
  };
  const demo = prepareArcDemo(transport, () => now);
  const consent = demo.confirm();
  return { demo, consent, transport, local, calls, reads, provider, expire: () => { now = demo.quote.expiresAt; } };
}

test('lost response recovers after expiry with one metadata-only lookup and no replay', async () => {
  const { demo, consent, calls, reads, expire } = fixture();
  assert.equal((await demo.checkStatus()).status, 'blocked');
  assert.deepEqual(await demo.submit(consent), { status: 'unknown_outcome' });
  expire();
  const checks = await Promise.all(Array.from({ length: 12 }, demo.checkStatus));
  const report = checks[0]!;
  assert.equal(report.status, 'completed');
  assert.equal(report.report.requestId, demo.preview.input.requestId);
  assert(checks.every(value => value === report));
  assert.equal(await demo.submit(consent), report);
  assert.equal(await demo.checkStatus(), report);
  const { operationId, requestId, inputDigest } = demo.quote.binding;
  assert.deepEqual(reads, [{ operationId, requestId, inputDigest }]);
  assert.deepEqual(calls, { starts: 1, reads: 1, analyses: 1 });
});

test('a failed status lookup may be repeated without another submission', async () => {
  const { demo, consent, transport, calls } = fixture();
  const read = transport.read;
  await demo.submit(consent);
  transport.read = async () => { throw Error('private detail'); };
  assert.deepEqual(await demo.checkStatus(), { status: 'unknown_outcome' });
  transport.read = read;
  assert.equal((await demo.checkStatus()).status, 'completed');
  assert.equal(calls.analyses, 1);
  assert.equal(calls.starts, 1);
});

test('timeout stops waiting, pending can be checked and a late completion is recovered', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { demo, consent, provider, calls, transport, local } = fixture();
  const analyze = provider.analyzeProgress;
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  provider.analyzeProgress = async (input, policy) => { await paused; return analyze(input, policy); };
  let submitted!: Promise<unknown>;
  transport.submit = request => {
    calls.starts++;
    submitted = local.submit(request);
    return submitted;
  };
  const waiting = demo.submit(consent);
  await Promise.resolve();
  t.mock.timers.tick(10_001);
  assert.deepEqual(await waiting, { status: 'unknown_outcome' });
  assert.deepEqual(await demo.checkStatus(), { status: 'pending' });
  release();
  await submitted;
  assert.equal((await demo.checkStatus()).status, 'completed');
  assert.deepEqual(calls, { starts: 1, reads: 2, analyses: 1 });
});

test('recovered envelope, provenance, evidence and proposed changes are revalidated by the client', async () => {
  for (const key of ['operationId', 'requestId', 'inputDigest', 'extra', 'provider', 'evidence', 'plan']) {
    const { demo, consent, transport, calls } = fixture();
    const read = transport.read;
    transport.read = async ref => {
      const reply = await read(ref) as ArcReceipt;
      assert.equal(reply.status, 'completed');
      if (key === 'provider') reply.result.provenance.mode = 'cloud';
      else if (key === 'evidence') reply.result.data.claims[0]!.evidenceIds = ['unknown'];
      else if (key === 'plan') Object.assign(reply.result.data, { proposedChanges: [{}] });
      else return { ...reply, [key]: 'wrong' };
      return reply;
    };
    await demo.submit(consent);
    assert.deepEqual(await demo.checkStatus(), { status: 'rejected_output' }, key);
    transport.read = read;
    assert.deepEqual(await demo.checkStatus(), { status: 'rejected_output' });
    assert.deepEqual(calls, { starts: 1, reads: 1, analyses: 1 });
  }
});

test('status for changed or malformed input fails closed without reading a result', async () => {
  const { demo, consent, calls } = fixture();
  await demo.submit(consent);
  demo.preview.input.training[0]!.durationSeconds++;
  assert.deepEqual(await demo.checkStatus(), { status: 'blocked' });
  Object.assign(demo.preview.input, { extra: true });
  assert.deepEqual(await demo.checkStatus(), { status: 'blocked' });
  assert.equal(calls.reads, 0);
});

test('offline adapter rejects conflicting, expired or tampered requests and detaches cached data', async () => {
  const { local, demo, consent, calls } = fixture();
  const request = { quote: demo.quote, consent, canonicalJson: demo.preview.canonicalJson };
  await assert.rejects(local.submit({ ...request, canonicalJson: request.canonicalJson + ' ' }));
  await assert.rejects(local.submit({ ...request, consent: { ...consent, maximumMicroPln: 1 } }));
  assert.equal(calls.analyses, 0);
  const reply = await local.submit(request) as ArcReceipt;
  assert.equal(reply.status, 'completed');
  reply.result.data.summary = 'changed';
  const second = await local.submit(request) as ArcReceipt;
  assert.equal(second.status, 'completed');
  assert.notEqual(second.result.data.summary, 'changed');
  await assert.rejects(local.read({ ...demo.quote.binding, operationId: 'wrong' }));
  assert.equal(calls.analyses, 1);
  const expired = fixture();
  expired.expire();
  await assert.rejects(expired.local.submit({ quote: expired.demo.quote, consent: expired.consent,
    canonicalJson: expired.demo.preview.canonicalJson }));
  assert.equal(expired.calls.analyses, 0);
});

test('a late failure cannot overwrite a completed status read', async () => {
  const { demo, consent, transport, local, calls } = fixture();
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let ready!: () => void;
  const stored = new Promise<void>(resolve => { ready = resolve; });
  transport.submit = async request => {
    await local.submit(request);
    ready();
    await delayed;
    throw Error('Connection interrupted');
  };
  const original = demo.submit(consent);
  await stored;
  const recovered = await demo.checkStatus();
  assert.equal(recovered.status, 'completed');
  release();
  assert.equal(await original, recovered);
  assert.equal(calls.analyses, 1);
});

test('array-valued FACT cannot bypass fact checking or unlock the coach on submit or recovery', async () => {
  for (const recovered of [false, true]) {
    const { demo, consent, transport, local, calls } = fixture();
    function corrupt(raw: unknown) {
      const receipt = raw as ArcReceipt;
      assert.equal(receipt.status, 'completed');
      Object.assign(receipt.result.data.claims[0]!, {
        type: ['FACT'], text: 'Completed training sessions: 900 sessions.',
      });
      return receipt;
    }
    if (recovered) {
      transport.read = async ref => corrupt(await local.read(ref));
      assert.deepEqual(await demo.submit(consent), { status: 'unknown_outcome' });
    } else {
      transport.submit = async request => corrupt(await local.submit(request));
      assert.deepEqual(await demo.submit(consent), { status: 'rejected_output' });
    }
    assert.deepEqual(await demo.checkStatus(), { status: 'rejected_output' });
    assert.equal(demo.coach(), null);
    assert.equal(calls.analyses, 1);
  }
});
