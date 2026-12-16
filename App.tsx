import { LoadoutScreen } from './src/ui/screens/LoadoutScreen.tsx';
import { useVaultShare } from './src/ui/useVaultShare.tsx';
import { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { AppStoreProvider, useAppStore } from './src/state/AppStore.tsx';
import { planRequiresDailyReadiness, readinessForDate } from './src/domain/readiness.ts';
import { toDateKey } from './src/domain/date.ts';
import { BottomNav, type AppTab } from './src/ui/components/BottomNav.tsx';
import { QuestBriefing } from './src/ui/components/QuestBriefing.tsx';
import { SystemBackground } from './src/ui/components/SystemBackground.tsx';
import { StorageNotice } from './src/ui/components/StorageNotice.tsx';
import { DataVaultScreen } from './src/ui/screens/DataVaultScreen.tsx';
import { GlowButton } from './src/ui/components/GlowButton.tsx';
import { DashboardScreen } from './src/ui/screens/DashboardScreen.tsx';
import { OnboardingScreen } from './src/ui/screens/OnboardingScreen.tsx';
import { ProgressScreen } from './src/ui/screens/ProgressScreen.tsx';
import { QuestsScreen } from './src/ui/screens/QuestsScreen.tsx';
import { CompletionReportScreen } from './src/ui/screens/CompletionReportScreen.tsx';
import { StatusScreen } from './src/ui/screens/StatusScreen.tsx';
import { SystemScanScreen } from './src/ui/screens/SystemScanScreen.tsx';
import { MovementCalibrationScreen } from './src/ui/screens/MovementCalibrationScreen.tsx';
import { PostureArchiveScreen } from './src/ui/screens/PostureArchiveScreen.tsx';
import { ReadinessScreen } from './src/ui/screens/ReadinessScreen.tsx';
import { CorrectiveProfileScreen } from './src/ui/screens/CorrectiveProfileScreen.tsx';
import { ArcReviewScreen } from './src/ui/screens/ArcReviewScreen.tsx';
import { WorkoutScreen } from './src/ui/screens/WorkoutScreen.tsx';
import { WorkoutResumeScreen } from './src/ui/screens/WorkoutResumeScreen.tsx';
import { colors } from './src/ui/theme.ts';

// Metro resolves bundled images through a static require, including offline launches.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PLAYER_ICON = require('./assets/branding/app-icon.png');

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppStoreProvider>
        <StatusBar style="light" />
        <View style={styles.app}><StorageNotice /><SystemRoot /></View>
      </AppStoreProvider>
    </SafeAreaProvider>
  );
}

