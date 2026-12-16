// No live mode. Only the already reviewed A03 fixture can enter this protocol.
import { createHash } from 'node:crypto';
import { prepareTextArcPreview } from '../../src/domain/textArcPreview.ts';
import { arcCases } from './fixtures.ts';
import { arcV2Request } from './prepare-v2.ts';

export const a03 = Object.freeze({
  requestSha256: '1ab1b46a354a2b0f54a81f91625a8d9b96cf0feabd96b6ea2cb6723f2330c4d3',
  countSha256: 'a951b6d017c2f5e19c73e39b4cf1a8b7a9e2b79654a2170622ea707990699d88',
  model: 'gpt-6-astra', tier: 'default', priceCheckedOn: '2026-12-16',
  // This is an admission threshold for a *counted* request. Bytes do not prove eligibility.
  maxInput: 37_133, maxOutput: 4096, maxGenerations: 1, maxRetries: 0,
  // Global Standard, short text, default cache TTL. Integer nano-USD per token.
  input: 10_000, read: 1_000, write: 12_500, output: 50_000,
  spendingAuthorized: false,
});

export function sha256(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

export function a03Fixture() {
  const original = arcCases().find(c => c.id === 'A03');
  if (!original) throw Error('Missing A03 fixture.');
  const input = prepareTextArcPreview(original.input, 'exclude').input;
  const sample = { ...original, input };
  const request = arcV2Request(sample);
  // Counting has a narrower schema. Include all model input and the output schema.
  const { model, input: messages, reasoning, text } = request;
  const counting = { model, input: messages, reasoning, text };
  if (model !== a03.model || request.service_tier !== a03.tier || request.max_output_tokens !== a03.maxOutput
      || input.body.records.length || input.photos.manifest.length
      || sha256(JSON.stringify(request)) !== a03.requestSha256 || sha256(JSON.stringify(counting)) !== a03.countSha256) {
    throw Error('A03 changed. Stop and review the exact request.');
  }
  return { sample, request, counting };
}

function ceiling(input: number) {
  if (!Number.isSafeInteger(input) || input <= 0 || input > a03.maxInput || input > 272_000) {
    throw Error('Missing or excessive input count.');
  }
  const nanoUsd = input * Math.max(a03.input, a03.read, a03.write) + a03.maxOutput * a03.output;
  return { nanoUsd, centsRoundedUp: Math.ceil(nanoUsd / 10_000_000), spendingAuthorized: false } as const;
}

export const maximum = Object.freeze(ceiling(a03.maxInput));

// Offline arithmetic only. Digest arguments bind the local record, not the origin
// of a count. A future trusted runner must obtain and bind its own fresh count.
export function countedCeiling(requestDigest: string, countDigest: string, reply: unknown) {
  a03Fixture();
  if (requestDigest !== a03.requestSha256 || countDigest !== a03.countSha256 ||
      !reply || typeof reply !== 'object' || Array.isArray(reply) ||
      !('object' in reply) || reply.object !== 'response.input_tokens' ||
      !('input_tokens' in reply) || typeof reply.input_tokens !== 'number') {
    throw Error('Unverified A03 count.');
  }
  return ceiling(reply.input_tokens);
}
