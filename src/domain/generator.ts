import { uniformRecordedLoad } from './setPerformance.ts';
import { EXERCISES } from '../data/exercises.ts';
import { calibrationPriorityScore, hasMovementPain, isCalibrationCompatible, preferredCalibrationExercises } from './calibration.ts';
import { hasSafetyHold, healthPriorityScore, isHealthCompatible, preferredHealthExercises } from './health.ts';
import { correctivePriorityScore, correctiveSelectionReasons, preferredCorrectiveExercises, primaryCorrectiveTarget } from './correctiveProfile.ts';
import { calculateRecovery } from './recovery.ts';
import { readinessForDate } from './readiness.ts';
import { isScheduledTrainingDay } from './schedule.ts';
import { getTrainingArcState } from './trainingArc.ts';
import { getArcDirective, hasArcTrialEvidence, masteredTwice, trainingHistoryBefore } from './arcDirective.ts';
import { GOALS, MUSCLE_GROUPS, type Exercise, type ExercisePrescription, type ExerciseSelectionReason, type MuscleGroup, type Rank, type ReadinessBand, type TrainingArcDecision, type TrainingArcPhase, type UserProfile, type WeeklyProtocol, type WeeklySessionBlueprint, type WorkoutHistoryEntry, type WorkoutPlan } from './types.ts';

export interface WorkoutGenerationOptions {
  session?: WeeklySessionBlueprint;
  protocolId?: string;
  weekStartDateKey?: string;
  sessionIndex?: number;
  sessionCount?: number;
  ignoreReadiness?: boolean;
  weeklyVolumeUsed?: Partial<Record<MuscleGroup, number>>;
  weeklyVolumeCaps?: Partial<Record<MuscleGroup, number>>;
}

export function isEquipmentCompatible(exercise: Exercise, availableEquipment: readonly string[]): boolean {
  return exercise.requiredEquipment.every((required) => availableEquipment.includes(required));
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function randomFactory(seed: string): () => number {
  let state = hashSeed(seed) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4_294_967_296;
  };
}

function difficultyCap(profile: UserProfile, phase?: TrainingArcPhase, readinessBand?: ReadinessBand, entryDecision?: TrainingArcDecision | null): 1 | 2 | 3 {
  const base = profile.experienceLevel === 'beginner'
    ? profile.totalWorkouts >= 8 ? 2 : 1
    : profile.experienceLevel === 'intermediate'
      ? profile.totalWorkouts >= 12 ? 3 : 2
      : 3;
  const arcCap = phase === 'calibration' ? Math.min(entryDecision === 'recovery' ? 1 : 2, base) : base;
  return (readinessBand === 'reduced' ? Math.min(2, arcCap) : arcCap) as 1 | 2 | 3;
}

function goalPriorities(profile: UserProfile): MuscleGroup[] {
  switch (profile.goal) {
    case GOALS.STRENGTH:
    case GOALS.MUSCLE:
      return ['chest', 'quads', 'glutes', 'back', 'shoulders', 'core', 'hamstrings'];
    case GOALS.FAT_LOSS:
    case GOALS.CONDITIONING:
      return ['full-body', 'quads', 'core', 'glutes', 'calves', 'chest'];
    case GOALS.MOBILITY:
      return ['glutes', 'back', 'hamstrings', 'shoulders', 'core', 'quads'];
    default:
      return ['quads', 'chest', 'core', 'glutes', 'back', 'full-body', 'shoulders'];
  }
}

function recentExerciseIds(history: WorkoutHistoryEntry[]): Set<string> {
  const latest = [...history].filter((entry) => entry.completed).sort((a, b) => b.date.localeCompare(a.date))[0];
  return new Set(latest?.results.map((result) => result.exerciseId) ?? []);
}

