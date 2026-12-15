import type { AIProvider } from '../domain/aiContracts.ts';
import type { ArcReceipt, ArcReference, ArcTransport } from '../domain/arcTransport.ts';
import { runWeeklyReview } from '../domain/reviewSession.ts';
import { prepareTextArcPreview } from '../domain/textArcPreview.ts';
import { confirmDelivery, textDigest } from '../domain/textDelivery.ts';

// One in-memory operation per demo. A disconnected observer may read its
// progress independently of the promise returned by the original submission.
export function offlineArcTransport(provider: AIProvider, clock = Date.now): ArcTransport {
  let receipt: ArcReceipt | undefined;
  async function read(reference: ArcReference) {
    if (!receipt || receipt.operationId !== reference.operationId || receipt.requestId !== reference.requestId ||
        receipt.inputDigest !== reference.inputDigest) throw new Error('Unknown offline test.');
    return JSON.parse(JSON.stringify(receipt)) as ArcReceipt;
  }
  return {
    get providerId() { return provider.id; },
    get mode() { return provider.capabilities().mode; },
    async submit({ quote, consent, canonicalJson }) {
      const { operationId, requestId, inputDigest, providerId } = quote.binding;
      const reference = { operationId, requestId, inputDigest };
      const expected = confirmDelivery(quote, consent.confirmedAt);
      if (provider.capabilities().mode !== 'mock' || providerId !== provider.id || !quote.freeMock ||
          quote.maximumMicroPln !== 0 || consent.maximumMicroPln !== 0 || consent.quoteId !== quote.id ||
          consent.bindingDigest !== expected.bindingDigest || textDigest(canonicalJson) !== inputDigest) {
        throw new Error('Invalid offline test authorization.');
      }
      const preview = prepareTextArcPreview(JSON.parse(canonicalJson).input);
      if (preview.canonicalJson !== canonicalJson || preview.input.requestId !== requestId) {
        throw new Error('Invalid offline test payload.');
      }
      if (receipt) return read(reference);
      const now = clock();
      if (now < consent.confirmedAt || now >= quote.expiresAt) throw new Error('Expired test quote.');
      receipt = { ...reference, status: 'pending' };
      const result = await runWeeklyReview(provider, preview.input);
      receipt = result.ok ? { ...reference, status: 'completed', result }
        : { ...reference, status: result.error.code === 'invalid_output' ? 'rejected_output' : 'unknown_outcome' };
      return read(reference);
    },
    read,
  };
}
