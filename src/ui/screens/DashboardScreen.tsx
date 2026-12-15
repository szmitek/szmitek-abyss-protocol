import { ReturnPlanPanel } from '../components/ReturnPlanPanel.tsx';
import { StyleSheet, Text, View } from 'react-native';

import { calculateRecovery } from '../../domain/recovery.ts';
import { hasMovementPain, latestMovementAssessment, limitedMovementChecks } from '../../domain/calibration.ts';
import { getTrainingArcState } from '../../domain/trainingArc.ts';
import { getArcDirective } from '../../domain/arcDirective.ts';
import { isNoMatch, NO_MATCH_MESSAGE } from '../../domain/generator.ts';
import { toDateKey } from '../../domain/date.ts';
import { levelProgress } from '../../domain/progression.ts';
import { nextProtocolTrainingDateKey } from '../../domain/protocolSchedule.ts';
import { planRequiresDailyReadiness, readinessForDate } from '../../domain/readiness.ts';
import { CORRECTIVE_GOAL_DETAILS, primaryCorrectiveTarget } from '../../domain/correctiveProfile.ts';
import type { AppSnapshot, StatKey } from '../../domain/types.ts';
import { GlowButton } from '../components/GlowButton.tsx';
import { ProgressBar } from '../components/ProgressBar.tsx';
import { Screen } from '../components/Screen.tsx';
import { SystemPanel } from '../components/SystemPanel.tsx';
import { colors, radius, spacing } from '../theme.ts';

interface DashboardScreenProps {
  snapshot: AppSnapshot;
  onSaveReturnPlan: (dateKey: string, expectedId: string | null, action: 'start' | 'end') => void;
  onOpenLoadout: () => void;
  onBeginQuest: () => void;
  onOpenReadiness: () => void;
  onOpenSystemScan: () => void;
  onOpenMovementCalibration: () => void;
  onOpenArcReassessment: () => void;
  onOpenCorrectiveProfile: () => void;
}

const STATS: { key: StatKey; code: string }[] = [
  { key: 'strength', code: 'STR' },
  { key: 'endurance', code: 'END' },
  { key: 'agility', code: 'AGI' },
  { key: 'vitality', code: 'VIT' },
  { key: 'mobility', code: 'MOB' },
];

