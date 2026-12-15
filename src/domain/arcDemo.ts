import type { AIProvider, ProgressReview } from './aiContracts.ts';
import { prepareArcReview } from './arcProgressReview.ts';
import { createProfile, INITIAL_SNAPSHOT } from './profile.ts';
import { runWeeklyReview } from './reviewSession.ts';
import { prepareTextArcPreview } from './textArcPreview.ts';
import { confirmDelivery, OfflineDeliveryLedger, textDigest, type DeliveryConsent, type DeliveryQuote } from './textDelivery.ts';
import type { WorkoutHistoryEntry } from './types.ts';

// No AppStore input, file access or writes. The same domain calculations as a
// regular arc produce both the displayed facts and the mock's source evidence.
function syntheticArc(requestId: string) {
  const profile = createProfile({ goal: 'strength', experienceLevel: 'beginner', workoutDuration: 20,
    workoutsPerWeek: 2, availableEquipment: ['none'] });
  const start = '2026-06-01';
  profile.trainingArcs = [{ id: 'demo', cycleNumber: 1, startDateKey: start, durationWeeks: 4,
    baselineAssessmentId: 'demo-baseline', completionAssessmentId: 'demo-end', reviewId: null,
    entryDecision: null, directiveReviewedAt: null, planSnapshot: null }];
  const ratings = { 'squat-control': 'clear', 'hip-hinge': 'clear', 'overhead-reach': 'clear',
    'single-leg-balance': 'limited', 'plank-control': 'clear' } as const;
  profile.movementAssessments = [
    { id: 'demo-baseline', dateKey: start, date: start + 'T08:00:00Z', kind: 'baseline', results: ratings },
    { id: 'demo-end', dateKey: '2026-06-29', date: '2026-06-29T08:00:00Z', kind: 'reassessment', results: ratings },
  ];
  const stats = { strength: 0, endurance: 0, agility: 0, vitality: 0, mobility: 0 };
  const history = ['2026-06-02', '2026-06-09', '2026-06-16', '2026-06-23'].map((day, i): WorkoutHistoryEntry => ({
    id: 'demo-' + day, planId: 'demo-plan', title: 'Synthetic training', dateKey: day, date: day + 'T12:00:00Z',
    completed: true, durationSeconds: 1200, difficulty: 1, perceivedDifficulty: 'perfect',
    xpEarned: 0, attributeXpEarned: stats, statGains: stats,
    results: [{ exerciseId: 'wall-pushup', completedSets: 2, targetPerSet: 8, completedVolume: 2 * (8 + i),
      recordedSets: [1, 2].map(() => ({ actual: 8 + i, loadKg: null, effort: 'perfect' })) }],
  }));
  const input = prepareArcReview({ ...INITIAL_SNAPSHOT, profile, history, onboardingComplete: true },
    'demo', '2026-06-29', 'UTC');
  input.requestId = requestId;
  return prepareTextArcPreview(input);
}

export type DemoOutcome = { status: 'completed'; report: ProgressReview }
  | { status: 'blocked' | 'rejected_output' | 'unknown_outcome' };

let sequence = 0;

// One screen owns one operation. Reopening explicitly creates a fresh request
// and requires new consent. No background retry or cross-launch persistence.
export function prepareArcDemo(provider: AIProvider, clock = Date.now) {
  const issuedAt = clock();
  const id = `demo:${issuedAt}:${++sequence}`;
  const preview = syntheticArc(id);
  const date = new Date(issuedAt);
  const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  const quote: DeliveryQuote = {
    id: 'quote:' + id, issuedAt, expiresAt: Math.min(issuedAt + 10 * 60_000, nextMonth), month: date.toISOString().slice(0, 7),
    maximumMicroPln: 0, freeMock: true,
    binding: { ownerId: 'demo', operationId: id, requestId: id, inputDigest: textDigest(preview.canonicalJson),
      providerId: provider.id, model: 'none', promptVersion: 'recorded-facts.v1',
      dataVersion: preview.contractVersion, retentionVersion: 'screen-only.v1' },
  };
  const ledger = new OfflineDeliveryLedger(0, 0);
  ledger.registerQuote(quote);
  Object.freeze(quote.binding);
  Object.freeze(quote);
  Object.freeze(preview);
  let pending: Promise<DemoOutcome> | undefined;
  let active: DeliveryConsent | null = null;
  function confirm() {
    if (pending) throw new Error('This test was already submitted.');
    active = Object.freeze(confirmDelivery(quote, clock()));
    return active;
  }
  function withdraw() {
    if (!pending) active = null;
  }

  async function execute(input: typeof preview.input): Promise<DemoOutcome> {
    const result = await runWeeklyReview(provider, input);
    if (!result.ok && result.error.code !== 'invalid_output') {
      ledger.markUnknown('demo', id);
      return { status: 'unknown_outcome' };
    }
    ledger.recordOutcome('demo', id, id, result.ok ? 'completed' : 'rejected_output', 0);
    return result.ok ? { status: 'completed', report: result.data } : { status: 'rejected_output' };
  }

  function submit(consent: DeliveryConsent | null): Promise<DemoOutcome> {
    try {
      if (!consent || consent !== active || provider.id !== quote.binding.providerId || provider.capabilities().mode !== 'mock') {
        return Promise.resolve({ status: 'blocked' });
      }
      const current = prepareTextArcPreview(preview.input);
      if (textDigest(current.canonicalJson) !== quote.binding.inputDigest) return Promise.resolve({ status: 'blocked' });
      const now = clock();
      ledger.reserve('demo', quote.binding, consent, now);
      if (ledger.claimSubmission('demo', id, now)) {
        // Publish the shared promise before any adapter code can run.
        pending = Promise.resolve().then(() => execute(current.input));
      }
      if (pending) return pending;
    } catch { /* Missing, expired or conflicting confirmation. Never expose input or adapter errors. */ }
    return Promise.resolve({ status: 'blocked' });
  }

  return { preview, quote, confirm, withdraw, submit };
}
