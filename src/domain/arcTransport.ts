import type { AIResult, ProgressReview, WeeklyReviewInput } from './aiContracts.ts';
import { validateProgressResponse } from './reviewValidation.ts';
import type { DeliveryBinding, DeliveryConsent, DeliveryQuote } from './textDelivery.ts';

export type ArcReference = Readonly<Pick<DeliveryBinding, 'operationId' | 'requestId' | 'inputDigest'>>;
export interface ArcSubmission {
  quote: DeliveryQuote;
  consent: DeliveryConsent;
  canonicalJson: string;
}
export type ArcReceipt = ArcReference & (
  | { status: 'completed'; result: Extract<AIResult<ProgressReview>, { ok: true }> }
  | { status: 'pending' | 'unknown_outcome' | 'rejected_output' }
);

// Only submit can start work. A status lookup takes no payload or authorization
// to execute. Treat both replies as untrusted, including replies from a cache.
export interface ArcTransport {
  readonly providerId: string;
  readonly mode: 'mock' | 'local' | 'cloud';
  submit(request: ArcSubmission): Promise<unknown>;
  read(reference: ArcReference): Promise<unknown>;
}

export type ArcOutcome = { status: 'completed'; report: ProgressReview }
  | { status: 'blocked' | 'pending' | 'rejected_output' | 'unknown_outcome' };

export function validateArcReceipt(raw: unknown, binding: DeliveryBinding, input: WeeklyReviewInput): ArcOutcome {
  const rejected = { status: 'rejected_output' } as const;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return rejected;
  const reply = raw as Record<string, unknown>;
  if (reply.operationId !== binding.operationId || reply.requestId !== binding.requestId ||
      reply.inputDigest !== binding.inputDigest || input.requestId !== binding.requestId) return rejected;
  const fields = ['operationId', 'requestId', 'inputDigest', 'status'];
  if (reply.status === 'completed') fields.push('result');
  if (Object.keys(reply).some(key => !fields.includes(key))) return rejected;
  if (reply.status === 'pending' || reply.status === 'unknown_outcome') return { status: reply.status };
  if (reply.status !== 'completed') return rejected;
  const checked = validateProgressResponse(reply.result, input, binding.providerId, 'mock');
  return checked.ok && checked.result.ok ? { status: 'completed', report: checked.result.data } : rejected;
}