function chooseVariant(group: Exercise[], profile: UserProfile, history: WorkoutHistoryEntry[], directive: ReturnType<typeof getArcDirective>, readinessBand?: ReadinessBand): Exercise {
  const ordered = [...group].sort((a, b) => a.progressionLevel - b.progressionLevel);
  const results = history.flatMap((workout) => workout.results.map((result) => ({ workout, result })))
    .filter(({ result }) => result.completedSets > 0 && ordered.some((exercise) => exercise.id === result.exerciseId))
    .sort((a, b) => b.workout.date.localeCompare(a.workout.date));

  if (results.length === 0) {
    if (directive.rebuilding) return ordered[0]!;
    const position = profile.experienceLevel === 'beginner' ? 0 : profile.experienceLevel === 'intermediate' ? Math.floor((ordered.length - 1) * 0.45) : Math.floor((ordered.length - 1) * 0.7);
    return ordered[position] ?? ordered[0]!;
  }

  const current = ordered.find((exercise) => exercise.id === results[0]?.result.exerciseId) ?? ordered[0]!;
  const mastered = masteredTwice(history, current.id, directive.evidenceStart);
  if (!mastered || readinessBand === 'reduced' || !directive.progressionAllowed) return current;
  return ordered[ordered.indexOf(current) + 1] ?? current;
}

function selectionReasons(exercise: Exercise, profile: UserProfile, readinessBand?: ReadinessBand): ExerciseSelectionReason[] {
  const reasons = correctiveSelectionReasons(exercise, profile);
  if (healthPriorityScore(exercise, profile) > 0) reasons.push({ code: 'player-scan', label: 'PLAYER SCAN // REGISTERED PRIORITY' });
  if (calibrationPriorityScore(exercise, profile) > 0) reasons.push({ code: 'movement-analysis', label: 'MOVEMENT ANALYSIS // FOUNDATION' });
  if (readinessBand === 'reduced') reasons.push({ code: 'recovery', label: 'READINESS // REDUCED LOAD' });
  if (reasons.length === 0) {
    if (exercise.exerciseType === 'warmup') reasons.push({ code: 'prepare', label: 'SYSTEM // MOVEMENT PREP' });
    else if (exercise.exerciseType === 'mobility') reasons.push({ code: 'mobility', label: 'SYSTEM // RANGE RESTORATION' });
    else reasons.push({ code: 'training-goal', label: 'OBJECTIVE // PRIMARY TRAINING' });
  }
  return reasons.slice(0, 2);
}

export function reducedTargetAfterDifficulty(exercise: Exercise, target: number): number {
  return Math.max(exercise.minReps, target - (exercise.repType === 'seconds' ? 5 : 2));
}

