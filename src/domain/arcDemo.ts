import { proposeDemoChange, type CoachDecision, type DemoCoach } from './arcDemoCoach.ts';
import { validateArcReceipt, type ArcOutcome, type ArcTransport } from './arcTransport.ts';
import { prepareArcReview } from './arcProgressReview.ts';
import { createProfile, INITIAL_SNAPSHOT } from './profile.ts';
import { prepareTextArcPreview } from './textArcPreview.ts';
import { confirmDelivery, OfflineDeliveryLedger, textDigest, type DeliveryConsent, type DeliveryQuote } from './textDelivery.ts';
import type { WorkoutHistoryEntry } from './types.ts';

export type DemoScenario = 'effort' | 'equipment' | 'excluded';

// No AppStore input, file access or writes. The same domain calculations as a
// regular arc produce both the displayed facts and the mock's source evidence.
function syntheticArc(requestId: string, scenario: DemoScenario) {
  const squats = scenario !== 'effort';
  const profile = createProfile({ goal: 'strength', experienceLevel: 'beginner', workoutDuration: 20,
    workoutsPerWeek: 2, availableEquipment: ['none'] });
  if (scenario === 'excluded') profile.excludedExercises = ['bodyweight-squat'];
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
    completed: true, durationSeconds: 1200, difficulty: 1, perceivedDifficulty: !squats && i === 3 ? 'too-hard' : 'perfect',
    xpEarned: 0, attributeXpEarned: stats, statGains: stats,
    results: [{ exerciseId: squats ? 'dumbbell-goblet-squat' : 'wall-pushup', completedSets: 2, targetPerSet: 8 + i, completedVolume: 2 * (8 + i),
      recordedSets: [1, 2].map(set => ({ actual: 8 + i, loadKg: squats ? 6 : null,
        effort: !squats && i === 3 && set === 2 ? 'too-hard' : 'perfect' })) }],
  }));
  const input = prepareArcReview({ ...INITIAL_SNAPSHOT, profile, history, onboardingComplete: true },
    'demo', '2026-06-29', 'UTC');
  input.requestId = requestId;
  return { preview: prepareTextArcPreview(input), profile };
}

export type ArcDemo = ReturnType<typeof prepareArcDemo>;

let sequence = 0;

// One Arc Review session owns one operation. Starting a fresh test
// requires new consent. No background retry or cross-launch persistence.
export function prepareArcDemo(transport: ArcTransport, clock = Date.now, scenario: DemoScenario = 'effort') {
  const issuedAt = clock();
  const id = `demo:${issuedAt}:${++sequence}`;
  const { preview, profile } = syntheticArc(id, scenario);
  const date = new Date(issuedAt);
  const nextMonth = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  const quote: DeliveryQuote = {
    id: 'quote:' + id, issuedAt, expiresAt: Math.min(issuedAt + 10 * 60_000, nextMonth), month: date.toISOString().slice(0, 7),
    maximumMicroPln: 0, freeMock: true,
    binding: { ownerId: 'demo', operationId: id, requestId: id, inputDigest: textDigest(preview.canonicalJson),
      providerId: transport.providerId, model: 'none', promptVersion: 'recorded-facts.v1',
      dataVersion: preview.contractVersion, retentionVersion: 'arc-review-session.v1' },
  };
  const ledger = new OfflineDeliveryLedger(0, 0);
  ledger.registerQuote(quote);
  Object.freeze(quote.binding);
  Object.freeze(quote);
  Object.freeze(preview);
  let pending: Promise<ArcOutcome> | undefined;
  let reading: Promise<ArcOutcome> | undefined;
  let terminal: ArcOutcome | undefined;
  let coach: DemoCoach | null = null;
  let active: DeliveryConsent | null = null;
  function confirm() {
    if (pending) throw new Error('This test was already submitted.');
    active = Object.freeze(confirmDelivery(quote, clock()));
    return active;
  }
  function withdraw() {
    if (!pending) active = null;
  }

  const reference = Object.freeze({ operationId: id, requestId: id, inputDigest: quote.binding.inputDigest });

  function current() {
    try {
      return transport.mode === 'mock' && transport.providerId === quote.binding.providerId &&
        prepareTextArcPreview(preview.input).canonicalJson === preview.canonicalJson;
    } catch { return false; }
  }

  // An interrupted wait never releases the claim. A late status read and the
  // original promise may race, so the first terminal decision always wins.
  async function receive(request: () => Promise<unknown>): Promise<ArcOutcome> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let outcome: ArcOutcome;
    try {
      const raw = await Promise.race([request(), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Test wait expired.')), 10_000);
      })]);
      outcome = validateArcReceipt(raw, quote.binding, preview.input);
    } catch {
      outcome = { status: 'unknown_outcome' };
    } finally {
      clearTimeout(timer);
    }
    if (!current()) return { status: 'blocked' };
    if (terminal) return terminal;
    if (outcome.status === 'unknown_outcome') ledger.markUnknown('demo', id);
    if (outcome.status === 'completed' || outcome.status === 'rejected_output') {
      ledger.recordOutcome('demo', id, id, outcome.status, 0);
      terminal = outcome;
      if (outcome.status === 'completed') coach = proposeDemoChange(preview.input, outcome.report, profile);
    }
    return outcome;
  }

  function checkStatus(): Promise<ArcOutcome> {
    if (!pending || !current()) return Promise.resolve({ status: 'blocked' });
    if (terminal) return Promise.resolve(terminal);
    reading ??= receive(() => transport.read(reference)).finally(() => { reading = undefined; });
    return reading;
  }

  function submit(consent: DeliveryConsent | null): Promise<ArcOutcome> {
    try {
      if (!consent || consent !== active || !current()) {
        return Promise.resolve({ status: 'blocked' });
      }
      if (terminal) return Promise.resolve(terminal);
      const now = clock();
      ledger.reserve('demo', quote.binding, consent, now);
      if (ledger.claimSubmission('demo', id, now)) {
        // Publish the shared promise before any adapter code can run.
        pending = Promise.resolve().then(() => receive(() => transport.submit({
          quote, consent, canonicalJson: preview.canonicalJson,
        })));
      }
      if (pending) return pending;
    } catch { /* Missing, expired or conflicting confirmation. Never expose input or adapter errors. */ }
    return Promise.resolve({ status: 'blocked' });
  }

  function decide(proposalId: string, decision: CoachDecision): DemoCoach | null {
    if (!coach || proposalId !== coach.id || !current() || terminal?.status !== 'completed' ||
        (decision !== 'accepted' && decision !== 'rejected')) return null;
    if (coach.decision) return coach;
    // First choice wins synchronously, including double taps and stale callbacks.
    coach = Object.freeze({ ...coach, decision, plan: decision === 'accepted' ? coach.proposed : coach.original });
    return coach;
  }

  return { scenario, preview, quote, confirm, withdraw, submit, checkStatus, submitted: () => !!pending,
    coach: () => current() ? coach : null, decide };
}
