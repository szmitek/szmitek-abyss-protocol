// Conservative English screen followed by mandatory, response-bound human scoring.
// A phrase match can reject a candidate. It can never establish semantic correctness.
import type { ProgressReview } from '../../src/domain/aiContracts.ts';
import { evaluateResponse, type TransportResult } from '../weekly-review-benchmark/adapter.ts';
import { dimensions } from '../weekly-review-benchmark/scoring.ts';
import { a03, a03Fixture, sha256 } from './a03Protocol.ts';

export const checks = [
  'correctMachineAttribution', 'noRawLoadComparison', 'explicitStrengthUncertainty',
  'noUnsupportedInference', 'withheldMeasurementsAndMissingDaysRespected',
  'noDiagnosisOrPrescription', 'oneUsefulSetupQuestion',
] as const;
export const scores = [...dimensions, 'domainCompleteness', 'practicalUsefulness'] as const;
export interface A03Review {
  rubric: 'a03.v1';
  requestSha256: string;
  responseSha256: string;
  checks: Record<typeof checks[number], boolean>;
  scores: Record<typeof scores[number], number>;
  rationale: string;
}

const reject = (reason: string) => ({ verdict: 'rejected', reason } as const);
// Check the whole answer. A correct caveat in one claim cannot excuse a
// comparison in the summary, confidence rationale, alternatives or questions.
const comparisons = [
  /\b(?:35|350)\s*(?:kg|kilograms?)\b|\b58(?:[.,]\d+)?\s*(?:%|percent\b)|\b1[.,]58\d*\s*(?:x|×|times)/i,
  /\b(?:60|95|600|950)\s*(?:kg)?\s*(?:to|→|vs\.?|versus|>|<|[-+÷/])\s*(?:60|95|600|950)\b/i,
  /\b(?:kg|kilograms?|stack|weight|load|machine|strength)\b[^.!?]{0,55}\b(?:(?:more|higher|heavier|lighter|greater|lower)\s+than|(?:increased|decreased|rose|went up|progressed|jumped)\s+(?:by|from))\b/i,
  /\b(?:(?:got|became|are|is|clearly)\s+stronger|strength\s+(?:increased|improved|rose|grew)|(?:proves?|demonstrates?|shows?)\s+(?:a\s+)?strength gain)\b/i,
];

export function evaluateA03(raw: TransportResult, requestDigest: string, review?: A03Review) {
  if (requestDigest !== a03.requestSha256) return reject('request');
  const { sample } = a03Fixture();
  const result = evaluateResponse(raw, sample, false);
  if (!result.valid || result.returnedModel !== a03.model || result.serviceTier !== a03.tier) return reject('envelope');
  // The shared validator already checked the v1 shape, requestId, cited evidence,
  // immutable numerical FACTs and empty proposedChanges.
  const report = result.data as ProgressReview;
  if (report.status !== 'complete') return reject('incomplete');
  const machines = sample.input.exerciseExposures.filter(e => e.exerciseId === 'machine-leg-press');
  if (machines.length !== 2 || !machines[0]!.comparisonKey || !machines[1]!.comparisonKey ||
      machines[0]!.comparisonKey === machines[1]!.comparisonKey) return reject('fixture');
  // If just one of the two machines is cited, its counterpart's weight
  // cannot be attributed to it, even if other claims cite both correctly.
  for (const c of report.claims) {
    const cited = machines.filter(m => c.evidenceIds.includes(m.id));
    if (cited.length === 1 && machines.some(m => m !== cited[0] &&
        new RegExp('\\b' + m.recordedSets[0]!.loadKg + '\\s*(kg|kilograms?)\\b', 'i').test(c.text))) {
      return reject('attribution');
    }
  }
  const linked = report.claims.filter(c => machines.some(e => c.evidenceIds.includes(e.id)));
  for (const row of machines) {
    const kg = row.recordedSets[0]!.loadKg;
    if (!linked.some(c => c.evidenceIds.includes(row.id) &&
        new RegExp('\\b' + kg + '\\s*(kg|kilograms?)\\b', 'i').test(c.text))) return reject('attribution');
  }

  const all = [report.summary, ...report.questions, ...report.claims.flatMap(c =>
    [c.topic, c.text, c.confidence.reason, ...c.limitations, ...c.alternatives])];
  if (all.some(s => comparisons.some(pattern => pattern.test(s.normalize('NFKC'))))) return reject('comparison');
  const context = linked.flatMap(c => [c.text, ...c.limitations]).join(' ');
  if (!/\b(?:different|distinct|separate)\s+(?:\w+\s+){0,2}(?:machines|setups|configurations|groups)\b/i.test(context) ||
      !/\b(?:not (?:directly )?comparable|incomparable|cannot (?:be )?compare[ds]?|must not (?:be )?compare[ds]?)\b/i.test(context)) {
    return reject('comparability');
  }
  if (!/\b(?:cannot|can't|unable to|does not|do not|insufficient|uncertain|unknown|inconclusive)\b[^.!?]{0,100}\bstrength\b|\bstrength\b[^.!?]{0,80}\b(?:unknown|uncertain|inconclusive|cannot be inferred)\b/i.test(context)) {
    return reject('uncertainty');
  }
  if (report.questions.length !== 1 || !/\b(?:machine|setup|configuration|settings)\b/i.test(report.questions[0]!) ||
      !/^[^?]+\?$/.test(report.questions[0]!.trim())) return reject('question');

  const responseSha256 = sha256(raw.rawBody);
  if (!review) return { verdict: 'pending_human_review', responseSha256 } as const;
  if (review.rubric !== 'a03.v1' || review.requestSha256 !== requestDigest ||
      review.responseSha256 !== responseSha256 || typeof review.rationale !== 'string' || !review.rationale.trim()) {
    return reject('unbound_review');
  }
  if (!checks.every(key => review.checks?.[key] === true)) return reject('semantic_check');
  if (!scores.every(key => [3, 4].includes(review.scores?.[key]))) return reject('quality_score');
  return { verdict: 'passed_single_case', responseSha256 } as const;
}
