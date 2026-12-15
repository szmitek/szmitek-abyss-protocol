import { EXERCISE_BY_ID } from '../data/exercises.ts';
import type { ProgressReview, WeeklyReviewInput } from './aiContracts.ts';
import { hasMovementPain, isCalibrationCompatible } from './calibration.ts';
import { isEquipmentCompatible, reducedTargetAfterDifficulty } from './generator.ts';
import { hasSafetyHold, isHealthCompatible } from './health.ts';
import type { UserProfile } from './types.ts';

export type CoachDecision = 'accepted' | 'rejected';
type DemoPlan = Readonly<{ exerciseId: string; sets: number; reps: number }>;
export interface DemoCoach {
  readonly id: string;
  readonly name: string;
  readonly reason: string;
  readonly original: DemoPlan;
  readonly proposed: DemoPlan;
  readonly plan: DemoPlan;
  readonly decision: CoachDecision | null;
}

// The validated mock can cite facts only. A local rule follows a cited volume
// comparison to its last recorded set. Provider prose never specifies a target.
export function proposeDemoChange(input: WeeklyReviewInput, report: ProgressReview, profile: UserProfile): DemoCoach | null {
  const arc = input.arcContext;
  const exercise = EXERCISE_BY_ID.get('wall-pushup');
  if (arc?.arcId !== 'demo' || arc.state !== 'completed' || !arc.checkpoints.completion ||
      Object.values(arc.checkpoints.completion.results).includes('pain') ||
      report.status !== 'complete' || report.requestId !== input.requestId || report.proposedChanges.length ||
      !exercise || exercise.repType !== 'reps' || profile.excludedExercises.includes(exercise.id) ||
      !isEquipmentCompatible(exercise, arc.profileContext.availableEquipment) ||
      !isEquipmentCompatible(exercise, profile.availableEquipment) ||
      hasSafetyHold(profile.healthProfile) || hasMovementPain(profile) ||
      !isHealthCompatible(exercise, profile) || !isCalibrationCompatible(exercise, profile) ||
      input.wellbeing.some(entry => entry.painOrWarning || entry.band === 'hold' || entry.band === 'recovery')) return null;

  const last = input.exerciseExposures.filter(e => e.exerciseId === exercise.id).at(-1);
  if (!last || last.unit !== 'reps' || last.context !== 'training' || !last.comparisonKey || last.missingActualSets ||
      last.recordedSets.length !== 2 || last.recordedSets.some(set => !set || set.loadKg !== null) ||
      last.recordedSets.at(-1)?.effort !== 'too-hard') return null;

  const fact = input.facts.find(f => f.id === `exercise:${last.comparisonKey}:actual-change`);
  if (!fact || fact.value === null || fact.sourceIds.at(-1) !== last.id ||
      !report.claims.some(c => c.type === 'FACT' && c.evidenceIds[0] === fact.id)) return null;

  const sets = last.recordedSets.length;
  const reps = last.prescribedVolume / sets;
  if (!Number.isInteger(reps) || reps <= exercise.minReps || reps > exercise.maxReps) return null;
  const original = Object.freeze({ exerciseId: exercise.id, sets, reps });
  const proposed = Object.freeze({ ...original, reps: reducedTargetAfterDifficulty(exercise, reps) });
  const reduction = reps - proposed.reps;
  return Object.freeze({
    id: `${input.requestId}:reduce-reps`, name: exercise.name,
    reason: `The last set on ${last.dateKey} was marked “too hard”. Keep both sets and lower the target by ${reduction} ${reduction === 1 ? 'rep' : 'reps'} per set.`,
    original, proposed, plan: original, decision: null,
  });
}