function prescribe(exercise: Exercise, profile: UserProfile, history: WorkoutHistoryEntry[], directive: ReturnType<typeof getArcDirective>, readinessBand?: ReadinessBand): ExercisePrescription {
  const phase = directive.state?.phase;
  const previous = history.flatMap((workout) => workout.results.map((result) => ({ workout, result })))
    .filter(({ result }) => result.exerciseId === exercise.id && result.completedSets > 0)
    .sort((a, b) => b.workout.date.localeCompare(a.workout.date));
  const baseOffset = directive.rebuilding || profile.returnPlan || profile.experienceLevel === 'beginner' ? 0 : profile.experienceLevel === 'intermediate' ? 2 : 3;
  let target = Math.min(exercise.maxReps, exercise.minReps + baseOffset);

  if (previous[0] && exercise.loading !== 'stack') {
    target = previous[0].result.targetPerSet;
    if (exercise.loading && previous[0].result.recordedSets && (!previous[1] || uniformRecordedLoad(previous[0].result) !== uniformRecordedLoad(previous[1].result))) {
      target = Math.min(target, ...previous[0].result.recordedSets.map((set) => set?.actual ?? target));
    }
    if (previous[0].workout.perceivedDifficulty === 'too-hard') target = reducedTargetAfterDifficulty(exercise, target);
    const lastTwoMastered = masteredTwice(history, exercise.id, directive.evidenceStart);
    if (lastTwoMastered && readinessBand !== 'reduced' && directive.progressionAllowed) target += exercise.repType === 'seconds' ? 5 : 2;
  }
  target = Math.max(exercise.minReps, Math.min(exercise.maxReps, target));

  let sets = exercise.exerciseType === 'warmup' || exercise.exerciseType === 'mobility'
    ? 1
    : profile.workoutDuration <= 15 ? 2 : profile.workoutDuration === 60 && profile.experienceLevel === 'advanced' ? 4 : 3;
  if (phase === 'calibration' && exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility') sets = Math.min(2, sets);
  if (directive.rebuilding && exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility') sets = Math.min(2, sets);
  if (directive.protectedEntry && exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility') { sets = 1; target = exercise.minReps; }
  if (phase === 'consolidation' && exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility') sets = Math.max(1, sets - 1);
  if (directive.returning && exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility') { sets = Math.min(2, sets); target = exercise.minReps; }
  if (readinessBand === 'reduced' && exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility') sets = Math.max(1, sets - 1);
  return { exercise, sets, target, restSeconds: exercise.defaultRest, selectionReasons: selectionReasons(exercise, profile, readinessBand) };
}

function desiredExerciseCount(minutes: UserProfile['workoutDuration']): number {
  if (minutes <= 10) return 4;
  if (minutes <= 15) return 5;
  if (minutes <= 20) return 6;
  if (minutes <= 30) return 7;
  if (minutes <= 45) return 9;
  return 10;
}

function replacementScore(candidate: Exercise, current: Exercise): number {
  const sharedMuscles = candidate.muscleGroups.filter((group) => current.muscleGroups.includes(group)).length;
  return (candidate.primaryMuscle === current.primaryMuscle ? 100 : 0)
    + sharedMuscles * 15
    + (candidate.difficulty === current.difficulty ? 25 : 0)
    + (candidate.progressionGroup === current.progressionGroup ? -30 : 0)
    - Math.abs(candidate.progressionLevel - current.progressionLevel);
}

export function replaceExerciseInPlan(plan: WorkoutPlan, exerciseIndex: number, profile: UserProfile): WorkoutPlan | null {
  const current = plan.exercises[exerciseIndex];
  if (!current) return null;

  const planExerciseIds = new Set(plan.exercises.map((item) => item.exercise.id));
  const candidates = EXERCISES.filter((exercise) =>
    exercise.id !== current.exercise.id
    && !planExerciseIds.has(exercise.id)
    && !profile.excludedExercises.includes(exercise.id)
    && isEquipmentCompatible(exercise, profile.availableEquipment)
    && isHealthCompatible(exercise, profile)
    && isCalibrationCompatible(exercise, profile)
    && exercise.exerciseType === current.exercise.exerciseType
    && exercise.repType === current.exercise.repType
    && exercise.difficulty <= current.exercise.difficulty,
  ).sort((a, b) => replacementScore(b, current.exercise) - replacementScore(a, current.exercise) || a.id.localeCompare(b.id));

  const replacement = candidates[0];
  if (!replacement) return null;
  const directive = getArcDirective(profile, plan.dateKey);
  const exercises = [...plan.exercises];
  exercises[exerciseIndex] = {
    ...current,
    exercise: replacement,
    target: directive.rebuilding || directive.returning ? replacement.minReps : Math.max(replacement.minReps, Math.min(replacement.maxReps, current.target)),
    restSeconds: replacement.defaultRest,
    selectionReasons: selectionReasons(replacement, profile, plan.readinessBand),
  };

  if (!isEquipmentCompatible(replacement, profile.availableEquipment)) {
    throw new Error('Equipment constraint invariant violated during exercise replacement.');
  }
  return { ...plan, exercises };
}

export function generateWorkout(profile: UserProfile, history: WorkoutHistoryEntry[], dateKey: string, options: WorkoutGenerationOptions = {}): WorkoutPlan {
  const gate = trainingGate(profile, dateKey);
  if (gate) return gate;
  const random = randomFactory(`${profile.id}:${dateKey}:${profile.totalWorkouts}`);
  const arcState = getTrainingArcState(profile.trainingArcs, dateKey);
  const directive = getArcDirective(profile, dateKey);
  const trainingHistory = trainingHistoryBefore(history, dateKey, directive.historyStart);
  const readiness = options.ignoreReadiness ? null : readinessForDate(profile, dateKey);
  const readinessBand = readiness?.band;
  if (readinessBand === 'hold') return generateSafetyHoldProtocol(dateKey, true);
  if (readinessBand === 'recovery') return generateRecoveryProtocol(dateKey, true);
  const cap = Math.min(difficultyCap(profile, arcState?.phase, readinessBand, arcState?.arc.entryDecision), directive.protectedEntry ? 1 : directive.rebuilding ? 2 : 3, directive.returning ? 2 : 3);
  const eligible = EXERCISES.filter((exercise) =>
    isEquipmentCompatible(exercise, profile.availableEquipment) &&
    isHealthCompatible(exercise, profile) &&
    isCalibrationCompatible(exercise, profile) &&
    !profile.excludedExercises.includes(exercise.id) &&
    exercise.difficulty <= cap,
  );
  if (eligible.length === 0) return noMatchingExercises(dateKey);

  const now = new Date(`${dateKey}T12:00:00`);
  const recovery = calculateRecovery(history, now);
  const priorityIndex = new Map(goalPriorities(profile).map((group, index) => [group, index]));
  const recoveryFocus: MuscleGroup[] = MUSCLE_GROUPS
    .filter((group) => group !== 'arms' && group !== 'calves')
    .sort((a, b) => (recovery[b] - recovery[a]) || ((priorityIndex.get(a) ?? 99) - (priorityIndex.get(b) ?? 99)))
    .slice(0, 6);
  const focusGroups = [...new Set<MuscleGroup>([...(options.session?.focusMuscles ?? []), ...recoveryFocus])].slice(0, 4);
  const recent = recentExerciseIds(history);
  const totalCount = desiredExerciseCount(profile.workoutDuration);
  const selected: Exercise[] = [];

  const warmups = eligible.filter((exercise) => exercise.exerciseType === 'warmup');
  if (warmups.length > 0) selected.push(warmups[Math.floor(random() * warmups.length)]!);

  const correctiveLimit = profile.workoutDuration >= 20 ? 2 : 1;
  const correctivePool = preferredCorrectiveExercises(profile, eligible)
    .filter((exercise) => exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility');
  const correctiveOffset = options.sessionIndex === undefined || correctivePool.length === 0 ? 0 : options.sessionIndex % correctivePool.length;
  const correctiveExercises = [...correctivePool.slice(correctiveOffset), ...correctivePool.slice(0, correctiveOffset)];
  let correctiveCount = 0;
  for (const exercise of correctiveExercises) {
    if (correctiveCount >= correctiveLimit) break;
    if (selected.length >= totalCount - 1 || selected.some((item) => item.progressionGroup === exercise.progressionGroup)) continue;
    selected.push(exercise);
    correctiveCount += 1;
  }

  const calibratedExercise = preferredHealthExercises(profile, eligible)
    .concat(preferredCalibrationExercises(profile, eligible))
    .find((exercise) => exercise.exerciseType !== 'warmup' && exercise.exerciseType !== 'mobility');
  if (calibratedExercise && selected.length < totalCount - 1 && (!options.session || correctivePriorityScore(calibratedExercise, profile) === 0)) selected.push(calibratedExercise);

  const workPool = eligible.filter((exercise) => {
    if (exercise.exerciseType === 'warmup' || exercise.exerciseType === 'mobility') return false;
    const cap = options.weeklyVolumeCaps?.[exercise.primaryMuscle];
    const used = options.weeklyVolumeUsed?.[exercise.primaryMuscle] ?? 0;
    return cap === undefined || used < cap;
  });
  const grouped = new Map<string, Exercise[]>();
  for (const exercise of workPool) {
    const bucket = grouped.get(exercise.progressionGroup) ?? [];
    bucket.push(exercise);
    grouped.set(exercise.progressionGroup, bucket);
  }

  const scoredGroups = [...grouped.values()].map((variants) => {
    const representative = variants[0]!;
    const focusIndex = focusGroups.indexOf(representative.primaryMuscle);
    const focusScore = focusIndex < 0 ? 0 : 48 - focusIndex * 8;
    const varietyScore = variants.some((exercise) => recent.has(exercise.id)) ? -18 : 8;
    const jitter = random() * 10;
    const equipmentScore = representative.loading && profile.goal !== GOALS.MOBILITY ? 20 : 0;
    const calibrationScore = Math.max(...variants.map((exercise) => healthPriorityScore(exercise, profile) + calibrationPriorityScore(exercise, profile) + correctivePriorityScore(exercise, profile)));
    const weeklyCorrectivePenalty = options.session && variants.some((exercise) => correctivePriorityScore(exercise, profile) > 0) ? -180 : 0;
    const sorenessPenalty = readiness?.soreMuscles.some((muscle) => representative.muscleGroups.includes(muscle)) ? -120 : 0;
    return { variants, score: equipmentScore + focusScore + recovery[representative.primaryMuscle] * 0.35 + varietyScore + calibrationScore + weeklyCorrectivePenalty + sorenessPenalty + jitter };
  }).sort((a, b) => b.score - a.score);

  for (const candidate of scoredGroups) {
    if (selected.length >= totalCount - 1) break;
    if (candidate.variants.some((exercise) => selected.some((item) => item.progressionGroup === exercise.progressionGroup))) continue;
    // Multiple implements are alternatives, not an invitation to stack four chest presses.
    if (candidate.variants.some((exercise) => exercise.loading && selected.some((item) => item.loading && item.primaryMuscle === exercise.primaryMuscle))) continue;
    if (options.session) {
      const primary = candidate.variants[0]?.primaryMuscle;
      const existingPrimaryCount = selected.filter((item) => item.exerciseType !== 'warmup' && item.exerciseType !== 'mobility' && item.primaryMuscle === primary).length;
      if (existingPrimaryCount >= 1) continue;
    }
    selected.push(chooseVariant(candidate.variants, profile, trainingHistory, directive, readinessBand));
  }

  const mobility = eligible.filter((exercise) => exercise.exerciseType === 'mobility' && !selected.some((item) => item.id === exercise.id));
  if (mobility.length > 0) {
    const best = [...mobility].sort((a, b) => correctivePriorityScore(b, profile) - correctivePriorityScore(a, profile) || focusGroups.indexOf(a.primaryMuscle) - focusGroups.indexOf(b.primaryMuscle))[0];
    if (best) selected.push(best);
  }

  const weeklyVolume = { ...(options.weeklyVolumeUsed ?? {}) };
  const prescriptions = selected.slice(0, totalCount).flatMap((exercise) => {
    const prescription = prescribe(exercise, profile, trainingHistory, directive, readinessBand);
    if (exercise.exerciseType === 'warmup' || exercise.exerciseType === 'mobility') return [prescription];
    const cap = options.weeklyVolumeCaps?.[exercise.primaryMuscle];
    if (cap === undefined) return [prescription];
    const used = weeklyVolume[exercise.primaryMuscle] ?? 0;
    const remaining = Math.max(0, cap - used);
    if (remaining === 0) return [];
    const sets = Math.min(prescription.sets, remaining);
    weeklyVolume[exercise.primaryMuscle] = used + sets;
    return [{ ...prescription, sets }];
  });
  if (prescriptions.length === 0) return noMatchingExercises(dateKey);
  if (!prescriptions.every((item) => !profile.excludedExercises.includes(item.exercise.id) && isEquipmentCompatible(item.exercise, profile.availableEquipment) && isHealthCompatible(item.exercise, profile) && isCalibrationCompatible(item.exercise, profile))) {
    throw new Error('Workout safety constraint invariant violated.');
  }

  const difficulty = Math.max(...prescriptions.map((item) => item.exercise.difficulty)) as 1 | 2 | 3;
  const focus = options.session?.objective ?? focusGroups.slice(0, 2).map((group) => group.replace('-', ' ')).join(' + ');
  const correctiveFocus = primaryCorrectiveTarget(profile)?.goal;
  const weeklySession = options.session && options.protocolId && options.weekStartDateKey && options.sessionIndex !== undefined && options.sessionCount !== undefined
    ? {
        protocolId: options.protocolId,
        code: options.session.code,
        sessionIndex: options.sessionIndex,
        sessionCount: options.sessionCount,
        weekStartDateKey: options.weekStartDateKey,
        objective: options.session.objective,
      }
    : undefined;
  return {
    id: weeklySession ? `${weeklySession.protocolId}-${weeklySession.code}` : `daily-${dateKey}`,
    kind: 'training',
    ...(directive.returning ? { returnBlockId: profile.returnPlan!.id } : {}),
    ...(profile.loadouts ? { location: profile.loadouts.active } : {}),
    dateKey,
    title: options.session ? `PROTOCOL ${options.session.code} // ${options.session.title}` : profile.goal === GOALS.MOBILITY ? 'AURA RESTORATION' : 'DAILY PROTOCOL',
    focus: `${readinessBand === 'reduced' ? 'REDUCED // ' : ''}${directive.returning ? 'RETURN // ' : ''}${focus.toUpperCase()}`,
    estimatedMinutes: readinessBand === 'reduced' ? Math.max(10, Math.round(profile.workoutDuration * 0.8)) : profile.workoutDuration,
    difficulty,
    exercises: prescriptions,
    rewardXp: Math.round((80 + prescriptions.length * 12 + difficulty * 20) * (readinessBand === 'reduced' ? 0.8 : 1)),
    ...(arcState ? { trainingArc: { cycleNumber: arcState.cycleNumber, week: arcState.week, phase: arcState.phase, entryDecision: directive.decision } } : {}),
    ...(readinessBand ? { readinessBand } : {}),
    ...(correctiveFocus ? { correctiveFocus } : {}),
    ...(weeklySession ? { weeklySession } : {}),
  };
}

export function adaptWorkoutToReadiness(plan: WorkoutPlan, readinessBand: ReadinessBand | undefined): WorkoutPlan {
  if (!readinessBand || plan.kind === 'safety-hold') return plan;
  if (readinessBand === 'normal') return { ...plan, readinessBand };
  if (readinessBand !== 'reduced') return plan;

  const exercises = plan.exercises.map((item) => {
    if (item.exercise.exerciseType === 'warmup' || item.exercise.exerciseType === 'mobility') return item;
    const selectionReasons = [...(item.selectionReasons ?? []).filter((reason) => reason.code !== 'recovery'), { code: 'recovery' as const, label: 'READINESS // REDUCED LOAD' }].slice(0, 2);
    return { ...item, sets: Math.max(1, item.sets - 1), selectionReasons };
  });
  return {
    ...plan,
    focus: `REDUCED // ${plan.focus.replace(/^REDUCED \/\/ /, '')}`,
    estimatedMinutes: Math.max(10, Math.round(plan.estimatedMinutes * 0.8)),
    exercises,
    rewardXp: Math.round(plan.rewardXp * 0.8),
    readinessBand,
  };
}

export function generateRecoveryProtocol(dateKey: string, readinessRecovery = false): WorkoutPlan {
  return {
    id: `recovery-${dateKey}`,
    kind: 'recovery',
    dateKey,
    title: readinessRecovery ? 'READINESS RECOVERY' : 'RECOVERY PROTOCOL',
    focus: readinessRecovery ? 'PLAYER LOAD REDUCED' : 'SYSTEM REST DAY',
    estimatedMinutes: 0,
    difficulty: 1,
    exercises: [],
    rewardXp: 0,
    ...(readinessRecovery ? { readinessBand: 'recovery' as const } : {}),
  };
}

export const NO_MATCH_MESSAGE = 'No exercises fit the current equipment, restrictions and session limits. Your exclusions remain in place. Review the settings in Status.';

function noMatchingExercises(dateKey: string): WorkoutPlan {
  return { ...generateSafetyHoldProtocol(dateKey), id: `no-match-${dateKey}`, title: 'NO MATCHING EXERCISES', focus: 'SESSION UNAVAILABLE' };
}

export function isNoMatch(plan: WorkoutPlan | undefined): boolean {
  return plan?.kind === 'safety-hold' && plan.id === `no-match-${plan.dateKey}`;
}

export function generateSafetyHoldProtocol(dateKey: string, readinessHold = false): WorkoutPlan {
  return {
    id: `safety-hold-${dateKey}`,
    kind: 'safety-hold',
    dateKey,
    title: 'SYSTEM SAFEGUARD',
    focus: readinessHold ? 'DAILY WARNING SIGNAL' : 'PLAYER CLEARANCE REQUIRED',
    estimatedMinutes: 0,
    difficulty: 1,
    exercises: [],
    rewardXp: 0,
    ...(readinessHold ? { readinessBand: 'hold' as const } : {}),
  };
}

export function generateReassessmentProtocol(dateKey: string): WorkoutPlan {
  return {
    id: `reassessment-${dateKey}`,
    kind: 'reassessment',
    dateKey,
    title: 'PLAYER RE-SCAN',
    focus: 'TRAINING ARC COMPLETE',
    estimatedMinutes: 5,
    difficulty: 1,
    exercises: [],
    rewardXp: 0,
  };
}

export function generateDailyProtocol(profile: UserProfile, history: WorkoutHistoryEntry[], dateKey: string, weeklyProtocol?: WeeklyProtocol | null): WorkoutPlan {
  const gate = trainingGate(profile, dateKey);
  if (gate) return gate;
  const plannedSession = weeklyProtocol?.sessions.find((session) => session.dateKey === dateKey);
  if (weeklyProtocol ? !plannedSession : !isScheduledTrainingDay(profile, dateKey)) return generateRecoveryProtocol(dateKey);
  const readiness = readinessForDate(profile, dateKey);
  if (readiness?.band === 'hold') return generateSafetyHoldProtocol(dateKey, true);
  if (readiness?.band === 'recovery') return generateRecoveryProtocol(dateKey, true);
  return plannedSession ? adaptWorkoutToReadiness(plannedSession.plan, readiness?.band) : generateWorkout(profile, history, dateKey);
}

export function generateRankTrial(profile: UserProfile, history: WorkoutHistoryEntry[], dateKey: string, targetRank: Rank): WorkoutPlan {
  const gate = trainingGate(profile, dateKey);
  if (gate) return gate;
  const readiness = readinessForDate(profile, dateKey);
  if (readiness?.band === 'hold') return generateSafetyHoldProtocol(dateKey, true);
  if (readiness?.band !== 'normal') return { ...generateRecoveryProtocol(dateKey, true), title: 'ASCENSION SEALED', focus: 'NORMAL DAILY READINESS REQUIRED' };
  if (!getArcDirective(profile, dateKey).rankTrialAllowed || !hasArcTrialEvidence(profile, history, dateKey)) return { ...generateRecoveryProtocol(dateKey), title: 'ASCENSION SEALED', focus: 'CURRENT ARC EVIDENCE REQUIRED' };
  const base = generateWorkout({ ...profile, workoutDuration: Math.max(20, profile.workoutDuration) as UserProfile['workoutDuration'] }, history, dateKey);
  if (base.kind !== 'training') return base;
  return {
    ...base,
    id: `rank-trial-${targetRank}-${dateKey}`,
    kind: 'rank-trial',
    title: `RANK ${targetRank} TRIAL`,
    focus: 'ASCENSION PROTOCOL',
    exercises: base.exercises.map((item) => ({
      ...item,
      target: Math.min(item.exercise.maxReps, item.target + (item.exercise.repType === 'seconds' ? 5 : 2)),
    })),
    rewardXp: base.rewardXp + 150,
    readinessBand: 'normal',
  };
}

export function trainingGate(profile: UserProfile, dateKey: string): WorkoutPlan | null {
  const directive = getArcDirective(profile, dateKey);
  if (hasSafetyHold(profile.healthProfile) || hasMovementPain(profile) || directive.needsSafetyCheck) return generateSafetyHoldProtocol(dateKey);
  if (directive.state?.reassessmentDue) return generateReassessmentProtocol(dateKey);
  if (directive.needsDirectiveReview) return {
    id: `directive-review-${dateKey}`, kind: 'directive-review', dateKey, title: 'REVIEW CORRECTIVE DIRECTIVE',
    focus: 'NEXT ARC CONFIRMATION REQUIRED', estimatedMinutes: 0, difficulty: 1, exercises: [], rewardXp: 0,
  };
  return null;
}