function SystemRoot() {
  const { snapshot, hydrated, restoring, loadError, reloadStorage, restoreBackup, restoreLocalRecovery, workoutResumeRequired, resumeWorkout, interruptWorkout, completeOnboarding, updateProfile, saveLoadouts, updateSystemScan, updateCorrectiveProfile, completeMovementAssessment, acknowledgeArcReview, savePostureScan, deletePostureScan, submitDailyReadiness, restoreExercises, saveReturnPlan, beginDailyQuest, beginRankTrial, replaceCurrentExercise, completeCurrentSet, abandonWorkout, finishWorkout, dismissCompletion } = useAppStore();
  const [tab, setTab] = useState<AppTab>('system');
  const [dailyBriefingOpen, setDailyBriefingOpen] = useState(false);
  const [profileEditing, setProfileEditing] = useState(false);
  const [systemScanEditing, setSystemScanEditing] = useState(false);
  const [movementCalibrationEditing, setMovementCalibrationEditing] = useState(false);
  const [pendingEvidenceScanId, setPendingEvidenceScanId] = useState<string | undefined>();
  const [postureMode, setPostureMode] = useState<'archive' | 'reassessment' | null>(null);
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [correctiveProfileOpen, setCorrectiveProfileOpen] = useState(false);
  const [loadoutOpen, setLoadoutOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);

  const share = useVaultShare(hydrated, restoring || Boolean(snapshot.activeWorkout), setVaultOpen);

  if (!hydrated) {
    return <View style={styles.loading}><Image source={PLAYER_ICON} style={styles.loadingIcon} accessible={false} /><Text style={styles.loadingTitle}>WELCOME, PLAYER</Text><ActivityIndicator color={colors.primary} size="large" /><Text style={styles.loadingText}>RESTORING YOUR SYSTEM</Text></View>;
  }

  if (loadError || vaultOpen) {
    return <SystemBackground><DataVaultScreen key={share.sequence} incoming={share.preview} snapshot={snapshot} loadError={loadError} onRetryLoad={async () => { setVaultOpen(true); await reloadStorage(); }} onBack={() => { setVaultOpen(false); setTab('system'); }} onRestore={async (backup) => { setVaultOpen(true); await restoreBackup(backup); }} onRestoreLocal={async () => { setVaultOpen(true); await restoreLocalRecovery(); }} /></SystemBackground>;
  }

  if (!snapshot.onboardingComplete || !snapshot.profile) {
    return <View style={styles.app}><OnboardingScreen onComplete={(answers) => { completeOnboarding(answers); setSystemScanEditing(true); }} /><View style={styles.importButton}><GlowButton label="RESTORE PLAYER BACKUP" variant="secondary" onPress={() => setVaultOpen(true)} /></View></View>;
  }

  if (snapshot.activeWorkout) {
    if (workoutResumeRequired) return <SystemBackground><WorkoutResumeScreen snapshot={snapshot} onResume={resumeWorkout} onExit={abandonWorkout} /></SystemBackground>;
    return <WorkoutScreen active={snapshot.activeWorkout} profile={snapshot.profile!} history={snapshot.history} onPause={interruptWorkout} onReplaceExercise={replaceCurrentExercise} onCompleteSet={completeCurrentSet} onExit={abandonWorkout} onFinish={finishWorkout} />;
  }

  if (snapshot.lastCompletion) {
    return <CompletionReportScreen report={snapshot.lastCompletion} onContinue={dismissCompletion} />;
  }

  if (snapshot.pendingArcReviewId) {
    const review = snapshot.profile.trainingArcReviews.find((item) => item.id === snapshot.pendingArcReviewId);
    if (review) {
      return (
        <SystemBackground>
          <ArcReviewScreen
            profile={snapshot.profile}
            review={review}
            onContinue={() => {
              acknowledgeArcReview();
              if (review.decision === 'recalibrate') setCorrectiveProfileOpen(true);
            }}
          />
        </SystemBackground>
      );
    }
  }

  if (loadoutOpen) return <SystemBackground><LoadoutScreen profile={snapshot.profile} onBack={() => setLoadoutOpen(false)} onSave={(loadouts, setups) => { saveLoadouts(loadouts, setups); setLoadoutOpen(false); setDailyBriefingOpen(false); }} /></SystemBackground>;

  if (profileEditing) {
    return (
      <OnboardingScreen
        initialAnswers={snapshot.profile}
        onCancel={() => setProfileEditing(false)}
        onComplete={(answers) => {
          updateProfile(answers);
          setProfileEditing(false);
        }}
      />
    );
  }

  if (systemScanEditing) {
    return (
      <SystemBackground>
        <SystemScanScreen
          initialProfile={snapshot.profile.healthProfile}
          onCancel={snapshot.profile.healthProfile.scanCompleted ? () => setSystemScanEditing(false) : undefined}
          onSave={(healthProfile) => {
            updateSystemScan(healthProfile);
            setSystemScanEditing(false);
            if (snapshot.profile!.movementAssessments.length === 0 && healthProfile.safetySignals.length === 0) setMovementCalibrationEditing(true);
          }}
        />
      </SystemBackground>
    );
  }

  if (movementCalibrationEditing) {
    const baseline = snapshot.profile.movementAssessments.length === 0;
    return (
      <SystemBackground>
        <MovementCalibrationScreen
          kind={baseline ? 'baseline' : 'reassessment'}
          onCancel={() => { setPendingEvidenceScanId(undefined); setMovementCalibrationEditing(false); }}
          onComplete={(results) => {
            completeMovementAssessment(results, baseline ? 'baseline' : 'reassessment', pendingEvidenceScanId);
            setPendingEvidenceScanId(undefined);
            setMovementCalibrationEditing(false);
            if (baseline && !Object.values(results).includes('pain')) setCorrectiveProfileOpen(true);
          }}
        />
      </SystemBackground>
    );
  }

  if (correctiveProfileOpen) {
    return (
      <SystemBackground>
        <CorrectiveProfileScreen
          profile={snapshot.profile}
          onBack={() => setCorrectiveProfileOpen(false)}
          onSave={(profile) => {
            updateCorrectiveProfile(profile);
            setCorrectiveProfileOpen(false);
          }}
        />
      </SystemBackground>
    );
  }

  if (postureMode) {
    return (
      <SystemBackground>
        <PostureArchiveScreen
          profile={snapshot.profile}
          mode={postureMode}
          onBack={() => setPostureMode(null)}
          onSave={savePostureScan}
          onDelete={deletePostureScan}
          onCaptureComplete={(scanId) => {
            setPendingEvidenceScanId(scanId);
            setPostureMode(null);
            setMovementCalibrationEditing(true);
          }}
        />
      </SystemBackground>
    );
  }

  if (readinessOpen) {
    return (
      <SystemBackground>
        <ReadinessScreen
          initialReadiness={readinessForDate(snapshot.profile, toDateKey(new Date()))}
          onBack={() => setReadinessOpen(false)}
          onSubmit={(input, dateKey) => {
            submitDailyReadiness(input, dateKey);
            setReadinessOpen(false);
          }}
        />
      </SystemBackground>
    );
  }

  const requestDailyQuest = () => {
    const quest = snapshot.dailyQuest;
    if (quest?.plan.kind === 'directive-review') { setCorrectiveProfileOpen(true); return; }
    if (quest && planRequiresDailyReadiness(quest.plan) && !readinessForDate(snapshot.profile!, quest.dateKey)) {
      setReadinessOpen(true);
      return;
    }
    setDailyBriefingOpen(true);
  };

  const acceptDailyQuest = () => {
    setDailyBriefingOpen(false);
    beginDailyQuest();
  };

  return (
    <SystemBackground>
      {tab === 'system' ? <DashboardScreen snapshot={snapshot} onSaveReturnPlan={saveReturnPlan} onOpenLoadout={() => setLoadoutOpen(true)} onBeginQuest={requestDailyQuest} onOpenReadiness={() => setReadinessOpen(true)} onOpenSystemScan={() => setSystemScanEditing(true)} onOpenMovementCalibration={() => setMovementCalibrationEditing(true)} onOpenArcReassessment={() => setPostureMode('reassessment')} onOpenCorrectiveProfile={() => setCorrectiveProfileOpen(true)} /> : null}
      {tab === 'quests' ? <QuestsScreen snapshot={snapshot} onBeginDaily={requestDailyQuest} onBeginRankTrial={beginRankTrial} onOpenReadiness={() => setReadinessOpen(true)} onOpenArcReassessment={() => setPostureMode('reassessment')} onOpenCorrectiveProfile={() => setCorrectiveProfileOpen(true)} /> : null}
      {tab === 'status' ? <StatusScreen profile={snapshot.profile} onOpenLoadout={() => setLoadoutOpen(true)} onEditProfile={() => setProfileEditing(true)} onOpenSystemScan={() => setSystemScanEditing(true)} onOpenMovementCalibration={() => snapshot.dailyQuest?.plan.kind === 'reassessment' ? setPostureMode('reassessment') : setMovementCalibrationEditing(true)} onOpenCorrectiveProfile={() => setCorrectiveProfileOpen(true)} onOpenPostureArchive={() => setPostureMode('archive')} onOpenDataVault={() => setVaultOpen(true)} onRestoreExercises={restoreExercises} /> : null}
      {tab === 'progress' ? <ProgressScreen profile={snapshot.profile} history={snapshot.history} /> : null}
      <BottomNav active={tab} onChange={setTab} />
      <QuestBriefing
        profile={snapshot.profile}
        history={snapshot.history}
        onAccept={acceptDailyQuest}
        onClose={() => setDailyBriefingOpen(false)}
        plan={snapshot.dailyQuest?.plan ?? null}
        visible={dailyBriefingOpen}
      />
    </SystemBackground>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  importButton: { padding: 16, paddingBottom: 32 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  loadingIcon: { width: 180, height: 180, marginBottom: 24 },
  loadingTitle: { color: colors.text, fontSize: 20, fontWeight: '900', letterSpacing: 2, marginBottom: 24, textAlign: 'center' },
  loadingText: { color: colors.primary, fontSize: 12, fontWeight: '900', letterSpacing: 1.5, marginTop: 18, textAlign: 'center' },
});
