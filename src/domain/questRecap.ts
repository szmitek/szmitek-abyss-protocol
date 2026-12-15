import { getArcDirective, trainingHistoryBefore } from './arcDirective.ts';
import { hasMovementPain } from './calibration.ts';
import { hasSafetyHold } from './health.ts';
import { dayDifference } from './date.ts';
import { hasNormalWork } from './returnTraining.ts';
import { isValidSetPerformance } from './setPerformance.ts';
import type { UserProfile, WorkoutHistoryEntry, WorkoutPlan } from './types.ts';

export interface QuestRecap {
  summary: string;
  cue: string;
  previous: ReadonlyMap<string, string>;
}

// Compare with recent daily training only. A previous performance is never a new target.
export function buildQuestRecap(plan: WorkoutPlan, profile: UserProfile, history: readonly WorkoutHistoryEntry[]): QuestRecap | null {
  if (plan.kind !== 'training' || plan.readinessBand === 'hold' || plan.readinessBand === 'recovery') return null;
  if (hasSafetyHold(profile.healthProfile) || hasMovementPain(profile)) return null;
  const directive = getArcDirective(profile, plan.dateKey);
  if (directive.needsSafetyCheck || directive.needsDirectiveReview || directive.state?.reassessmentDue) return null;

  const previous = new Map<string, string>();
  if (plan.returnBlockId || directive.returning) {
    return { summary: 'Return plan active', cue: 'Follow today’s return targets. Leave earlier numbers aside.', previous };
  }
  const recent = trainingHistoryBefore(history, plan.dateKey, directive.historyStart)
    .filter(entry => dayDifference(entry.dateKey, plan.dateKey) <= 28 && hasNormalWork(entry))
    .slice(0, 3);
  const latest = recent[0];
  const minutes = Math.round(recent.reduce((sum, entry) => sum + entry.durationSeconds, 0) / 60);
  const hard = recent.filter(entry => entry.perceivedDifficulty === 'too-hard').length;
  const summary = latest
    ? `Last ${recent.length} regular ${recent.length === 1 ? 'session' : 'sessions'} · ${minutes} min total · Latest ${latest.dateKey}`
    : 'No recent regular sessions to compare yet.';

  if (plan.readinessBand === 'reduced' || directive.rebuilding) {
    return { summary, cue: 'Use today’s lighter targets. Skip any extra sets.', previous };
  }

  for (const { exercise } of plan.exercises) {
    // External load and machine context belong in the existing set form.
    if (exercise.loading || exercise.exerciseType === 'warmup') continue;
    const entry = recent.find(workout => workout.results.some(result => result.exerciseId === exercise.id));
    const result = entry?.results.find(item => item.exerciseId === exercise.id);
    if (!entry || !result || result.completedSets <= 0) continue;
    const sets = result.recordedSets;
    // Legacy volume may be calculated from a prescription. Never present it as measured.
    const values = sets?.flatMap(set => set && isValidSetPerformance(set, exercise) ? [set.actual] : []);
    if (!values || values.length !== result.completedSets || sets?.length !== result.completedSets) continue;
    const unit = exercise.repType === 'seconds' ? 'sec' : 'reps';
    previous.set(exercise.id, `${entry.dateKey} · ${values.join(', ')} ${unit}`);
  }

  let cue = 'Log the reps or seconds you complete, even if you stop short of the target.';
  if (hard >= 2) cue = `You rated ${hard} of the last ${recent.length} sessions too hard. Take the full rest between sets and stop if form slips.`;
  else if (latest?.perceivedDifficulty === 'too-hard') cue = 'Your last session felt too hard. Take the full rest between sets and focus on control.';
  else if (previous.size) cue = 'Last results show each set in order. Follow today’s targets on the right.';
  return { summary, cue, previous };
}