export function DashboardScreen({ snapshot, onSaveReturnPlan, onOpenLoadout, onBeginQuest, onOpenReadiness, onOpenSystemScan, onOpenMovementCalibration, onOpenArcReassessment, onOpenCorrectiveProfile }: DashboardScreenProps) {
  const profile = snapshot.profile!;
  const quest = snapshot.dailyQuest;
  const xp = levelProgress(profile);
  const recovery = calculateRecovery(snapshot.history);
  const recoveryDay = quest?.plan.kind === 'recovery';
  const safetyHold = quest?.plan.kind === 'safety-hold';
  const readiness = quest ? readinessForDate(profile, quest.dateKey) : null;
  const readinessRequired = Boolean(quest && planRequiresDailyReadiness(quest.plan) && !readiness);
  const readinessHold = quest?.plan.readinessBand === 'hold';
  const readinessRecovery = quest?.plan.readinessBand === 'recovery';
  const reducedLoad = quest?.plan.readinessBand === 'reduced';
  const reassessmentDue = quest?.plan.kind === 'reassessment';
  const directiveReview = quest?.plan.kind === 'directive-review';
  const directive = getArcDirective(profile, quest?.dateKey ?? toDateKey(new Date()));
  const movementAssessment = latestMovementAssessment(profile);
  const movementPain = hasMovementPain(profile);
  const correctiveTarget = primaryCorrectiveTarget(profile);
  const arcState = getTrainingArcState(profile.trainingArcs, quest?.dateKey ?? new Date().toISOString().slice(0, 10));
  const nextTraining = recoveryDay && quest ? nextProtocolTrainingDateKey(profile, snapshot.weeklyProtocol, quest.dateKey) : null;
  const recoveryHighlights = Object.entries(recovery).filter(([group]) => ['chest', 'core', 'quads'].includes(group));

  return (
    <Screen
      eyebrow="SYSTEM ONLINE"
      title="Welcome, Player"
      subtitle={directiveReview ? 'The next cycle awaits your confirmed priorities.' : readinessRequired ? 'Today\'s protocol awaits a Player signal.' : safetyHold ? 'Safeguard active. Training remains sealed.' : reassessmentDue ? 'Training Arc complete. A new Player signal is required.' : readinessRecovery ? 'Today\'s signal converted training into protected recovery.' : recoveryDay ? 'Scheduled recovery protects long-term progression.' : reducedLoad ? 'The System reduced today\'s load from your readiness signal.' : 'Your parameters are stable. One protocol awaits.'}
      action={<View style={styles.rankBadge}><Text style={styles.rankLabel}>RANK</Text><Text style={styles.rank}>{profile.rank}</Text></View>}
    >
      <GlowButton label={profile.loadouts ? `${profile.loadouts.active.toUpperCase()} LOADOUT · CHANGE` : 'SET UP HOME / GYM LOADOUT'} variant="secondary" onPress={onOpenLoadout} />
      <ReturnPlanPanel key={`${toDateKey(new Date())}:${profile.returnPlan?.id ?? "none"}:${profile.returnPlan?.endedAt ?? "active"}`} snapshot={snapshot} onSave={onSaveReturnPlan} />
      <SystemPanel>
        <View style={styles.levelHeader}>
          <View><Text style={styles.caption}>CURRENT LEVEL</Text><Text style={styles.level}>{profile.level}</Text></View>
          <View style={styles.xpCopy}><Text style={styles.xp}>{xp.current} / {xp.required} XP</Text><Text style={styles.next}>NEXT AWAKENING</Text></View>
        </View>
        <ProgressBar progress={xp.ratio} />
      </SystemPanel>

      <View style={styles.statsRow}>
        {STATS.map(({ key, code }) => (
          <View key={key} style={styles.stat}><Text style={styles.statCode}>{code}</Text><Text style={styles.statValue}>{Math.floor(profile[key])}</Text></View>
        ))}
      </View>

      {arcState ? (
        <SystemPanel eyebrow={`TRAINING ARC // CYCLE ${arcState.cycleNumber}`} title={arcState.reassessmentDue ? 'Re-scan gate reached' : `Week ${arcState.week} / 4 · ${arcState.phase.toUpperCase()}`} accent={arcState.reassessmentDue ? 'purple' : 'blue'} trailing={<Text style={styles.arcDays}>{arcState.reassessmentDue ? 'READY' : `${arcState.daysRemaining}D LEFT`}</Text>}>
          <ProgressBar progress={arcState.progress} />
          <Text style={styles.arcCopy}>{arcState.reassessmentDue ? 'Capture the final visual checkpoint, repeat Movement Analysis and receive the next-cycle directive.' : directive.copy}</Text>
          {directive.decision ? <Text style={styles.arcCopy}>ACTIVE DIRECTIVE · {directive.decision.toUpperCase()}</Text> : null}
        </SystemPanel>
      ) : null}

      {!profile.healthProfile.scanCompleted ? (
        <SystemPanel eyebrow="PLAYER SCAN REQUIRED" title="Complete System calibration" accent="purple">
          <Text style={styles.scanCopy}>Register pain signals, posture priorities and known restrictions so generated protocols can adapt to you.</Text>
          <GlowButton label="START PLAYER SCAN" variant="secondary" onPress={onOpenSystemScan} style={styles.scanButton} />
        </SystemPanel>
      ) : null}

      {profile.healthProfile.scanCompleted && !movementAssessment && profile.healthProfile.safetySignals.length === 0 ? (
        <SystemPanel eyebrow="MOVEMENT ANALYSIS REQUIRED" title="Establish Player baseline" accent="purple">
          <Text style={styles.scanCopy}>Complete five controlled movement checks. Your first Training Arc will use the result to cap difficulty and bias corrective work.</Text>
          <GlowButton label="START PLAYER CALIBRATION" variant="secondary" onPress={onOpenMovementCalibration} style={styles.scanButton} />
        </SystemPanel>
      ) : null}

      {movementAssessment && !movementPain && !profile.correctiveProfile.configured ? (
        <SystemPanel eyebrow="CORRECTIVE PROFILE AVAILABLE" title="Choose your long-term directive" accent="purple">
          <Text style={styles.scanCopy}>Fuse Player Scan and Movement Analysis into a confirmed training focus. Suggestions remain editable and never override safety constraints.</Text>
          <GlowButton label="CALIBRATE CORRECTIVE PROFILE" variant="secondary" onPress={onOpenCorrectiveProfile} style={styles.scanButton} />
        </SystemPanel>
      ) : null}

      <SystemPanel
        eyebrow={directiveReview ? 'DIRECTIVE CONFIRMATION' : readinessRequired ? 'DAILY READINESS REQUIRED' : safetyHold ? 'SYSTEM SAFEGUARD' : reassessmentDue ? 'TRAINING ARC COMPLETE' : recoveryDay ? readinessRecovery ? 'ADAPTIVE RECOVERY' : 'PLANNED RECOVERY' : quest?.status === 'complete' ? 'PROTOCOL CLEARED' : 'DAILY QUEST'}
        title={readinessRequired ? 'Sync Player status' : quest?.plan.title ?? 'SCANNING...'}
        trailing={<Text style={[styles.questStatus, (quest?.status === 'complete' || recoveryDay) && styles.complete, safetyHold && styles.holdStatus]}>● {directiveReview ? 'REVIEW' : readinessRequired ? 'AWAITING' : safetyHold ? 'SEALED' : reassessmentDue ? 'RE-SCAN' : recoveryDay ? 'RECOVERY' : reducedLoad ? 'REDUCED' : quest?.status.toUpperCase()}</Text>}
      >
        {directiveReview ? (
          <View style={[styles.recoveryDirective, styles.reassessmentDirective]}>
            <View style={styles.recoveryDirectiveCopy}>
              <Text style={styles.recoveryDirectiveTitle}>CONFIRM THE NEXT DIRECTIVE</Text>
              <Text style={styles.recoveryDirectiveText}>Review your retained priorities and new movement signals. Saving the Corrective Profile opens the rebuilding cycle.</Text>
              <GlowButton label="REVIEW CORRECTIVE PROFILE" variant="secondary" onPress={onOpenCorrectiveProfile} style={styles.scanButton} />
            </View>
          </View>
        ) : readinessRequired ? (
          <View style={[styles.recoveryDirective, styles.readinessDirective]}>
            <Text style={[styles.recoveryDirectiveMark, styles.readinessMark]}>◇</Text>
            <View style={styles.recoveryDirectiveCopy}>
              <Text style={styles.recoveryDirectiveTitle}>PLAYER SIGNAL NOT SYNCED</Text>
              <Text style={styles.recoveryDirectiveText}>Log energy, sleep and muscle soreness. The System will keep, reduce, recover or seal the planned load.</Text>
              <GlowButton label="SYNC DAILY READINESS" onPress={onOpenReadiness} style={styles.scanButton} />
            </View>
          </View>
        ) : isNoMatch(quest?.plan) ? (
          <Text accessibilityRole="alert" style={styles.recoveryDirectiveText}>{NO_MATCH_MESSAGE}</Text>
        ) : safetyHold ? (
          <View style={[styles.recoveryDirective, styles.holdDirective]}>
            <Text style={[styles.recoveryDirectiveMark, styles.holdMark]}>!</Text>
            <View style={styles.recoveryDirectiveCopy}>
              <Text style={styles.recoveryDirectiveTitle}>PLAYER CLEARANCE REQUIRED</Text>
              <Text style={styles.recoveryDirectiveText}>{readinessHold ? 'A pain or unusual-symptom signal was logged today. The System will not issue an unsupervised workout from that signal.' : movementPain ? 'Pain was reported during Movement Analysis. Repeat the check only when comfortable or review the signal in Player Scan.' : 'Review unresolved warning signals in Player Scan before returning to unsupervised training.'}</Text>
              <GlowButton label={readinessHold ? 'REVIEW DAILY READINESS' : movementPain ? 'REVIEW MOVEMENT ANALYSIS' : 'REVIEW PLAYER SCAN'} variant="secondary" onPress={readinessHold ? onOpenReadiness : movementPain ? onOpenMovementCalibration : onOpenSystemScan} style={styles.scanButton} />
              {directive.needsSafetyCheck && !movementPain ? <><Text style={styles.recoveryDirectiveText}>This arc also requires a new pain-free Movement Analysis before protected training can begin.</Text><GlowButton label="REPEAT MOVEMENT ANALYSIS" variant="secondary" onPress={onOpenMovementCalibration} style={styles.scanButton} /></> : null}
            </View>
          </View>
        ) : reassessmentDue ? (
          <View style={[styles.recoveryDirective, styles.reassessmentDirective]}>
            <Text style={[styles.recoveryDirectiveMark, styles.reassessmentMark]}>◇</Text>
            <View style={styles.recoveryDirectiveCopy}>
              <Text style={styles.recoveryDirectiveTitle}>PLAYER RE-SCAN AVAILABLE</Text>
              <Text style={styles.recoveryDirectiveText}>Lock front, side and back views, then repeat the five movement checks. The System will issue an evidence-based next-cycle directive.</Text>
              <GlowButton label="BEGIN PLAYER RE-SCAN" variant="secondary" onPress={onOpenArcReassessment} style={styles.scanButton} />
            </View>
          </View>
        ) : recoveryDay ? (
          <View style={styles.recoveryDirective}>
            <Text style={styles.recoveryDirectiveMark}>◇</Text>
            <View style={styles.recoveryDirectiveCopy}>
              <Text style={styles.recoveryDirectiveTitle}>{readinessRecovery ? 'RECOVERY OVERRIDE ACTIVE' : 'NO TRAINING REQUIRED'}</Text>
              <Text style={styles.recoveryDirectiveText}>{readinessRecovery ? 'Low combined readiness or high muscle soreness replaced today\'s workout. No streak penalty applies.' : nextTraining ? `Your streak is protected. Next scheduled training: ${new Date(`${nextTraining}T12:00:00`).toLocaleDateString('en', { weekday: 'long', month: 'short', day: 'numeric' })}.` : 'Your streak is protected. Complete the next Player Re-scan before a new training date is assigned.'}</Text>
            </View>
          </View>
        ) : quest ? (
          <>
            <View style={styles.questMeta}>
              <Meta label="FOCUS" value={quest.plan.focus} />
              <Meta label="TIME" value={`${quest.plan.estimatedMinutes} MIN`} />
              <Meta label="REWARD" value={`+${quest.plan.rewardXp} XP`} />
            </View>
            <View style={styles.exercisePreview}>
              {quest.plan.exercises.slice(0, 4).map((item, index) => (
                <View key={item.exercise.id} style={styles.exerciseLine}>
                  <Text style={styles.exerciseIndex}>{`${index + 1}`.padStart(2, '0')}</Text>
                  <Text style={styles.exerciseName}>{item.exercise.name}</Text>
                  <Text style={styles.exerciseTarget}>{item.sets} × {item.target}{item.exercise.repType === 'seconds' ? 's' : ''}</Text>
                </View>
              ))}
              {quest.plan.exercises.length > 4 ? <Text style={styles.more}>+ {quest.plan.exercises.length - 4} MORE SEQUENCES</Text> : null}
            </View>
            <GlowButton
              label={quest.status === 'complete' ? 'QUEST COMPLETE' : snapshot.activeWorkout ? 'RESUME QUEST' : 'BEGIN QUEST'}
              onPress={onBeginQuest}
              disabled={quest.status === 'complete'}
            />
            {readiness ? <Text style={styles.readinessStamp}>READINESS // {readiness.band.toUpperCase()} · ENERGY {readiness.energy.toUpperCase()} · SLEEP {readiness.sleep.toUpperCase()}</Text> : null}
          </>
        ) : null}
      </SystemPanel>

      <SystemPanel eyebrow="PLAYER SYNC" title={readiness ? 'Today’s signal' : 'Daily readiness'}>
        <Text style={styles.readinessCopy}>{readiness ? `Energy: ${readiness.energy} · Sleep: ${readiness.sleep} · Soreness: ${readiness.soreness}. You can correct this signal before your next session.` : 'Log your current energy, sleep and soreness before training.'}</Text>
        <GlowButton label={readiness ? 'EDIT DAILY READINESS' : 'SYNC DAILY READINESS'} variant="secondary" onPress={onOpenReadiness} style={styles.scanButton} />
      </SystemPanel>

      {movementAssessment && !movementPain ? (
        <SystemPanel eyebrow="MOVEMENT ANALYSIS" title="Calibration linked" accent="purple" trailing={<Text style={styles.questStatus}>{limitedMovementChecks(profile).length} LIMITS</Text>}>
          <Text style={styles.scanCopy}>{limitedMovementChecks(profile).length > 0 ? 'Limited checks are actively reducing conflicting difficulty and prioritizing foundation movements.' : 'All five baseline checks are clear. The System can progress within your current level and recovery limits.'}</Text>
        </SystemPanel>
      ) : null}


      {profile.correctiveProfile.configured ? (
        <SystemPanel eyebrow="CORRECTIVE DIRECTIVE" title={correctiveTarget ? CORRECTIVE_GOAL_DETAILS[correctiveTarget.goal].label : 'General training profile'} accent="purple" trailing={<Text style={styles.questStatus}>{profile.correctiveProfile.targets.length} TARGETS</Text>}>
          <Text style={styles.scanCopy}>{correctiveTarget ? 'The primary directive receives first consideration after equipment, pain, movement and readiness constraints.' : 'No corrective target is active. The System is using goal, recovery and movement rules only.'}</Text>
          <GlowButton label="EDIT CORRECTIVE PROFILE" variant="secondary" onPress={onOpenCorrectiveProfile} style={styles.scanButton} />
        </SystemPanel>
      ) : null}

      <SystemPanel eyebrow="RECOVERY SCAN" title="Muscle readiness">
        <View style={styles.recoveryList}>
          {recoveryHighlights.map(([group, value]) => (
            <View key={group} style={styles.recoveryRow}>
              <Text style={styles.recoveryName}>{group.toUpperCase()}</Text>
              <View style={styles.recoveryBar}><ProgressBar progress={value / 100} danger={value < 40} /></View>
              <Text style={[styles.recoveryValue, value < 40 && styles.low]}>{value}%</Text>
            </View>
          ))}
        </View>
      </SystemPanel>

      <View style={styles.streakCard}>
        <Text style={styles.flame}>✦</Text>
        <View style={styles.streakCopy}><Text style={styles.streak}>{profile.streak > 0 ? `${profile.streak} WORKOUT STREAK` : 'BEGIN YOUR STREAK'}</Text><Text style={styles.streakNote}>Planned recovery preserves your chain.</Text></View>
      </View>
    </Screen>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return <View style={styles.meta}><Text style={styles.metaLabel}>{label}</Text><Text numberOfLines={label === 'FOCUS' ? 2 : 1} style={styles.metaValue}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  readinessCopy: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
  rankBadge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: 'rgba(41, 182, 255, 0.08)', shadowColor: colors.primary, shadowOpacity: 0.25, shadowRadius: 14 },
  rankLabel: { color: colors.textMuted, fontSize: 8, fontWeight: '800', letterSpacing: 1.5 },
  rank: { color: colors.primary, fontSize: 28, fontWeight: '900', lineHeight: 31 },
  levelHeader: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: spacing.md },
  caption: { color: colors.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 1.6 },
  level: { color: colors.text, fontSize: 42, fontWeight: '900', lineHeight: 45 },
  xpCopy: { alignItems: 'flex-end', paddingBottom: 4 },
  xp: { color: colors.primary, fontSize: 12, fontWeight: '800' },
  next: { color: colors.textDim, fontSize: 8, fontWeight: '800', letterSpacing: 1.3, marginTop: 3 },
  statsRow: { flexDirection: 'row', gap: 7 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(147,164,195,0.14)', backgroundColor: 'rgba(14,19,32,0.72)' },
  statCode: { color: colors.textMuted, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  statValue: { color: colors.text, fontSize: 18, fontWeight: '900', marginTop: 4 },
  questStatus: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  complete: { color: colors.success },
  holdStatus: { color: colors.danger },
  scanCopy: { color: colors.textMuted, fontSize: 11, lineHeight: 17 },
  scanButton: { marginTop: spacing.md },
  arcDays: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  arcCopy: { color: colors.textMuted, fontSize: 10, lineHeight: 16, marginTop: spacing.md },
  recoveryDirective: { minHeight: 92, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: 'rgba(85,230,177,0.2)', backgroundColor: 'rgba(85,230,177,0.05)' },
  recoveryDirectiveMark: { color: colors.success, fontSize: 34, marginRight: spacing.md },
  recoveryDirectiveCopy: { flex: 1 },
  recoveryDirectiveTitle: { color: colors.text, fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  recoveryDirectiveText: { color: colors.textMuted, fontSize: 10, lineHeight: 16, marginTop: 5 },
  holdDirective: { borderColor: 'rgba(226,61,87,0.28)', backgroundColor: 'rgba(226,61,87,0.06)' },
  holdMark: { color: colors.danger, fontWeight: '900', width: 34, textAlign: 'center' },
  reassessmentDirective: { borderColor: 'rgba(106,92,255,0.3)', backgroundColor: 'rgba(106,92,255,0.07)' },
  reassessmentMark: { color: colors.purple },
  readinessDirective: { borderColor: colors.lineStrong, backgroundColor: 'rgba(41,182,255,0.07)' },
  readinessMark: { color: colors.primary },
  questMeta: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  meta: { flex: 1 },
  metaLabel: { color: colors.textDim, fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  metaValue: { color: colors.text, fontSize: 11, lineHeight: 15, fontWeight: '800', marginTop: 4 },
  exercisePreview: { borderTopWidth: 1, borderTopColor: 'rgba(147,164,195,0.12)', paddingTop: spacing.sm, marginBottom: spacing.lg },
  exerciseLine: { minHeight: 37, flexDirection: 'row', alignItems: 'center' },
  exerciseIndex: { color: colors.primary, fontSize: 10, fontWeight: '900', width: 30 },
  exerciseName: { flex: 1, color: colors.text, fontSize: 13, fontWeight: '700' },
  exerciseTarget: { color: colors.textMuted, fontSize: 11, fontWeight: '700' },
  more: { color: colors.textDim, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginTop: spacing.sm },
  readinessStamp: { color: colors.textDim, fontSize: 8, fontWeight: '900', letterSpacing: 0.7, lineHeight: 14, marginTop: spacing.md, textAlign: 'center' },
  recoveryList: { gap: spacing.md },
  recoveryRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  recoveryName: { color: colors.textMuted, fontSize: 9, fontWeight: '800', letterSpacing: 1, width: 52 },
  recoveryBar: { flex: 1 },
  recoveryValue: { color: colors.success, fontSize: 11, fontWeight: '900', width: 36, textAlign: 'right' },
  low: { color: colors.danger },
  streakCard: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, backgroundColor: 'rgba(106,92,255,0.08)', borderWidth: 1, borderColor: 'rgba(106,92,255,0.28)' },
  flame: { color: colors.purple, fontSize: 31, marginRight: spacing.lg, textShadowColor: colors.purple, textShadowRadius: 12 },
  streakCopy: { flex: 1 },
  streak: { color: colors.text, fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  streakNote: { color: colors.textMuted, fontSize: 11, marginTop: 4 },
});
